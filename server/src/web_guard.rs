use axum::extract::{Request, State};
use axum::http::header::{AUTHORIZATION, CONTENT_SECURITY_POLICY, ORIGIN, X_CONTENT_TYPE_OPTIONS};
use axum::http::{HeaderMap, HeaderValue, Method};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use crate::config::Config;
use crate::error::ApiError;
use crate::state::AppState;

const EXTENSION_SCHEMES: [&str; 3] = [
    "chrome-extension://",
    "moz-extension://",
    "safari-web-extension://",
];

pub fn origin_allowed(config: &Config, origin: &str) -> bool {
    config.cors_origins.iter().any(|allowed| allowed == origin)
        || config
            .cors_origin_regex
            .as_deref()
            .and_then(|pattern| regex::Regex::new(&format!("^(?:{pattern})$")).ok())
            .is_some_and(|pattern| pattern.is_match(origin))
}

fn from_another_site(config: &Config, headers: &HeaderMap) -> bool {
    let text = |name: &str| headers.get(name).and_then(|value| value.to_str().ok());
    if text(AUTHORIZATION.as_str()).is_some_and(|value| value.starts_with("Bearer ")) {
        return false;
    }
    if !matches!(text("sec-fetch-site"), Some("cross-site" | "same-site")) {
        return false;
    }
    let origin = text(ORIGIN.as_str()).unwrap_or_default();
    !EXTENSION_SCHEMES
        .iter()
        .any(|scheme| origin.starts_with(scheme))
        && !origin_allowed(config, origin)
}

pub async fn guard(State(state): State<AppState>, request: Request, next: Next) -> Response {
    let writes = !matches!(
        *request.method(),
        Method::GET | Method::HEAD | Method::OPTIONS
    );
    if writes && from_another_site(&state.config, request.headers()) {
        return ApiError::forbidden("Requests from other sites aren't allowed").into_response();
    }
    let mut response = next.run(request).await;
    let headers = response.headers_mut();
    headers
        .entry(CONTENT_SECURITY_POLICY)
        .or_insert(HeaderValue::from_static("frame-ancestors 'self'"));
    headers
        .entry(X_CONTENT_TYPE_OPTIONS)
        .or_insert(HeaderValue::from_static("nosniff"));
    response
}
