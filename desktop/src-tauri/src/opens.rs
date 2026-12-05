use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, State};

const MARKDOWN: [&str; 3] = ["md", "markdown", "txt"];

#[derive(Default)]
pub struct OpenQueue {
    items: Mutex<Vec<String>>,
    ready: AtomicBool,
    last: Mutex<Option<(String, Instant)>>,
}

fn looks_like_file(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .is_some_and(|ext| MARKDOWN.contains(&ext.to_ascii_lowercase().as_str()))
}

pub fn normalize(raw: &str, cwd: Option<&Path>) -> Option<String> {
    let raw = raw.trim();
    if raw.is_empty() || raw.starts_with('-') {
        return None;
    }
    if raw.to_ascii_lowercase().starts_with("notesagain://") {
        return Some(raw.to_string());
    }
    if raw.starts_with("file://") {
        return tauri::Url::parse(raw)
            .ok()
            .and_then(|url| url.to_file_path().ok())
            .filter(|path| looks_like_file(path))
            .map(|path| path.display().to_string());
    }
    let path = Path::new(raw);
    if !looks_like_file(path) {
        return None;
    }
    if path.is_absolute() {
        return Some(raw.to_string());
    }
    cwd.map(|dir| dir.join(path).display().to_string())
}

pub fn push(app: &AppHandle, raw: &str, cwd: Option<&Path>) {
    let Some(value) = normalize(raw, cwd) else {
        return;
    };
    let queue = app.state::<OpenQueue>();
    {
        let mut last = queue.last.lock().expect("last open");
        if let Some((previous, at)) = last.as_ref() {
            if *previous == value && at.elapsed() < Duration::from_secs(2) {
                return;
            }
        }
        *last = Some((value.clone(), Instant::now()));
    }
    if queue.ready.load(Ordering::SeqCst) {
        crate::show_main(app);
        let _ = app.emit("open-request", &value);
    } else {
        queue.items.lock().expect("open queue").push(value);
    }
}

#[tauri::command]
pub fn take_open_requests(queue: State<OpenQueue>) -> Vec<String> {
    queue.ready.store(true, Ordering::SeqCst);
    std::mem::take(&mut *queue.items.lock().expect("open queue"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_app_page_may_collect_pending_links() {
        let capability = include_str!("../capabilities/default.json");
        assert!(capability.contains("http://127.0.0.1:*"));
        assert!(capability.contains("\"allow-take-open-requests\""));
    }

    #[test]
    fn accepts_links_files_and_ignores_flags_and_other_types() {
        assert_eq!(
            normalize("notesagain://note/abc", None).as_deref(),
            Some("notesagain://note/abc")
        );
        assert_eq!(normalize("--flag", None), None);
        assert_eq!(normalize("/tmp/photo.png", None), None);
        assert_eq!(normalize("/tmp/a.MD", None).as_deref(), Some("/tmp/a.MD"));
        assert_eq!(
            normalize("a.md", Some(Path::new("/work"))).as_deref(),
            Some("/work/a.md")
        );
        assert_eq!(normalize("a.md", None), None);
        assert_eq!(
            normalize("file:///tmp/my%20notes.md", None).as_deref(),
            Some("/tmp/my notes.md")
        );
        assert_eq!(normalize("file:///tmp/x.exe", None), None);
    }
}
