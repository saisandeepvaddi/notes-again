use axum::extract::State;
use axum::routing::get;
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::error::{ApiError, ApiResult, Body, P};
use crate::state::AppState;
use crate::text::take_chars;
use crate::time::Ts;

const MAX_THREADS: i64 = 100;
const MAX_TURNS: usize = 200;
const MAX_BYTES: usize = 512 * 1024;

#[derive(Deserialize)]
struct Input {
    title: String,
    scope: Value,
    turns: Vec<Value>,
}

#[derive(Serialize, sqlx::FromRow)]
struct Row {
    id: i64,
    title: String,
    scope: String,
    updated_at: String,
}

fn parts(input: &Input) -> Result<(String, String, String), ApiError> {
    let title = take_chars(input.title.trim(), 120).to_string();
    let turns = serde_json::to_string(&input.turns).unwrap_or_default();
    let scope = input.scope.to_string();
    if input.turns.len() > MAX_TURNS || turns.len() + scope.len() > MAX_BYTES {
        return Err(ApiError::bad_request(
            "This conversation is too long to save. Start a new chat.",
        ));
    }
    Ok((
        if title.is_empty() {
            "Untitled chat".into()
        } else {
            title
        },
        scope,
        turns,
    ))
}

async fn list(State(state): State<AppState>) -> ApiResult<Json<Vec<Value>>> {
    super::config::require_enabled(&state).await?;
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT id, title, scope, updated_at FROM ai_threads ORDER BY updated_at DESC, id DESC LIMIT ?",
    )
    .bind(MAX_THREADS)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(
        rows.into_iter()
            .map(|r| json!({"id":r.id, "title":r.title, "scope":serde_json::from_str::<Value>(&r.scope).unwrap_or(Value::Null), "updated_at":r.updated_at}))
            .collect(),
    ))
}

async fn show(State(state): State<AppState>, P(id): P<i64>) -> ApiResult<Json<Value>> {
    super::config::require_enabled(&state).await?;
    let row: Option<(i64, String, String, String, String)> =
        sqlx::query_as("SELECT id, title, scope, turns, updated_at FROM ai_threads WHERE id = ?")
            .bind(id)
            .fetch_optional(&state.db)
            .await?;
    let (id, title, scope, turns, updated_at) =
        row.ok_or_else(|| ApiError::not_found("Conversation not found."))?;
    Ok(Json(json!({
        "id": id, "title": title, "updated_at": updated_at,
        "scope": serde_json::from_str::<Value>(&scope).unwrap_or(Value::Null),
        "turns": serde_json::from_str::<Value>(&turns).unwrap_or(json!([])),
    })))
}

async fn create(State(state): State<AppState>, Body(input): Body<Input>) -> ApiResult<Json<Value>> {
    super::config::require_enabled(&state).await?;
    let (title, scope, turns) = parts(&input)?;
    let now = Ts::now();
    let id = sqlx::query(
        "INSERT INTO ai_threads (title, scope, turns, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(title)
    .bind(scope)
    .bind(turns)
    .bind(now)
    .bind(now)
    .execute(&state.db)
    .await?
    .last_insert_rowid();
    sqlx::query(
        "DELETE FROM ai_threads WHERE id NOT IN (SELECT id FROM ai_threads ORDER BY updated_at DESC, id DESC LIMIT ?)",
    )
    .bind(MAX_THREADS)
    .execute(&state.db)
    .await?;
    Ok(Json(json!({"id": id})))
}

async fn replace(
    State(state): State<AppState>,
    P(id): P<i64>,
    Body(input): Body<Input>,
) -> ApiResult<Json<Value>> {
    super::config::require_enabled(&state).await?;
    let (title, scope, turns) = parts(&input)?;
    let done = sqlx::query(
        "UPDATE ai_threads SET title = ?, scope = ?, turns = ?, updated_at = ? WHERE id = ?",
    )
    .bind(title)
    .bind(scope)
    .bind(turns)
    .bind(Ts::now())
    .bind(id)
    .execute(&state.db)
    .await?;
    if done.rows_affected() == 0 {
        return Err(ApiError::not_found("Conversation not found."));
    }
    Ok(Json(json!({"id": id})))
}

async fn remove(State(state): State<AppState>, P(id): P<i64>) -> ApiResult<Json<Value>> {
    super::config::require_enabled(&state).await?;
    sqlx::query("DELETE FROM ai_threads WHERE id = ?")
        .bind(id)
        .execute(&state.db)
        .await?;
    Ok(Json(json!({"deleted": true})))
}

pub(super) fn router() -> Router<AppState> {
    Router::new()
        .route("/ai/threads", get(list).post(create))
        .route("/ai/threads/{id}", get(show).put(replace).delete(remove))
}
