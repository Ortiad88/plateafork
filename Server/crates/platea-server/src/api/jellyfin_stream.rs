//! Wholphin e Jellyfin TV inoltrano l'ETag del PlaybackInfo, ma non il token di login, al lettore video.

use crate::auth::{self, AuthUser};
use crate::error::{ApiError, ApiResult};
use crate::state::Shared;
use crate::util::{constant_time_eq, hmac_sha256, now_ms, random_hex};
use axum::extract::{FromRequestParts, Path};
use axum::http::request::Parts;
use once_cell::sync::Lazy;
use std::collections::HashMap;

// La chiave cambia al riavvio: i tag durano al massimo 12 ore e non sono token di login.
static KEY: Lazy<String> = Lazy::new(|| random_hex(32));
const VALID_MS: i64 = 12 * 60 * 60 * 1000;

fn sign(key: &[u8], login_hash: &str, token: i64, item: i64, file: i64, expires: i64) -> String {
    let message = format!("jellyfin-video\n{login_hash}\n{token}\n{item}\n{file}\n{expires}");
    format!("{token}.{expires}.{}", hex::encode(hmac_sha256(key, message.as_bytes())))
}

pub(super) fn issue_tag(login_hash: &str, token: i64, item: i64, file: i64) -> String {
    sign(KEY.as_bytes(), login_hash, token, item, file, now_ms() + VALID_MS)
}

fn verify(key: &[u8], login_hash: &str, tag: &str, item: i64, file: i64, now: i64) -> Option<i64> {
    let mut fields = tag.split('.');
    let token: i64 = fields.next()?.parse().ok()?;
    let expires: i64 = fields.next()?.parse().ok()?;
    if token <= 0 || expires <= now || tag.len() > 128 {
        return None;
    }
    constant_time_eq(tag.as_bytes(), sign(key, login_hash, token, item, file, expires).as_bytes()).then_some(token)
}

pub(super) struct StreamUser {
    pub user: AuthUser,
    pub file_id: Option<i64>,
}

impl FromRequestParts<Shared> for StreamUser {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &Shared) -> ApiResult<Self> {
        if auth::request_token(parts).is_some() {
            // Un token esplicito errato non può ripiegare sul tag.
            return Ok(Self { user: AuthUser::from_request_parts(parts, state).await?, file_id: None });
        }
        let tag = auth::query_param(parts, "tag").ok_or(ApiError::Unauthorized)?;
        let source = auth::query_param(parts, "MediaSourceId").ok_or(ApiError::Unauthorized)?;
        let file = state.ids.decode(&source).ok_or(ApiError::Unauthorized)?;
        let Path(params) = Path::<HashMap<String, String>>::from_request_parts(parts, state).await.map_err(|_| ApiError::Unauthorized)?;
        let item = super::jellyfin::item_id(state, params.get("item").ok_or(ApiError::Unauthorized)?)?;
        let token_id: i64 = tag.split('.').next().and_then(|id| id.parse().ok()).filter(|id| *id > 0).ok_or(ApiError::Unauthorized)?;
        // SQLite può riusare l'id di una riga cancellata: la firma lega anche il token originale.
        let hash: String = sqlx::query_scalar("SELECT token_hash FROM tokens WHERE id = ?")
            .bind(token_id)
            .fetch_optional(&state.db.read)
            .await?
            .ok_or(ApiError::Unauthorized)?;
        verify(KEY.as_bytes(), &hash, &tag, item, file, now_ms()).ok_or(ApiError::Unauthorized)?;
        let ip = auth::peer_ip(state, parts);
        let user = auth::resolve_token_hash(state, &hash, ip).await?;
        if !user.perms.allow_remote && ip.is_some_and(|ip| !crate::net::in_any(&state.settings.get().network.local_networks, ip)) {
            return Err(ApiError::Forbidden("Questo account può accedere solo dalla rete locale".into()));
        }
        Ok(Self { user, file_id: Some(file) })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tag_is_limited_to_the_file_item_device_and_lifetime() {
        let tag = sign(b"secret", "login", 7, 11, 23, 1000);
        assert_eq!(verify(b"secret", "login", &tag, 11, 23, 999), Some(7));
        assert_eq!(verify(b"secret", "login", &tag, 12, 23, 999), None);
        assert_eq!(verify(b"secret", "login", &tag, 11, 24, 999), None);
        assert_eq!(verify(b"secret", "login", &tag, 11, 23, 1000), None);
        assert_eq!(verify(b"other", "login", &tag, 11, 23, 999), None);
        assert_eq!(verify(b"secret", "login", &tag.replacen("7.", "8.", 1), 11, 23, 999), None);
        assert_eq!(verify(b"secret", "login", &tag.replace("1000", "2000"), 11, 23, 999), None);
        for invalid in [String::new(), "7.1000".into(), format!("{tag}.extra"), sign(b"secret", "login", 0, 11, 23, 1000)] {
            assert_eq!(verify(b"secret", "login", &invalid, 11, 23, 999), None);
        }
    }

    #[test]
    fn replacement_login_cannot_restore_a_revoked_tag() {
        let tag = sign(b"secret", "original-login", 7, 11, 23, 1000);
        assert_eq!(verify(b"secret", "original-login", &tag, 11, 23, 999), Some(7));
        assert_eq!(verify(b"secret", "replacement-login", &tag, 11, 23, 999), None);
    }
}
