use std::collections::VecDeque;
use std::fmt::Write;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

use axum::extract::State;
use axum::routing::post;
use axum::{Json, Router};
use regex::Regex;
use serde::{Deserialize, Serialize};
use tracing::field::{Field, Visit};
use tracing::{Event, Level, Subscriber};
use tracing_subscriber::Layer;
use tracing_subscriber::layer::Context;

use crate::auth::effective_mode;
use crate::error::{ApiResult, Body};
use crate::state::AppState;
use crate::time::Ts;

pub const BANNER_TARGET: &str = "banner";
const CAPACITY: usize = 100;
const MAX_MESSAGE: usize = 300;

#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
pub struct Entry {
    pub at: String,
    pub level: String,
    pub message: String,
}

#[derive(Default)]
struct Log {
    entries: VecDeque<Entry>,
    file: Option<PathBuf>,
}

fn log() -> &'static Mutex<Log> {
    static LOG: OnceLock<Mutex<Log>> = OnceLock::new();
    LOG.get_or_init(Mutex::default)
}

fn rules() -> &'static [(Regex, &'static str)] {
    static RULES: OnceLock<Vec<(Regex, &'static str)>> = OnceLock::new();
    RULES.get_or_init(|| {
        [
            (
                r"(?i)(password|passwd|secret|token|api[_-]?key)(\s*[:=]\s*)\S+",
                "${1}${2}<secret>",
            ),
            (r"(?i)bearer\s+\S+", "Bearer <secret>"),
            (r"ALLOWED_EMAILS: .*", "ALLOWED_EMAILS: <user>"),
            (r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", "<email>"),
            (r#"(?i)\b[a-z][a-z0-9+.-]*://[^\s"'<>)]+"#, "<url>"),
            (
                r#"(/Users|/home|/var|/private|/data|/tmp|/Volumes|/mnt|/srv)/[^"':\n]*"#,
                "<path>",
            ),
            (r#"\b[A-Za-z]:\\[^"'\n]*"#, "<path>"),
            (r#""(?:\\.|[^"\\\n])*""#, "\"…\""),
            (r"`[^`\n]*`", "`…`"),
            (r"(^|[\s=(\[])'[^'\n]*'", "${1}'…'"),
            (r"\b(?:\d{1,3}\.){3}\d{1,3}\b", "<ip>"),
            (r"\b[A-Za-z0-9_\-]*\d[A-Za-z0-9_\-]{23,}\b", "<id>"),
        ]
        .into_iter()
        .map(|(pattern, with)| (Regex::new(pattern).expect("redaction rule"), with))
        .collect()
    })
}

pub fn redact(message: &str) -> String {
    let mut text = message.trim().to_string();
    for (rule, with) in rules() {
        text = rule.replace_all(&text, *with).into_owned();
    }
    match text.char_indices().nth(MAX_MESSAGE) {
        Some((end, _)) => format!("{}…", &text[..end]),
        None => text,
    }
}

pub fn persist_to(file: PathBuf) {
    let mut log = log().lock().unwrap_or_else(|e| e.into_inner());
    if let Ok(text) = std::fs::read_to_string(&file) {
        let mut stored: VecDeque<Entry> = text
            .lines()
            .filter_map(|line| serde_json::from_str(line).ok())
            .collect();
        stored.extend(log.entries.drain(..));
        while stored.len() > CAPACITY {
            stored.pop_front();
        }
        log.entries = stored;
    }
    log.file = Some(file);
}

pub fn record(level: &str, message: &str) {
    let mut log = log().lock().unwrap_or_else(|e| e.into_inner());
    log.entries.push_back(Entry {
        at: Ts::now().to_string(),
        level: level.to_string(),
        message: redact(message),
    });
    while log.entries.len() > CAPACITY {
        log.entries.pop_front();
    }
    if let Some(file) = &log.file {
        let mut text = String::new();
        for entry in &log.entries {
            if let Ok(line) = serde_json::to_string(entry) {
                let _ = writeln!(text, "{line}");
            }
        }
        let _ = std::fs::write(file, text);
    }
}

pub fn entries() -> Vec<Entry> {
    let log = log().lock().unwrap_or_else(|e| e.into_inner());
    log.entries.iter().cloned().collect()
}

#[derive(Default)]
struct Message(String);

impl Visit for Message {
    fn record_debug(&mut self, field: &Field, value: &dyn std::fmt::Debug) {
        if field.name() == "message" {
            let _ = write!(self.0, "{value:?}");
        }
    }
}

pub struct Capture;

impl<S: Subscriber> Layer<S> for Capture {
    fn on_event(&self, event: &Event<'_>, _context: Context<'_, S>) {
        let metadata = event.metadata();
        if *metadata.level() > Level::WARN || metadata.target() == BANNER_TARGET {
            return;
        }
        let mut message = Message::default();
        event.record(&mut message);
        record(metadata.level().as_str(), &message.0);
    }
}

const MAX_CLIENT_ENTRIES: usize = 50;

#[derive(Deserialize, Default)]
#[serde(default)]
struct Client {
    app: String,
    entries: Vec<Entry>,
}

#[derive(Serialize)]
struct Report {
    report: String,
}

fn clip(value: &str, length: usize) -> String {
    redact(&value.replace('\n', " "))
        .chars()
        .take(length)
        .collect()
}

fn lines(out: &mut String, title: &str, entries: &[Entry]) {
    let _ = writeln!(out, "\n{title} ({})", entries.len());
    if entries.is_empty() {
        let _ = writeln!(out, "none recorded");
    }
    for entry in entries {
        let _ = writeln!(
            out,
            "{} {} {}",
            clip(&entry.at, 26),
            clip(&entry.level, 12),
            clip(&entry.message, MAX_MESSAGE + 1)
        );
    }
}

async fn report(
    State(state): State<AppState>,
    Body(client): Body<Client>,
) -> ApiResult<Json<Report>> {
    let mut conn = state.db.acquire().await?;
    let notes: i64 = sqlx::query_scalar("SELECT count(*) FROM notes WHERE deleted_at IS NULL")
        .fetch_one(&mut *conn)
        .await?;
    let syncs: i64 = sqlx::query_scalar(
        "SELECT (SELECT count(*) FROM sync_remote) + (SELECT count(*) FROM vault_sync)",
    )
    .fetch_one(&mut *conn)
    .await?;
    let mode = serde_json::to_value(effective_mode(&state, &mut conn).await?)
        .ok()
        .and_then(|value| value.as_str().map(str::to_string))
        .unwrap_or_default();
    let mut out = String::new();
    let _ = writeln!(
        out,
        "Notes Again diagnostics\nServer {} on {} {}\nApp {}\nSign-in {mode}, sync {}\n\
         Library {notes} notes, {:.1} MB, SQLite {}",
        env!("CARGO_PKG_VERSION"),
        std::env::consts::OS,
        std::env::consts::ARCH,
        clip(&client.app, 80),
        if syncs > 0 { "on" } else { "off" },
        crate::system::database_size(&state.config.db_path) as f64 / 1_048_576.0,
        crate::db::sqlite_version(&state.db).await?,
    );
    lines(&mut out, "Server warnings and errors", &entries());
    let recent = client.entries.len().saturating_sub(MAX_CLIENT_ENTRIES);
    lines(&mut out, "App errors", &client.entries[recent..]);
    Ok(Json(Report { report: out }))
}

pub fn router() -> Router<AppState> {
    Router::new().route("/diagnostics", post(report))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_never_carry_secrets_people_or_note_text() {
        for (raw, leaked) in [
            ("username: admin\n  password: hunter2horse", "hunter2horse"),
            ("sent Authorization: Bearer abc.def.ghi", "abc.def.ghi"),
            ("Rejected sign-in from jane@example.com", "jane@example.com"),
            ("from a user not in ALLOWED_EMAILS: jdoe", "jdoe"),
            (
                "Sync with https://notes.home.lan:8000/x?token=abc failed",
                "home.lan",
            ),
            (
                "open /Users/jane/Library/Application Support/n.db failed",
                "jane",
            ),
            ("open C:\\Users\\Jane Doe\\n.db failed", "Jane"),
            ("invalid type: string \"My private note\"", "private"),
            ("couldn't read 'Diary entry' now", "Diary"),
            ("peer 192.168.1.20 refused", "192.168.1.20"),
            (
                "key na_0123456789abcdefghijklmnopqrstuv",
                "0123456789abcdef",
            ),
        ] {
            let clean = redact(raw);
            assert!(!clean.contains(leaked), "{raw} -> {clean}");
        }
        assert_eq!(
            redact("Couldn't open the database: disk I/O error"),
            "Couldn't open the database: disk I/O error"
        );
        assert_eq!(redact(&"é".repeat(500)).chars().count(), 301);
    }
}
