use std::collections::HashSet;
use std::path::{Path, PathBuf};

use axum::extract::{DefaultBodyLimit, Query, Request, State};
use axum::http::{HeaderValue, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::config::AuthMode;
use crate::error::{ApiError, ApiResult, Body};
use crate::state::AppState;
use crate::time::Ts;

const MAX_BYTES: u64 = 5 * 1024 * 1024;
const MAX_ASSET_BYTES: u64 = 20 * 1024 * 1024;
const TEXT_EXTENSIONS: [&str; 3] = ["md", "markdown", "txt"];
const ASSET_TYPES: [(&str, &str); 7] = [
    ("png", "image/png"),
    ("jpg", "image/jpeg"),
    ("jpeg", "image/jpeg"),
    ("gif", "image/gif"),
    ("webp", "image/webp"),
    ("avif", "image/avif"),
    ("pdf", "application/pdf"),
];
const RECENT: &str = "recent_files";
const KNOWN_DIRS: &str = "known_file_dirs";
const RECENT_LIMIT: usize = 20;
const KNOWN_LIMIT: usize = 50;

fn extension(path: &Path) -> String {
    path.extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
}

fn is_text(path: &Path) -> bool {
    TEXT_EXTENSIONS.contains(&extension(path).as_str())
}

fn hash(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

fn modified_ms(meta: &std::fs::Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

fn absolute(raw: &str) -> Result<PathBuf, ApiError> {
    if raw.is_empty() || raw.contains('\0') || raw.len() > 4096 {
        return Err(ApiError::bad_request("Enter the full path of a file."));
    }
    let path = PathBuf::from(raw);
    if !path.is_absolute() {
        return Err(ApiError::bad_request("Use the full path of a file."));
    }
    Ok(path)
}

async fn canonical_text_file(raw: &str) -> Result<PathBuf, ApiError> {
    let path = absolute(raw)?;
    let canonical = tokio::fs::canonicalize(&path)
        .await
        .map_err(|_| ApiError::not_found("That file was not found."))?;
    if !is_text(&canonical) {
        return Err(ApiError::bad_request(
            "Only .md, .markdown and .txt files can be opened.",
        ));
    }
    let meta = tokio::fs::metadata(&canonical)
        .await
        .map_err(|_| ApiError::not_found("That file was not found."))?;
    if !meta.is_file() {
        return Err(ApiError::bad_request("That path is not a file."));
    }
    Ok(canonical)
}

async fn read_setting_list(state: &AppState, key: &str) -> Vec<Value> {
    crate::db::device_setting(&state.db, key)
        .await
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<Vec<Value>>(&raw).ok())
        .unwrap_or_default()
}

async fn write_setting_list(state: &AppState, key: &str, list: &[Value]) -> ApiResult<()> {
    crate::db::set_device_setting(
        &state.db,
        key,
        Some(&serde_json::to_string(list).unwrap_or_else(|_| "[]".into())),
    )
    .await?;
    Ok(())
}

async fn known_dirs(state: &AppState) -> HashSet<String> {
    read_setting_list(state, KNOWN_DIRS)
        .await
        .into_iter()
        .filter_map(|value| value.as_str().map(str::to_string))
        .collect()
}

async fn remember(state: &AppState, path: &Path) -> ApiResult<()> {
    state
        .opened_files
        .lock()
        .expect("opened files")
        .insert(path.to_path_buf());
    if let Some(dir) = path.parent() {
        let dir = dir.display().to_string();
        let mut dirs = read_setting_list(state, KNOWN_DIRS).await;
        dirs.retain(|value| value.as_str() != Some(dir.as_str()));
        dirs.push(Value::String(dir));
        let start = dirs.len().saturating_sub(KNOWN_LIMIT);
        write_setting_list(state, KNOWN_DIRS, &dirs[start..]).await?;
    }
    let mut recent = read_setting_list(state, RECENT).await;
    let shown = path.display().to_string();
    recent.retain(|value| value["path"].as_str() != Some(shown.as_str()));
    recent.insert(0, json!({"path": shown, "at": Ts::now().iso()}));
    recent.truncate(RECENT_LIMIT);
    write_setting_list(state, RECENT, &recent).await
}

fn is_opened(state: &AppState, path: &Path) -> bool {
    state
        .opened_files
        .lock()
        .expect("opened files")
        .contains(path)
}

#[derive(Serialize)]
struct Opened {
    path: String,
    name: String,
    content: String,
    hash: String,
    modified_ms: i64,
}

async fn load(path: &Path) -> ApiResult<Opened> {
    let meta = tokio::fs::metadata(path)
        .await
        .map_err(|_| ApiError::not_found("That file was not found."))?;
    if meta.len() > MAX_BYTES {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "That file is larger than 5 MB.",
        ));
    }
    let bytes = tokio::fs::read(path)
        .await
        .map_err(|_| ApiError::not_found("That file could not be read."))?;
    let content = String::from_utf8(bytes.clone())
        .map_err(|_| ApiError::unprocessable("That file is not UTF-8 text."))?;
    Ok(Opened {
        path: path.display().to_string(),
        name: path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("Untitled")
            .to_string(),
        content,
        hash: hash(&bytes),
        modified_ms: modified_ms(&meta),
    })
}

#[derive(Deserialize)]
struct OpenBody {
    path: String,
    #[serde(default)]
    confirmed: bool,
}

async fn open(
    State(state): State<AppState>,
    Body(body): Body<OpenBody>,
) -> ApiResult<Json<Opened>> {
    let path = canonical_text_file(&body.path).await?;
    if !body.confirmed {
        let known = known_dirs(&state).await;
        let inside = path
            .parent()
            .is_some_and(|dir| known.iter().any(|known| dir.starts_with(known)));
        if !inside {
            return Err(ApiError::conflict(format!("confirm:{}", path.display())));
        }
    }
    let opened = load(&path).await?;
    remember(&state, &path).await?;
    Ok(Json(opened))
}

#[derive(Deserialize)]
struct SaveBody {
    path: String,
    content: String,
    #[serde(default)]
    expected_hash: Option<String>,
    #[serde(default)]
    force: bool,
}

async fn write_atomic(path: &Path, content: &[u8]) -> std::io::Result<()> {
    let dir = path.parent().ok_or(std::io::ErrorKind::InvalidInput)?;
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("note");
    let temp = dir.join(format!(".{name}.notes-again.tmp"));
    {
        use tokio::io::AsyncWriteExt;
        let mut file = tokio::fs::File::create(&temp).await?;
        file.write_all(content).await?;
        file.sync_all().await?;
    }
    if let Ok(meta) = tokio::fs::metadata(path).await {
        let _ = tokio::fs::set_permissions(&temp, meta.permissions()).await;
    }
    if let Err(error) = tokio::fs::rename(&temp, path).await {
        let _ = tokio::fs::remove_file(&temp).await;
        return Err(error);
    }
    Ok(())
}

async fn save(State(state): State<AppState>, Body(body): Body<SaveBody>) -> ApiResult<Json<Value>> {
    let path = absolute(&body.path)?;
    let canonical = tokio::fs::canonicalize(&path).await.unwrap_or(path.clone());
    if !is_text(&canonical) || !is_opened(&state, &canonical) {
        return Err(ApiError::forbidden(
            "This file was not opened in Notes Again, so it cannot be saved here.",
        ));
    }
    if body.content.len() as u64 > MAX_BYTES {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "That is larger than 5 MB.",
        ));
    }
    if !body.force {
        match tokio::fs::read(&canonical).await {
            Ok(current) => {
                if body.expected_hash.as_deref() != Some(hash(&current).as_str()) {
                    return Err(ApiError::conflict(
                        "changed: the file was changed outside Notes Again.",
                    ));
                }
            }
            Err(_) => {
                return Err(ApiError::conflict(
                    "missing: the file no longer exists at that path.",
                ));
            }
        }
    }
    write_atomic(&canonical, body.content.as_bytes())
        .await
        .map_err(|_| ApiError::internal("The file could not be saved."))?;
    let meta = tokio::fs::metadata(&canonical)
        .await
        .map_err(|_| ApiError::internal("The file could not be saved."))?;
    Ok(Json(json!({
        "hash": hash(body.content.as_bytes()),
        "modified_ms": modified_ms(&meta),
    })))
}

#[derive(Deserialize)]
struct SaveAsBody {
    path: String,
    content: String,
}

async fn save_as(
    State(state): State<AppState>,
    Body(body): Body<SaveAsBody>,
) -> ApiResult<Json<Opened>> {
    let mut path = absolute(&body.path)?;
    if !is_text(&path) {
        path.set_extension("md");
    }
    if body.content.len() as u64 > MAX_BYTES {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "That is larger than 5 MB.",
        ));
    }
    let dir = path
        .parent()
        .ok_or_else(|| ApiError::bad_request("Choose a folder that exists."))?;
    let dir = tokio::fs::canonicalize(dir)
        .await
        .map_err(|_| ApiError::bad_request("Choose a folder that exists."))?;
    let target = dir.join(
        path.file_name()
            .ok_or_else(|| ApiError::bad_request("Choose a file name."))?,
    );
    write_atomic(&target, body.content.as_bytes())
        .await
        .map_err(|_| ApiError::internal("The file could not be saved."))?;
    let canonical = tokio::fs::canonicalize(&target).await.unwrap_or(target);
    let opened = load(&canonical).await?;
    remember(&state, &canonical).await?;
    Ok(Json(opened))
}

#[derive(Deserialize)]
struct AssetQuery {
    file: String,
    rel: String,
}

async fn asset(
    State(state): State<AppState>,
    Query(query): Query<AssetQuery>,
) -> Result<Response, ApiError> {
    let file = tokio::fs::canonicalize(absolute(&query.file)?)
        .await
        .map_err(|_| ApiError::not_found("That file was not found."))?;
    if !is_opened(&state, &file) {
        return Err(ApiError::forbidden(
            "That file was not opened in Notes Again.",
        ));
    }
    let relative = PathBuf::from(&query.rel);
    let rooted = relative.components().any(|part| {
        matches!(
            part,
            std::path::Component::Prefix(_) | std::path::Component::RootDir
        )
    });
    if rooted
        || relative.is_absolute()
        || query.rel.starts_with(['/', '\\'])
        || query.rel.contains('\0')
    {
        return Err(ApiError::bad_request("Use a path relative to the file."));
    }
    let dir = file
        .parent()
        .ok_or_else(|| ApiError::not_found("Not found"))?
        .to_path_buf();
    let target = tokio::fs::canonicalize(dir.join(&relative))
        .await
        .map_err(|_| ApiError::not_found("Not found"))?;
    if !target.starts_with(&dir) {
        return Err(ApiError::forbidden(
            "That path is outside the file's folder.",
        ));
    }
    let kind = ASSET_TYPES
        .iter()
        .find(|(ext, _)| *ext == extension(&target))
        .map(|(_, mime)| *mime)
        .ok_or_else(|| ApiError::bad_request("That file type cannot be shown."))?;
    let meta = tokio::fs::metadata(&target)
        .await
        .map_err(|_| ApiError::not_found("Not found"))?;
    if !meta.is_file() || meta.len() > MAX_ASSET_BYTES {
        return Err(ApiError::not_found("Not found"));
    }
    let bytes = tokio::fs::read(&target)
        .await
        .map_err(|_| ApiError::not_found("Not found"))?;
    let mut response = bytes.into_response();
    let headers = response.headers_mut();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(kind));
    headers.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static("sandbox; default-src 'none'"),
    );
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(response)
}

async fn recent(State(state): State<AppState>) -> Json<Value> {
    Json(Value::Array(read_setting_list(&state, RECENT).await))
}

async fn clear_recent(State(state): State<AppState>) -> ApiResult<Json<Value>> {
    write_setting_list(&state, RECENT, &[]).await?;
    Ok(Json(json!([])))
}

async fn require_desktop(State(state): State<AppState>, request: Request, next: Next) -> Response {
    if state.config.auth_mode != AuthMode::Desktop {
        return ApiError::not_found("Not found").into_response();
    }
    if let Some(identity) = request.extensions().get::<crate::auth::Identity>()
        && let Err(error) = identity.require_session()
    {
        return error.into_response();
    }
    next.run(request).await
}

pub fn router(state: AppState) -> Router<AppState> {
    Router::new()
        .route("/desktop/files/open", post(open))
        .route("/desktop/files/save", put(save))
        .route("/desktop/files/save-as", post(save_as))
        .route("/desktop/files/asset", get(asset))
        .route("/desktop/files/recent", get(recent).delete(clear_recent))
        .layer(DefaultBodyLimit::max(6 * 1024 * 1024))
        .route_layer(axum::middleware::from_fn_with_state(state, require_desktop))
}
