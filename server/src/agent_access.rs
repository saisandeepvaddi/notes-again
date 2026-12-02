use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use axum::extract::State;
use axum::http::HeaderMap;
use axum::routing::{get, post};
use axum::{Extension, Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::auth::Identity;
use crate::auth::tokens::{self, AGENT_SCOPE};
use crate::config::AuthMode;
use crate::db::BEGIN_WRITE;
use crate::error::{ApiError, ApiResult, Body};
use crate::imports::files::{Status, folder_name, import_notes, parse_note, with_uid};
use crate::notes::load_full;
use crate::notes::markdown::{note_filename, note_markdown};
use crate::state::AppState;
use crate::time::Ts;

pub const FOLDER_NAME: &str = "Notes Again Agent";
const SETTING: &str = "agent_access";
const PAIRED_BY: &str = "desktop-agent";
const MAX_FILE: u64 = 2 * 1024 * 1024;
const MAX_DEPTH: usize = 3;
const SETTLE: Duration = Duration::from_secs(2);
const INBOX_EVERY: Duration = Duration::from_secs(4);
const MIRROR_EVERY: Duration = Duration::from_secs(20);
const README: &str = "# Your library, read-only\n\nThis folder is a copy of your Notes Again library, refreshed automatically. Search and read it freely.\n\nEdits here are overwritten. To add a note, save a Markdown file in the `Inbox` folder next to this one; Notes Again imports it within a few seconds.\n";

pub struct Locations {
    pub home: PathBuf,
}

impl Locations {
    pub fn real() -> Option<Locations> {
        let home = std::env::var_os("HOME")
            .or_else(|| std::env::var_os("USERPROFILE"))
            .map(PathBuf::from)
            .filter(|path| path.is_absolute())?;
        Some(Locations { home })
    }

    pub fn config(&self) -> PathBuf {
        self.home.join(".config/notes-again/agent.json")
    }

    pub fn folder(&self) -> PathBuf {
        self.home.join(FOLDER_NAME)
    }

    pub fn inbox(&self) -> PathBuf {
        self.folder().join("Inbox")
    }

    pub fn library(&self) -> PathBuf {
        self.folder().join("Library")
    }

    pub fn skills(&self) -> PathBuf {
        self.home.join(".claude/skills")
    }
}

fn write_private(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let temp = path.with_extension("tmp");
    std::fs::write(&temp, bytes)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&temp, std::fs::Permissions::from_mode(0o600))?;
    }
    std::fs::rename(&temp, path)
}

pub struct Outcome {
    pub file: String,
    pub error: Option<String>,
}

fn collect(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<_> = entries.flatten().collect();
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        let path = entry.path();
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if kind.is_dir() {
            if depth < MAX_DEPTH {
                collect(&path, depth + 1, out);
            }
        } else if kind.is_file()
            && path
                .extension()
                .and_then(|ext| ext.to_str())
                .is_some_and(|ext| matches!(ext.to_ascii_lowercase().as_str(), "md" | "markdown"))
        {
            out.push(path);
        }
    }
}

fn settled(path: &Path) -> bool {
    std::fs::metadata(path)
        .and_then(|meta| meta.modified())
        .map(|time| {
            SystemTime::now()
                .duration_since(time)
                .map(|age| age >= SETTLE)
                .unwrap_or(true)
        })
        .unwrap_or(false)
}

fn file_away(inbox: &Path, file: &Path, bucket: &str, error: Option<&str>) {
    let dir = inbox.join(bucket);
    if std::fs::create_dir_all(&dir).is_err() {
        return;
    }
    let name = file
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "note.md".into());
    let stamp = Ts::now().iso().replace([':', ' ', '.'], "-");
    let target = dir.join(format!("{stamp}-{name}"));
    if std::fs::rename(file, &target).is_err() {
        if std::fs::copy(file, &target).is_ok() {
            let _ = std::fs::remove_file(file);
        } else {
            return;
        }
    }
    if let Some(error) = error {
        let _ = std::fs::write(target.with_extension("error.txt"), error);
    }
}

pub async fn process_inbox(state: &AppState, inbox: &Path) -> Vec<Outcome> {
    let mut files = vec![];
    collect(inbox, 0, &mut files);
    let mut outcomes = vec![];
    for file in files {
        if !settled(&file) {
            continue;
        }
        let relative = file
            .strip_prefix(inbox)
            .map(|path| path.to_string_lossy().replace('\\', "/"))
            .unwrap_or_else(|_| "note.md".into());
        let failure = |reason: String| {
            file_away(inbox, &file, ".failed", Some(&reason));
            Outcome {
                file: relative.clone(),
                error: Some(reason),
            }
        };
        let too_big = std::fs::metadata(&file)
            .map(|m| m.len() > MAX_FILE)
            .unwrap_or(false);
        if too_big {
            outcomes.push(failure("The file is larger than 2 MB.".into()));
            continue;
        }
        let Ok(bytes) = std::fs::read(&file) else {
            continue;
        };
        let Ok(text) = String::from_utf8(bytes) else {
            outcomes.push(failure("The file is not UTF-8 text.".into()));
            continue;
        };
        let note = parse_note(&relative, &text, &HashMap::new(), Status::NoteOnly);
        match import_notes(state, vec![note], vec![], 0, false).await {
            Ok(result) if result.created() == 1 => {
                file_away(inbox, &file, ".imported", None);
                outcomes.push(Outcome {
                    file: relative,
                    error: None,
                });
            }
            Ok(result) => {
                let reason = result
                    .first_issue()
                    .unwrap_or("Nothing was imported.")
                    .to_string();
                outcomes.push(failure(reason));
            }
            Err(error) => outcomes.push(failure(format!("{error:?}"))),
        }
    }
    outcomes
}

pub async fn mirror_signature(state: &AppState) -> Result<String, sqlx::Error> {
    let notes: (i64, i64, String) = sqlx::query_as(
        "SELECT count(*), COALESCE(max(sync_version), 0), COALESCE(max(updated_at), '') \
         FROM notes WHERE deleted_at IS NULL",
    )
    .fetch_one(&state.db)
    .await?;
    let projects: i64 = sqlx::query_scalar("SELECT COALESCE(max(sync_version), 0) FROM projects")
        .fetch_one(&state.db)
        .await?;
    Ok(format!("{}:{}:{}:{}", notes.0, notes.1, notes.2, projects))
}

pub async fn refresh_mirror(state: &AppState, library: &Path) -> ApiResult<usize> {
    let mut conn = state.db.acquire().await?;
    let ids: Vec<i64> =
        sqlx::query_scalar("SELECT id FROM notes WHERE deleted_at IS NULL ORDER BY created_at, id")
            .fetch_all(&mut *conn)
            .await?;
    let notes = load_full(&mut conn, &ids).await?;
    let projects: HashMap<i64, String> = sqlx::query_as::<_, (i64, String)>(
        "SELECT id, name FROM projects WHERE deleted_at IS NULL",
    )
    .fetch_all(&mut *conn)
    .await?
    .into_iter()
    .collect();
    drop(conn);
    let mut wanted: HashMap<PathBuf, String> = HashMap::new();
    wanted.insert(library.join("README.md"), README.to_string());
    for full in &notes {
        let folder = full
            .note
            .project_id
            .and_then(|id| projects.get(&id))
            .map(|name| folder_name(name))
            .unwrap_or_else(|| "No project".to_string());
        let stem = note_filename(&full.note);
        let stem = stem.trim_end_matches(".md");
        let short: String = full.note.uid.chars().take(6).collect();
        let path = library.join(folder).join(format!("{stem}-{short}.md"));
        wanted.insert(path, with_uid(&note_markdown(full), &full.note.uid));
    }
    let io = |error: std::io::Error| {
        ApiError::internal(format!("Couldn't update the library folder: {error}"))
    };
    std::fs::create_dir_all(library).map_err(io)?;
    for (path, content) in &wanted {
        if std::fs::read_to_string(path).is_ok_and(|current| &current == content) {
            continue;
        }
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(io)?;
        }
        let temp = path.with_extension("tmp");
        std::fs::write(&temp, content).map_err(io)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&temp, std::fs::Permissions::from_mode(0o444));
        }
        std::fs::rename(&temp, path).map_err(io)?;
    }
    let keep: HashSet<&PathBuf> = wanted.keys().collect();
    prune(library, &keep);
    Ok(notes.len())
}

fn prune(dir: &Path, keep: &HashSet<&PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if kind.is_dir() {
            prune(&path, keep);
            let _ = std::fs::remove_dir(&path);
        } else if path
            .extension()
            .is_some_and(|ext| ext == "md" || ext == "tmp")
            && !keep.contains(&path)
        {
            let _ = std::fs::remove_file(&path);
        }
    }
}

async fn enabled(state: &AppState) -> bool {
    crate::db::device_setting(&state.db, SETTING)
        .await
        .ok()
        .flatten()
        .is_some_and(|value| value == "on")
}

pub async fn run(state: AppState) {
    let mut last_mirror: Option<String> = None;
    let mut since_mirror = MIRROR_EVERY;
    loop {
        tokio::time::sleep(INBOX_EVERY).await;
        since_mirror += INBOX_EVERY;
        if !enabled(&state).await {
            last_mirror = None;
            continue;
        }
        let Some(places) = Locations::real() else {
            continue;
        };
        let _ = process_inbox(&state, &places.inbox()).await;
        if since_mirror >= MIRROR_EVERY {
            since_mirror = Duration::ZERO;
            if let Ok(signature) = mirror_signature(&state).await
                && last_mirror.as_deref() != Some(signature.as_str())
                && refresh_mirror(&state, &places.library()).await.is_ok()
            {
                last_mirror = Some(signature);
            }
        }
    }
}

fn guard(state: &AppState, identity: &Identity) -> Result<(), ApiError> {
    if state.config.auth_mode != AuthMode::Desktop {
        return Err(ApiError::not_found("Not found"));
    }
    identity.require_session()
}

#[derive(Serialize)]
struct AgentStatus {
    enabled: bool,
    folder: String,
    inbox: String,
    library: String,
    config: String,
    skills_folder: String,
    skills_installed: bool,
}

async fn status_of(state: &AppState) -> ApiResult<AgentStatus> {
    let places = Locations::real().ok_or_else(|| ApiError::internal("No home folder found."))?;
    let installed = crate::discussion::skills::FILES
        .iter()
        .filter(|(path, _)| path.ends_with("/SKILL.md"))
        .all(|(path, _)| places.skills().join(path).is_file());
    Ok(AgentStatus {
        enabled: enabled(state).await,
        folder: places.folder().to_string_lossy().into_owned(),
        inbox: places.inbox().to_string_lossy().into_owned(),
        library: places.library().to_string_lossy().into_owned(),
        config: places.config().to_string_lossy().into_owned(),
        skills_folder: places.skills().to_string_lossy().into_owned(),
        skills_installed: installed,
    })
}

async fn status(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
) -> ApiResult<Json<AgentStatus>> {
    guard(&state, &identity)?;
    Ok(Json(status_of(&state).await?))
}

#[derive(Deserialize)]
struct Switch {
    enabled: bool,
}

async fn revoke_all(state: &AppState) -> Result<(), sqlx::Error> {
    let mut tx = state.db.begin_with(BEGIN_WRITE).await?;
    sqlx::query("UPDATE api_tokens SET revoked_at = ? WHERE created_by = ? AND revoked_at IS NULL")
        .bind(Ts::now())
        .bind(PAIRED_BY)
        .execute(&mut *tx)
        .await?;
    tx.commit().await
}

async fn set(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
    headers: HeaderMap,
    Body(body): Body<Switch>,
) -> ApiResult<Json<AgentStatus>> {
    guard(&state, &identity)?;
    crate::discussion::require_enabled(&state).await?;
    let places = Locations::real().ok_or_else(|| ApiError::internal("No home folder found."))?;
    let io = |error: std::io::Error| {
        ApiError::internal(format!("Couldn't write the agent files: {error}"))
    };
    revoke_all(&state).await?;
    if body.enabled {
        let host = headers
            .get("host")
            .and_then(|value| value.to_str().ok())
            .filter(|value| !value.is_empty())
            .unwrap_or("127.0.0.1:47821");
        let mut tx = state.db.begin_with(BEGIN_WRITE).await?;
        let created = tokens::issue(
            &mut tx,
            "AI agent (this computer)",
            AGENT_SCOPE,
            Some(PAIRED_BY),
            None,
        )
        .await?;
        tx.commit().await?;
        std::fs::create_dir_all(places.inbox()).map_err(io)?;
        std::fs::create_dir_all(places.library()).map_err(io)?;
        let config = json!({
            "url": format!("http://{host}"),
            "token": created.token,
            "inbox": places.inbox(),
            "library": places.library(),
        });
        write_private(&places.config(), config.to_string().as_bytes()).map_err(io)?;
        crate::db::set_device_setting(&state.db, SETTING, Some("on")).await?;
        refresh_mirror(&state, &places.library()).await?;
    } else {
        crate::db::set_device_setting(&state.db, SETTING, None).await?;
        let _ = std::fs::remove_file(places.config());
    }
    Ok(Json(status_of(&state).await?))
}

async fn install_skills(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
) -> ApiResult<Json<AgentStatus>> {
    guard(&state, &identity)?;
    crate::discussion::require_enabled(&state).await?;
    let places = Locations::real().ok_or_else(|| ApiError::internal("No home folder found."))?;
    let io =
        |error: std::io::Error| ApiError::internal(format!("Couldn't install the skills: {error}"));
    for (path, text) in crate::discussion::skills::FILES {
        let target = places.skills().join(path);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent).map_err(io)?;
        }
        std::fs::write(&target, text).map_err(io)?;
    }
    Ok(Json(status_of(&state).await?))
}

pub fn router(_state: AppState) -> Router<AppState> {
    Router::new()
        .route("/desktop/agent", get(status).put(set))
        .route("/desktop/agent/skills", post(install_skills))
}
