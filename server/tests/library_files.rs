mod common;

use std::io::{Cursor, Read};

use common::*;
use serde_json::{Value, json};

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n-tiny-image-bytes";

fn entries(bytes: &[u8]) -> Vec<(String, Vec<u8>)> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
    (0..archive.len())
        .map(|i| {
            let mut file = archive.by_index(i).unwrap();
            let mut data = vec![];
            file.read_to_end(&mut data).unwrap();
            (file.name().unwrap().to_string(), data)
        })
        .collect()
}

async fn export(app: &TestApp) -> Vec<u8> {
    let response = app.post("/api/export/files").json(json!({})).send().await;
    assert_eq!(response.code(), 200);
    assert_eq!(
        response.header("content-type").as_deref(),
        Some("application/zip")
    );
    response.body
}

async fn import(app: &TestApp, zip: &[u8]) -> Value {
    app.post("/api/import/files")
        .raw("application/zip", zip.to_vec())
        .send()
        .await
        .ok()
}

async fn listing(app: &TestApp) -> Vec<Value> {
    app.get("/api/notes/list?page_size=100").send().await.ok()["items"]
        .as_array()
        .cloned()
        .unwrap_or_else(|| panic!("listing shape"))
}

#[tokio::test]
async fn a_library_exported_as_markdown_files_comes_back_intact() {
    let source = TestApp::new().await;
    let alpha = source.project("Alpha / Beta").await;
    let tag = source.tag("reading").await;
    let target = source
        .note(json!({"name": "Target note", "content": "Target body."}))
        .await;
    let target_uid = target["uid"].as_str().unwrap().to_string();
    let main = source
        .note(json!({
            "name": "Main note",
            "content": format!("Links to [Target note](note:{target_uid}).\n\nSecond paragraph with `code`."),
            "project_id": alpha["id"],
            "tag_ids": [tag["id"]],
            "difficulty": "hard",
        }))
        .await;
    let main_uid = main["uid"].as_str().unwrap().to_string();
    let attached = source
        .post(&format!("/api/notes/{}/attachments", id(&main)))
        .header("x-file-name", "picture one.png")
        .raw("application/octet-stream", PNG)
        .send()
        .await;
    assert_eq!(attached.code(), 201);
    let attachment_uid = attached.json()["uid"].as_str().unwrap().to_string();
    let content = format!(
        "{}\n\n![pic](attachment:{attachment_uid})",
        main["content"].as_str().unwrap()
    );
    source
        .patch(&format!("/api/notes/{}", id(&main)))
        .json(json!({"name": "Main note", "content": content}))
        .send()
        .await
        .ok();
    let only = source
        .note(json!({"name": "Plain page", "content": "Only text.", "in_review": false}))
        .await;
    let paused = source
        .note(json!({"name": "Paused page", "content": "Wait.", "paused": true}))
        .await;

    let zip = export(&source).await;
    let files = entries(&zip);
    let names: Vec<&str> = files.iter().map(|(name, _)| name.as_str()).collect();
    assert!(
        names
            .iter()
            .any(|n| n.starts_with("Alpha  Beta/") && n.ends_with("Main-note.md")),
        "{names:?}"
    );
    assert!(
        names
            .iter()
            .any(|n| n.starts_with("No project/") && n.ends_with("Plain-page.md"))
    );
    assert!(
        names
            .iter()
            .any(|n| n.starts_with("attachments/") && n.ends_with("picture one.png"))
    );
    let main_file = files
        .iter()
        .find(|(name, _)| name.ends_with("Main-note.md"))
        .map(|(_, data)| String::from_utf8(data.clone()).unwrap())
        .unwrap();
    assert!(main_file.contains(&format!("uid: \"{main_uid}\"")));
    assert!(main_file.contains("tags: [\"reading\"]"));
    assert!(main_file.contains("difficulty: hard"));
    assert!(main_file.contains("](../attachments/"), "{main_file}");
    assert!(!main_file.contains("attachment:"));

    let fresh = TestApp::new().await;
    let result = import(&fresh, &zip).await;
    assert_eq!(result["notes_created"], 4, "{result}");
    let notes = listing(&fresh).await;
    let by_name = |name: &str| {
        notes
            .iter()
            .find(|n| n["name"] == name)
            .cloned()
            .unwrap_or_else(|| panic!("no {name}"))
    };

    let main_copy = by_name("Main note");
    assert_eq!(main_copy["uid"], main_uid.as_str());
    assert_eq!(by_name("Target note")["uid"], target_uid.as_str());
    assert!(
        main_copy["content"]
            .as_str()
            .unwrap()
            .contains(&format!("(note:{target_uid})"))
    );
    assert_eq!(main_copy["project"]["name"], "Alpha / Beta");
    let tag_names: Vec<&str> = main_copy["tags"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["name"].as_str().unwrap())
        .collect();
    assert!(
        tag_names.contains(&"reading") && tag_names.contains(&"Hard"),
        "{tag_names:?}"
    );
    assert_eq!(by_name("Plain page")["in_review"], false);
    assert!(!by_name("Paused page")["paused_at"].is_null());
    let _ = (only, paused);

    let link = main_copy["content"].as_str().unwrap();
    let new_uid = link
        .split("(attachment:")
        .nth(1)
        .and_then(|rest| rest.split(')').next())
        .unwrap();
    let file = fresh
        .get(&format!("/api/attachments/{new_uid}/file"))
        .send()
        .await;
    assert_eq!(file.code(), 200);
    assert_eq!(file.body, PNG);

    let again = import(&fresh, &zip).await;
    assert_eq!(again["notes_created"], 0, "{again}");
    assert_eq!(listing(&fresh).await.len(), 4);
}

#[tokio::test]
async fn a_zip_of_ordinary_markdown_files_imports_and_bad_zips_are_refused() {
    let app = TestApp::new().await;
    let mut writer = notes_again_server::zip::ZipWriter::new();
    writer
        .add("Ideas/first idea.md", b"# First idea\n\nBody one.\n")
        .unwrap();
    writer
        .add(
            "loose.md",
            b"---\nsource_url: \"https://e.com\"\n---\n\nNo heading here.",
        )
        .unwrap();
    writer.add("notes.txt", b"ignored").unwrap();
    let zip = writer.finish().unwrap();
    let result = import(&app, &zip).await;
    assert_eq!(result["notes_created"], 2, "{result}");
    let notes = listing(&app).await;
    let first = notes.iter().find(|n| n["name"] == "First idea").unwrap();
    assert_eq!(first["project"]["name"], "Ideas");
    let loose = notes.iter().find(|n| n["name"] == "loose").unwrap();
    assert!(
        loose["content"]
            .as_str()
            .unwrap()
            .starts_with("---\nsource_url: \"https://e.com\"\n---")
    );
    assert!(
        loose["content"]
            .as_str()
            .unwrap()
            .contains("No heading here.")
    );

    let junk = app
        .post("/api/import/files")
        .raw("application/zip", b"not a zip".to_vec())
        .send()
        .await;
    assert_eq!(junk.code(), 400);
    let empty = notes_again_server::zip::ZipWriter::new().finish().unwrap();
    assert_eq!(
        app.post("/api/import/files")
            .raw("application/zip", empty)
            .send()
            .await
            .code(),
        400
    );
}

#[tokio::test]
async fn a_repeated_uid_in_one_zip_skips_only_the_repeat() {
    let app = TestApp::new().await;
    let uid = "a".repeat(32);
    let mut writer = notes_again_server::zip::ZipWriter::new();
    for name in ["One", "Two"] {
        let text = format!("---\nuid: \"{uid}\"\n---\n# {name}\n\nBody.");
        writer
            .add(&format!("P/{name}.md"), text.as_bytes())
            .unwrap();
    }
    let result = import(&app, &writer.finish().unwrap()).await;
    assert_eq!(result["notes_created"], 1, "{result}");
    assert_eq!(result["invalid_skipped"], 1, "{result}");
}

#[tokio::test]
async fn exports_include_a_file_that_belongs_to_a_trashed_note() {
    let app = TestApp::new().await;
    let owner = id(&app.named("owner").await);
    let uploaded = app
        .post(&format!("/api/notes/{owner}/attachments"))
        .raw("image/png", b"\x89PNG\r\n\x1a\nabc".to_vec())
        .send()
        .await
        .ok();
    let content = format!("![x](attachment:{})", uploaded["uid"].as_str().unwrap());
    let linking = id(&app
        .note(json!({ "name": "linking", "content": content }))
        .await);
    app.delete(&format!("/api/notes/{owner}")).send().await.ok();

    let listed = app
        .get(&format!("/api/notes/{linking}/attachments"))
        .send()
        .await
        .ok();
    assert_eq!(listed.as_array().unwrap().len(), 1);
    let single = app
        .get(&format!("/api/notes/{linking}/archive"))
        .send()
        .await;
    let library = app.post("/api/export/files").json(json!({})).send().await;
    for response in [single, library] {
        assert_eq!(response.code(), 200);
        let fresh = TestApp::new().await;
        import(&fresh, &response.body).await;
        assert_eq!(
            fresh.scalar_i64("SELECT count(*) FROM attachments").await,
            1
        );
        let text = fresh.scalar_opt_str("SELECT content FROM notes").await;
        assert!(text.unwrap().contains("](attachment:"));
    }
}
