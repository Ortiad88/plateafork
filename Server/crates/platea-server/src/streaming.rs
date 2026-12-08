//! Servizi streaming: film e serie della libreria raggruppati per servizio (Netflix, Prime Video, RaiPlay…),
//! secondo le disponibilità di TMDB (dati JustWatch). Tabelle in `migrations/0029_streaming.sql`.

use crate::api::items::{item_json, ItemRow, ITEM_SELECT};
use crate::api::{Access, Api};
use crate::auth::{AdminUser, AuthUser};
use crate::error::{ApiError, ApiResult};
use crate::jobs::{self, priority, JobKind};
use crate::settings::STREAMING_CATEGORIES;
use crate::state::Shared;
use crate::util::now_ms;
use axum::extract::{Path, State};
use axum::http::header;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;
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
    link_by_name(&state.db.write).await?;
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

/// Servizi da collegare per nome (Pluto TV, JustWatch TV): il provider con quel nome o le sue varianti
/// ("JustWatch TV Free", "JustWatch TV Plus"), se non sono già in un altro servizio. Riprova finché non ne trova.
pub async fn link_by_name(pool: &sqlx::SqlitePool) -> anyhow::Result<()> {
    let pending: Vec<(i64, String)> = sqlx::query_as("SELECT id, link_by_name FROM streaming_services WHERE link_by_name IS NOT NULL").fetch_all(pool).await?;
    for (sid, name) in pending {
        let linked = sqlx::query(
            "INSERT OR IGNORE INTO streaming_service_providers (provider_id, service_id)
             SELECT provider_id, ?1 FROM streaming_providers WHERE name = ?2 OR name LIKE ?2 || ' %'",
        )
        .bind(sid)
        .bind(&name)
        .execute(pool)
        .await?
        .rows_affected();
        if linked > 0 {
            sqlx::query("UPDATE streaming_services SET link_by_name = NULL WHERE id = ?").bind(sid).execute(pool).await?;
        }
    }
    Ok(())
}

/// Dopo tanti errori di fila TMDB è irraggiungibile (o la chiave non vale): inutile insistere su tutto il catalogo.
pub const MAX_ERRORS_IN_A_ROW: usize = 25;

/// Controlla i titoli uno per uno; restituisce (verificati, errori). Dopo `MAX_ERRORS_IN_A_ROW` errori di fila si
/// ferma e conta come errori anche i titoli rimasti. `progress` riceve i conteggi ogni 200 titoli.
pub async fn check_titles<F, Fut, P, PFut>(ids: &[i64], check: F, progress: P) -> (i64, i64)
where
    F: Fn(i64) -> Fut,
    Fut: std::future::Future<Output = anyhow::Result<bool>>,
    P: Fn(i64, i64) -> PFut,
    PFut: std::future::Future<Output = ()>,
{
    let (mut checked, mut errors, mut in_a_row) = (0i64, 0i64, 0usize);
    for (n, id) in ids.iter().enumerate() {
        match check(*id).await {
            Ok(_) => {
                checked += 1;
                in_a_row = 0;
            }
            Err(e) => {
                errors += 1;
                in_a_row += 1;
                tracing::debug!(item = id, error = %e, "disponibilità non verificata");
                if in_a_row >= MAX_ERRORS_IN_A_ROW {
                    errors += (ids.len() - n - 1) as i64;
                    tracing::warn!(error = %e, "troppi errori di fila: aggiornamento dei servizi streaming interrotto");
                    break;
                }
            }
        }
        if n % 200 == 199 {
            progress(checked, errors).await;
        }
    }
    (checked, errors)
}

/// Aggiornamento completo: tutti i film e le serie con TMDB, senza cache. Gli errori non tolgono nulla.
/// La fine (`finished_at`) si scrive sempre, anche se qualcosa va storto a metà.
pub async fn refresh_all(state: &Shared) -> anyhow::Result<()> {
    sqlx::query("UPDATE streaming_status SET started_at = ?, finished_at = NULL, checked = 0, errors = 0, without_tmdb = 0 WHERE id = 1")
        .bind(now_ms())
        .execute(&state.db.write)
        .await?;
    let res = refresh_body(state).await;
    let end = match &res {
        Ok((checked, errors, without)) => {
            tracing::info!(checked, errors, without_tmdb = without, "servizi streaming aggiornati");
            sqlx::query("UPDATE streaming_status SET finished_at = ?, checked = ?, errors = ?, without_tmdb = ? WHERE id = 1")
                .bind(now_ms())
                .bind(checked)
                .bind(errors)
                .bind(without)
                .execute(&state.db.write)
                .await
        }
        Err(_) => sqlx::query("UPDATE streaming_status SET finished_at = ? WHERE id = 1").bind(now_ms()).execute(&state.db.write).await,
    };
    res?;
    end?;
    Ok(())
}

async fn refresh_body(state: &Shared) -> anyhow::Result<(i64, i64, i64)> {
    const HAS_TMDB: &str = "EXISTS (SELECT 1 FROM external_ids e WHERE e.item_id = i.id AND e.provider = 'tmdb')";
    let ids: Vec<i64> = sqlx::query_scalar(&format!("SELECT i.id FROM items i WHERE i.kind IN ('movie', 'series') AND {HAS_TMDB} ORDER BY i.id"))
        .fetch_all(&state.db.read)
        .await?;
    let without: i64 =
        sqlx::query_scalar(&format!("SELECT COUNT(*) FROM items i WHERE i.kind IN ('movie', 'series') AND NOT {HAS_TMDB}")).fetch_one(&state.db.read).await?;
    if state.settings.get().metadata.tmdb_api_key.trim().is_empty() {
        return Ok((0, ids.len() as i64, without));
    }
    if let Err(e) = sync_catalog(state).await {
        tracing::warn!(error = %e, "catalogo dei servizi streaming non aggiornato");
    }
    let (checked, errors) = check_titles(
        &ids,
        |id| refresh_title(state, id, 0),
        |checked, errors| async move {
            let r = sqlx::query("UPDATE streaming_status SET checked = ?, errors = ? WHERE id = 1").bind(checked).bind(errors).execute(&state.db.write).await;
            if let Err(e) = r {
                tracing::debug!(error = %e, "avanzamento streaming non salvato");
            }
        },
    )
    .await;
    Ok((checked, errors, without))
}

/// Il giorno impostato, per tutta l'ora impostata (non solo il minuto esatto: un minuto saltato non fa perdere la settimana).
pub fn refresh_due(weekday: u8, minute_of_day: i64, set_weekday: u8, set_hour: u8) -> bool {
    weekday == set_weekday && minute_of_day / 60 == set_hour as i64
}

/// Frammento SQL: i titoli (`alias` = elementi) del servizio con un'offerta che conta, una volta sola per
/// (TMDB, tipo): se l'utente vede un'altra copia migliore (non 4K, poi id più basso) questa si salta.
/// Solo interi e categorie già validate nelle impostazioni: nessun testo dell'utente.
pub fn service_filter(alias: &str, user: &AuthUser, categories: &[String], service_id: i64) -> String {
    let cats: Vec<String> = categories.iter().filter(|c| STREAMING_CATEGORIES.contains(&c.as_str())).map(|c| format!("'{c}'")).collect();
    let cats = if cats.is_empty() { "NULL".to_string() } else { cats.join(",") };
    format!(
        " AND {alias}.id IN (SELECT o.item_id FROM streaming_offers o
             JOIN streaming_service_providers sp ON sp.provider_id = o.provider_id
             WHERE sp.service_id = {service_id} AND o.category IN ({cats}))
          AND NOT EXISTS (SELECT 1 FROM streaming_titles t
             JOIN streaming_titles t2 ON t2.tmdb_id = t.tmdb_id AND t2.kind = t.kind AND t2.item_id <> t.item_id
             JOIN items i2 ON i2.id = t2.item_id
             WHERE t.item_id = {alias}.id AND i2.available = 1 {}
               AND (t2.uhd < t.uhd OR (t2.uhd = t.uhd AND t2.item_id < t.item_id)))",
        user.library_filter("i2.library_id")
    )
}

/// Servizi attivi con almeno un titolo visibile all'utente: (servizio, film, serie), nell'ordine impostato.
pub async fn visible_counts(pool: &sqlx::SqlitePool, user: &AuthUser, categories: &[String]) -> anyhow::Result<Vec<(i64, i64, i64)>> {
    let ids: Vec<i64> = sqlx::query_scalar("SELECT id FROM streaming_services WHERE enabled = 1 ORDER BY position, id").fetch_all(pool).await?;
    let mut out = Vec::new();
    for id in ids {
        let (movies, shows) = count_service(pool, user, categories, id).await?;
        if movies + shows > 0 {
            out.push((id, movies, shows));
        }
    }
    Ok(out)
}

/// Film e serie del servizio visibili all'utente.
async fn count_service(pool: &sqlx::SqlitePool, user: &AuthUser, categories: &[String], id: i64) -> anyhow::Result<(i64, i64)> {
    let sql = format!(
        "SELECT COALESCE(SUM(i.kind = 'movie'), 0), COALESCE(SUM(i.kind = 'series'), 0) FROM items i
         WHERE i.available = 1 AND i.kind IN ('movie', 'series') {} {}",
        user.library_filter("i.library_id"),
        service_filter("i", user, categories, id)
    );
    Ok(sqlx::query_as(&sql).fetch_one(pool).await?)
}

pub const CREDIT: &str = "Disponibilità in Italia: JustWatch tramite TMDB";

#[derive(sqlx::FromRow)]
struct ServiceRow {
    id: i64,
    name: String,
    position: i64,
    enabled: i64,
    color: String,
    color_dark: String,
    logo_path: Option<String>,
    custom_logo: i64,
}

const SERVICE_COLS: &str = "id, name, position, enabled, color, color_dark, logo_path, custom_logo";

fn logo_url(r: &ServiceRow) -> Option<String> {
    if r.custom_logo != 0 {
        Some(format!("/api/v1/streaming/services/{}/logo?v={}", r.id, r.position + r.id * 1000))
    } else {
        r.logo_path.as_ref().map(|p| format!("https://image.tmdb.org/t/p/w300{p}"))
    }
}

fn service_json(r: &ServiceRow) -> Value {
    json!({ "id": r.id, "name": r.name, "color": r.color, "color_dark": r.color_dark, "logo_url": logo_url(r) })
}

async fn service_row(state: &Shared, id: i64) -> ApiResult<ServiceRow> {
    sqlx::query_as::<_, ServiceRow>(&format!("SELECT {SERVICE_COLS} FROM streaming_services WHERE id = ?"))
        .bind(id)
        .fetch_optional(&state.db.read)
        .await?
        .ok_or_else(|| ApiError::NotFound("Servizio non trovato".into()))
}

async fn items_of(state: &Shared, user: &AuthUser, sid: i64, extra: &str, order: &str, limit: i64) -> ApiResult<Vec<Value>> {
    let cats = state.settings.get().streaming.categories.clone();
    let sql = format!(
        "{ITEM_SELECT} WHERE i.available = 1 AND i.kind IN ('movie', 'series') {} {} {extra} ORDER BY {order} LIMIT {limit}",
        user.library_filter("i.library_id"),
        service_filter("i", user, &cats, sid)
    );
    let rows: Vec<ItemRow> = sqlx::query_as(&sql).bind(user.user_id).fetch_all(&state.db.read).await?;
    Ok(rows.iter().map(|r| item_json(state, r)).collect())
}

/// Vetrina: i servizi con titoli visibili all'utente, con i conteggi e le ultime locandine.
async fn list(State(state): State<Shared>, user: AuthUser) -> ApiResult<Json<Value>> {
    let s = state.settings.get();
    let counts = visible_counts(&state.db.read, &user, &s.streaming.categories).await.map_err(|e| ApiError::BadRequest(format!("{e:#}")))?;
    let mut services = Vec::new();
    for (id, movies, shows) in counts {
        let r = service_row(&state, id).await?;
        let mut v = service_json(&r);
        v["movies"] = json!(movies);
        v["shows"] = json!(shows);
        v["posters"] = json!(items_of(&state, &user, id, "", "i.added_at DESC, i.id DESC", 5).await?);
        services.push(v);
    }
    Ok(Json(json!({ "credit": CREDIT, "show_home": s.streaming.show_home, "services": services })))
}

/// Un servizio: dati e titoli in evidenza (voto alto, con sfondo; prima quelli con il logo, i più recenti).
async fn detail(State(state): State<Shared>, user: AuthUser, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let r = service_row(&state, id).await?;
    if r.enabled == 0 {
        return Err(ApiError::NotFound("Servizio non trovato".into()));
    }
    let featured = items_of(
        &state,
        &user,
        id,
        "AND i.community_rating >= 7.5 AND EXISTS (SELECT 1 FROM images im WHERE im.item_id = i.id AND im.kind = 'backdrop')",
        "EXISTS (SELECT 1 FROM images im WHERE im.item_id = i.id AND im.kind = 'logo') DESC, i.added_at DESC",
        5,
    )
    .await?;
    Ok(Json(json!({ "service": service_json(&r), "featured": featured, "credit": CREDIT })))
}

fn logo_file(state: &Shared, id: i64) -> std::path::PathBuf {
    state.boot.data_dir.join("streaming").join(format!("{id}.img"))
}

/// Logo caricato a mano (pubblico come le altre immagini).
async fn logo(State(state): State<Shared>, Path(id): Path<i64>) -> ApiResult<Response> {
    let bytes = tokio::fs::read(logo_file(&state, id)).await.map_err(|_| ApiError::NotFound("Logo non trovato".into()))?;
    let ct = image::guess_format(&bytes).ok().map(|f| f.to_mime_type()).unwrap_or("image/png");
    Ok(([(header::CONTENT_TYPE, ct), (header::CACHE_CONTROL, "public, max-age=300")], bytes).into_response())
}

// ---- Amministrazione ----

/// Mette un provider TMDB in un servizio (lo toglie da quello in cui era: un provider sta in un solo servizio).
pub async fn assign_provider(pool: &sqlx::SqlitePool, provider_id: i64, service_id: i64) -> anyhow::Result<()> {
    sqlx::query("INSERT OR REPLACE INTO streaming_service_providers (provider_id, service_id) VALUES (?, ?)")
        .bind(provider_id)
        .bind(service_id)
        .execute(pool)
        .await?;
    Ok(())
}

/// Provider con offerte che contano e senza un servizio attivo: (provider, nome, logo TMDB, titoli).
pub async fn found_providers(pool: &sqlx::SqlitePool, categories: &[String]) -> anyhow::Result<Vec<(i64, String, Option<String>, i64)>> {
    let cats: Vec<String> = categories.iter().filter(|c| STREAMING_CATEGORIES.contains(&c.as_str())).map(|c| format!("'{c}'")).collect();
    let cats = if cats.is_empty() { "NULL".to_string() } else { cats.join(",") };
    let sql = format!(
        "SELECT o.provider_id, COALESCE(p.name, 'Provider ' || o.provider_id), p.logo_path, COUNT(DISTINCT o.item_id) AS n
         FROM streaming_offers o LEFT JOIN streaming_providers p ON p.provider_id = o.provider_id
         WHERE o.category IN ({cats}) AND o.provider_id NOT IN (
             SELECT sp.provider_id FROM streaming_service_providers sp JOIN streaming_services s ON s.id = sp.service_id WHERE s.enabled = 1)
         GROUP BY o.provider_id ORDER BY n DESC, o.provider_id"
    );
    Ok(sqlx::query_as(&sql).fetch_all(pool).await?)
}

/// "Attiva": un servizio nuovo, in fondo, con nome e logo del provider.
pub async fn create_from_provider(pool: &sqlx::SqlitePool, provider_id: i64) -> anyhow::Result<i64> {
    let (name, logo): (String, Option<String>) = sqlx::query_as("SELECT name, logo_path FROM streaming_providers WHERE provider_id = ?")
        .bind(provider_id)
        .fetch_optional(pool)
        .await?
        .unwrap_or((format!("Provider {provider_id}"), None));
    let id: i64 = sqlx::query_scalar(
        "INSERT INTO streaming_services (name, position, color, color_dark, logo_path)
         VALUES (?, (SELECT COALESCE(MAX(position), -1) + 1 FROM streaming_services), '#3a3a44', '#111114', ?) RETURNING id",
    )
    .bind(name)
    .bind(logo)
    .fetch_one(pool)
    .await?;
    assign_provider(pool, provider_id, id).await?;
    Ok(id)
}

fn tmdb_logo(p: Option<&str>) -> Option<String> {
    p.map(|p| format!("https://image.tmdb.org/t/p/w300{p}"))
}

async fn admin_get(State(state): State<Shared>, AdminUser(admin): AdminUser) -> ApiResult<Json<Value>> {
    let s = state.settings.get();
    let cats = &s.streaming.categories;
    let rows: Vec<ServiceRow> =
        sqlx::query_as(&format!("SELECT {SERVICE_COLS} FROM streaming_services ORDER BY position, id")).fetch_all(&state.db.read).await?;
    let providers: Vec<(i64, i64, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT sp.service_id, sp.provider_id, p.name, p.logo_path FROM streaming_service_providers sp
         LEFT JOIN streaming_providers p ON p.provider_id = sp.provider_id ORDER BY COALESCE(p.priority, 999), sp.provider_id",
    )
    .fetch_all(&state.db.read)
    .await?;
    let err = |e: anyhow::Error| ApiError::BadRequest(format!("{e:#}"));
    let mut services = Vec::new();
    for r in &rows {
        let (movies, shows) = count_service(&state.db.read, &admin, cats, r.id).await.map_err(err)?;
        let mut v = service_json(r);
        v["enabled"] = json!(r.enabled != 0);
        v["custom_logo"] = json!(r.custom_logo != 0);
        v["movies"] = json!(movies);
        v["shows"] = json!(shows);
        v["providers"] = providers
            .iter()
            .filter(|p| p.0 == r.id)
            .map(|p| json!({ "id": p.1, "name": p.2.clone().unwrap_or_else(|| format!("Provider {}", p.1)), "logo_url": tmdb_logo(p.3.as_deref()) }))
            .collect();
        services.push(v);
    }
    let found: Vec<Value> = found_providers(&state.db.read, cats)
        .await
        .map_err(err)?
        .into_iter()
        .map(|(id, name, logo, titles)| json!({ "provider_id": id, "name": name, "logo_url": tmdb_logo(logo.as_deref()), "titles": titles }))
        .collect();
    let (started_at, finished_at, checked, errors, without_tmdb): (Option<i64>, Option<i64>, i64, i64, i64) =
        sqlx::query_as("SELECT started_at, finished_at, checked, errors, without_tmdb FROM streaming_status WHERE id = 1").fetch_one(&state.db.read).await?;
    Ok(Json(json!({
        "services": services,
        "found": found,
        "status": { "started_at": started_at, "finished_at": finished_at, "checked": checked, "errors": errors, "without_tmdb": without_tmdb },
        "tmdb_key": !s.metadata.tmdb_api_key.trim().is_empty(),
        "credit": CREDIT,
    })))
}

#[derive(serde::Deserialize)]
struct ProviderReq {
    provider_id: i64,
}

async fn admin_create(State(state): State<Shared>, _a: AdminUser, Json(q): Json<ProviderReq>) -> ApiResult<Json<Value>> {
    let id = create_from_provider(&state.db.write, q.provider_id).await.map_err(|e| ApiError::BadRequest(format!("{e:#}")))?;
    Ok(Json(json!({ "id": id })))
}

#[derive(serde::Deserialize)]
struct ServicePatch {
    name: Option<String>,
    color: Option<String>,
    color_dark: Option<String>,
    enabled: Option<bool>,
}

fn valid_color(c: &str) -> bool {
    c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|x| x.is_ascii_hexdigit())
}

async fn admin_patch(State(state): State<Shared>, _a: AdminUser, Path(id): Path<i64>, Json(q): Json<ServicePatch>) -> ApiResult<Json<Value>> {
    service_row(&state, id).await?;
    if let Some(n) = &q.name {
        let n = n.trim();
        if n.is_empty() || n.chars().count() > 60 {
            return Err(ApiError::BadRequest("Nome: da 1 a 60 caratteri".into()));
        }
        sqlx::query("UPDATE streaming_services SET name = ? WHERE id = ?").bind(n).bind(id).execute(&state.db.write).await?;
    }
    for (col, v) in [("color", &q.color), ("color_dark", &q.color_dark)] {
        if let Some(c) = v {
            if !valid_color(c) {
                return Err(ApiError::BadRequest("Colore: formato #rrggbb".into()));
            }
            sqlx::query(&format!("UPDATE streaming_services SET {col} = ? WHERE id = ?")).bind(c).bind(id).execute(&state.db.write).await?;
        }
    }
    if let Some(e) = q.enabled {
        sqlx::query("UPDATE streaming_services SET enabled = ? WHERE id = ?").bind(e).bind(id).execute(&state.db.write).await?;
    }
    Ok(Json(json!({ "ok": true })))
}

#[derive(serde::Deserialize)]
struct OrderReq {
    ids: Vec<i64>,
}

async fn admin_order(State(state): State<Shared>, _a: AdminUser, Json(q): Json<OrderReq>) -> ApiResult<Json<Value>> {
    let mut tx = state.db.write.begin().await?;
    for (n, id) in q.ids.iter().enumerate() {
        sqlx::query("UPDATE streaming_services SET position = ? WHERE id = ?").bind(n as i64).bind(id).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(serde::Deserialize)]
struct AssignReq {
    service_id: i64,
}

async fn admin_assign(State(state): State<Shared>, _a: AdminUser, Path(pid): Path<i64>, Json(q): Json<AssignReq>) -> ApiResult<Json<Value>> {
    service_row(&state, q.service_id).await?;
    assign_provider(&state.db.write, pid, q.service_id).await.map_err(|e| ApiError::BadRequest(format!("{e:#}")))?;
    Ok(Json(json!({ "ok": true })))
}

async fn admin_split(State(state): State<Shared>, _a: AdminUser, Path(pid): Path<i64>) -> ApiResult<Json<Value>> {
    sqlx::query("DELETE FROM streaming_service_providers WHERE provider_id = ?").bind(pid).execute(&state.db.write).await?;
    Ok(Json(json!({ "ok": true })))
}

async fn admin_delete(State(state): State<Shared>, _a: AdminUser, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    sqlx::query("DELETE FROM streaming_services WHERE id = ?").bind(id).execute(&state.db.write).await?;
    let _ = tokio::fs::remove_file(logo_file(&state, id)).await;
    Ok(Json(json!({ "ok": true })))
}

async fn admin_logo_upload(State(state): State<Shared>, _a: AdminUser, Path(id): Path<i64>, body: axum::body::Bytes) -> ApiResult<Json<Value>> {
    service_row(&state, id).await?;
    let ok = matches!(image::guess_format(&body), Ok(image::ImageFormat::Png | image::ImageFormat::Jpeg | image::ImageFormat::WebP));
    if !ok || body.len() > 2 * 1024 * 1024 {
        return Err(ApiError::BadRequest("Logo: PNG, JPEG o WebP fino a 2 MB".into()));
    }
    let path = logo_file(&state, id);
    if let Some(dir) = path.parent() {
        tokio::fs::create_dir_all(dir).await.map_err(|e| ApiError::BadRequest(e.to_string()))?;
    }
    tokio::fs::write(&path, &body).await.map_err(|e| ApiError::BadRequest(e.to_string()))?;
    sqlx::query("UPDATE streaming_services SET custom_logo = 1 WHERE id = ?").bind(id).execute(&state.db.write).await?;
    Ok(Json(json!({ "ok": true })))
}

async fn admin_logo_reset(State(state): State<Shared>, _a: AdminUser, Path(id): Path<i64>) -> ApiResult<Json<Value>> {
    let _ = tokio::fs::remove_file(logo_file(&state, id)).await;
    sqlx::query(
        "UPDATE streaming_services SET custom_logo = 0, logo_path = (SELECT pr.logo_path FROM streaming_service_providers sp
           JOIN streaming_providers pr ON pr.provider_id = sp.provider_id
           WHERE sp.service_id = streaming_services.id AND pr.logo_path IS NOT NULL ORDER BY pr.priority, sp.provider_id LIMIT 1)
         WHERE id = ?",
    )
    .bind(id)
    .execute(&state.db.write)
    .await?;
    Ok(Json(json!({ "ok": true })))
}

async fn admin_refresh(State(state): State<Shared>, _a: AdminUser) -> ApiResult<Json<Value>> {
    jobs::enqueue(&state, JobKind::StreamingRefresh, priority::INTERACTIVE, None).await.map_err(|e| ApiError::BadRequest(format!("{e:#}")))?;
    Ok(Json(json!({ "ok": true })))
}

pub fn routes(api: Api) -> Api {
    api.get("/api/v1/streaming", "Libreria", Access::User, "Servizi streaming con titoli in libreria visibili all'utente", list)
        .get("/api/v1/streaming/{id}", "Libreria", Access::User, "Un servizio streaming e i suoi titoli in evidenza", detail)
        .get("/api/v1/streaming/services/{id}/logo", "Libreria", Access::Public, "Logo caricato di un servizio streaming", logo)
        .get("/api/v1/admin/streaming", "Streaming", Access::Admin, "Servizi, provider trovati e stato dell'aggiornamento", admin_get)
        .post("/api/v1/admin/streaming/services", "Streaming", Access::Admin, "Attiva un provider come nuovo servizio", admin_create)
        .patch("/api/v1/admin/streaming/services/{id}", "Streaming", Access::Admin, "Nome, colori, attivo", admin_patch)
        .delete("/api/v1/admin/streaming/services/{id}", "Streaming", Access::Admin, "Elimina un servizio", admin_delete)
        .post("/api/v1/admin/streaming/services/{id}/logo", "Streaming", Access::Admin, "Carica il logo (PNG, JPEG, WebP)", admin_logo_upload)
        .delete("/api/v1/admin/streaming/services/{id}/logo", "Streaming", Access::Admin, "Torna al logo di TMDB", admin_logo_reset)
        .put("/api/v1/admin/streaming/order", "Streaming", Access::Admin, "Ordine dei servizi", admin_order)
        .put("/api/v1/admin/streaming/providers/{provider_id}", "Streaming", Access::Admin, "Mette un provider in un servizio", admin_assign)
        .delete("/api/v1/admin/streaming/providers/{provider_id}", "Streaming", Access::Admin, "Toglie un provider dal suo servizio", admin_split)
        .post("/api/v1/admin/streaming/refresh", "Streaming", Access::Admin, "Accoda l'aggiornamento completo", admin_refresh)
}

/// Dalla manutenzione, ogni minuto: il giorno e l'ora impostati accoda l'aggiornamento completo (una volta: chi è
/// partito da meno di 20 ore non riparte).
pub async fn tick(state: &Shared, weekday: u8, minute_of_day: i64) {
    let s = state.settings.get();
    if !refresh_due(weekday, minute_of_day, s.streaming.refresh_weekday, s.streaming.refresh_hour) {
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

    fn user(libs: Option<Vec<i64>>) -> crate::auth::AuthUser {
        let mut perms = crate::auth::Permissions::admin();
        if let Some(l) = libs {
            perms.all_libraries = false;
            perms.library_ids = l;
        }
        crate::auth::AuthUser {
            user_id: 1,
            token_id: 1,
            username: "u".into(),
            is_admin: false,
            perms,
            device_id: String::new(),
            device_name: String::new(),
            client: String::new(),
            ip: None,
        }
    }

    /// Librerie Film (1) e Film 4K (2): A (TMDB 10) in entrambe (id 1 e 2, la 2 in 4K) su Netflix in abbonamento,
    /// B (id 3, TMDB 20) solo a noleggio su Netflix.
    async fn two_copies(db: &Db) {
        for q in [
            "INSERT INTO libraries (id, name, kind, created_at) VALUES (1, 'Film', 'movies', 0), (2, 'Film 4K', 'movies', 0)",
            "INSERT INTO library_paths (id, library_id, path) VALUES (1, 1, '/a'), (2, 2, '/b')",
            "INSERT INTO items (id, library_id, kind, title, sort_title, added_at, updated_at) VALUES
               (1, 1, 'movie', 'A', 'a', 0, 0), (2, 2, 'movie', 'A', 'a', 0, 0), (3, 1, 'movie', 'B', 'b', 0, 0)",
            "INSERT INTO media_files (id, item_id, library_path_id, relative_path, size, mtime, added_at) VALUES (2, 2, 2, 'a.mkv', 1, 0, 0)",
            "INSERT INTO media_streams (file_id, stream_index, kind, codec, width, height) VALUES (2, 0, 'video', 'hevc', 3840, 2160)",
            "INSERT INTO streaming_titles (item_id, tmdb_id, kind, uhd, checked_at) VALUES (1, 10, 'movie', 0, 0), (2, 10, 'movie', 1, 0), (3, 20, 'movie', 0, 0)",
            "INSERT INTO streaming_offers (item_id, provider_id, category) VALUES (1, 8, 'flatrate'), (2, 8, 'flatrate'), (3, 8, 'rent')",
        ] {
            sqlx::query(q).execute(&db.write).await.unwrap();
        }
    }

    async fn on_service(db: &Db, u: &crate::auth::AuthUser, cats: &[&str]) -> Vec<i64> {
        let cats: Vec<String> = cats.iter().map(|c| c.to_string()).collect();
        let sql = format!(
            "SELECT i.id FROM items i WHERE i.available = 1 {} {} ORDER BY i.id",
            u.library_filter("i.library_id"),
            super::service_filter("i", u, &cats, 1)
        );
        sqlx::query_scalar(&sql).fetch_all(&db.read).await.unwrap()
    }

    #[tokio::test]
    async fn dedupe_prefers_hd() {
        let (_d, db) = test_db().await;
        two_copies(&db).await;
        assert_eq!(on_service(&db, &user(None), &["flatrate", "free", "ads"]).await, [1]);
    }

    #[tokio::test]
    async fn dedupe_respects_visibility() {
        let (_d, db) = test_db().await;
        two_copies(&db).await;
        assert_eq!(on_service(&db, &user(Some(vec![2])), &["flatrate"]).await, [2]);
    }

    #[tokio::test]
    async fn rent_does_not_count() {
        let (_d, db) = test_db().await;
        two_copies(&db).await;
        assert_eq!(on_service(&db, &user(None), &["flatrate"]).await, [1]);
        assert_eq!(on_service(&db, &user(None), &["flatrate", "rent"]).await, [1, 3]);
    }

    #[tokio::test]
    async fn services_hide_empty() {
        let (_d, db) = test_db().await;
        two_copies(&db).await;
        let cats = vec!["flatrate".to_string()];
        assert_eq!(super::visible_counts(&db.read, &user(None), &cats).await.unwrap(), [(1, 1, 0)]);
        assert!(super::visible_counts(&db.read, &user(Some(vec![])), &cats).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn merge_moves_provider() {
        let (_d, db) = test_db().await;
        super::assign_provider(&db.write, 10, 1).await.unwrap();
        let owner: i64 = sqlx::query_scalar("SELECT service_id FROM streaming_service_providers WHERE provider_id = 10").fetch_one(&db.read).await.unwrap();
        assert_eq!(owner, 1);
        let prime: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM streaming_service_providers WHERE service_id = 2").fetch_one(&db.read).await.unwrap();
        assert_eq!(prime, 30);
    }

    #[tokio::test]
    async fn found_lists_unassigned() {
        let (_d, db) = test_db().await;
        one_movie(&db).await;
        for q in [
            "INSERT INTO streaming_providers (provider_id, name, logo_path) VALUES (35, 'Rakuten TV', '/r.png')",
            "INSERT INTO streaming_offers (item_id, provider_id, category) VALUES (1, 35, 'flatrate'), (1, 8, 'flatrate'), (1, 99, 'rent')",
        ] {
            sqlx::query(q).execute(&db.write).await.unwrap();
        }
        let cats = vec!["flatrate".to_string()];
        let found = super::found_providers(&db.read, &cats).await.unwrap();
        assert_eq!(found.iter().map(|f| (f.0, f.1.as_str(), f.3)).collect::<Vec<_>>(), [(35, "Rakuten TV", 1)]);
        let sid = super::create_from_provider(&db.write, 35).await.unwrap();
        let name: String = sqlx::query_scalar("SELECT name FROM streaming_services WHERE id = ?").bind(sid).fetch_one(&db.read).await.unwrap();
        assert_eq!(name, "Rakuten TV");
        assert!(super::found_providers(&db.read, &cats).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn link_by_name_takes_variants() {
        let (_d, db) = test_db().await;
        sqlx::query(
            "INSERT INTO streaming_providers (provider_id, name) VALUES (300, 'Pluto TV'), (2285, 'JustWatch TV Free'), (2785, 'JustWatch TV Plus'), (9, 'JustWatchTVX')",
        )
        .execute(&db.write)
        .await
        .unwrap();
        super::link_by_name(&db.write).await.unwrap();
        let of = |sid: i64| {
            let db = db.read.clone();
            async move {
                sqlx::query_scalar::<_, i64>("SELECT provider_id FROM streaming_service_providers WHERE service_id = ? ORDER BY provider_id")
                    .bind(sid)
                    .fetch_all(&db)
                    .await
                    .unwrap()
            }
        };
        assert_eq!(of(16).await, [300]);
        assert_eq!(of(17).await, [2285, 2785]);
        let pending: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM streaming_services WHERE link_by_name IS NOT NULL").fetch_one(&db.read).await.unwrap();
        assert_eq!(pending, 0);
    }

    #[test]
    fn weekly_refresh_due_all_hour() {
        assert!(super::refresh_due(1, 6 * 60, 1, 6));
        assert!(super::refresh_due(1, 6 * 60 + 7, 1, 6));
        assert!(!super::refresh_due(1, 7 * 60, 1, 6));
        assert!(!super::refresh_due(2, 6 * 60, 1, 6));
    }

    #[tokio::test]
    async fn refresh_stops_after_repeated_errors() {
        let ids: Vec<i64> = (0..1000).collect();
        let calls = std::sync::atomic::AtomicUsize::new(0);
        let (checked, errors) = super::check_titles(
            &ids,
            |_| {
                calls.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                async { Err(anyhow::anyhow!("TMDB irraggiungibile")) }
            },
            |_, _| async {},
        )
        .await;
        assert_eq!((checked, errors), (0, 1000));
        assert_eq!(calls.load(std::sync::atomic::Ordering::Relaxed), super::MAX_ERRORS_IN_A_ROW);
        // Errori sparsi: si va fino in fondo.
        let (checked, errors) = super::check_titles(
            &ids,
            |id| async move {
                if id % 10 == 0 {
                    Err(anyhow::anyhow!("x"))
                } else {
                    Ok(true)
                }
            },
            |_, _| async {},
        )
        .await;
        assert_eq!((checked, errors), (900, 100));
    }
}
