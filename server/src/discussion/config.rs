use std::path::{Path, PathBuf};

use axum::Router;
use axum::extract::State;
use axum::routing::{get, post};
use axum::{Extension, Json};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use chacha20poly1305::aead::{Aead, KeyInit};
use chacha20poly1305::{ChaCha20Poly1305, Key, Nonce};
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::{Provider, validate_base_url, validate_model};
use crate::auth::Identity;
use crate::error::{ApiError, Body};
use crate::state::AppState;

const SETTING: &str = "ai_config";

#[derive(Clone, Deserialize, Serialize)]
pub(super) struct Stored {
    pub provider: Provider,
    pub model: String,
    #[serde(default)]
    pub base_url: Option<String>,
    #[serde(default)]
    pub api_key: String,
}

#[derive(Deserialize)]
struct Update {
    provider: Provider,
    model: String,
    #[serde(default)]
    base_url: Option<String>,
    #[serde(default)]
    api_key: Option<String>,
}

fn key_path(db_path: &Path) -> PathBuf {
    PathBuf::from(format!("{}.ai-key", db_path.display()))
}

fn secret(db_path: &Path) -> Result<[u8; 32], ApiError> {
    let path = key_path(db_path);
    if let Ok(bytes) = std::fs::read(&path)
        && bytes.len() == 32
    {
        let mut key = [0u8; 32];
        key.copy_from_slice(&bytes);
        return Ok(key);
    }
    let mut key = [0u8; 32];
    getrandom::fill(&mut key).map_err(|_| ApiError::internal("Could not create a secret."))?;
    std::fs::write(&path, key).map_err(|_| ApiError::internal("Could not store the AI secret."))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(key)
}

pub(super) fn seal(db_path: &Path, plain: &str) -> Result<String, ApiError> {
    let cipher = ChaCha20Poly1305::new(&Key::from(secret(db_path)?));
    let mut nonce = [0u8; 12];
    getrandom::fill(&mut nonce).map_err(|_| ApiError::internal("Could not encrypt."))?;
    let mut out = nonce.to_vec();
    out.extend(
        cipher
            .encrypt(&Nonce::from(nonce), plain.as_bytes())
            .map_err(|_| ApiError::internal("Could not encrypt."))?,
    );
    Ok(STANDARD.encode(out))
}

pub(super) fn open(db_path: &Path, sealed: &str) -> Option<String> {
    let bytes = STANDARD.decode(sealed).ok()?;
    if bytes.len() < 13 {
        return None;
    }
    let cipher = ChaCha20Poly1305::new(&Key::from(secret(db_path).ok()?));
    let nonce: [u8; 12] = bytes[..12].try_into().ok()?;
    let plain = cipher.decrypt(&Nonce::from(nonce), &bytes[12..]).ok()?;
    String::from_utf8(plain).ok()
}

pub(super) async fn load(state: &AppState) -> Option<Stored> {
    let sealed = crate::db::device_setting(&state.db, SETTING).await.ok()??;
    serde_json::from_str(&open(&state.config.db_path, &sealed)?).ok()
}

async fn view(State(state): State<AppState>) -> Json<serde_json::Value> {
    Json(match load(&state).await {
        Some(c) => {
            json!({"configured":true, "provider":c.provider, "model":c.model, "base_url":c.base_url, "has_key":!c.api_key.is_empty()})
        }
        None => json!({"configured":false}),
    })
}

async fn save(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
    Body(update): Body<Update>,
) -> Result<Json<serde_json::Value>, ApiError> {
    identity.require_session()?;
    validate_model(&update.model)?;
    let base_url = update
        .base_url
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());
    if let Some(url) = base_url {
        validate_base_url(url)?;
    }
    let previous = load(&state).await;
    let api_key = match update.api_key.as_deref().map(str::trim) {
        Some(key) if !key.is_empty() => {
            if key.len() > 512 || !key.bytes().all(|b| b.is_ascii_graphic()) {
                return Err(ApiError::bad_request("Enter a valid provider API key."));
            }
            key.to_string()
        }
        _ => previous.map(|p| p.api_key).unwrap_or_default(),
    };
    if api_key.is_empty() && base_url.is_none() {
        return Err(ApiError::bad_request("Enter a provider API key."));
    }
    let stored = Stored {
        provider: update.provider,
        model: update.model,
        base_url: base_url.map(str::to_string),
        api_key,
    };
    let sealed = seal(
        &state.config.db_path,
        &serde_json::to_string(&stored).unwrap(),
    )?;
    crate::db::set_device_setting(&state.db, SETTING, Some(&sealed)).await?;
    Ok(view(State(state)).await)
}

async fn forget(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
) -> Result<Json<serde_json::Value>, ApiError> {
    identity.require_session()?;
    crate::db::set_device_setting(&state.db, SETTING, None).await?;
    Ok(Json(json!({"configured":false})))
}

async fn test(State(state): State<AppState>) -> Result<Json<serde_json::Value>, ApiError> {
    let stored = load(&state)
        .await
        .ok_or_else(|| ApiError::bad_request("Save a provider and model first."))?;
    super::provider::probe(&stored).await?;
    Ok(Json(
        json!({"ok":true, "provider":stored.provider, "model":stored.model}),
    ))
}

pub(super) fn router() -> Router<AppState> {
    Router::new()
        .route("/ai/config", get(view).put(save).delete(forget))
        .route("/ai/test", post(test))
}
