mod common;

use common::*;
use serde_json::{Value, json};

fn listed(page: &Value) -> Vec<i64> {
    page["items"].as_array().unwrap().iter().map(id).collect()
}

#[tokio::test]
async fn pinned_notes_lead_the_list_but_not_the_review_queue() {
    let app = TestApp::new().await;
    let first = app.named("a").await;
    let second = app.named("b").await;
    let path = format!("/api/notes/{}/pinned", id(&second));
    let pinned = app
        .patch(&path)
        .json(json!({ "pinned": true }))
        .send()
        .await
        .ok();
    assert!(pinned["pinned_at"].is_string());
    assert_eq!(pinned["updated_at"], second["updated_at"]);

    for sort in ["sort=name&order=asc", "sort=name&order=desc", "sort=due"] {
        let page = app
            .get(&format!("/api/notes/list?{sort}"))
            .send()
            .await
            .ok();
        assert_eq!(listed(&page)[0], id(&second), "{sort}");
    }
    let only = app.get("/api/notes/list?pinned=true").send().await.ok();
    assert_eq!(listed(&only), [id(&second)]);
    assert_eq!(app.due_ids().await, [id(&first), id(&second)]);

    let unpinned = app
        .patch(&path)
        .json(json!({ "pinned": false }))
        .send()
        .await
        .ok();
    assert!(unpinned["pinned_at"].is_null());
}
