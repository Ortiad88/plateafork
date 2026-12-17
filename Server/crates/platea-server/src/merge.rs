//! Fork: unione delle serie divise in più cartelle, come fa Plex.
//!
//! Lo scanner crea una serie per ogni nome di cartella, separatamente per libreria: la stessa serie in
//! `Lupo Alberto (1997)` e `Alberto the Wolf (1997)`, o in Anime e Cartoon, diventa due schede. Dopo l'abbinamento
//! le due schede hanno lo stesso titolo TMDB: qui si uniscono nel database (i file restano dove sono) e la cartella
//! "agganciata" si ricorda in `series_aliases`, così le scansioni successive mettono i suoi episodi nella serie giusta.
//! La scheda Amministrazione › Serie unite elenca le unioni (per sistemare a mano le cartelle) e i gruppi non uniti
//! perché probabilmente sono serie diverse (anni diversi nei nomi delle cartelle).
//! Tabelle in `migrations/0100_series_merge.sql`.

use crate::api::{Access, Api};
use crate::auth::AdminUser;
use crate::error::{ApiError, ApiResult};
use crate::jobs::{self, priority, JobKind};
use crate::state::Shared;
use crate::util::now_ms;
use axum::extract::{Path, State};
use axum::Json;
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

/// Chiave in `server_state`: unione attiva ("1") o no. Spenta finché l'amministratore non sceglie i ruoli delle librerie.
const ENABLED_KEY: &str = "series_merge_enabled";
const ROLES: [&str; 5] = ["", "live", "anime", "cartoon", "separate"];
const ASIAN_COUNTRIES: [&str; 6] = ["JP", "CN", "KR", "TW", "HK", "MO"];
const ASIAN_LANGUAGES: [&str; 4] = ["ja", "zh", "ko", "cn"];

/// Paese d'origine, lingua originale e animazione (genere TMDB 16) dai dettagli di una serie.
pub fn origin_of(d: &Value) -> (Option<String>, Option<String>, i64) {
    let country = d["origin_country"].as_array().and_then(|a| a.first()).and_then(|c| c.as_str()).map(String::from);
    let language = d["original_language"].as_str().filter(|l| !l.is_empty()).map(String::from);
    let animation = d["genres"].as_array().is_some_and(|g| g.iter().any(|x| x["id"].as_i64() == Some(16)));
    (country, language, animation as i64)
}

/// Tipo di libreria adatto alla serie: anime (animazione asiatica), cartoon (animazione occidentale) o live.
fn category(country: Option<&str>, language: Option<&str>, animation: Option<i64>) -> Option<&'static str> {
    match animation? {
        0 => Some("live"),
        _ => {
            let asian = country.is_some_and(|c| ASIAN_COUNTRIES.contains(&c)) || language.is_some_and(|l| ASIAN_LANGUAGES.contains(&l));
            Some(if asian { "anime" } else { "cartoon" })
        }
    }
}

/// Anno tra parentesi nel nome della cartella: `castle (2009) {tvdb-83462}` → 2009.
fn folder_year(key: &str) -> Option<u16> {
    let b = key.as_bytes();
    (0..b.len().saturating_sub(5)).find_map(|i| {
        (b[i] == b'(' && b[i + 5] == b')' && b[i + 1..i + 5].iter().all(u8::is_ascii_digit))
            .then(|| key[i + 1..i + 5].parse().ok())
            .flatten()
            .filter(|y| (1900..=2100).contains(y))
    })
}

/// Identificativo TVDB nel nome della cartella: `{tvdb-83462}` → 83462.
fn folder_tvdb(key: &str) -> Option<&str> {
    let start = key.find("{tvdb-")? + 6;
    let end = key[start..].find('}')? + start;
    Some(&key[start..end]).filter(|v| !v.is_empty() && v.bytes().all(|c| c.is_ascii_digit()))
}

pub async fn enabled(state: &Shared) -> bool {
    state.db.state_get(ENABLED_KEY).await.ok().flatten().as_deref() == Some("1")
}

#[derive(sqlx::FromRow, Clone, Debug)]
struct Cand {
    id: i64,
    library_id: i64,
    match_key: Option<String>,
    tmdb: String,
    role: String,
    origin_country: Option<String>,
    original_language: Option<String>,
    animation: Option<i64>,
    episodes: i64,
}

impl Cand {
    fn key(&self) -> &str {
        self.match_key.as_deref().unwrap_or("")
    }
}

#[derive(Default, Debug, serde::Serialize)]
pub struct SweepStats {
    pub merged: usize,
    pub issues: usize,
    pub waiting: usize,
}

/// Dalla scansione e dalla manutenzione: errori solo nel log.
pub async fn sweep_logged(state: &Shared) {
    match sweep(state).await {
        Ok(s) if s.merged > 0 => tracing::info!(merged = s.merged, issues = s.issues, "serie divise unite"),
        Ok(_) => {}
        Err(e) => tracing::warn!(error = %format!("{e:#}"), "unione delle serie non riuscita"),
    }
}

/// Esito della decisione per un gruppo di serie con lo stesso titolo TMDB (stesso gruppo di librerie).
#[derive(Debug, PartialEq)]
enum Plan {
    /// Unire tutto in `primary`.
    Merge { primary: i64, others: Vec<i64> },
    /// Anni (o identificativi TVDB) diversi nei nomi delle cartelle: forse serie diverse.
    Issue(String),
    /// Librerie diverse ma TMDB non ha ancora detto che tipo di serie è: si aspetta l'aggiornamento dei metadati.
    Wait(Vec<i64>),
}

fn plan(group: &[Cand], forced: bool) -> Plan {
    if !forced {
        let years: BTreeSet<u16> = group.iter().filter_map(|c| folder_year(c.key())).collect();
        if years.len() > 1 {
            let list = years.iter().map(|y| y.to_string()).collect::<Vec<_>>().join(", ");
            return Plan::Issue(format!("Anni diversi nei nomi delle cartelle: {list}"));
        }
        let tvdb: BTreeSet<&str> = group.iter().filter_map(|c| folder_tvdb(c.key())).collect();
        if tvdb.len() > 1 {
            let list = tvdb.iter().copied().collect::<Vec<_>>().join(", ");
            return Plan::Issue(format!("Identificativi TVDB diversi nei nomi delle cartelle: {list}"));
        }
    }
    let libs: BTreeSet<i64> = group.iter().map(|c| c.library_id).collect();
    let target_lib = if libs.len() == 1 {
        group[0].library_id
    } else {
        // Il tipo della serie da TMDB (prima scheda che ce l'ha); senza, si aspetta.
        let Some(cat) = group.iter().find_map(|c| category(c.origin_country.as_deref(), c.original_language.as_deref(), c.animation)) else {
            return Plan::Wait(group.iter().map(|c| c.id).collect());
        };
        let mut eps: BTreeMap<i64, i64> = BTreeMap::new();
        for c in group {
            *eps.entry(c.library_id).or_default() += c.episodes;
        }
        group
            .iter()
            .find(|c| c.role == cat)
            .map(|c| c.library_id)
            .unwrap_or_else(|| eps.iter().max_by_key(|(lib, n)| (**n, -**lib)).map(|(l, _)| *l).unwrap_or(group[0].library_id))
    };
    // Nella libreria scelta: la cartella nel formato Sonarr (`{tvdb-…}`), poi quella con più episodi.
    let primary = group
        .iter()
        .filter(|c| c.library_id == target_lib)
        .max_by_key(|c| (c.key().contains("{tvdb-"), c.episodes, -c.id))
        .map(|c| c.id)
        .unwrap_or(group[0].id);
    Plan::Merge { primary, others: group.iter().map(|c| c.id).filter(|id| *id != primary).collect() }
}

/// Cerca i titoli TMDB con più schede e li unisce (o li segnala). Ricalcola tutte le segnalazioni.
pub async fn sweep(state: &Shared) -> anyhow::Result<SweepStats> {
    let mut stats = SweepStats::default();
    if !enabled(state).await {
        return Ok(stats);
    }
    let cands: Vec<Cand> = sqlx::query_as(
        "SELECT i.id, i.library_id, i.match_key, e.value AS tmdb, l.merge_role AS role, i.origin_country, i.original_language, i.animation,
                (SELECT COUNT(*) FROM items x WHERE x.series_id = i.id AND x.kind = 'episode') AS episodes
         FROM items i
         JOIN external_ids e ON e.item_id = i.id AND e.provider = 'tmdb'
         JOIN libraries l ON l.id = i.library_id
         WHERE i.kind = 'series' AND i.match_state IN ('matched', 'manual') AND l.kind = 'shows'
           AND e.value IN (SELECT e2.value FROM external_ids e2 JOIN items i2 ON i2.id = e2.item_id
                           WHERE e2.provider = 'tmdb' AND i2.kind = 'series' GROUP BY e2.value HAVING COUNT(*) > 1)
         ORDER BY i.id",
    )
    .fetch_all(&state.db.read)
    .await?;
    let rules: Vec<(String, i64, String, String)> =
        sqlx::query_as("SELECT tmdb, library_id, match_key, rule FROM series_merge_rules").fetch_all(&state.db.read).await?;
    let separate: HashSet<(String, i64, String)> = rules.iter().filter(|r| r.3 == "separate").map(|r| (r.0.clone(), r.1, r.2.clone())).collect();
    let forced: HashSet<(String, i64, String)> = rules.iter().filter(|r| r.3 == "force").map(|r| (r.0.clone(), r.1, r.2.clone())).collect();

    // Gruppi: stesso titolo TMDB e stesso gruppo di librerie (una libreria "separata" fa gruppo da sola).
    let mut groups: BTreeMap<(String, String), Vec<Cand>> = BTreeMap::new();
    for c in cands {
        if separate.contains(&(c.tmdb.clone(), c.library_id, c.key().to_string())) {
            continue;
        }
        let g = if c.role == "separate" { format!("lib:{}", c.library_id) } else { "shared".to_string() };
        groups.entry((c.tmdb.clone(), g)).or_default().push(c);
    }

    let now = now_ms();
    let mut issues: BTreeMap<String, (String, Vec<i64>)> = BTreeMap::new();
    let mut refresh: Vec<i64> = Vec::new();
    for ((tmdb, _), group) in groups {
        if group.len() < 2 {
            continue;
        }
        let all_forced = group.iter().all(|c| forced.contains(&(tmdb.clone(), c.library_id, c.key().to_string())));
        match plan(&group, all_forced) {
            Plan::Merge { primary, others } => {
                for o in others {
                    merge_into(state, primary, o).await?;
                    stats.merged += 1;
                }
            }
            Plan::Issue(reason) => {
                let e = issues.entry(tmdb).or_insert_with(|| (reason, Vec::new()));
                e.1.extend(group.iter().map(|c| c.id));
            }
            Plan::Wait(ids) => {
                stats.waiting += 1;
                refresh.extend(ids);
            }
        }
    }

    let mut tx = state.db.write.begin().await?;
    sqlx::query("DELETE FROM series_merge_issues").execute(&mut *tx).await?;
    for (tmdb, (reason, ids)) in &issues {
        sqlx::query("INSERT INTO series_merge_issues (tmdb, reason, series, updated_at) VALUES (?, ?, ?, ?)")
            .bind(tmdb)
            .bind(reason)
            .bind(serde_json::to_string(ids)?)
            .bind(now)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    stats.issues = issues.len();

    // Tipo della serie mancante (abbinata prima del fork): si rileggono i metadati, al prossimo giro si unisce.
    if !refresh.is_empty() {
        let batch = refresh.into_iter().map(|id| (JobKind::RefreshMetadata { item_id: id }, priority::MAINTENANCE, None)).collect();
        jobs::enqueue_batch(state, batch).await?;
    }
    Ok(stats)
}

/// Copia visti, avanzamento e preferiti di `from` su `to` (senza sovrascrivere quelli che `to` ha già).
async fn copy_user_data(tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>, from: i64, to: i64) -> anyhow::Result<()> {
    sqlx::query(
        "INSERT OR IGNORE INTO user_item_data (user_id, item_id, position_ms, played, play_count, last_played_at, favorite, audio_index, subtitle_index)
         SELECT user_id, ?, position_ms, played, play_count, last_played_at, favorite, audio_index, subtitle_index FROM user_item_data WHERE item_id = ?",
    )
    .bind(to)
    .bind(from)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

/// Unisce la serie `secondary` in `primary`: stagioni ed episodi passano sotto `primary`, un episodio presente in
/// entrambe diventa un episodio con più versioni. La cartella di `secondary` resta agganciata a `primary`.
pub async fn merge_into(state: &Shared, primary: i64, secondary: i64) -> anyhow::Result<()> {
    let p: Option<(i64,)> =
        sqlx::query_as("SELECT library_id FROM items WHERE id = ? AND kind = 'series'").bind(primary).fetch_optional(&state.db.read).await?;
    let s: Option<(i64, Option<String>)> =
        sqlx::query_as("SELECT library_id, match_key FROM items WHERE id = ? AND kind = 'series'").bind(secondary).fetch_optional(&state.db.read).await?;
    let (Some((plib,)), Some((slib, skey))) = (p, s) else { return Ok(()) };
    let now = now_ms();
    let mut tx = state.db.write.begin().await?;
    // Le cartelle già agganciate alla serie che sparisce passano alla nuova.
    sqlx::query("UPDATE series_aliases SET series_id = ? WHERE series_id = ?").bind(primary).bind(secondary).execute(&mut *tx).await?;
    if let Some(key) = &skey {
        sqlx::query("INSERT OR REPLACE INTO series_aliases (library_id, match_key, series_id, merged_at) VALUES (?, ?, ?, ?)")
            .bind(slib)
            .bind(key)
            .bind(primary)
            .bind(now)
            .execute(&mut *tx)
            .await?;
    }
    let seasons: Vec<(i64, Option<i64>)> =
        sqlx::query_as("SELECT id, index_number FROM items WHERE parent_id = ? AND kind = 'season'").bind(secondary).fetch_all(&mut *tx).await?;
    for (sid, n) in seasons {
        let target: Option<i64> = sqlx::query_scalar("SELECT id FROM items WHERE parent_id = ? AND kind = 'season' AND index_number IS ?")
            .bind(primary)
            .bind(n)
            .fetch_optional(&mut *tx)
            .await?;
        let Some(target) = target else {
            // Stagione che la serie principale non ha: passa intera.
            sqlx::query("UPDATE items SET parent_id = ?, series_id = ?, library_id = ? WHERE id = ?")
                .bind(primary)
                .bind(primary)
                .bind(plib)
                .bind(sid)
                .execute(&mut *tx)
                .await?;
            sqlx::query("UPDATE items SET series_id = ?, library_id = ? WHERE parent_id = ?").bind(primary).bind(plib).bind(sid).execute(&mut *tx).await?;
            continue;
        };
        let episodes: Vec<(i64, Option<i64>)> =
            sqlx::query_as("SELECT id, index_number FROM items WHERE parent_id = ? AND kind = 'episode'").bind(sid).fetch_all(&mut *tx).await?;
        for (eid, en) in episodes {
            let twin: Option<i64> = sqlx::query_scalar("SELECT id FROM items WHERE parent_id = ? AND kind = 'episode' AND index_number IS ?")
                .bind(target)
                .bind(en)
                .fetch_optional(&mut *tx)
                .await?;
            match twin {
                None => {
                    sqlx::query("UPDATE items SET parent_id = ?, series_id = ?, library_id = ? WHERE id = ?")
                        .bind(target)
                        .bind(primary)
                        .bind(plib)
                        .bind(eid)
                        .execute(&mut *tx)
                        .await?;
                }
                Some(twin) => {
                    // Stesso episodio in due cartelle: i file diventano versioni dell'episodio della serie principale.
                    sqlx::query("UPDATE media_files SET item_id = ? WHERE item_id = ?").bind(twin).bind(eid).execute(&mut *tx).await?;
                    sqlx::query("UPDATE media_files SET extra_of = ? WHERE extra_of = ?").bind(twin).bind(eid).execute(&mut *tx).await?;
                    copy_user_data(&mut tx, eid, twin).await?;
                    sqlx::query("DELETE FROM items WHERE id = ?").bind(eid).execute(&mut *tx).await?;
                }
            }
        }
        copy_user_data(&mut tx, sid, target).await?;
        sqlx::query("DELETE FROM items WHERE id = ? AND NOT EXISTS (SELECT 1 FROM items c WHERE c.parent_id = ?)")
            .bind(sid)
            .bind(sid)
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query("UPDATE media_files SET extra_of = ? WHERE extra_of = ?").bind(primary).bind(secondary).execute(&mut *tx).await?;
    copy_user_data(&mut tx, secondary, primary).await?;
    sqlx::query("DELETE FROM items WHERE id = ?").bind(secondary).execute(&mut *tx).await?;
    tx.commit().await?;
    crate::scanner::update_availability(state, &HashSet::from([primary])).await?;
    tracing::info!(primary, secondary, "serie unite");
    Ok(())
}

/// Stacca la cartella `match_key` (libreria `library_id`) dalla serie `series_id`: i suoi episodi tornano in una
/// serie a sé, e quel titolo TMDB non si unisce più con quella cartella.
async fn separate(state: &Shared, series_id: i64, library_id: i64, match_key: &str) -> anyhow::Result<i64> {
    let tmdb: Option<String> =
        sqlx::query_scalar("SELECT value FROM external_ids WHERE item_id = ? AND provider = 'tmdb'").bind(series_id).fetch_optional(&state.db.read).await?;
    // File della cartella: quelli delle radici della libreria il cui nome porta a quella chiave.
    let files: Vec<(i64, i64, String, Option<i64>, Option<i64>)> = sqlx::query_as(
        "SELECT f.id, f.item_id, f.relative_path, ep.parent_index_number, ep.index_number
         FROM media_files f JOIN items ep ON ep.id = f.item_id JOIN library_paths p ON p.id = f.library_path_id
         WHERE ep.series_id = ? AND ep.kind = 'episode' AND p.library_id = ?",
    )
    .bind(series_id)
    .bind(library_id)
    .fetch_all(&state.db.read)
    .await?;
    let files: Vec<_> = files.into_iter().filter(|f| platea_naming::parse_episode(&f.2).is_some_and(|e| e.series_key == match_key)).collect();
    let title = files
        .first()
        .and_then(|f| platea_naming::parse_episode(&f.2))
        .map(|e| (e.series_title, e.series_year))
        .unwrap_or_else(|| (match_key.to_string(), None));
    let now = now_ms();
    let mut tx = state.db.write.begin().await?;
    if let Some(t) = &tmdb {
        sqlx::query("INSERT OR REPLACE INTO series_merge_rules (tmdb, library_id, match_key, rule) VALUES (?, ?, ?, 'separate')")
            .bind(t)
            .bind(library_id)
            .bind(match_key)
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query("DELETE FROM series_aliases WHERE library_id = ? AND match_key = ?").bind(library_id).bind(match_key).execute(&mut *tx).await?;
    let new_series =
        sqlx::query("INSERT INTO items (library_id, kind, title, sort_title, year, match_key, added_at, updated_at) VALUES (?, 'series', ?, ?, ?, ?, ?, ?)")
            .bind(library_id)
            .bind(&title.0)
            .bind(platea_naming::sort_title(&title.0))
            .bind(title.1)
            .bind(match_key)
            .bind(now)
            .bind(now)
            .execute(&mut *tx)
            .await?
            .last_insert_rowid();
    let mut seasons: HashMap<i64, i64> = HashMap::new();
    let mut episodes: HashMap<(i64, i64), i64> = HashMap::new();
    let mut old_eps: HashSet<i64> = HashSet::new();
    for (fid, old_ep, _, season, ep) in &files {
        let (sn, en) = (season.unwrap_or(1), ep.unwrap_or(0));
        let sid = match seasons.get(&sn) {
            Some(s) => *s,
            None => {
                let t = if sn == 0 { "Speciali".to_string() } else { format!("Stagione {sn}") };
                let s = sqlx::query(
                    "INSERT INTO items (library_id, kind, parent_id, series_id, title, sort_title, index_number, added_at, updated_at)
                     VALUES (?, 'season', ?, ?, ?, ?, ?, ?, ?)",
                )
                .bind(library_id)
                .bind(new_series)
                .bind(new_series)
                .bind(&t)
                .bind(&t)
                .bind(sn)
                .bind(now)
                .bind(now)
                .execute(&mut *tx)
                .await?
                .last_insert_rowid();
                seasons.insert(sn, s);
                s
            }
        };
        let eid = match episodes.get(&(sn, en)) {
            Some(e) => *e,
            None => {
                let t = format!("Episodio {en}");
                let e = sqlx::query(
                    "INSERT INTO items (library_id, kind, parent_id, series_id, title, sort_title, index_number, parent_index_number, added_at, updated_at)
                     VALUES (?, 'episode', ?, ?, ?, ?, ?, ?, ?, ?)",
                )
                .bind(library_id)
                .bind(sid)
                .bind(new_series)
                .bind(&t)
                .bind(&t)
                .bind(en)
                .bind(sn)
                .bind(now)
                .bind(now)
                .execute(&mut *tx)
                .await?
                .last_insert_rowid();
                copy_user_data(&mut tx, *old_ep, e).await?;
                episodes.insert((sn, en), e);
                e
            }
        };
        sqlx::query("UPDATE media_files SET item_id = ? WHERE id = ?").bind(eid).bind(fid).execute(&mut *tx).await?;
        old_eps.insert(*old_ep);
    }
    // Episodi della serie principale rimasti senza file, poi stagioni vuote.
    for ep in &old_eps {
        sqlx::query("DELETE FROM items WHERE id = ? AND NOT EXISTS (SELECT 1 FROM media_files f WHERE f.item_id = ?)")
            .bind(ep)
            .bind(ep)
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query("DELETE FROM items WHERE kind = 'season' AND parent_id = ? AND NOT EXISTS (SELECT 1 FROM items c WHERE c.parent_id = items.id)")
        .bind(series_id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    crate::scanner::update_availability(state, &HashSet::from([series_id, new_series])).await?;
    jobs::enqueue(state, JobKind::MatchItem { item_id: new_series }, priority::INTERACTIVE, Some(library_id)).await?;
    jobs::enqueue(state, JobKind::RefreshMetadata { item_id: series_id }, priority::METADATA, None).await?;
    Ok(new_series)
}

// ——— API di amministrazione ———

pub fn routes(api: Api) -> Api {
    api.get("/api/v1/admin/series-merge", "Serie unite", Access::Admin, "Serie unite, cartelle coinvolte e gruppi da verificare", admin_get)
        .post("/api/v1/admin/series-merge/run", "Serie unite", Access::Admin, "Cerca e unisce subito le serie divise", admin_run)
        .put("/api/v1/admin/series-merge/enabled", "Serie unite", Access::Admin, "Attiva o spegne l'unione", admin_enabled)
        .put("/api/v1/admin/series-merge/libraries/{id}", "Serie unite", Access::Admin, "Ruolo di una libreria nelle unioni", admin_role)
        .post("/api/v1/admin/series-merge/separate", "Serie unite", Access::Admin, "Stacca una cartella da una serie unita", admin_separate)
        .post("/api/v1/admin/series-merge/force", "Serie unite", Access::Admin, "Unisce comunque un gruppo da verificare", admin_force)
}

fn bad(e: anyhow::Error) -> ApiError {
    ApiError::BadRequest(format!("{e:#}"))
}

#[derive(sqlx::FromRow)]
struct FileRow {
    series_id: i64,
    season: Option<i64>,
    episode: Option<i64>,
    relative_path: String,
    size: i64,
    library_id: i64,
    root: String,
}

/// Nome della cartella della serie nel percorso del file (quella che dà la chiave), altrimenti la prima.
fn series_folder(rel: &str) -> String {
    let key = platea_naming::parse_episode(rel).map(|e| e.series_key);
    let parts: Vec<&str> = rel.split('/').collect();
    key.and_then(|k| parts.iter().find(|p| p.to_lowercase() == k).map(|p| p.to_string())).unwrap_or_else(|| {
        if parts.len() > 1 {
            parts[0].to_string()
        } else {
            String::new()
        }
    })
}

async fn admin_get(State(state): State<Shared>, _a: AdminUser) -> ApiResult<Json<Value>> {
    let libs: Vec<(i64, String, String)> =
        sqlx::query_as("SELECT id, name, merge_role FROM libraries WHERE kind = 'shows' ORDER BY name").fetch_all(&state.db.read).await?;
    let lib_name: HashMap<i64, String> = libs.iter().map(|l| (l.0, l.1.clone())).collect();
    let role_lib: HashMap<String, i64> = libs.iter().filter(|l| !l.2.is_empty() && l.2 != "separate").map(|l| (l.2.clone(), l.0)).collect();

    // Serie con cartelle agganciate.
    let series: Vec<(i64, String, Option<i64>, i64, Option<String>, Option<String>, Option<String>, Option<i64>, Option<String>)> = sqlx::query_as(
        "SELECT i.id, i.title, i.year, i.library_id, i.match_key, i.origin_country, i.original_language, i.animation,
                (SELECT value FROM external_ids e WHERE e.item_id = i.id AND e.provider = 'tmdb')
         FROM items i WHERE i.id IN (SELECT series_id FROM series_aliases) ORDER BY i.sort_title",
    )
    .fetch_all(&state.db.read)
    .await?;
    let aliases: Vec<(i64, String, i64, i64)> =
        sqlx::query_as("SELECT library_id, match_key, series_id, merged_at FROM series_aliases").fetch_all(&state.db.read).await?;
    let files: Vec<FileRow> = sqlx::query_as(
        "SELECT ep.series_id, ep.parent_index_number AS season, ep.index_number AS episode, f.relative_path, f.size, p.library_id, p.path AS root
         FROM media_files f JOIN items ep ON ep.id = f.item_id JOIN library_paths p ON p.id = f.library_path_id
         WHERE ep.kind = 'episode' AND f.extra_of IS NULL AND ep.series_id IN (SELECT series_id FROM series_aliases)",
    )
    .fetch_all(&state.db.read)
    .await?;
    let mut by_series: HashMap<i64, Vec<&FileRow>> = HashMap::new();
    for f in &files {
        by_series.entry(f.series_id).or_default().push(f);
    }
    let mut merged = Vec::new();
    for (id, title, year, lib, key, country, language, animation, tmdb) in &series {
        // Cartelle: (libreria, radice, nome) → episodi, peso.
        let mut folders: BTreeMap<(i64, String, String), (BTreeSet<(i64, i64)>, i64)> = BTreeMap::new();
        let mut ep_folders: BTreeMap<(i64, i64), BTreeSet<(i64, String, String)>> = BTreeMap::new();
        for f in by_series.get(id).map(Vec::as_slice).unwrap_or(&[]) {
            let folder = series_folder(&f.relative_path);
            let k = (f.library_id, f.root.clone(), folder);
            let ep = (f.season.unwrap_or(1), f.episode.unwrap_or(0));
            let e = folders.entry(k.clone()).or_default();
            e.0.insert(ep);
            e.1 += f.size;
            ep_folders.entry(ep).or_default().insert(k);
        }
        let main_key = key.clone().unwrap_or_default();
        let merged_at = aliases.iter().filter(|a| a.2 == *id).map(|a| a.3).max();
        let folder_json: Vec<Value> = folders
            .iter()
            .map(|((l, root, name), (eps, size))| {
                let lower = name.to_lowercase();
                let alias = aliases.iter().any(|a| a.2 == *id && a.0 == *l && a.1 == lower);
                json!({
                    "library_id": state.ids.encode(*l),
                    "library": lib_name.get(l).cloned().unwrap_or_default(),
                    "root": root,
                    "folder": name,
                    "key": lower,
                    "main": *l == *lib && lower == main_key,
                    "attached": alias,
                    "episodes": eps.len(),
                    "size": size,
                })
            })
            .collect();
        let duplicates: Vec<String> = ep_folders.iter().filter(|(_, f)| f.len() > 1).map(|((s, e), _)| format!("S{s:02}E{e:02}")).collect();
        let libs_in: BTreeSet<i64> = folders.keys().map(|k| k.0).collect();
        let cat = category(country.as_deref(), language.as_deref(), *animation);
        let suggested = cat.and_then(|c| role_lib.get(c)).filter(|l| **l != *lib).map(|l| lib_name.get(l).cloned().unwrap_or_default());
        merged.push(json!({
            "id": state.ids.encode(*id),
            "title": title,
            "year": year,
            "tmdb": tmdb,
            "library": lib_name.get(lib).cloned().unwrap_or_default(),
            "category": cat,
            "suggested_library": suggested,
            "cross_library": libs_in.len() > 1,
            "folders": folder_json,
            "duplicates": duplicates,
            "merged_at": merged_at,
        }));
    }

    // Gruppi da verificare.
    let issue_rows: Vec<(String, String, String, i64)> =
        sqlx::query_as("SELECT tmdb, reason, series, updated_at FROM series_merge_issues ORDER BY tmdb").fetch_all(&state.db.read).await?;
    let mut issues = Vec::new();
    for (tmdb, reason, ids, _) in issue_rows {
        let ids: Vec<i64> = serde_json::from_str(&ids).unwrap_or_default();
        let mut list = Vec::new();
        for sid in ids {
            let row: Option<(String, Option<i64>, i64, Option<String>, i64)> = sqlx::query_as(
                "SELECT title, year, library_id, match_key, (SELECT COUNT(*) FROM items x WHERE x.series_id = items.id AND x.kind = 'episode')
                 FROM items WHERE id = ?",
            )
            .bind(sid)
            .fetch_optional(&state.db.read)
            .await?;
            let Some((title, year, lib, key, eps)) = row else { continue };
            let path: Option<(String, String)> = sqlx::query_as(
                "SELECT p.path, f.relative_path FROM media_files f JOIN items ep ON ep.id = f.item_id JOIN library_paths p ON p.id = f.library_path_id
                 WHERE ep.series_id = ? LIMIT 1",
            )
            .bind(sid)
            .fetch_optional(&state.db.read)
            .await?;
            list.push(json!({
                "id": state.ids.encode(sid),
                "title": title,
                "year": year,
                "library": lib_name.get(&lib).cloned().unwrap_or_default(),
                "library_id": state.ids.encode(lib),
                "key": key,
                "root": path.as_ref().map(|p| p.0.clone()),
                "folder": path.as_ref().map(|p| series_folder(&p.1)),
                "episodes": eps,
            }));
        }
        if list.len() > 1 {
            issues.push(json!({ "tmdb": tmdb, "reason": reason, "series": list }));
        }
    }

    Ok(Json(json!({
        "enabled": enabled(&state).await,
        "libraries": libs.iter().map(|l| json!({ "id": state.ids.encode(l.0), "name": l.1, "role": l.2 })).collect::<Vec<_>>(),
        "merged": merged,
        "issues": issues,
    })))
}

async fn admin_run(State(state): State<Shared>, _a: AdminUser) -> ApiResult<Json<Value>> {
    let s = sweep(&state).await.map_err(bad)?;
    Ok(Json(json!(s)))
}

#[derive(serde::Deserialize)]
struct EnabledReq {
    enabled: bool,
}

async fn admin_enabled(State(state): State<Shared>, _a: AdminUser, Json(q): Json<EnabledReq>) -> ApiResult<Json<Value>> {
    state.db.state_set(ENABLED_KEY, if q.enabled { "1" } else { "0" }).await.map_err(bad)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(serde::Deserialize)]
struct RoleReq {
    role: String,
}

async fn admin_role(State(state): State<Shared>, _a: AdminUser, Path(id): Path<String>, Json(q): Json<RoleReq>) -> ApiResult<Json<Value>> {
    let lid = state.ids.decode(&id).ok_or_else(|| ApiError::not_found("Libreria"))?;
    if !ROLES.contains(&q.role.as_str()) {
        return Err(ApiError::BadRequest("Ruolo non valido".into()));
    }
    // Un tipo (anime, cartoon, live) appartiene a una sola libreria.
    if !q.role.is_empty() && q.role != "separate" {
        sqlx::query("UPDATE libraries SET merge_role = '' WHERE merge_role = ? AND id != ?").bind(&q.role).bind(lid).execute(&state.db.write).await?;
    }
    let done = sqlx::query("UPDATE libraries SET merge_role = ? WHERE id = ? AND kind = 'shows'").bind(&q.role).bind(lid).execute(&state.db.write).await?;
    if done.rows_affected() == 0 {
        return Err(ApiError::not_found("Libreria"));
    }
    Ok(Json(json!({ "ok": true })))
}

#[derive(serde::Deserialize)]
struct SeparateReq {
    series_id: String,
    library_id: String,
    key: String,
}

async fn admin_separate(State(state): State<Shared>, _a: AdminUser, Json(q): Json<SeparateReq>) -> ApiResult<Json<Value>> {
    let sid = state.ids.decode(&q.series_id).ok_or_else(|| ApiError::not_found("Serie"))?;
    let lid = state.ids.decode(&q.library_id).ok_or_else(|| ApiError::not_found("Libreria"))?;
    let main: Option<(i64, Option<String>)> =
        sqlx::query_as("SELECT library_id, match_key FROM items WHERE id = ? AND kind = 'series'").bind(sid).fetch_optional(&state.db.read).await?;
    let Some((mlib, mkey)) = main else { return Err(ApiError::not_found("Serie")) };
    if mlib == lid && mkey.as_deref() == Some(q.key.as_str()) {
        return Err(ApiError::BadRequest("È la cartella principale della serie: si staccano solo le cartelle agganciate".into()));
    }
    let new_id = separate(&state, sid, lid, &q.key).await.map_err(bad)?;
    Ok(Json(json!({ "id": state.ids.encode(new_id) })))
}

#[derive(serde::Deserialize)]
struct ForceReq {
    tmdb: String,
}

async fn admin_force(State(state): State<Shared>, _a: AdminUser, Json(q): Json<ForceReq>) -> ApiResult<Json<Value>> {
    let rows: Vec<(i64, Option<String>)> = sqlx::query_as(
        "SELECT i.library_id, i.match_key FROM items i JOIN external_ids e ON e.item_id = i.id AND e.provider = 'tmdb' WHERE e.value = ? AND i.kind = 'series'",
    )
    .bind(&q.tmdb)
    .fetch_all(&state.db.read)
    .await?;
    for (lib, key) in rows {
        sqlx::query("INSERT OR REPLACE INTO series_merge_rules (tmdb, library_id, match_key, rule) VALUES (?, ?, ?, 'force')")
            .bind(&q.tmdb)
            .bind(lib)
            .bind(key.unwrap_or_default())
            .execute(&state.db.write)
            .await?;
    }
    let s = sweep(&state).await.map_err(bad)?;
    Ok(Json(json!(s)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn c(id: i64, lib: i64, key: &str, role: &str, eps: i64, anim: Option<i64>, country: Option<&str>) -> Cand {
        Cand {
            id,
            library_id: lib,
            match_key: Some(key.into()),
            tmdb: "1".into(),
            role: role.into(),
            origin_country: country.map(String::from),
            original_language: None,
            animation: anim,
            episodes: eps,
        }
    }

    #[test]
    fn folder_names() {
        assert_eq!(folder_year("castle (2009) {tvdb-83462}"), Some(2009));
        assert_eq!(folder_year("anna (2022) (2022)"), Some(2022));
        assert_eq!(folder_year("lupo alberto"), None);
        assert_eq!(folder_tvdb("castle (2009) {tvdb-83462}"), Some("83462"));
        assert_eq!(folder_tvdb("castle (2009)"), None);
    }

    #[test]
    fn same_library_prefers_sonarr_folder() {
        let g = [c(1, 3, "castle (2009) (2009)", "live", 173, None, None), c(2, 3, "castle (2009) {tvdb-83462}", "live", 173, None, None)];
        assert_eq!(plan(&g, false), Plan::Merge { primary: 2, others: vec![1] });
    }

    #[test]
    fn different_years_are_an_issue() {
        let g = [c(1, 3, "er (1994)", "live", 275, Some(0), None), c(2, 3, "er (2019)", "live", 24, Some(0), None)];
        assert!(matches!(plan(&g, false), Plan::Issue(_)));
        assert!(matches!(plan(&g, true), Plan::Merge { .. }));
    }

    #[test]
    fn cross_library_goes_to_role() {
        // Cartone occidentale: in Cartoon anche se in Anime ci sono più episodi.
        let g = [c(1, 6, "get jiro! (2012)", "anime", 20, Some(1), Some("US")), c(2, 2, "get jiro (2012)", "cartoon", 5, Some(1), Some("US"))];
        assert_eq!(plan(&g, false), Plan::Merge { primary: 2, others: vec![1] });
        let g = [c(1, 6, "pollon (1982)", "anime", 48, Some(1), Some("JP")), c(2, 2, "pollon (1982)", "cartoon", 48, Some(1), Some("JP"))];
        assert_eq!(plan(&g, false), Plan::Merge { primary: 1, others: vec![2] });
        // Tipo non ancora noto: si aspetta.
        let g = [c(1, 6, "x (2000)", "anime", 1, None, None), c(2, 2, "x (2000)", "cartoon", 1, None, None)];
        assert!(matches!(plan(&g, false), Plan::Wait(_)));
    }
}
