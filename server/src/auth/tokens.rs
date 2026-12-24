use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::{delete, get, post};
use axum::{Extension, Json, Router};
use chrono::Duration;
use serde::{Deserialize, Serialize};

use super::Identity;
use super::secrets::{sha256_hex, token_urlsafe};
use crate::db::models::ApiTokenRow;
use crate::db::{BEGIN_WRITE, Conn};
use crate::error::{ApiError, ApiResult, Body, P};
use crate::params::{check_len, check_range};
use crate::state::AppState;
use crate::time::Ts;

pub const TOKEN_PREFIX: &str = "nal_";
pub const CAPTURE_SCOPE: &str = "capture";
pub const APP_SCOPE: &str = "app";
pub const AGENT_SCOPE: &str = "agent";

const CAPTURE_ROUTES: [(&str, &str); 6] = [
    ("GET", "/api/projects/list"),
    ("GET", "/api/tags/list"),
    ("GET", "/api/capture/images"),
    ("POST", "/api/projects/create"),
    ("POST", "/api/tags/create"),
    ("POST", "/api/notes/create"),
];

const TOKEN_COLUMNS: &str = "id, name, token_hash, prefix, scope, created_by, created_at, last_used_at, expires_at, revoked_at";

pub fn generate_token() -> String {
    format!("{TOKEN_PREFIX}{}", token_urlsafe(32))
}

pub fn display_prefix(token: &str) -> String {
    token.chars().take(TOKEN_PREFIX.len() + 6).collect()
}

pub fn scope_allows(scope: &str, method: &str, path: &str) -> bool {
    if scope == APP_SCOPE {
        return true;
    }
    if scope == AGENT_SCOPE {
        return agent_allows(method, path);
    }
    if scope != CAPTURE_SCOPE {
        return false;
    }
    let trimmed = path.trim_end_matches('/');
    let path = if trimmed.is_empty() { "/" } else { trimmed };
    let method = method.to_uppercase();
    CAPTURE_ROUTES
        .iter()
        .any(|(m, p)| *m == method && *p == path)
        || (method == "POST" && is_note_attachment_path(path))
}

fn agent_allows(method: &str, path: &str) -> bool {
    let trimmed = path.trim_end_matches('/');
    let Some(rest) = trimmed.strip_prefix("/api/") else {
        return false;
    };
    let parts: Vec<&str> = rest.split('/').collect();
    let numeric = |part: &str| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit());
    match (method.to_uppercase().as_str(), parts.as_slice()) {
        ("GET", ["search"])
        | ("GET", ["projects", "list"])
        | ("GET", ["tags", "list"])
        | ("GET", ["notes", "list" | "ids" | "due" | "link-targets"])
        | ("POST", ["projects", "create"])
        | ("POST", ["tags", "create"])
        | ("POST", ["notes", "create"]) => true,
        ("GET", ["notes", id])
        | ("PATCH", ["notes", id])
        | (
            "GET",
            [
                "notes",
                id,
                "markdown" | "backlinks" | "intervals" | "revisions",
            ],
        )
        | ("POST", ["notes", id, "attachments"])
        | ("PATCH", ["notes", id, "project" | "difficulty" | "status" | "paused"])
        | ("PATCH", ["notes", "reminders", id, "now"]) => numeric(id),
        ("POST", ["notes", id, "tags", tag]) => numeric(id) && numeric(tag),
        _ => false,
    }
}

fn is_note_attachment_path(path: &str) -> bool {
    path.strip_prefix("/api/notes/")
        .and_then(|rest| rest.strip_suffix("/attachments"))
        .is_some_and(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()))
}

pub async fn find_active(conn: &mut Conn, token: &str) -> Result<Option<ApiTokenRow>, sqlx::Error> {
    let record: Option<ApiTokenRow> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {TOKEN_COLUMNS} FROM api_tokens WHERE token_hash = ?"
    )))
    .bind(sha256_hex(token))
    .fetch_optional(&mut *conn)
    .await?;
    Ok(record.filter(|r| r.revoked_at.is_none() && r.expires_at.is_none_or(|exp| exp > Ts::now())))
}

pub async fn record_use(conn: &mut Conn, record: &ApiTokenRow) -> Result<(), sqlx::Error> {
    let now = Ts::now();
    let stale = record
        .last_used_at
        .is_none_or(|last| now.since(last) > Duration::minutes(5));
    if stale {
        sqlx::query("UPDATE api_tokens SET last_used_at = ? WHERE id = ?")
            .bind(now)
            .bind(record.id)
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}

pub async fn issue(
    conn: &mut Conn,
    name: &str,
    scope: &str,
    created_by: Option<&str>,
    expires_in_days: Option<i64>,
) -> Result<CreatedToken, sqlx::Error> {
    let token = generate_token();
    let now = Ts::now();
    let expires_at = expires_in_days
        .filter(|d| *d != 0)
        .map(|days| now.plus(Duration::days(days)));
    let id = sqlx::query(
        "INSERT INTO api_tokens (name, token_hash, prefix, scope, created_by, created_at, expires_at) \
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(name)
    .bind(sha256_hex(&token))
    .bind(display_prefix(&token))
    .bind(scope)
    .bind(created_by)
    .bind(now)
    .bind(expires_at)
    .execute(&mut *conn)
    .await?
    .last_insert_rowid();
    Ok(CreatedToken {
        info: TokenResponse {
            id,
            name: name.to_string(),
            prefix: display_prefix(&token),
            scope: scope.to_string(),
            created_at: now,
            last_used_at: None,
            expires_at,
        },
        token,
    })
}

pub async fn revoke(conn: &mut Conn, id: i64) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE api_tokens SET revoked_at = ? WHERE id = ?")
        .bind(Ts::now())
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn revoke_reading_tokens(conn: &mut Conn) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE api_tokens SET revoked_at = ? WHERE scope <> ? AND revoked_at IS NULL")
        .bind(Ts::now())
        .bind(CAPTURE_SCOPE)
        .execute(conn)
        .await?;
    Ok(())
}

#[derive(Serialize)]
pub struct TokenResponse {
    pub id: i64,
    pub name: String,
    pub prefix: String,
    pub scope: String,
    pub created_at: Ts,
    pub last_used_at: Option<Ts>,
    pub expires_at: Option<Ts>,
}

impl From<ApiTokenRow> for TokenResponse {
    fn from(row: ApiTokenRow) -> Self {
        TokenResponse {
            id: row.id,
            name: row.name,
            prefix: row.prefix,
            scope: row.scope,
            created_at: row.created_at,
            last_used_at: row.last_used_at,
            expires_at: row.expires_at,
        }
    }
}

#[derive(Serialize)]
pub struct CreatedToken {
    #[serde(flatten)]
    pub info: TokenResponse,
    pub token: String,
}

async fn list_tokens(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
) -> ApiResult<Json<Vec<TokenResponse>>> {
    identity.require_session()?;
    let rows: Vec<ApiTokenRow> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {TOKEN_COLUMNS} FROM api_tokens WHERE revoked_at IS NULL ORDER BY created_at DESC"
    )))
    .fetch_all(&state.db)
    .await?;
    Ok(Json(rows.into_iter().map(TokenResponse::from).collect()))
}

#[derive(Deserialize)]
struct NewTokenBody {
    name: String,
    #[serde(default)]
    expires_in_days: Option<i64>,
    #[serde(default = "default_scope")]
    scope: Scope,
}

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
enum Scope {
    Capture,
    App,
    Agent,
}

fn default_scope() -> Scope {
    Scope::Capture
}

async fn create_token(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
    Body(body): Body<NewTokenBody>,
) -> ApiResult<Json<CreatedToken>> {
    identity.require_session()?;
    check_len("name", &body.name, 80)?;
    if let Some(days) = body.expires_in_days {
        check_range("expires_in_days", days, 1, 3650)?;
    }
    let name = body.name.trim();
    if name.is_empty() {
        return Err(ApiError::bad_request("Token name cannot be empty"));
    }
    let scope = match body.scope {
        Scope::Capture => CAPTURE_SCOPE,
        Scope::App => APP_SCOPE,
        Scope::Agent => AGENT_SCOPE,
    };
    let mut tx = state.db.begin_with(BEGIN_WRITE).await?;
    let created = issue(
        &mut tx,
        name,
        scope,
        identity.email.as_deref(),
        body.expires_in_days,
    )
    .await?;
    tx.commit().await?;
    Ok(Json(created))
}

async fn revoke_token(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
    P(token_id): P<i64>,
) -> ApiResult<StatusCode> {
    identity.require_session()?;
    let mut tx = state.db.begin_with(BEGIN_WRITE).await?;
    let revoked: Option<Option<Ts>> =
        sqlx::query_scalar("SELECT revoked_at FROM api_tokens WHERE id = ?")
            .bind(token_id)
            .fetch_optional(&mut *tx)
            .await?;
    if !matches!(revoked, Some(None)) {
        return Err(ApiError::not_found("Token not found"));
    }
    revoke(&mut tx, token_id).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/tokens/list", get(list_tokens))
        .route("/tokens/create", post(create_token))
        .route("/tokens/{token_id}", delete(revoke_token))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn capture_scope_is_narrow() {
        assert!(scope_allows("capture", "post", "/api/notes/create/"));
        assert!(!scope_allows("capture", "GET", "/api/notes/list"));
        assert!(scope_allows("capture", "POST", "/api/notes/12/attachments"));
        assert!(!scope_allows("capture", "GET", "/api/notes/12/attachments"));
        assert!(!scope_allows("capture", "POST", "/api/notes/x/attachments"));
        assert!(!scope_allows("capture", "DELETE", "/api/notes/12"));
        assert!(scope_allows("app", "DELETE", "/api/notes/1"));
        assert!(!scope_allows("other", "GET", "/api/tags/list"));
    }

    #[test]
    fn agent_scope_reads_and_writes_but_never_deletes() {
        for (method, path) in [
            ("GET", "/api/search"),
            ("GET", "/api/notes/list"),
            ("GET", "/api/notes/due"),
            ("GET", "/api/notes/7"),
            ("GET", "/api/notes/7/markdown"),
            ("POST", "/api/notes/create"),
            ("POST", "/api/projects/create"),
            ("POST", "/api/tags/create"),
            ("PATCH", "/api/notes/7"),
            ("PATCH", "/api/notes/7/status"),
            ("PATCH", "/api/notes/reminders/3/now"),
            ("POST", "/api/notes/7/tags/2"),
            ("POST", "/api/notes/7/attachments"),
        ] {
            assert!(scope_allows("agent", method, path), "{method} {path}");
        }
        for (method, path) in [
            ("DELETE", "/api/notes/7"),
            ("DELETE", "/api/notes/7/permanent"),
            ("DELETE", "/api/notes/trash"),
            ("DELETE", "/api/notes/7/tags/2"),
            ("POST", "/api/notes/bulk/delete"),
            ("POST", "/api/notes/bulk/permanent"),
            ("DELETE", "/api/projects/3"),
            ("DELETE", "/api/tags/3"),
            ("GET", "/api/tokens/list"),
            ("POST", "/api/tokens/create"),
            ("GET", "/api/system"),
            ("GET", "/api/system/database"),
            ("POST", "/api/ai/agent"),
            ("GET", "/api/ai/config"),
            ("POST", "/api/export/notes"),
            ("POST", "/api/import/notes"),
            ("POST", "/api/sync/push"),
            ("PATCH", "/api/settings"),
            ("GET", "/api/desktop/files/recent"),
            ("PATCH", "/api/notes/list"),
            ("GET", "/notes/list"),
        ] {
            assert!(!scope_allows("agent", method, path), "{method} {path}");
        }
    }
}
