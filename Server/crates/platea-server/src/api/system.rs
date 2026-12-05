//! Informazioni pubbliche sul server, per il collegamento iniziale dei client.

use super::{Access, Api};
use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::state::{Shared, VERSION};
use axum::extract::State;
use axum::Json;
use serde_json::{json, Value};

pub fn routes(api: Api) -> Api {
    api.get("/api/v1/system/info", "Sistema", Access::Public, "Nome, identificativo e versione del server; stato della configurazione iniziale", info)
        .get("/api/v1/health", "Sistema", Access::Public, "Stato di salute", health)
        .get("/api/v1/system/custom.css", "Sistema", Access::Public, "CSS personalizzato della web UI (Impostazioni › Generali)", custom_css)
        .get("/api/v1/system/app", "Sistema", Access::User, "App Android pubblicata su questo server: versione disponibile per l'aggiornamento", app_info)
        .get("/api/v1/system/app.apk", "Sistema", Access::User, "App Android pubblicata su questo server (APK)", app_apk)
}

// Fork: aggiornamento dell'app Android dal proprio server. L'amministratore copia in `<dati>/app/` il file
// `platea.apk` e `platea.json` ({"version": "0.1.43.1", "version_code": 1431, "sha256": "…", "notes": "…"}); l'app
// confronta `version_code` con il proprio e, se è più nuovo, lo scarica e lo installa. Nessun servizio esterno.

fn app_dir(state: &Shared) -> std::path::PathBuf {
    state.boot.data_dir.join("app")
}

async fn app_info(State(state): State<Shared>, _user: AuthUser) -> ApiResult<Json<Value>> {
    let dir = app_dir(&state);
    let text = tokio::fs::read_to_string(dir.join("platea.json")).await.map_err(|_| ApiError::not_found("Aggiornamento dell'app"))?;
    let mut info: Value = serde_json::from_str(&text).map_err(|e| ApiError::Internal(e.into()))?;
    let size = tokio::fs::metadata(dir.join("platea.apk")).await.map_err(|_| ApiError::not_found("Aggiornamento dell'app"))?.len();
    info["size"] = json!(size);
    info["url"] = json!("/api/v1/system/app.apk");
    Ok(Json(info))
}

async fn app_apk(State(state): State<Shared>, _user: AuthUser) -> ApiResult<axum::response::Response> {
    let bytes = tokio::fs::read(app_dir(&state).join("platea.apk")).await.map_err(|_| ApiError::not_found("Aggiornamento dell'app"))?;
    Ok(axum::response::Response::builder()
        .header(axum::http::header::CONTENT_TYPE, "application/vnd.android.package-archive")
        .header(axum::http::header::CONTENT_DISPOSITION, "attachment; filename=\"platea.apk\"")
        .header(axum::http::header::CACHE_CONTROL, "no-store")
        .body(axum::body::Body::from(bytes))
        .unwrap())
}

async fn custom_css(State(state): State<Shared>) -> axum::response::Response {
    let css = state.settings.get().general.custom_css.clone();
    axum::response::Response::builder()
        .header(axum::http::header::CONTENT_TYPE, "text/css; charset=utf-8")
        .header(axum::http::header::CACHE_CONTROL, "public, max-age=86400")
        .header("X-Content-Type-Options", "nosniff")
        .body(axum::body::Body::from(css))
        .unwrap()
}

async fn info(State(state): State<Shared>) -> Json<Value> {
    let s = state.settings.get();
    let setup_required = state.setup_code.lock().unwrap().is_some();
    Json(json!({
        "name": s.general.server_name,
        "id": state.server_id,
        "version": VERSION,
        "product": super::branding::product_name(&state),
        // Personalizzazione: con white_label i client non mostrano Platea da nessuna parte.
        "white_label": s.general.white_label,
        "logo": super::branding::logo_url(&state),
        "source_url": Some(s.general.source_url.trim()).filter(|u| !u.is_empty()),
        "api": "v1",
        "setup_required": setup_required,
        "quick_connect": s.general.quick_connect,
        "login_message": Some(s.general.login_message.trim()).filter(|m| !m.is_empty()),
        // Versione del CSS personalizzato (per la cache del browser); null = nessuno.
        "custom_css": Some(&s.general.custom_css).filter(|c| !c.trim().is_empty()).map(|c| crate::util::sha256_hex(c)[..12].to_string()),
    }))
}

async fn health(State(state): State<Shared>) -> Json<Value> {
    let db_ok = sqlx::query_scalar::<_, i64>("SELECT 1").fetch_one(&state.db.read).await.is_ok();
    Json(json!({ "status": if db_ok { "ok" } else { "degraded" }, "database": db_ok, "ffmpeg": state.ffmpeg.get().available }))
}
