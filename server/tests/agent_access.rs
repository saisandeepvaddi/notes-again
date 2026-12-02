mod common;

use std::path::Path;
use std::time::{Duration, SystemTime};

use common::*;
use notes_again_server::agent_access::{process_inbox, refresh_mirror};
use serde_json::json;

fn old(path: &Path, text: &[u8]) {
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, text).unwrap();
    let file = std::fs::File::options().write(true).open(path).unwrap();
    file.set_modified(SystemTime::now() - Duration::from_secs(60))
        .unwrap();
}

fn names(dir: &Path) -> Vec<String> {
    let mut found: Vec<String> = std::fs::read_dir(dir)
        .map(|entries| {
            entries
                .flatten()
                .map(|entry| entry.file_name().to_string_lossy().into_owned())
                .collect()
        })
        .unwrap_or_default();
    found.sort();
    found
}

#[tokio::test]
async fn inbox_files_become_notes_and_are_filed_away() {
    let app = TestApp::new().await;
    let dir = tempfile::tempdir().unwrap();
    let inbox = dir.path().join("Inbox");
    old(
        &inbox.join("plain.md"),
        b"# Plain idea\n\nJust some text from an agent.\n",
    );
    old(
        &inbox.join("Reading/with-folder.md"),
        b"---\ntags: [\"rust\", \"agents\"]\n---\n\n# From a folder\n\nBody\n",
    );
    old(
        &inbox.join("review.md"),
        b"---\ntitle: \"Review me\"\nstatus: in-review\ndifficulty: hard\nproject: Raft\n---\n\nWhat is a quorum?\n",
    );
    old(&inbox.join("broken.md"), &[0xff, 0xfe, 0x00, 0x41]);
    old(&inbox.join(".hidden.md"), b"# Hidden\n");
    std::fs::write(inbox.join("fresh.md"), b"# Still being written\n").unwrap();
    std::fs::write(inbox.join("notes.txt"), b"not markdown").unwrap();

    let outcomes = process_inbox(&app.state, &inbox).await;
    assert_eq!(outcomes.iter().filter(|o| o.error.is_none()).count(), 3);
    assert_eq!(outcomes.iter().filter(|o| o.error.is_some()).count(), 1);

    let list = app.get("/api/notes/list?limit=50").send().await.ok();
    let items = list["items"].as_array().unwrap();
    assert_eq!(items.len(), 3);
    let find = |name: &str| items.iter().find(|n| n["name"] == name).unwrap();
    let plain = find("Plain idea");
    assert_eq!(plain["in_review"], false);
    assert!(plain["project"].is_null());
    let folder = find("From a folder");
    assert_eq!(folder["project"]["name"], "Reading");
    assert_eq!(folder["in_review"], false);
    let mut tags: Vec<&str> = folder["tags"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|tag| tag["is_difficulty"] == false)
        .map(|tag| tag["name"].as_str().unwrap())
        .collect();
    tags.sort();
    assert_eq!(tags, ["agents", "rust"]);
    let review = find("Review me");
    assert_eq!(review["in_review"], true);
    assert_eq!(review["project"]["name"], "Raft");

    assert_eq!(names(&inbox.join(".imported")).len(), 3);
    let failed = names(&inbox.join(".failed"));
    assert_eq!(failed.len(), 2);
    assert!(failed.iter().any(|n| n.ends_with(".error.txt")));
    assert!(inbox.join("fresh.md").exists());
    assert!(inbox.join("notes.txt").exists());
    assert!(inbox.join(".hidden.md").exists());

    let again = process_inbox(&app.state, &inbox).await;
    assert!(again.is_empty());
}

#[tokio::test]
async fn a_file_whose_uid_is_already_in_the_library_is_refused_not_duplicated() {
    let app = TestApp::new().await;
    let dir = tempfile::tempdir().unwrap();
    let inbox = dir.path().join("Inbox");
    let note = app
        .note(json!({ "name": "Existing", "content": "body", "in_review": false }))
        .await;
    let uid = note["uid"].as_str().unwrap();
    old(
        &inbox.join("copy.md"),
        format!("---\nuid: \"{uid}\"\n---\n\n# Existing\n\nbody\n").as_bytes(),
    );
    let outcomes = process_inbox(&app.state, &inbox).await;
    assert_eq!(outcomes.len(), 1);
    assert!(outcomes[0].error.is_some());
    let list = app.get("/api/notes/list").send().await.ok();
    assert_eq!(list["items"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn the_library_mirror_follows_edits_moves_and_the_trash() {
    let app = TestApp::new().await;
    let dir = tempfile::tempdir().unwrap();
    let library = dir.path().join("Library");
    let project = app.project("Raft").await;
    let kept = app
        .note(json!({ "name": "Leader election", "content": "terms", "project_id": id(&project), "in_review": false }))
        .await;
    let gone = app
        .note(json!({ "name": "Loose thought", "content": "x", "in_review": false }))
        .await;

    assert_eq!(refresh_mirror(&app.state, &library).await.unwrap(), 2);
    assert!(library.join("README.md").exists());
    let raft = names(&library.join("Raft"));
    assert_eq!(raft.len(), 1);
    assert!(raft[0].starts_with("Leader-election-"));
    let text = std::fs::read_to_string(library.join("Raft").join(&raft[0])).unwrap();
    assert!(text.contains(kept["uid"].as_str().unwrap()));
    assert!(text.contains("terms"));
    assert_eq!(names(&library.join("No project")).len(), 1);

    app.patch(&format!("/api/notes/{}", id(&kept)))
        .json(json!({ "name": "Leader election", "content": "terms and votes" }))
        .send()
        .await
        .ok();
    app.delete(&format!("/api/notes/{}", id(&gone)))
        .send()
        .await;
    refresh_mirror(&app.state, &library).await.unwrap();
    let text = std::fs::read_to_string(library.join("Raft").join(&raft[0])).unwrap();
    assert!(text.contains("terms and votes"));
    assert!(!library.join("No project").exists());
}
