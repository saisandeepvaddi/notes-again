use std::collections::HashMap;
use std::sync::LazyLock;
use std::time::{Duration, Instant};

use axum::extract::{Query, State};
use axum::response::Html;
use axum::{Extension, Json};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use super::Provider;
use super::config::{self, ChatGpt, Stored};
use crate::auth::Identity;
use crate::auth::external::verify_rs256;
use crate::error::{ApiError, Body, P};
use crate::state::AppState;

const CALLBACK: &str = "/ai-signin/callback";
const ATTEMPT_LIFETIME: Duration = Duration::from_secs(10 * 60);
const MAX_ATTEMPTS: usize = 16;
const SCOPES: &str =
    "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
const PLAN_SCOPE: &str = "chatgpt.tokens.use.direct";
const RESOURCE: &str = "https://api.openai.com/v1";
const ISSUER: &str = "https://auth.openai.com";
const HOST_SETTING: &str = "chatgpt_host";
const CLIENT_SETTING: &str = "chatgpt_client";
const REFRESH_MARGIN: i64 = 120;
const AGENT_NAME: &str = "Notes Again";

#[derive(Clone, Copy, PartialEq)]
enum Service {
    Openrouter,
    Chatgpt,
}

#[derive(Clone)]
enum Status {
    Pending,
    Done,
    Failed(String),
}

#[derive(Clone)]
pub struct Attempt {
    service: Service,
    verifier: String,
    nonce: String,
    redirect_uri: String,
    client_id: Option<String>,
    started: Instant,
    status: Status,
    claimed: bool,
}

#[derive(Default)]
pub struct Attempts(std::sync::Mutex<HashMap<String, Attempt>>);

fn secret() -> Result<String, ApiError> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|_| ApiError::internal("Could not create a secret."))?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

fn challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

fn callback_base(service: Service, origin: &str) -> Result<String, ApiError> {
    let bad = |message: &str| ApiError::bad_request(message.to_string());
    let url = url::Url::parse(origin.trim()).map_err(|_| bad("Unknown app address."))?;
    let host = url.host_str().unwrap_or_default();
    let local = matches!(host, "127.0.0.1" | "localhost");
    match service {
        Service::Chatgpt => {
            let Some(port) = url
                .port_or_known_default()
                .filter(|_| local && url.scheme() == "http")
            else {
                return Err(bad(
                    "OpenAI allows ChatGPT sign-in only in apps running on your own device: use the desktop or phone app.",
                ));
            };
            Ok(format!("http://127.0.0.1:{port}"))
        }
        Service::Openrouter => {
            if url.scheme() != "https" && !(local && url.scheme() == "http") {
                return Err(bad(
                    "OpenRouter sign-in needs the app opened over https or on this computer. Paste an API key instead.",
                ));
            }
            let origin = url.origin().ascii_serialization();
            Ok(match host {
                "127.0.0.1" => origin.replacen("127.0.0.1", "localhost", 1),
                _ => origin,
            })
        }
    }
}

fn service(name: &str) -> Result<Service, ApiError> {
    match name {
        "openrouter" => Ok(Service::Openrouter),
        "chatgpt" => Ok(Service::Chatgpt),
        _ => Err(ApiError::not_found("No such sign-in.")),
    }
}

async fn host_id(state: &AppState) -> Result<String, ApiError> {
    if let Some(id) = crate::db::device_setting(&state.db, HOST_SETTING).await? {
        return Ok(id);
    }
    let id = format!("urn:uuid:{}", uuid::Uuid::new_v4());
    crate::db::set_device_setting(&state.db, HOST_SETTING, Some(&id)).await?;
    Ok(id)
}

#[derive(Deserialize)]
pub(super) struct Start {
    origin: String,
}

#[derive(Serialize)]
pub(super) struct Started {
    attempt: String,
    url: String,
}

pub(super) async fn start(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
    P(name): P<String>,
    Body(body): Body<Start>,
) -> Result<Json<Started>, ApiError> {
    identity.require_session()?;
    config::require_enabled(&state).await?;
    let service = service(&name)?;
    let redirect_uri = format!("{}{CALLBACK}", callback_base(service, &body.origin)?);
    let (id, verifier, nonce) = (secret()?, secret()?, secret()?);
    let endpoints = &state.config.ai_endpoints;
    let mut client_id = None;
    let url = match service {
        Service::Openrouter => {
            let mut callback = url::Url::parse(&redirect_uri)
                .map_err(|_| ApiError::bad_request("Unknown app address."))?;
            callback.query_pairs_mut().append_pair("state", &id);
            let mut url = url::Url::parse(&format!("{}/auth", endpoints.openrouter))
                .map_err(|_| ApiError::internal("Bad sign-in address."))?;
            url.query_pairs_mut()
                .append_pair("callback_url", callback.as_str())
                .append_pair("code_challenge", &challenge(&verifier))
                .append_pair("code_challenge_method", "S256")
                .append_pair("key_label", AGENT_NAME);
            url
        }
        Service::Chatgpt => {
            let mut url =
                url::Url::parse(&format!("{}/api/accounts/authorize", endpoints.openai_auth))
                    .map_err(|_| ApiError::internal("Bad sign-in address."))?;
            client_id = crate::db::device_setting(&state.db, CLIENT_SETTING).await?;
            let host = host_id(&state).await?;
            {
                let mut query = url.query_pairs_mut();
                match &client_id {
                    Some(client) => query.append_pair("client_id", client),
                    None => query
                        .append_pair("client_id", "dynamic_agent_client")
                        .append_pair("agent_name_hint", AGENT_NAME),
                };
                query
                    .append_pair("ext_agent_host_id", &host)
                    .append_pair("response_type", "code")
                    .append_pair("redirect_uri", &redirect_uri)
                    .append_pair("scope", SCOPES)
                    .append_pair("resource", RESOURCE)
                    .append_pair("state", &id)
                    .append_pair("nonce", &nonce)
                    .append_pair("code_challenge_method", "S256")
                    .append_pair("code_challenge", &challenge(&verifier));
            }
            url
        }
    };
    let mut attempts = state.signins.0.lock().unwrap();
    attempts.retain(|_, attempt| attempt.started.elapsed() < ATTEMPT_LIFETIME);
    if attempts.len() >= MAX_ATTEMPTS {
        attempts.clear();
    }
    attempts.insert(
        id.clone(),
        Attempt {
            service,
            verifier,
            nonce,
            redirect_uri,
            client_id,
            started: Instant::now(),
            status: Status::Pending,
            claimed: false,
        },
    );
    Ok(Json(Started {
        attempt: id,
        url: url.into(),
    }))
}

pub(super) async fn status(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
    P(id): P<String>,
) -> Result<Json<Value>, ApiError> {
    identity.require_session()?;
    let attempts = state.signins.0.lock().unwrap();
    let attempt = attempts
        .get(&id)
        .filter(|attempt| attempt.started.elapsed() < ATTEMPT_LIFETIME);
    Ok(Json(match attempt.map(|a| &a.status) {
        Some(Status::Pending) => json!({"status": "pending"}),
        Some(Status::Done) => json!({"status": "done"}),
        Some(Status::Failed(message)) => json!({"status": "error", "message": message}),
        None => json!({"status": "error", "message": "The sign-in expired. Start it again."}),
    }))
}

#[derive(Deserialize)]
pub(super) struct Callback {
    #[serde(default)]
    state: String,
    #[serde(default)]
    code: String,
    #[serde(default)]
    client_id: Option<String>,
    #[serde(default)]
    error: Option<String>,
}

fn page(message: &str) -> Html<String> {
    Html(format!(
        "<!doctype html><meta charset=utf-8><meta name=viewport content=\"width=device-width,initial-scale=1\"><title>Notes Again</title><body style=\"font:16px system-ui;padding:3rem 1.5rem;text-align:center\"><p>{message}</p>"
    ))
}

fn claim(state: &AppState, id: &str) -> Option<Attempt> {
    let mut attempts = state.signins.0.lock().unwrap();
    let attempt = attempts.get_mut(id)?;
    if attempt.claimed || attempt.started.elapsed() >= ATTEMPT_LIFETIME {
        return None;
    }
    attempt.claimed = true;
    Some(attempt.clone())
}

pub(super) async fn callback(
    State(state): State<AppState>,
    Query(query): Query<Callback>,
) -> Html<String> {
    let Some(attempt) = claim(&state, &query.state) else {
        return page("This sign-in link is no longer valid. Start again from Notes Again.");
    };
    let outcome = if query.error.is_some() || query.code.is_empty() {
        Err("Sign-in was cancelled.".to_string())
    } else {
        match attempt.service {
            Service::Openrouter => finish_openrouter(&state, &attempt, &query.code).await,
            Service::Chatgpt => {
                let client = query
                    .client_id
                    .clone()
                    .or_else(|| attempt.client_id.clone());
                finish_chatgpt(&state, &attempt, &query.code, client).await
            }
        }
    };
    if outcome.is_err() && attempt.service == Service::Chatgpt {
        let _ = crate::db::set_device_setting(&state.db, CLIENT_SETTING, None).await;
    }
    let (status, message) = match outcome {
        Ok(()) => (Status::Done, "Signed in. You can return to Notes Again."),
        Err(reason) => (
            Status::Failed(reason),
            "Sign-in did not finish. Return to Notes Again to see why.",
        ),
    };
    if let Some(entry) = state.signins.0.lock().unwrap().get_mut(&query.state) {
        entry.status = status;
    }
    page(message)
}

async fn keep(state: &AppState, stored: &Stored) -> Result<(), String> {
    config::store(state, stored)
        .await
        .map_err(|_| "Could not save the sign-in on this device.".to_string())?;
    config::switch_on(state)
        .await
        .map_err(|_| "Could not turn AI on.".to_string())
}

async fn finish_openrouter(state: &AppState, attempt: &Attempt, code: &str) -> Result<(), String> {
    let failed = || "OpenRouter did not accept the sign-in. Try again.".to_string();
    let base = &state.config.ai_endpoints.openrouter;
    let reply: Value = state
        .http
        .post(format!("{base}/api/v1/auth/keys"))
        .json(&json!({"code": code, "code_verifier": attempt.verifier, "code_challenge_method": "S256"}))
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|_| failed())?
        .json()
        .await
        .map_err(|_| failed())?;
    let key = reply["key"]
        .as_str()
        .filter(|key| !key.is_empty() && key.len() <= 512)
        .ok_or_else(failed)?;
    let model = config::load(state)
        .await
        .filter(|old| old.source.as_deref() == Some("openrouter"))
        .map(|old| old.model)
        .unwrap_or_else(|| "openrouter/auto".into());
    keep(
        state,
        &Stored {
            provider: Provider::Openai,
            model,
            base_url: Some(format!("{base}/api/v1")),
            api_key: key.to_string(),
            source: Some("openrouter".into()),
            chatgpt: None,
        },
    )
    .await
}

fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

async fn token_request(state: &AppState, form: &[(&str, &str)]) -> Result<Value, Option<u16>> {
    let response = state
        .http
        .post(format!(
            "{}/api/accounts/oauth/token",
            state.config.ai_endpoints.openai_auth
        ))
        .form(form)
        .send()
        .await
        .map_err(|_| None)?;
    let status = response.status();
    if !status.is_success() {
        return Err(Some(status.as_u16()));
    }
    response.json().await.map_err(|_| None)
}

pub(super) async fn chatgpt_models(state: &AppState, access_token: &str) -> Vec<(String, String)> {
    let reply = state
        .http
        .get(format!("{}/models", state.config.ai_endpoints.openai_api))
        .bearer_auth(access_token)
        .send()
        .await
        .and_then(|r| r.error_for_status());
    let Ok(response) = reply else {
        return Vec::new();
    };
    let Ok(body) = response.json::<Value>().await else {
        return Vec::new();
    };
    body["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|model| model["visibility"] == "list")
        .filter_map(|model| {
            let slug = model["slug"].as_str()?;
            let name = model["display_name"].as_str().unwrap_or(slug);
            super::validate_model(slug)
                .is_ok()
                .then(|| (slug.to_string(), name.to_string()))
        })
        .collect()
}

async fn finish_chatgpt(
    state: &AppState,
    attempt: &Attempt,
    code: &str,
    client_id: Option<String>,
) -> Result<(), String> {
    let failed = || "OpenAI did not accept the sign-in. Try again.".to_string();
    let client_id = client_id
        .filter(|id| !id.is_empty() && id != "dynamic_agent_client")
        .ok_or_else(failed)?;
    let tokens = token_request(
        state,
        &[
            ("grant_type", "authorization_code"),
            ("client_id", &client_id),
            ("code", code),
            ("code_verifier", &attempt.verifier),
            ("redirect_uri", &attempt.redirect_uri),
            ("resource", RESOURCE),
        ],
    )
    .await
    .map_err(|_| failed())?;
    let claims = verify_rs256(
        state,
        &format!(
            "{}/.well-known/jwks.json",
            state.config.ai_endpoints.openai_auth
        ),
        tokens["id_token"].as_str().ok_or_else(failed)?,
        &client_id,
        ISSUER,
    )
    .await
    .map_err(|_| failed())?;
    if claims["nonce"].as_str() != Some(attempt.nonce.as_str()) {
        return Err(failed());
    }
    if !tokens["scope"]
        .as_str()
        .unwrap_or_default()
        .split_whitespace()
        .any(|scope| scope == PLAN_SCOPE)
    {
        return Err("Signed in, but using your ChatGPT plan was not allowed. Sign in again and allow it, or use an API key.".into());
    }
    let access_token = tokens["access_token"].as_str().ok_or_else(failed)?;
    let model = chatgpt_models(state, access_token)
        .await
        .into_iter()
        .next()
        .map(|(slug, _)| slug)
        .ok_or("Signed in, but OpenAI listed no models for this account.")?;
    let previous = config::load(state)
        .await
        .filter(|old| old.chatgpt.is_some())
        .map(|old| old.model);
    crate::db::set_device_setting(&state.db, CLIENT_SETTING, Some(&client_id))
        .await
        .map_err(|_| failed())?;
    keep(
        state,
        &Stored {
            provider: Provider::Responses,
            model: previous.unwrap_or(model),
            base_url: None,
            api_key: String::new(),
            source: Some("chatgpt".into()),
            chatgpt: Some(ChatGpt {
                client_id,
                access_token: access_token.to_string(),
                refresh_token: tokens["refresh_token"].as_str().ok_or_else(failed)?.into(),
                expires_at: now() + tokens["expires_in"].as_i64().unwrap_or(3600),
                email: claims["email"].as_str().map(str::to_string),
            }),
        },
    )
    .await
}

pub(super) async fn access_token(state: &AppState) -> Result<String, ApiError> {
    static REFRESH: LazyLock<tokio::sync::Mutex<()>> = LazyLock::new(Default::default);
    let _guard = REFRESH.lock().await;
    let signed_out = || ApiError::bad_request("Sign in with ChatGPT again in AI settings.");
    let mut stored = config::load(state).await.ok_or_else(signed_out)?;
    let session = stored.chatgpt.clone().ok_or_else(signed_out)?;
    if session.expires_at - now() > REFRESH_MARGIN && !session.access_token.is_empty() {
        return Ok(session.access_token);
    }
    if session.refresh_token.is_empty() {
        return Err(signed_out());
    }
    let reply = token_request(
        state,
        &[
            ("grant_type", "refresh_token"),
            ("client_id", &session.client_id),
            ("refresh_token", &session.refresh_token),
            ("resource", RESOURCE),
        ],
    )
    .await;
    let mut next = session;
    let outcome = match reply {
        Ok(tokens) => match tokens["access_token"].as_str() {
            Some(access) => {
                next.access_token = access.to_string();
                if let Some(refresh) = tokens["refresh_token"].as_str() {
                    next.refresh_token = refresh.to_string();
                }
                next.expires_at = now() + tokens["expires_in"].as_i64().unwrap_or(3600);
                Ok(next.access_token.clone())
            }
            None => return Err(signed_out()),
        },
        Err(Some(400 | 401)) => {
            next.access_token.clear();
            next.refresh_token.clear();
            Err(signed_out())
        }
        Err(_) => {
            return Err(ApiError::new(
                axum::http::StatusCode::BAD_GATEWAY,
                "Could not reach OpenAI to renew the sign-in. Try again shortly.",
            ));
        }
    };
    stored.chatgpt = Some(next);
    config::store(state, &stored).await?;
    outcome
}

pub(super) async fn revoke(state: &AppState, session: &ChatGpt) {
    if session.refresh_token.is_empty() {
        return;
    }
    let _ = state
        .http
        .post(format!(
            "{}/api/accounts/oauth/revoke",
            state.config.ai_endpoints.openai_auth
        ))
        .form(&[
            ("token", session.refresh_token.as_str()),
            ("token_type_hint", "refresh_token"),
            ("client_id", session.client_id.as_str()),
        ])
        .send()
        .await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sign_in_returns_only_to_addresses_the_provider_allows() {
        let base = |service, origin| callback_base(service, origin).ok();
        assert_eq!(
            base(Service::Chatgpt, "http://localhost:47821").as_deref(),
            Some("http://127.0.0.1:47821")
        );
        assert!(base(Service::Chatgpt, "https://notes.example.com").is_none());
        assert!(base(Service::Chatgpt, "http://192.168.1.4:8000").is_none());
        assert_eq!(
            base(Service::Openrouter, "http://127.0.0.1:8000").as_deref(),
            Some("http://localhost:8000")
        );
        assert_eq!(
            base(Service::Openrouter, "https://notes.example.com/").as_deref(),
            Some("https://notes.example.com")
        );
        assert!(base(Service::Openrouter, "http://192.168.1.4:8000").is_none());
        assert!(base(Service::Openrouter, "javascript:alert(1)").is_none());
    }
}
