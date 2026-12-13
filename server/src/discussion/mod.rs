mod agent;
mod catalog;
pub use catalog::SOURCE as CATALOG_SOURCE;
mod chat;
mod collect;
mod config;
mod provider;
mod signin;
pub use signin::Attempts as SignIns;
pub(crate) mod skills;
pub(crate) use config::require_enabled;
mod memory;
mod stream;
mod threads;

use axum::Router;
use axum::extract::DefaultBodyLimit;
use axum::http::header;
use axum::response::sse::{Event, KeepAlive};
use axum::response::{IntoResponse, Response, Sse};
use axum::routing::post;
use futures_util::stream::unfold;
use serde::{Deserialize, Serialize};
use std::convert::Infallible;

use crate::error::ApiError;
use crate::state::AppState;

const MAX_NOTE: usize = 12_000;
pub(super) const MAX_QUESTION: usize = 2_000;
pub(super) const MAX_OUTPUT: usize = 40_000;

#[derive(Clone, Copy, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum Provider {
    #[default]
    Openai,
    Anthropic,
    Responses,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum Role {
    User,
    Assistant,
}

#[derive(Deserialize, Serialize)]
pub(super) struct Message {
    role: Role,
    content: String,
}

pub(super) struct Prompt {
    pub system: &'static str,
    pub reference: String,
}

#[derive(Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub(super) enum Scope {
    Library,
    Project { id: i64 },
    Tag { id: i64 },
    Notes { ids: Vec<i64> },
}

#[derive(Deserialize)]
pub(super) struct DiscussionRequest {
    #[serde(default)]
    scope: Option<Scope>,
    #[serde(default)]
    note_id: Option<i64>,
    #[serde(default)]
    read_only: bool,
    #[serde(default)]
    provider: Provider,
    #[serde(default)]
    model: String,
    #[serde(default)]
    api_key: String,
    #[serde(default)]
    base_url: Option<String>,
    #[serde(default)]
    stored: bool,
    #[serde(skip)]
    plan: bool,
    question: String,
    #[serde(default)]
    history: Vec<Message>,
}

impl DiscussionRequest {
    fn probe(stored: &config::Stored) -> DiscussionRequest {
        DiscussionRequest {
            scope: None,
            note_id: None,
            read_only: false,
            provider: stored.provider,
            model: stored.model.clone(),
            api_key: stored.api_key.clone(),
            base_url: stored.base_url.clone(),
            stored: true,
            plan: false,
            question: "Reply with the single word OK.".into(),
            history: Vec::new(),
        }
    }
}

#[derive(Serialize)]
pub(super) struct Context {
    note_id: i64,
    note_uid: String,
    title: String,
    content: String,
    truncated: bool,
    limit: usize,
}

pub fn signin_router() -> Router<AppState> {
    Router::new().route("/ai-signin/callback", axum::routing::get(signin::callback))
}

pub(super) fn validate_model(model: &str) -> Result<(), ApiError> {
    if model.is_empty()
        || model.len() > 120
        || !model
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_.:/@~".contains(&b))
    {
        return Err(ApiError::bad_request(
            "Enter a valid model ID in AI settings.",
        ));
    }
    Ok(())
}

pub(super) fn validate_base_url(raw: &str) -> Result<(), ApiError> {
    let bad = || {
        ApiError::bad_request(
            "Use an https address, or http for localhost or a private network address, without a password or query.",
        )
    };
    let url = url::Url::parse(raw.trim()).map_err(|_| bad())?;
    if !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(bad());
    }
    let local = match url.host() {
        Some(url::Host::Domain(name)) => name == "localhost" || name.ends_with(".local"),
        Some(url::Host::Ipv4(ip)) => ip.is_loopback() || ip.is_private(),
        Some(url::Host::Ipv6(ip)) => ip.is_loopback(),
        None => return Err(bad()),
    };
    match url.scheme() {
        "https" => Ok(()),
        "http" if local => Ok(()),
        _ => Err(bad()),
    }
}

pub(super) async fn resolve(
    state: &AppState,
    request: &mut DiscussionRequest,
) -> Result<(), ApiError> {
    config::require_enabled(state).await?;
    if !request.stored {
        if request.provider == Provider::Responses {
            return Err(ApiError::bad_request(
                "Sign in with ChatGPT in AI settings.",
            ));
        }
        return Ok(());
    }
    let stored = config::load(state)
        .await
        .ok_or_else(|| ApiError::bad_request("Set up an AI provider in Settings before asking."))?;
    request.provider = stored.provider;
    request.model = stored.model;
    request.api_key = stored.api_key;
    request.base_url = stored.base_url;
    if stored.chatgpt.is_some() {
        request.api_key = signin::access_token(state).await?;
        request.base_url = Some(state.config.ai_endpoints.openai_api.clone());
        request.plan = true;
    } else if request.provider == Provider::Openai && request.base_url.is_none() {
        request.provider = Provider::Responses;
        request.base_url = Some(state.config.ai_endpoints.openai_api.clone());
    }
    Ok(())
}

pub(super) fn validate(request: &DiscussionRequest) -> Result<(), ApiError> {
    if let Some(url) = &request.base_url {
        validate_base_url(url)?;
    }
    let key = request.api_key.trim();
    let limit = if request.provider == Provider::Responses {
        16_384
    } else {
        512
    };
    if request.base_url.is_none() && key.is_empty()
        || key.len() > limit
        || !key.bytes().all(|b| b.is_ascii_graphic())
    {
        return Err(ApiError::bad_request(
            "Enter a valid provider API key in AI settings.",
        ));
    }
    validate_model(&request.model)?;
    if request.question.trim().is_empty() || request.question.chars().count() > MAX_QUESTION {
        return Err(ApiError::bad_request(
            "Ask a question of 1–2,000 characters.",
        ));
    }
    if request.history.len() > memory::MAX_MESSAGES
        || request
            .history
            .iter()
            .map(|m| m.content.chars().count())
            .sum::<usize>()
            > memory::MAX_RECEIVED
    {
        return Err(ApiError::bad_request(
            "Conversation context is too large. Start a new chat.",
        ));
    }
    Ok(())
}

pub(super) fn sse(
    provider: Provider,
    upstream: reqwest::Response,
    initial: Vec<serde_json::Value>,
    permit: tokio::sync::OwnedSemaphorePermit,
) -> Response {
    let events = unfold(
        stream::Reply::new(provider, upstream, initial, permit, MAX_OUTPUT),
        |mut reply| async move {
            let value = reply.next().await?;
            Some((
                Ok::<_, Infallible>(Event::default().data(value.to_string())),
                reply,
            ))
        },
    );
    let mut response = Sse::new(events)
        .keep_alive(KeepAlive::default())
        .into_response();
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("no-store"),
    );
    response
        .headers_mut()
        .insert("x-accel-buffering", header::HeaderValue::from_static("no"));
    response
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/ai/signin/{service}", post(signin::start))
        .route(
            "/ai/signin/attempts/{id}",
            axum::routing::get(signin::status),
        )
        .route("/ai/catalog", axum::routing::get(catalog::catalog))
        .route("/chat", post(chat::chat))
        .route("/ai/agent", post(agent::agent))
        .route("/notes/{id}/questions", post(agent::questions))
        .route("/ai/proposals/{id}/apply", post(agent::apply))
        .route("/ai/proposals/{id}", axum::routing::delete(agent::reject))
        .merge(config::router())
        .merge(skills::router())
        .layer(DefaultBodyLimit::max(128 * 1024))
        .merge(threads::router().layer(DefaultBodyLimit::max(640 * 1024)))
}
