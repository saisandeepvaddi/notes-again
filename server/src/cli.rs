use std::io::{IsTerminal, Read};
use std::net::SocketAddr;
use std::path::{Path, PathBuf};

use axum::body::{Body, Bytes};
use axum::extract::ConnectInfo;
use axum::http::{Method, Request, header};
use clap::{Args, Parser, Subcommand};
use serde_json::{Value, json};
use tower::ServiceExt;

use crate::config::{AuthMode, Config, PROJECT_NAME, app_dir};
use crate::state::AppState;

const DESKTOP_ID: &str = "com.notesagain.desktop";
pub const COMMAND: &str = "notesagain";
const VERSION: &str = match option_env!("NOTESAGAIN_VERSION") {
    Some(version) => version,
    None => env!("CARGO_PKG_VERSION"),
};

#[derive(Parser)]
#[command(
    name = "notesagain",
    version = VERSION,
    about = "Work with your Notes Again library from the terminal",
    after_help = "Examples:\n  notesagain notes/idea.md\n  notesagain search binary tree\n  git log -5 | notesagain new \"This week\"\n  notesagain import ~/Documents/vault --dry-run\n  notesagain export ~/notes-backup.zip"
)]
struct Cli {
    #[arg(
        long,
        global = true,
        help = "Use this library file instead of the app's"
    )]
    db: Option<PathBuf>,
    #[command(subcommand)]
    command: Option<Command>,
    #[arg(help = "Markdown files, note ids or notesagain:// links to open in the app")]
    targets: Vec<String>,
}

#[derive(Subcommand)]
enum Command {
    #[command(about = "Open files, notes or links in the app")]
    Open { targets: Vec<String> },
    #[command(about = "Create a note; the text comes from --file or standard input")]
    New(NewArgs),
    #[command(about = "List notes")]
    List {
        #[arg(short, long)]
        project: Option<String>,
        #[arg(long, help = "Only notes due for review")]
        due: bool,
        #[arg(short = 'n', long, default_value_t = 30)]
        limit: i64,
        #[arg(long)]
        json: bool,
    },
    #[command(about = "Search titles and text")]
    Search {
        #[arg(required = true)]
        words: Vec<String>,
        #[arg(short = 'n', long, default_value_t = 20)]
        limit: i64,
        #[arg(long)]
        json: bool,
    },
    #[command(about = "Print a note as Markdown")]
    Show { note: String },
    #[command(about = "Import Markdown files, folders, ZIP or JSON exports")]
    Import {
        #[arg(required = true)]
        paths: Vec<PathBuf>,
        #[arg(long, help = "Report what would happen without changing anything")]
        dry_run: bool,
        #[arg(
            long,
            default_value_t = 10,
            help = "New reviews a day; 0 makes them all due now"
        )]
        per_day: i64,
    },
    #[command(about = "Export to a .zip of Markdown, a .json file or an empty folder")]
    Export {
        destination: PathBuf,
        #[arg(short, long)]
        project: Option<String>,
    },
    #[command(about = "Save a snapshot of the library")]
    Backup,
    #[command(about = "Show which library file is used")]
    Where,
    #[command(about = "Put the notesagain command on your PATH")]
    InstallCli {
        #[arg(long)]
        dir: Option<PathBuf>,
    },
}

#[derive(Args)]
struct NewArgs {
    title: String,
    #[arg(short, long)]
    file: Option<PathBuf>,
    #[arg(short, long)]
    project: Option<String>,
    #[arg(short, long = "tag")]
    tags: Vec<String>,
    #[arg(long, help = "Schedule it for review")]
    review: bool,
    #[arg(long, help = "Open it in the app afterwards")]
    open: bool,
}

#[derive(Debug, Default, PartialEq)]
pub struct Report {
    pub output: String,
    pub open: Vec<String>,
    pub launch: bool,
}

impl Report {
    fn text(output: impl Into<String>) -> Report {
        Report {
            output: output.into(),
            ..Report::default()
        }
    }
}

pub fn wants_cli(args: &[String]) -> bool {
    let invoked_as = args
        .first()
        .and_then(|arg| Path::new(arg).file_stem())
        .and_then(|stem| stem.to_str());
    invoked_as == Some(COMMAND) || args.get(1).is_some_and(|arg| arg == "install-cli")
}

pub fn library_path() -> PathBuf {
    if let Some(path) = std::env::var_os("DB_PATH").filter(|value| !value.is_empty()) {
        return path.into();
    }
    let desktop_dir = if cfg!(windows) {
        std::env::var_os("APPDATA")
            .map(|base| PathBuf::from(base).join(DESKTOP_ID))
            .unwrap_or_else(|| app_dir(DESKTOP_ID))
    } else {
        app_dir(DESKTOP_ID)
    };
    let desktop = desktop_dir.join(format!("{PROJECT_NAME}.db"));
    if desktop.is_file() {
        desktop
    } else {
        crate::config::default_db_path()
    }
}

struct Library {
    state: AppState,
    router: axum::Router,
}

impl Library {
    async fn open(path: &Path) -> Result<Library, String> {
        if !path.is_file() {
            return Err(format!(
                "No library at {}. Open Notes Again once, or pass --db.",
                path.display()
            ));
        }
        crate::init_crypto();
        let pool = crate::db::open(path)
            .await
            .map_err(|e| format!("Couldn't open the library: {e}"))?;
        let mut config = Config::desktop(path.to_path_buf(), PathBuf::new(), String::new());
        config.auth_mode = AuthMode::None;
        config.desktop_secret = None;
        let state = AppState::new(pool, config);
        match crate::backups::load_backup_dir(&state.db).await {
            Ok(dir) => *state.backup_dir_override.write().unwrap() = dir,
            Err(error) => return Err(format!("Couldn't read the library settings: {error}")),
        }
        Ok(Library {
            router: crate::app::router(state.clone()),
            state,
        })
    }

    async fn send(
        &self,
        method: Method,
        path: &str,
        content_type: &str,
        body: Vec<u8>,
    ) -> Result<Bytes, String> {
        let mut request = Request::builder()
            .method(method)
            .uri(path)
            .header(header::CONTENT_TYPE, content_type)
            .header(header::HOST, "127.0.0.1")
            .body(Body::from(body))
            .map_err(|e| e.to_string())?;
        request
            .extensions_mut()
            .insert(ConnectInfo(SocketAddr::from(([127, 0, 0, 1], 1))));
        let response = self
            .router
            .clone()
            .oneshot(request)
            .await
            .map_err(|e| e.to_string())?;
        let status = response.status();
        let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .map_err(|e| e.to_string())?;
        if status.is_success() {
            return Ok(bytes);
        }
        let detail = serde_json::from_slice::<Value>(&bytes)
            .ok()
            .and_then(|value| {
                ["detail", "message"]
                    .iter()
                    .find_map(|key| value[*key].as_str().map(str::to_string))
            })
            .unwrap_or_else(|| format!("Request failed ({status})."));
        Err(detail)
    }

    async fn get(&self, path: &str) -> Result<Value, String> {
        let bytes = self
            .send(Method::GET, path, "application/json", vec![])
            .await?;
        serde_json::from_slice(&bytes).map_err(|e| e.to_string())
    }

    async fn post(&self, path: &str, body: &Value) -> Result<Bytes, String> {
        self.send(
            Method::POST,
            path,
            "application/json",
            body.to_string().into_bytes(),
        )
        .await
    }

    async fn group_id(&self, kind: &str, name: &str, create: bool) -> Result<i64, String> {
        let list = self.get(&format!("/api/{kind}/list")).await?;
        let found = list.as_array().into_iter().flatten().find(|item| {
            item["name"]
                .as_str()
                .is_some_and(|n| n.to_lowercase() == name.trim().to_lowercase())
        });
        if let Some(id) = found.and_then(|item| item["id"].as_i64()) {
            return Ok(id);
        }
        if !create {
            return Err(format!(
                "No {} named \"{name}\".",
                kind.trim_end_matches('s')
            ));
        }
        let bytes = self
            .post(&format!("/api/{kind}/create"), &json!({ "name": name }))
            .await?;
        serde_json::from_slice::<Value>(&bytes)
            .ok()
            .and_then(|value| value["id"].as_i64())
            .ok_or_else(|| "The library returned no id.".to_string())
    }

    async fn find_note(&self, note: &str) -> Result<(i64, String), String> {
        let reference = note.trim_start_matches("note:");
        let row: Option<(i64, String)> = sqlx::query_as(
            "SELECT id, uid FROM notes WHERE deleted_at IS NULL AND (uid = ?1 OR CAST(id AS TEXT) = ?1) \
             ORDER BY uid = ?1 DESC LIMIT 1",
        )
        .bind(reference)
        .fetch_optional(&self.state.db)
        .await
        .map_err(|e| e.to_string())?;
        row.ok_or_else(|| format!("No such file or note: {note}"))
    }
}

fn is_text_file(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| {
            ["md", "markdown", "txt"]
                .iter()
                .any(|known| ext.eq_ignore_ascii_case(known))
        })
}

async fn open_targets(db: &Path, cwd: &Path, targets: &[String]) -> Result<Report, String> {
    let mut open = vec![];
    for target in targets {
        if target.to_ascii_lowercase().starts_with("notesagain://") {
            open.push(target.clone());
            continue;
        }
        let path = cwd.join(target);
        if path.is_file() {
            if !is_text_file(&path) {
                return Err(format!("Only .md, .markdown and .txt files open: {target}"));
            }
            let full = std::path::absolute(&path).map_err(|e| e.to_string())?;
            open.push(full.display().to_string());
        } else if is_text_file(&path) {
            return Err(format!("No such file: {target}"));
        } else {
            let (_, uid) = Library::open(db).await?.find_note(target).await?;
            open.push(format!("notesagain://note/{uid}"));
        }
    }
    Ok(Report {
        launch: true,
        open,
        output: String::new(),
    })
}

fn line(note: &Value, title: &str) -> String {
    let id = note["id"].as_i64().unwrap_or_default();
    let title = note[title].as_str().unwrap_or_default();
    match note["project"]["name"].as_str() {
        Some(project) => format!("{id:>6}  {title}  [{project}]\n"),
        None => format!("{id:>6}  {title}\n"),
    }
}

fn lines(notes: &Value, title: &str, json: bool) -> Result<Report, String> {
    if json {
        return serde_json::to_string_pretty(notes)
            .map(|text| Report::text(text + "\n"))
            .map_err(|e| e.to_string());
    }
    let text: String = notes
        .as_array()
        .into_iter()
        .flatten()
        .map(|note| line(note, title))
        .collect();
    Ok(Report::text(if text.is_empty() {
        "No notes.\n".to_string()
    } else {
        text
    }))
}

async fn new_note(
    library: &Library,
    cwd: &Path,
    args: NewArgs,
    stdin: Option<String>,
) -> Result<Report, String> {
    let content = match &args.file {
        Some(file) => std::fs::read_to_string(cwd.join(file))
            .map_err(|e| format!("Couldn't read {}: {e}", file.display()))?,
        None => stdin.unwrap_or_default(),
    };
    let project = match &args.project {
        Some(name) => Some(library.group_id("projects", name, true).await?),
        None => None,
    };
    let mut tags = vec![];
    for tag in &args.tags {
        tags.push(library.group_id("tags", tag, true).await?);
    }
    let body = json!({
        "name": args.title,
        "content": content,
        "project_id": project,
        "tag_ids": tags,
        "in_review": args.review,
        "difficulty": args.review.then_some("medium"),
    });
    let bytes = library.post("/api/notes/create", &body).await?;
    let note: Value = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    let id = note["id"].as_i64().unwrap_or_default();
    let open: Vec<String> = args
        .open
        .then(|| {
            format!(
                "notesagain://note/{}",
                note["uid"].as_str().unwrap_or_default()
            )
        })
        .into_iter()
        .collect();
    Ok(Report {
        output: format!("Created note {id}.\n"),
        launch: !open.is_empty(),
        open,
    })
}

fn add_folder(
    zip: &mut crate::zip::ZipWriter,
    root: &Path,
    folder: &Path,
) -> Result<usize, String> {
    let mut entries: Vec<PathBuf> = std::fs::read_dir(folder)
        .map_err(|e| format!("Couldn't read {}: {e}", folder.display()))?
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .collect();
    entries.sort();
    let mut notes = 0;
    for path in entries {
        let hidden = path
            .file_name()
            .and_then(|n| n.to_str())
            .is_none_or(|n| n.starts_with('.'));
        let Ok(kind) = std::fs::symlink_metadata(&path) else {
            continue;
        };
        if hidden || kind.is_symlink() {
            continue;
        }
        if kind.is_dir() {
            notes += add_folder(zip, root, &path)?;
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(str::to_ascii_lowercase)
            .unwrap_or_default();
        let note = ["md", "markdown"].contains(&ext.as_str());
        if note || ["png", "jpg", "jpeg", "gif", "webp", "pdf"].contains(&ext.as_str()) {
            let name = path
                .strip_prefix(root)
                .map_err(|e| e.to_string())?
                .to_string_lossy()
                .replace('\\', "/");
            let data = std::fs::read(&path).map_err(|e| e.to_string())?;
            zip.add(&name, &data);
            notes += usize::from(note);
        }
    }
    Ok(notes)
}

fn add_file(zip: &mut crate::zip::ZipWriter, file: &Path) -> Result<(), String> {
    let text = std::fs::read_to_string(file)
        .map_err(|e| format!("Couldn't read {}: {e}", file.display()))?;
    let name = file
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("That file has no name.")?;
    let name = if name.to_ascii_lowercase().ends_with(".txt") {
        format!("{name}.md")
    } else {
        name.to_string()
    };
    zip.add(&name, text.as_bytes());
    let folder = file.parent().unwrap_or(Path::new("."));
    let links = regex::Regex::new(r"\]\(<?([^)>\s]+)").map_err(|e| e.to_string())?;
    for found in links.captures_iter(&text) {
        let link = percent_encoding::percent_decode_str(&found[1]).decode_utf8_lossy();
        let link = link.trim_start_matches("./");
        let inside = Path::new(link)
            .components()
            .all(|part| matches!(part, std::path::Component::Normal(_)));
        let path = folder.join(link);
        if inside && path.is_file() && !is_text_file(&path) {
            zip.add(link, &std::fs::read(path).map_err(|e| e.to_string())?);
        }
    }
    Ok(())
}

fn summary(source: &Path, bytes: &Bytes) -> Result<String, String> {
    let result: Value = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
    let count = |key: &str| result[key].as_i64().unwrap_or_default();
    let verb = if result["dry_run"].as_bool() == Some(true) {
        "would import"
    } else {
        "imported"
    };
    let mut text = format!(
        "{}: {verb} {} notes, {} duplicates and {} invalid skipped.\n",
        source.display(),
        count("notes_created"),
        count("duplicates_skipped"),
        count("invalid_skipped"),
    );
    for issue in result["issues"].as_array().into_iter().flatten().take(10) {
        text.push_str(&format!(
            "  {}: {}\n",
            issue["name"].as_str().unwrap_or("(unnamed)"),
            issue["reason"].as_str().unwrap_or_default()
        ));
    }
    Ok(text)
}

async fn import(
    library: &Library,
    cwd: &Path,
    paths: &[PathBuf],
    dry_run: bool,
    per_day: i64,
) -> Result<Report, String> {
    let mut output = String::new();
    for given in paths {
        let path = cwd.join(given);
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(str::to_ascii_lowercase)
            .unwrap_or_default();
        let bytes = if path.is_file() && ext == "json" {
            let text = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
            let payload: Value = serde_json::from_str(&text)
                .map_err(|e| format!("{} is not valid JSON: {e}", given.display()))?;
            let minutes_west = -chrono::Local::now().offset().local_minus_utc() / 60;
            library
                .post(
                    "/api/import/notes",
                    &json!({
                        "payload": payload,
                        "per_day": per_day,
                        "dry_run": dry_run,
                        "tz_offset_minutes": minutes_west,
                    }),
                )
                .await?
        } else {
            let archive = if path.is_file() && ext == "zip" {
                std::fs::read(&path).map_err(|e| e.to_string())?
            } else {
                let mut zip = crate::zip::ZipWriter::new();
                if path.is_dir() {
                    if add_folder(&mut zip, &path, &path)? == 0 {
                        return Err(format!("No Markdown files in {}.", given.display()));
                    }
                } else if path.is_file() && is_text_file(&path) {
                    add_file(&mut zip, &path)?;
                } else {
                    return Err(format!(
                        "Can't import {}: expected a folder, .md, .zip or .json.",
                        given.display()
                    ));
                }
                zip.finish()
            };
            library
                .send(
                    Method::POST,
                    &format!("/api/import/files?dry_run={dry_run}&per_day={per_day}"),
                    "application/zip",
                    archive,
                )
                .await?
        };
        output.push_str(&summary(given, &bytes)?);
    }
    Ok(Report::text(output))
}

async fn export(
    library: &Library,
    cwd: &Path,
    destination: &Path,
    project: Option<&str>,
) -> Result<Report, String> {
    let target = cwd.join(destination);
    let ext = target
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    let options = match project {
        Some(name) => json!({ "project_ids": [library.group_id("projects", name, false).await?] }),
        None => {
            let list = library.get("/api/projects/list").await?;
            let ids: Vec<i64> = list
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|item| item["id"].as_i64())
                .collect();
            json!({ "project_ids": ids, "include_no_project": true })
        }
    };
    let file = ext == "json" || ext == "zip";
    let occupied = if file {
        target.exists()
    } else {
        target.is_file()
            || std::fs::read_dir(&target).is_ok_and(|mut entries| entries.next().is_some())
    };
    if occupied {
        return Err(format!(
            "{} already exists; choose a new name.",
            destination.display()
        ));
    }
    let endpoint = if ext == "json" {
        "/api/export/notes"
    } else {
        "/api/export/files"
    };
    let bytes = library.post(endpoint, &options).await?;
    if file {
        std::fs::write(&target, &bytes).map_err(|e| e.to_string())?;
    } else {
        std::fs::create_dir_all(&target).map_err(|e| e.to_string())?;
        zip::ZipArchive::new(std::io::Cursor::new(bytes))
            .and_then(|mut archive| archive.extract(&target))
            .map_err(|e| e.to_string())?;
    }
    Ok(Report::text(format!(
        "Exported to {}.\n",
        destination.display()
    )))
}

#[cfg(unix)]
pub fn link_command(exe: &Path, folder: &Path) -> std::io::Result<PathBuf> {
    let link = folder.join(COMMAND);
    match std::fs::symlink_metadata(&link) {
        Ok(meta) if meta.is_symlink() => std::fs::remove_file(&link)?,
        Ok(_) => {
            return Err(std::io::Error::new(
                std::io::ErrorKind::AlreadyExists,
                format!("{} exists and is not a link.", link.display()),
            ));
        }
        Err(_) => std::fs::create_dir_all(folder)?,
    }
    std::os::unix::fs::symlink(exe, &link)?;
    Ok(link)
}

#[cfg(unix)]
fn install(dir: Option<PathBuf>) -> Result<Report, String> {
    let exe = std::env::current_exe()
        .and_then(std::fs::canonicalize)
        .map_err(|e| e.to_string())?;
    let home = std::env::var_os("HOME").map(PathBuf::from);
    let choices: Vec<PathBuf> = match dir {
        Some(dir) => vec![dir],
        None => [
            Some(PathBuf::from("/usr/local/bin")),
            home.map(|home| home.join(".local").join("bin")),
        ]
        .into_iter()
        .flatten()
        .collect(),
    };
    let mut failure = "No folder to install into.".to_string();
    for folder in choices {
        match link_command(&exe, &folder) {
            Ok(link) => {
                let on_path = std::env::var_os("PATH")
                    .is_some_and(|paths| std::env::split_paths(&paths).any(|p| p == folder));
                let hint = if on_path {
                    String::new()
                } else {
                    format!("Add {} to your PATH.\n", folder.display())
                };
                return Ok(Report::text(format!(
                    "Installed {}.\n{hint}",
                    link.display()
                )));
            }
            Err(error) => failure = format!("Couldn't install into {}: {error}", folder.display()),
        }
    }
    Err(failure)
}

#[cfg(not(unix))]
fn install(_dir: Option<PathBuf>) -> Result<Report, String> {
    Err("install-cli works on macOS and Linux.".to_string())
}

pub async fn execute(
    args: Vec<String>,
    cwd: &Path,
    stdin: impl FnOnce() -> Option<String>,
) -> Result<Report, String> {
    let cli = match Cli::try_parse_from(args) {
        Ok(cli) => cli,
        Err(error) if error.use_stderr() => return Err(error.to_string()),
        Err(help) => return Ok(Report::text(help.to_string())),
    };
    let db = cli
        .db
        .map(|path| cwd.join(path))
        .unwrap_or_else(library_path);
    let Some(command) = cli.command else {
        return open_targets(&db, cwd, &cli.targets).await;
    };
    match command {
        Command::Open { targets } => open_targets(&db, cwd, &targets).await,
        Command::InstallCli { dir } => install(dir),
        Command::Where => Ok(Report::text(format!("{}\n", db.display()))),
        command => {
            let library = Library::open(&db).await?;
            let report = run_on(&library, cwd, command, stdin).await;
            library.state.db.close().await;
            report
        }
    }
}

async fn run_on(
    library: &Library,
    cwd: &Path,
    command: Command,
    stdin: impl FnOnce() -> Option<String>,
) -> Result<Report, String> {
    match command {
        Command::New(args) => {
            let piped = if args.file.is_none() { stdin() } else { None };
            new_note(library, cwd, args, piped).await
        }
        Command::List {
            project,
            due,
            limit,
            json,
        } => {
            let path = if due {
                format!("/api/notes/due?limit={limit}")
            } else {
                let filter = match project {
                    Some(name) => format!(
                        "&project_id={}",
                        library.group_id("projects", &name, false).await?
                    ),
                    None => String::new(),
                };
                format!("/api/notes/list?sort=created&order=desc&limit={limit}{filter}")
            };
            lines(&library.get(&path).await?["items"], "name", json)
        }
        Command::Search { words, limit, json } => {
            let query: String = url::form_urlencoded::Serializer::new(String::new())
                .append_pair("q", &words.join(" "))
                .append_pair("limit", &limit.to_string())
                .finish();
            let found = library.get(&format!("/api/search?{query}")).await?;
            lines(&found["notes"], "title", json)
        }
        Command::Show { note } => {
            let (id, _) = library.find_note(&note).await?;
            let bytes = library
                .send(
                    Method::GET,
                    &format!("/api/notes/{id}/markdown"),
                    "text/markdown",
                    vec![],
                )
                .await?;
            Ok(Report::text(String::from_utf8_lossy(&bytes).into_owned()))
        }
        Command::Import {
            paths,
            dry_run,
            per_day,
        } => import(library, cwd, &paths, dry_run, per_day).await,
        Command::Export {
            destination,
            project,
        } => export(library, cwd, &destination, project.as_deref()).await,
        Command::Backup => {
            let state = &library.state;
            let dir = state
                .backup_dir_override
                .read()
                .unwrap()
                .clone()
                .unwrap_or_else(|| state.config.backup_dir());
            let taken = crate::backups::create_snapshot(
                &state.db,
                &dir,
                state.config.backup_keep,
                &tokio::sync::Mutex::new(()),
            )
            .await?;
            Ok(Report::text(format!(
                "Snapshot written to {}.\n",
                taken.path.display()
            )))
        }
        Command::Open { .. } | Command::InstallCli { .. } | Command::Where => Ok(Report::default()),
    }
}

fn piped_input() -> Option<String> {
    let mut stdin = std::io::stdin();
    if stdin.is_terminal() {
        return None;
    }
    let mut text = String::new();
    stdin.read_to_string(&mut text).ok()?;
    Some(text)
}

pub fn launch_commands(app: &Path, targets: &[String]) -> Vec<(PathBuf, Vec<String>)> {
    let bundle = app.extension().is_some_and(|ext| ext == "app") || app.components().count() == 1;
    if cfg!(target_os = "macos") && bundle {
        let mut args = vec!["-a".to_string(), app.display().to_string()];
        args.extend(targets.iter().cloned());
        return vec![(PathBuf::from("/usr/bin/open"), args)];
    }
    if targets.is_empty() {
        return vec![(app.to_path_buf(), vec![])];
    }
    targets
        .iter()
        .map(|target| (app.to_path_buf(), vec![target.clone()]))
        .collect()
}

fn installed_app() -> PathBuf {
    if cfg!(target_os = "macos") {
        return "Notes Again".into();
    }
    if cfg!(windows)
        && let Some(local) = std::env::var_os("LOCALAPPDATA")
    {
        return PathBuf::from(local)
            .join("Notes Again")
            .join("notes-again-desktop.exe");
    }
    "notes-again-desktop".into()
}

fn launch(app: &Path, targets: &[String]) -> Result<(), String> {
    for (program, args) in launch_commands(app, targets) {
        std::process::Command::new(program)
            .args(args)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .map_err(|e| format!("Couldn't open the Notes Again desktop app: {e}"))?;
    }
    Ok(())
}

pub fn main(args: Vec<String>, app: Option<PathBuf>) -> i32 {
    let result = run(args).and_then(|report| {
        let _ = std::io::Write::write_all(&mut std::io::stdout(), report.output.as_bytes());
        if report.launch {
            launch(&app.unwrap_or_else(installed_app), &report.open)?;
        }
        Ok(())
    });
    match result {
        Ok(()) => 0,
        Err(error) => {
            eprintln!("{}", error.trim_end());
            1
        }
    }
}

fn run(args: Vec<String>) -> Result<Report, String> {
    let cwd = std::env::current_dir().map_err(|e| e.to_string())?;
    tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .map_err(|e| e.to_string())?
        .block_on(execute(args, &cwd, piped_input))
}
