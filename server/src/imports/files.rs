use std::collections::{HashMap, HashSet};
use std::io::{Cursor, Read};
use std::sync::LazyLock;

use axum::body::Bytes;
use axum::extract::{Query, State};
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use regex::Regex;
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::AssertSqlSafe;

use super::{
    ApiError, ApiResult, BEGIN_WRITE, Body, Conn, ExportRequest, ImportIssue, ImportRequest,
    ImportResult, Json, execute_plan, export_conditions, load_full, normalize, plan_import,
};
use crate::attachments::{archive_path, clean_name, rewrite_links, sniff};
use crate::notes::markdown::{key_of, note_filename, note_markdown, split_frontmatter};
use crate::state::AppState;
use crate::time::Ts;

pub const MAX_ZIP: usize = 256 * 1024 * 1024;
const MAX_EXPORT_FILES: i64 = 512 * 1024 * 1024;
const MAX_ENTRY: u64 = 32 * 1024 * 1024;
const MAX_TOTAL: u64 = 1024 * 1024 * 1024;
const MAX_ENTRIES: usize = 30_000;
const NO_PROJECT: &str = "No project";

static LINK: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\]\((<[^>\n]+>|[^)\s]+)\)").unwrap());
static ATTACHMENT: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"attachment:([a-f0-9]{32})").unwrap());
static HEADING: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\A#[ \t]+([^\n]*?)[ \t]*(?:\n|\z)").unwrap());

#[derive(Clone)]
pub struct FileIn {
    pub uid: String,
    pub name: String,
    pub data: Vec<u8>,
}

pub async fn attach_all(
    conn: &mut Conn,
    note_id: i64,
    files: &[FileIn],
) -> Result<(), sqlx::Error> {
    if files.is_empty() {
        return Ok(());
    }
    let note_uid: String = sqlx::query_scalar("SELECT uid FROM notes WHERE id = ?")
        .bind(note_id)
        .fetch_one(&mut *conn)
        .await?;
    for file in files {
        let Some((mime, _)) = sniff(&file.data) else {
            continue;
        };
        let hash = hex::encode(Sha256::digest(&file.data));
        sqlx::query(
            "INSERT OR IGNORE INTO attachment_blobs (hash, mime, size, data) VALUES (?, ?, ?, ?)",
        )
        .bind(&hash)
        .bind(mime)
        .bind(file.data.len() as i64)
        .bind(&file.data)
        .execute(&mut *conn)
        .await?;
        sqlx::query(
            "INSERT OR IGNORE INTO attachments (uid, note_uid, name, mime, size, hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&file.uid)
        .bind(&note_uid)
        .bind(&file.name)
        .bind(mime)
        .bind(file.data.len() as i64)
        .bind(&hash)
        .bind(Ts::now())
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

pub fn folder_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .filter(|c| {
            !c.is_control() && !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        })
        .collect();
    let cleaned: String = cleaned
        .trim()
        .trim_start_matches('.')
        .chars()
        .take(80)
        .collect();
    let cleaned = cleaned.trim().to_string();
    if cleaned.is_empty() {
        "Project".into()
    } else {
        cleaned
    }
}

pub fn with_uid(markdown: &str, uid: &str) -> String {
    match markdown.strip_prefix("---\n") {
        Some(rest) => format!("---\nuid: \"{uid}\"\n{rest}"),
        None => markdown.to_string(),
    }
}

pub(super) async fn export(
    State(state): State<AppState>,
    Body(options): Body<ExportRequest>,
) -> ApiResult<Response> {
    let mut conn = state.db.acquire().await?;
    let ids: Vec<i64> = sqlx::query_scalar(AssertSqlSafe(format!(
        "SELECT notes.id FROM notes WHERE {} ORDER BY notes.created_at, notes.id",
        export_conditions(&options)
    )))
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
    let rows: Vec<(String, String, String, String, i64)> =
        sqlx::query_as("SELECT note_uid, uid, name, hash, size FROM attachments ORDER BY id")
            .fetch_all(&mut *conn)
            .await?;
    let mut stored: HashMap<&str, (&str, &str, i64)> = HashMap::new();
    let mut owned: HashMap<&str, Vec<&str>> = HashMap::new();
    for (note_uid, uid, name, hash, size) in &rows {
        stored.insert(uid, (name, hash, *size));
        owned.entry(note_uid).or_default().push(uid);
    }
    let mut by_note: HashMap<&str, Vec<&str>> = HashMap::new();
    let mut exported: HashSet<&str> = HashSet::new();
    let mut total = 0i64;
    for full in &notes {
        let mut uids = owned.remove(full.note.uid.as_str()).unwrap_or_default();
        for found in ATTACHMENT.captures_iter(&full.note.content) {
            let uid = found.get(1).unwrap().as_str();
            if stored.contains_key(uid) && !uids.contains(&uid) {
                uids.push(uid);
            }
        }
        for uid in &uids {
            if exported.insert(uid) {
                total += stored[uid].2;
            }
        }
        by_note.insert(&full.note.uid, uids);
    }
    if total > MAX_EXPORT_FILES {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "The attachments are too large to export as one file. Export fewer notes.",
        ));
    }
    let mut zip = crate::zip::ZipWriter::new();
    let mut used: HashSet<(String, String)> = HashSet::new();
    let mut written: HashSet<String> = HashSet::new();
    for full in &notes {
        let folder = full
            .note
            .project_id
            .and_then(|id| projects.get(&id))
            .map(|name| folder_name(name))
            .unwrap_or_else(|| NO_PROJECT.to_string());
        let base = note_filename(&full.note);
        let stem = base.trim_end_matches(".md").to_string();
        let mut file = base.clone();
        let mut n = 2;
        while !used.insert((folder.clone(), file.to_lowercase())) {
            file = format!("{stem}-{n}.md");
            n += 1;
        }
        let mut links = vec![];
        for uid in &by_note[full.note.uid.as_str()] {
            let (name, hash, _) = stored[uid];
            let path = archive_path(uid, name);
            if written.insert(path.clone()) {
                let data: Option<Vec<u8>> =
                    sqlx::query_scalar("SELECT data FROM attachment_blobs WHERE hash = ?")
                        .bind(hash)
                        .fetch_optional(&mut *conn)
                        .await?;
                if let Some(data) = data {
                    zip.add(&path, &data).map_err(ApiError::internal)?;
                }
            }
            links.push((uid.to_string(), format!("../{path}")));
        }
        let markdown = rewrite_links(&with_uid(&note_markdown(full), &full.note.uid), &links);
        zip.add(&format!("{folder}/{file}"), markdown.as_bytes())
            .map_err(ApiError::internal)?;
    }
    let mut response = zip.finish().map_err(ApiError::internal)?.into_response();
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/zip"),
    );
    let name = format!(
        "attachment; filename=\"notes-again-files-{}.zip\"",
        &Ts::now().iso()[..10]
    );
    if let Ok(value) = name.parse() {
        headers.insert(header::CONTENT_DISPOSITION, value);
    }
    Ok(response)
}

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub enum Status {
    InReview,
    Paused,
    NoteOnly,
}

pub struct ParsedNote {
    pub uid: Option<String>,
    pub name: String,
    pub content: String,
    pub project: Option<String>,
    pub tags: Vec<String>,
    pub difficulty: Option<String>,
    pub status: Status,
    pub created: Option<String>,
    pub updated: Option<String>,
    pub attachments: Vec<FileIn>,
}

fn frontmatter_value(raw: &str) -> Value {
    let raw = raw.trim();
    serde_json::from_str::<Value>(raw).unwrap_or_else(|_| Value::String(raw.to_string()))
}

fn percent_decode(raw: &str) -> String {
    percent_encoding::percent_decode_str(raw)
        .decode_utf8_lossy()
        .into_owned()
}

fn resolve(folder: &str, relative: &str) -> Option<String> {
    if relative.starts_with('/') || relative.contains("://") {
        return None;
    }
    let mut parts: Vec<&str> = folder.split('/').filter(|part| !part.is_empty()).collect();
    for part in relative.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            other => parts.push(other),
        }
    }
    Some(parts.join("/"))
}

pub struct Library {
    pub notes: Vec<ParsedNote>,
    pub issues: Vec<(String, String)>,
}

pub fn read_library(bytes: &[u8]) -> Result<Library, String> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes))
        .map_err(|_| "That is not a valid ZIP file.".to_string())?;
    if archive.len() > MAX_ENTRIES {
        return Err("That ZIP has too many files.".into());
    }
    let mut texts: Vec<(String, String)> = vec![];
    let mut binaries: HashMap<String, Vec<u8>> = HashMap::new();
    let mut total = 0u64;
    let mut issues = vec![];
    for index in 0..archive.len() {
        let mut entry = archive
            .by_index(index)
            .map_err(|_| "A file in the ZIP could not be read.".to_string())?;
        if entry.is_dir() {
            continue;
        }
        let Some(path) = entry.enclosed_name() else {
            continue;
        };
        let path = path.to_string_lossy().replace('\\', "/");
        if path.starts_with("__MACOSX/")
            || path.rsplit('/').next().is_some_and(|n| n.starts_with('.'))
        {
            continue;
        }
        if entry.size() > MAX_ENTRY {
            issues.push((path, "Larger than 32 MB; skipped.".to_string()));
            continue;
        }
        total += entry.size();
        if total > MAX_TOTAL {
            return Err("That ZIP expands to more than 1 GB.".into());
        }
        let mut data = Vec::with_capacity(entry.size() as usize);
        entry
            .by_ref()
            .take(MAX_ENTRY + 1)
            .read_to_end(&mut data)
            .map_err(|_| "A file in the ZIP could not be read.".to_string())?;
        let lower = path.to_lowercase();
        if lower.ends_with(".md") || lower.ends_with(".markdown") {
            match String::from_utf8(data) {
                Ok(text) => texts.push((path, text)),
                Err(_) => issues.push((path, "Not UTF-8 text; skipped.".to_string())),
            }
        } else {
            binaries.insert(path, data);
        }
    }
    let mut notes = vec![];
    for (path, text) in texts {
        notes.push(parse_note(&path, &text, &binaries, Status::InReview));
    }
    Ok(Library { notes, issues })
}

pub fn parse_note(
    path: &str,
    text: &str,
    binaries: &HashMap<String, Vec<u8>>,
    default_status: Status,
) -> ParsedNote {
    let text = text.replace("\r\n", "\n");
    let (lines, body) = split_frontmatter(&text);
    let mut uid = None;
    let mut title = None;
    let mut project = None;
    let mut tags = vec![];
    let mut difficulty = None;
    let mut status = default_status;
    let mut created = None;
    let mut updated = None;
    let mut kept = vec![];
    for line in &lines {
        let Some(key) = key_of(line) else {
            kept.push(line.clone());
            continue;
        };
        let value = frontmatter_value(line.split_once(':').map(|(_, v)| v).unwrap_or(""));
        let as_text = value.as_str().map(str::to_string);
        match key.as_str() {
            "uid" => {
                uid = as_text.filter(|v| v.len() == 32 && v.bytes().all(|b| b.is_ascii_hexdigit()))
            }
            "title" => title = as_text,
            "project" => project = as_text,
            "tags" => {
                tags = value
                    .as_array()
                    .map(|items| {
                        items
                            .iter()
                            .filter_map(|v| v.as_str().map(str::to_string))
                            .collect()
                    })
                    .unwrap_or_default()
            }
            "difficulty" => difficulty = as_text,
            "status" => {
                status = match as_text.as_deref() {
                    Some("paused") => Status::Paused,
                    Some("note-only") => Status::NoteOnly,
                    _ => Status::InReview,
                }
            }
            "created" => created = as_text,
            "updated" => updated = as_text,
            "source" | "next_review" | "reviews" => {}
            _ => kept.push(line.clone()),
        }
    }
    let mut body = body.trim_start_matches('\n').to_string();
    let mut name = title.clone();
    if let Some(caps) = HEADING.captures(&body) {
        name = Some(caps[1].to_string());
        body = body[caps.get(0).unwrap().end()..]
            .trim_start_matches('\n')
            .to_string();
    }
    let fallback = path
        .rsplit('/')
        .next()
        .unwrap_or("Untitled")
        .trim_end_matches(".md")
        .trim_end_matches(".markdown")
        .to_string();
    let name = name.filter(|n| !n.trim().is_empty()).unwrap_or(fallback);
    let folder = path.rsplit_once('/').map(|(dir, _)| dir).unwrap_or("");
    let mut attachments: Vec<FileIn> = vec![];
    let mut mapping: HashMap<String, String> = HashMap::new();
    for caps in LINK.captures_iter(&body) {
        let raw = caps[1].trim_matches(|c| c == '<' || c == '>');
        let decoded = percent_decode(raw.split(['#', '?']).next().unwrap_or(raw));
        let Some(resolved) = resolve(folder, &decoded) else {
            continue;
        };
        let Some(data) = binaries.get(&resolved) else {
            continue;
        };
        if sniff(data).is_none() || mapping.contains_key(&caps[1]) {
            continue;
        }
        let uid = crate::db::models::new_uid();
        let file_name = clean_name(resolved.rsplit('/').next().unwrap_or("attachment"));
        attachments.push(FileIn {
            uid: uid.clone(),
            name: file_name,
            data: data.clone(),
        });
        mapping.insert(caps[1].to_string(), uid);
    }
    for (raw, uid) in &mapping {
        body = body.replace(&format!("]({raw})"), &format!("](attachment:{uid})"));
    }
    let content = if kept.is_empty() {
        body
    } else {
        format!("---\n{}\n---\n\n{}", kept.join("\n"), body)
    };
    ParsedNote {
        uid,
        name,
        content,
        project: project.or_else(|| {
            let top = folder.split('/').next().unwrap_or("");
            (!top.is_empty() && top != NO_PROJECT).then(|| top.to_string())
        }),
        tags,
        difficulty,
        status,
        created,
        updated,
        attachments,
    }
}

#[derive(Deserialize)]
pub(super) struct ImportQuery {
    #[serde(default)]
    dry_run: bool,
    #[serde(default = "per_day")]
    per_day: i64,
}

fn per_day() -> i64 {
    10
}

fn add(into: &mut ImportResult, other: ImportResult) {
    into.notes_created += other.notes_created;
    into.duplicates_skipped += other.duplicates_skipped;
    into.invalid_skipped += other.invalid_skipped;
    into.new_decks += other.new_decks;
    into.new_tags += other.new_tags;
    into.restored_reviews += other.restored_reviews;
    into.due_today += other.due_today;
    into.issues.extend(other.issues);
    into.decks.extend(other.decks);
}

pub(super) async fn import(
    State(state): State<AppState>,
    Query(query): Query<ImportQuery>,
    body: Bytes,
) -> ApiResult<Json<ImportResult>> {
    if !(0..=crate::notes::pacing::MAX_PER_DAY).contains(&query.per_day) {
        return Err(ApiError::bad_request("New notes per day is out of range."));
    }
    let library = read_library(&body).map_err(ApiError::bad_request)?;
    if library.notes.is_empty() {
        return Err(ApiError::bad_request(
            "That ZIP has no Markdown files (.md) to import.",
        ));
    }
    import_notes(
        &state,
        library.notes,
        library.issues,
        query.per_day,
        query.dry_run,
    )
    .await
    .map(Json)
}

pub async fn import_notes(
    state: &AppState,
    parsed: Vec<ParsedNote>,
    issues: Vec<(String, String)>,
    per_day: i64,
    dry_run: bool,
) -> ApiResult<ImportResult> {
    let mut tx = state.db.begin_with(BEGIN_WRITE).await?;
    let existing: HashSet<String> = sqlx::query_scalar("SELECT uid FROM notes")
        .fetch_all(&mut *tx)
        .await?
        .into_iter()
        .collect();
    let mut seen: HashSet<String> = HashSet::new();
    let mut groups: HashMap<Status, Vec<ParsedNote>> = HashMap::new();
    let mut skipped: Vec<ImportIssue> = issues
        .into_iter()
        .enumerate()
        .map(|(i, (path, reason))| ImportIssue {
            row: i + 1,
            name: Some(path),
            deck: None,
            reason,
        })
        .collect();
    for note in parsed {
        let repeated = match &note.uid {
            Some(uid) if existing.contains(uid) => Some("Already in this library."),
            Some(uid) if !seen.insert(uid.clone()) => {
                Some("Another file in this ZIP has the same uid.")
            }
            _ => None,
        };
        if let Some(reason) = repeated {
            skipped.push(ImportIssue {
                row: skipped.len() + 1,
                name: Some(note.name.clone()),
                deck: note.project.clone(),
                reason: reason.into(),
            });
            continue;
        }
        groups.entry(note.status).or_default().push(note);
    }
    let mut total: Option<ImportResult> = None;
    for status in [Status::InReview, Status::Paused, Status::NoteOnly] {
        let Some(notes) = groups.remove(&status) else {
            continue;
        };
        let payload = Value::Array(
            notes
                .iter()
                .map(|note| {
                    let mut item = json!({
                        "name": note.name,
                        "content": note.content,
                        "tags": note.tags,
                    });
                    if let Some(project) = &note.project {
                        item["deck"] = json!(project);
                    }
                    if let Some(difficulty) = &note.difficulty {
                        item["difficulty"] = json!(difficulty);
                    }
                    if let Some(created) = &note.created {
                        item["created_at"] = json!(created);
                    }
                    if let Some(updated) = &note.updated {
                        item["updated_at"] = json!(updated);
                    }
                    item
                })
                .collect(),
        );
        let (mut rows, issues, rates) = normalize(&payload).map_err(ApiError::bad_request)?;
        for row in &mut rows {
            if let Some(note) = notes.get(row.index - 1) {
                row.uid = note.uid.clone();
                row.attachments = note.attachments.clone();
            }
        }
        let request = ImportRequest {
            payload: Value::Null,
            per_day,
            default_deck: None,
            tz_offset_minutes: 0,
            dry_run,
            paused: status == Status::Paused,
            in_review: status != Status::NoteOnly,
        };
        let (plan, result) = plan_import(&mut tx, rows, issues, rates, &request).await?;
        if !dry_run && !plan.kept.is_empty() {
            execute_plan(&mut tx, plan).await?;
        }
        match total.as_mut() {
            Some(sum) => add(sum, result),
            None => total = Some(result),
        }
    }
    tx.commit().await?;
    let mut result = total.unwrap_or(ImportResult {
        dry_run,
        notes_created: 0,
        duplicates_skipped: 0,
        invalid_skipped: 0,
        new_decks: 0,
        new_tags: 0,
        decks: vec![],
        first_due: None,
        last_due: None,
        due_today: 0,
        days_span: 0,
        paused: false,
        note_only: false,
        restored_reviews: 0,
        issues: vec![],
        issues_truncated: false,
        warnings: vec![],
    });
    result.invalid_skipped += skipped.len();
    result.issues.extend(skipped);
    Ok(result)
}
