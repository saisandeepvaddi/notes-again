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
const ENABLED: &str = "ai_enabled";

#[derive(Clone, Deserialize, Serialize)]
pub(super) struct Stored {
    pub provider: Provider,
    pub model: String,
    #[serde(default)]
    pub base_url: Option<String>,
    #[serde(default)]
    pub api_key: String,
    #[serde(default)]
    pub source: Option<String>,
    #[serde(default)]
    pub chatgpt: Option<ChatGpt>,
}

#[derive(Clone, Deserialize, Serialize)]
pub(super) struct ChatGpt {
    pub client_id: String,
    pub access_token: String,
    pub refresh_token: String,
    pub expires_at: i64,
    pub email: Option<String>,
}

pub(super) async fn store(state: &AppState, stored: &Stored) -> Result<(), ApiError> {
    let sealed = seal(
        &state.config.db_path,
        &serde_json::to_string(stored).unwrap(),
    )?;
    crate::db::set_device_setting(&state.db, SETTING, Some(&sealed)).await?;
    Ok(())
}

pub(super) async fn switch_on(state: &AppState) -> Result<(), ApiError> {
    crate::db::set_device_setting(&state.db, ENABLED, Some("1")).await?;
    Ok(())
}

async fn discard(state: &AppState) -> Result<(), ApiError> {
    if let Some(session) = load(state).await.and_then(|stored| stored.chatgpt) {
        super::signin::revoke(state, &session).await;
    }
    crate::db::set_device_setting(&state.db, SETTING, None).await?;
    Ok(())
}

#[derive(Deserialize)]
struct Update {
    provider: Provider,
    model: String,
    #[serde(default)]
    base_url: Option<String>,
    #[serde(default)]
    api_key: Option<String>,
    #[serde(default)]
    source: Option<String>,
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

pub(super) async fn enabled(state: &AppState) -> bool {
    match crate::db::device_setting(&state.db, ENABLED).await {
        Ok(Some(value)) => value == "1",
        _ => load(state).await.is_some(),
    }
}

pub(crate) async fn require_enabled(state: &AppState) -> Result<(), ApiError> {
    if enabled(state).await {
        Ok(())
    } else {
        Err(ApiError::forbidden(
            "AI features are turned off on this device.",
        ))
    }
}

async fn view(State(state): State<AppState>) -> Json<serde_json::Value> {
    let enabled = enabled(&state).await;
    Json(match load(&state).await {
        Some(c) => {
            json!({"enabled":enabled, "configured":true, "provider":c.provider, "model":c.model, "base_url":c.base_url, "source":c.source, "has_key":!c.api_key.is_empty(), "account":c.chatgpt.as_ref().map(|s| s.email.clone().unwrap_or_default()), "signed_out":c.chatgpt.as_ref().is_some_and(|s| s.refresh_token.is_empty())})
        }
        None => json!({"enabled":enabled, "configured":false}),
    })
}

#[derive(Deserialize)]
struct Switch {
    enabled: bool,
}

async fn set_enabled(
    State(state): State<AppState>,
    Body(body): Body<Switch>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let value = if body.enabled { "1" } else { "0" };
    crate::db::set_device_setting(&state.db, ENABLED, Some(value)).await?;
    Ok(view(State(state)).await)
}

async fn remove_data(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
) -> Result<Json<serde_json::Value>, ApiError> {
    identity.require_session()?;
    discard(&state).await?;
    sqlx::query("DELETE FROM ai_threads")
        .execute(&state.db)
        .await?;
    Ok(view(State(state)).await)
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
    if update.provider == Provider::Responses || update.source.as_deref() == Some("chatgpt") {
        let Some(mut stored) = previous.filter(|p| p.chatgpt.is_some()) else {
            return Err(ApiError::bad_request("Sign in with ChatGPT first."));
        };
        stored.model = update.model;
        store(&state, &stored).await?;
        return Ok(view(State(state)).await);
    }
    let api_key = match update.api_key.as_deref().map(str::trim) {
        Some(key) if !key.is_empty() => {
            if key.len() > 512 || !key.bytes().all(|b| b.is_ascii_graphic()) {
                return Err(ApiError::bad_request("Enter a valid provider API key."));
            }
            key.to_string()
        }
        _ => previous
            .filter(|p| p.provider == update.provider && p.base_url.as_deref() == base_url)
            .map(|p| p.api_key)
            .unwrap_or_default(),
    };
    if api_key.is_empty() && base_url.is_none() {
        return Err(ApiError::bad_request("Enter a provider API key."));
    }
    let stored = Stored {
        provider: update.provider,
        model: update.model,
        base_url: base_url.map(str::to_string),
        api_key,
        source: update.source.filter(|v| v.len() <= 60),
        chatgpt: None,
    };
    discard(&state).await?;
    store(&state, &stored).await?;
    Ok(view(State(state)).await)
}

async fn forget(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
) -> Result<Json<serde_json::Value>, ApiError> {
    identity.require_session()?;
    discard(&state).await?;
    Ok(view(State(state)).await)
}

async fn test(State(state): State<AppState>) -> Result<Json<serde_json::Value>, ApiError> {
    require_enabled(&state).await?;
    let stored = load(&state)
        .await
        .ok_or_else(|| ApiError::bad_request("Save a provider and model first."))?;
    let mut request = super::DiscussionRequest::probe(&stored);
    super::resolve(&state, &mut request).await?;
    super::provider::probe(request).await?;
    Ok(Json(
        json!({"ok":true, "provider":stored.provider, "model":stored.model}),
    ))
}

pub(super) fn router() -> Router<AppState> {
    Router::new()
        .route("/ai/config", get(view).put(save).delete(forget))
        .route("/ai/test", post(test))
        .route("/ai/enabled", axum::routing::put(set_enabled))
        .route("/ai/data", axum::routing::delete(remove_data))
}
