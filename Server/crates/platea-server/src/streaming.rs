//! Servizi streaming: film e serie della libreria raggruppati per servizio (Netflix, Prime Video, RaiPlay…),
//! secondo le disponibilità di TMDB (dati JustWatch). Tabelle in `migrations/0029_streaming.sql`.

use crate::jobs::{self, priority, JobKind};
use crate::settings::STREAMING_CATEGORIES;
use crate::state::Shared;
use crate::util::now_ms;
use serde_json::Value;
use sqlx::{Sqlite, Transaction};

/// Le disponibilità restano in cache un giorno; l'aggiornamento completo le rilegge comunque.
pub const DAY_MS: i64 = 24 * 3_600_000;

/// Le offerte di un paese dalla risposta di `/{movie|tv}/{id}/watch/providers`: (provider, categoria).
pub fn parse_offers(v: &Value, country: &str) -> Vec<(i64, &'static str)> {
    let Some(c) = v["results"].get(country) else { return Vec::new() };
    STREAMING_CATEGORIES
        .iter()
        .flat_map(|cat| c[*cat].as_array().into_iter().flatten().filter_map(|p| p["provider_id"].as_i64()).map(move |id| (id, *cat)))
        .collect()
}

/// Sostituisce le offerte di un titolo verificato con successo (nessuna offerta = esce da tutti i servizi).
pub async fn store_offers(tx: &mut Transaction<'_, Sqlite>, item_id: i64, tmdb_id: i64, kind: &str, uhd: bool, offers: &[(i64, &str)]) -> anyhow::Result<()> {
    sqlx::query("DELETE FROM streaming_offers WHERE item_id = ?").bind(item_id).execute(&mut **tx).await?;
    for (provider, category) in offers {
        sqlx::query("INSERT OR IGNORE INTO streaming_offers (item_id, provider_id, category) VALUES (?, ?, ?)")
            .bind(item_id)
            .bind(provider)
            .bind(category)
            .execute(&mut **tx)
            .await?;
    }
    sqlx::query("INSERT OR REPLACE INTO streaming_titles (item_id, tmdb_id, kind, uhd, checked_at) VALUES (?, ?, ?, ?, ?)")
        .bind(item_id)
        .bind(tmdb_id)
        .bind(kind)
        .bind(uhd)
        .bind(now_ms())
        .execute(&mut **tx)
        .await?;
    Ok(())
}

/// Verifica un film o una serie. `Ok(false)`: non è un film/serie o non ha TMDB. Se TMDB non risponde
/// restituisce l'errore e non tocca le offerte salvate (un errore di rete non toglie titoli dai servizi).
pub async fn refresh_title(state: &Shared, item_id: i64, max_age_ms: i64) -> anyhow::Result<bool> {
    let row: Option<(String, String)> = sqlx::query_as(
        "SELECT i.kind, e.value FROM items i JOIN external_ids e ON e.item_id = i.id AND e.provider = 'tmdb'
         WHERE i.id = ? AND i.kind IN ('movie', 'series')",
    )
    .bind(item_id)
    .fetch_optional(&state.db.read)
    .await?;
    let Some((kind, tmdb)) = row else { return Ok(false) };
    let Ok(tmdb_id) = tmdb.parse::<i64>() else { return Ok(false) };
    let s = state.settings.get();
    let media = if kind == "movie" { "movie" } else { "tv" };
    let v = state
        .tmdb
        .get(&s.metadata.tmdb_api_key, s.metadata.tmdb_requests_per_second, &format!("/{media}/{tmdb_id}/watch/providers"), &[], "", max_age_ms)
        .await?;
    let offers = parse_offers(&v, &s.streaming.country);
    // 4K: come il filtro "video=4k" dell'elenco; per le serie basta un episodio.
    let uhd: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM media_streams v JOIN media_files f ON f.id = v.file_id JOIN items e ON e.id = f.item_id
         WHERE (e.id = ?1 OR e.series_id = ?1) AND v.kind = 'video' AND f.state = 'present' AND (v.width >= 3200 OR v.height >= 2000))",
    )
    .bind(item_id)
    .fetch_one(&state.db.read)
    .await?;
    let mut tx = state.db.write.begin().await?;
    store_offers(&mut tx, item_id, tmdb_id, &kind, uhd, &offers).await?;
    tx.commit().await?;
    Ok(true)
}

/// Catalogo dei provider del paese; collega i servizi da collegare per nome e aggiorna i loghi predefiniti.
async fn sync_catalog(state: &Shared) -> anyhow::Result<()> {
    let s = state.settings.get();
    let (key, rps, country) = (&s.metadata.tmdb_api_key, s.metadata.tmdb_requests_per_second, &s.streaming.country);
    let mut found = 0;
    for media in ["movie", "tv"] {
        let v = state.tmdb.get(key, rps, &format!("/watch/providers/{media}"), &[("watch_region", country.clone())], "", DAY_MS).await?;
        for p in v["results"].as_array().into_iter().flatten() {
            let (Some(id), Some(name)) = (p["provider_id"].as_i64(), p["provider_name"].as_str()) else { continue };
            let prio = p["display_priorities"][country.as_str()].as_i64().or(p["display_priority"].as_i64()).unwrap_or(999);
            sqlx::query(
                "INSERT INTO streaming_providers (provider_id, name, logo_path, priority) VALUES (?, ?, ?, ?)
                 ON CONFLICT(provider_id) DO UPDATE SET name = excluded.name, logo_path = excluded.logo_path, priority = excluded.priority",
            )
            .bind(id)
            .bind(name)
            .bind(p["logo_path"].as_str())
            .bind(prio)
            .execute(&state.db.write)
            .await?;
            found += 1;
        }
    }
    if found == 0 {
        return Ok(());
    }
    let pending: Vec<(i64, String)> =
        sqlx::query_as("SELECT id, link_by_name FROM streaming_services WHERE link_by_name IS NOT NULL").fetch_all(&state.db.read).await?;
    for (sid, name) in pending {
        sqlx::query(
            "INSERT OR IGNORE INTO streaming_service_providers (provider_id, service_id)
             SELECT provider_id, ? FROM streaming_providers WHERE name = ?",
        )
        .bind(sid)
        .bind(&name)
        .execute(&state.db.write)
        .await?;
        sqlx::query("UPDATE streaming_services SET link_by_name = NULL WHERE id = ?").bind(sid).execute(&state.db.write).await?;
    }
    sqlx::query(
        "UPDATE streaming_services SET logo_path = (SELECT pr.logo_path FROM streaming_service_providers sp
           JOIN streaming_providers pr ON pr.provider_id = sp.provider_id
           WHERE sp.service_id = streaming_services.id AND pr.logo_path IS NOT NULL ORDER BY pr.priority, sp.provider_id LIMIT 1)
         WHERE custom_logo = 0",
    )
    .execute(&state.db.write)
    .await?;
    Ok(())
}

/// Aggiornamento completo: tutti i film e le serie con TMDB, senza cache. Gli errori non tolgono nulla.
pub async fn refresh_all(state: &Shared) -> anyhow::Result<()> {
    let status = |sql: &'static str| sqlx::query(sql);
    status("UPDATE streaming_status SET started_at = ?, finished_at = NULL, checked = 0, errors = 0, without_tmdb = 0 WHERE id = 1")
        .bind(now_ms())
        .execute(&state.db.write)
        .await?;
    const HAS_TMDB: &str = "EXISTS (SELECT 1 FROM external_ids e WHERE e.item_id = i.id AND e.provider = 'tmdb')";
    let ids: Vec<i64> = sqlx::query_scalar(&format!("SELECT i.id FROM items i WHERE i.kind IN ('movie', 'series') AND {HAS_TMDB} ORDER BY i.id"))
        .fetch_all(&state.db.read)
        .await?;
    let without: i64 =
        sqlx::query_scalar(&format!("SELECT COUNT(*) FROM items i WHERE i.kind IN ('movie', 'series') AND NOT {HAS_TMDB}")).fetch_one(&state.db.read).await?;
    let (mut checked, mut errors) = (0i64, 0i64);
    if state.settings.get().metadata.tmdb_api_key.trim().is_empty() {
        errors = ids.len() as i64;
    } else {
        if let Err(e) = sync_catalog(state).await {
            tracing::warn!(error = %e, "catalogo dei servizi streaming non aggiornato");
        }
        for (n, id) in ids.iter().enumerate() {
            match refresh_title(state, *id, 0).await {
                Ok(_) => checked += 1,
                Err(e) => {
                    errors += 1;
                    tracing::debug!(item = id, error = %e, "disponibilità non verificata");
                }
            }
            if n % 200 == 199 {
                status("UPDATE streaming_status SET checked = ?, errors = ? WHERE id = 1").bind(checked).bind(errors).execute(&state.db.write).await?;
            }
        }
    }
    status("UPDATE streaming_status SET finished_at = ?, checked = ?, errors = ?, without_tmdb = ? WHERE id = 1")
        .bind(now_ms())
        .bind(checked)
        .bind(errors)
        .bind(without)
        .execute(&state.db.write)
        .await?;
    tracing::info!(checked, errors, without_tmdb = without, "servizi streaming aggiornati");
    Ok(())
}

/// Dalla manutenzione, ogni minuto: il giorno e l'ora impostati accoda l'aggiornamento completo (una volta).
pub async fn tick(state: &Shared, weekday: u8, minute_of_day: i64) {
    let s = state.settings.get();
    if weekday != s.streaming.refresh_weekday || minute_of_day != s.streaming.refresh_hour as i64 * 60 {
        return;
    }
    let last: Option<i64> = sqlx::query_scalar("SELECT started_at FROM streaming_status WHERE id = 1").fetch_one(&state.db.read).await.ok().flatten();
    if last.is_some_and(|t| now_ms() - t < 20 * 3_600_000) {
        return;
    }
    if let Err(e) = jobs::enqueue(state, JobKind::StreamingRefresh, priority::MAINTENANCE, None).await {
        tracing::warn!(error = %e, "aggiornamento dei servizi streaming non accodato");
    }
}

#[cfg(test)]
mod tests {
    use crate::db::Db;

    pub async fn test_db() -> (tempfile::TempDir, Db) {
        let d = tempfile::tempdir().unwrap();
        let boot = crate::boot::BootConfig {
            bind: String::new(),
            data_dir: d.path().join("data"),
            cache_dir: d.path().join("cache"),
            transcode_dir: d.path().join("tc"),
            log: String::new(),
            web_dir: None,
        };
        std::fs::create_dir_all(&boot.data_dir).unwrap();
        let db = Db::open(&boot).await.unwrap();
        (d, db)
    }

    #[tokio::test]
    async fn seed_has_the_approved_services() {
        let (_d, db) = test_db().await;
        let names: Vec<String> =
            sqlx::query_scalar("SELECT name FROM streaming_services WHERE enabled = 1 ORDER BY position").fetch_all(&db.read).await.unwrap();
        assert_eq!(
            names,
            [
                "Netflix",
                "Prime Video",
                "Disney+",
                "Discovery+",
                "RaiPlay",
                "Mediaset Infinity",
                "Infinity+",
                "HBO Max",
                "NOW",
                "Sky Go",
                "Paramount+",
                "Apple TV",
                "TIMVISION",
                "Crunchyroll",
                "MUBI",
                "Pluto TV",
                "JustWatch TV"
            ]
        );
        let providers = |name: &'static str| {
            let db = db.read.clone();
            async move {
                sqlx::query_scalar::<_, i64>(
                    "SELECT p.provider_id FROM streaming_service_providers p JOIN streaming_services s ON s.id = p.service_id
                     WHERE s.name = ? ORDER BY p.provider_id",
                )
                .bind(name)
                .fetch_all(&db)
                .await
                .unwrap()
            }
        };
        assert_eq!(providers("Prime Video").await.len(), 31);
        assert_eq!(providers("Discovery+").await, [524, 584]);
        assert_eq!(providers("Disney+").await, [337]);
        assert!(providers("Pluto TV").await.is_empty());
        let link: Option<String> =
            sqlx::query_scalar("SELECT link_by_name FROM streaming_services WHERE name = 'JustWatch TV'").fetch_one(&db.read).await.unwrap();
        assert_eq!(link.as_deref(), Some("JustWatch TV"));
        let rakuten: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM streaming_service_providers WHERE provider_id = 35").fetch_one(&db.read).await.unwrap();
        assert_eq!(rakuten, 0);
    }

    #[test]
    fn parse_offers_reads_country() {
        let v = serde_json::json!({ "results": {
            "IT": { "link": "x", "flatrate": [{ "provider_id": 8 }], "ads": [{ "provider_id": 119 }], "rent": [{ "provider_id": 35 }] },
            "US": { "flatrate": [{ "provider_id": 9 }] }
        }});
        assert_eq!(super::parse_offers(&v, "IT"), [(8, "flatrate"), (119, "ads"), (35, "rent")]);
        assert!(super::parse_offers(&v, "FR").is_empty());
    }

    /// Un film (id 1, TMDB 10) nella libreria 1.
    pub async fn one_movie(db: &Db) {
        for q in [
            "INSERT INTO libraries (id, name, kind, created_at) VALUES (1, 'Film', 'movies', 0)",
            "INSERT INTO items (id, library_id, kind, title, sort_title, added_at, updated_at) VALUES (1, 1, 'movie', 'A', 'a', 0, 0)",
        ] {
            sqlx::query(q).execute(&db.write).await.unwrap();
        }
    }

    #[tokio::test]
    async fn verified_title_offers_are_replaced() {
        let (_d, db) = test_db().await;
        one_movie(&db).await;
        let count = || async { sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM streaming_offers WHERE item_id = 1").fetch_one(&db.read).await.unwrap() };
        let mut tx = db.write.begin().await.unwrap();
        super::store_offers(&mut tx, 1, 10, "movie", false, &[(8, "flatrate"), (35, "rent")]).await.unwrap();
        tx.commit().await.unwrap();
        assert_eq!(count().await, 2);
        // Verificato di nuovo senza più offerte: esce da tutti i servizi.
        let mut tx = db.write.begin().await.unwrap();
        super::store_offers(&mut tx, 1, 10, "movie", false, &[]).await.unwrap();
        tx.commit().await.unwrap();
        assert_eq!(count().await, 0);
        let titles: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM streaming_titles WHERE item_id = 1 AND tmdb_id = 10").fetch_one(&db.read).await.unwrap();
        assert_eq!(titles, 1);
    }
}
