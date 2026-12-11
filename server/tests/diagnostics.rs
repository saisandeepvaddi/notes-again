mod common;

use common::*;
use notes_again_server::config::AuthMode;
use notes_again_server::diagnostics;

#[tokio::test]
async fn the_report_redacts_server_and_app_errors_and_needs_a_sign_in() {
    let app = TestApp::new().await;
    app.note(json!({ "name": "My diary", "content": "secret text" }))
        .await;
    diagnostics::record(
        "ERROR",
        "open /Users/jane/secret.db failed for jane@example.com",
    );

    let report = app
        .post("/api/diagnostics")
        .json(json!({
            "app": "web",
            "entries": [{ "at": "now", "level": "error", "message": "bad value \"My diary\"" }]
        }))
        .send()
        .await
        .ok()["report"]
        .as_str()
        .unwrap()
        .to_string();

    assert!(report.contains("Library 1 notes"), "{report}");
    assert!(report.contains("App errors (1)"), "{report}");
    assert!(report.contains("<path>"), "{report}");
    for private in ["jane", "My diary", "secret text"] {
        assert!(!report.contains(private), "{report}");
    }

    let locked = TestApp::with(|config| config.auth_mode = AuthMode::Local).await;
    let refused = locked.post("/api/diagnostics").json(json!({})).send().await;
    assert_eq!(refused.code(), 401);
}
