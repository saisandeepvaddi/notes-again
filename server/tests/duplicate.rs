mod common;

use common::*;
use serde_json::{Value, json};

const PNG: &[u8] = b"\x89PNG\r\n\x1a\nbytes";

async fn duplicate(app: &TestApp, note: &Value, body: Value) -> Value {
    app.post(&format!("/api/notes/{}/duplicate", id(note)))
        .json(body)
        .send()
        .await
        .ok()
}

#[tokio::test]
async fn a_copy_keeps_text_tags_project_and_its_own_attachments() {
    let app = TestApp::new().await;
    let project = app.project("Graphs").await;
    let tag = app.tag("bfs").await;
    let source = app
        .note(json!({
            "name": "Course Schedule",
            "content": "start",
            "project_id": id(&project),
            "tag_ids": [id(&tag)],
            "difficulty": "hard"
        }))
        .await;
    let uploaded = app
        .post(&format!("/api/notes/{}/attachments", id(&source)))
        .header("x-file-name", "a.png")
        .raw("application/octet-stream", PNG)
        .send()
        .await
        .ok();
    let file = uploaded["uid"].as_str().unwrap();
    app.patch(&format!("/api/notes/{}", id(&source)))
        .json(json!({ "name": "Course Schedule", "content": format!("![](attachment:{file})") }))
        .send()
        .await
        .ok();

    let copy = duplicate(&app, &source, json!({})).await;

    assert_eq!(copy["name"], "Course Schedule (copy)");
    assert_ne!(copy["uid"], source["uid"]);
    assert_eq!(copy["project"]["name"], "Graphs");
    let mut names: Vec<&str> = copy["tags"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["name"].as_str().unwrap())
        .collect();
    names.sort();
    assert_eq!(names, ["Hard", "bfs"]);
    assert_eq!(copy["in_review"], true);
    let content = copy["content"].as_str().unwrap();
    assert!(!content.contains(file), "{content}");
    let copied = content
        .trim_start_matches("![](attachment:")
        .trim_end_matches(')');
    app.delete(&format!("/api/notes/{}", id(&source)))
        .send()
        .await
        .ok();
    app.delete("/api/notes/trash").send().await.ok();
    let served = app
        .get(&format!("/api/attachments/{copied}/file"))
        .send()
        .await;
    assert_eq!(served.code(), 200);
    assert_eq!(served.body, PNG);
}

#[tokio::test]
async fn templates_stay_out_of_review_and_start_new_notes_in_review() {
    let app = TestApp::new().await;
    let source = app
        .note(json!({ "name": "Problem", "content": "## Idea" }))
        .await;

    let template = duplicate(&app, &source, json!({ "mode": "template" })).await;
    assert_eq!(template["name"], "Problem");
    assert_eq!(template["project"]["name"], "Templates");
    assert_eq!(template["in_review"], false);
    assert_eq!(template["reminders"].as_array().unwrap().len(), 0);

    let second = duplicate(&app, &source, json!({ "mode": "template" })).await;
    assert_eq!(second["project"]["id"], template["project"]["id"]);

    let made = duplicate(&app, &template, json!({ "mode": "from-template" })).await;
    assert_eq!(made["name"], "Problem");
    assert_eq!(made["content"], "## Idea");
    assert!(made["project"].is_null());
    assert_eq!(made["in_review"], true);
    assert_eq!(app.due_ids().await.last(), Some(&id(&made)));
}

#[tokio::test]
async fn duplicating_a_trashed_note_is_refused() {
    let app = TestApp::new().await;
    let note = app.named("gone").await;
    app.delete(&format!("/api/notes/{}", id(&note)))
        .send()
        .await
        .ok();
    let refused = app
        .post(&format!("/api/notes/{}/duplicate", id(&note)))
        .json(json!({}))
        .send()
        .await;
    assert_eq!(refused.code(), 404);
}
