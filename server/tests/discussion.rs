mod common;

use common::*;
use serde_json::{Value, json};

fn body(overrides: Value) -> Value {
    let mut base = json!({
        "provider": "openai",
        "model": "gpt-test",
        "api_key": "sk-test-key",
        "question": "What is this?",
        "history": []
    });
    for (key, value) in overrides.as_object().unwrap() {
        base[key] = value.clone();
    }
    base
}

async fn enable(app: &TestApp) {
    app.put("/api/ai/enabled")
        .json(json!({"enabled": true}))
        .send()
        .await
        .ok();
}

async fn discuss(app: &TestApp, note: i64, payload: Value) -> Res {
    let mut payload = payload;
    payload["note_id"] = json!(note);
    app.post("/api/ai/agent").json(payload).send().await
}

#[tokio::test]
async fn rejects_invalid_requests_before_any_provider_call() {
    let app = TestApp::new().await;
    enable(&app).await;
    let note = id(&app.named("n").await);
    let long_question = "q".repeat(2_001);
    let big_history = json!([{"role": "user", "content": "x".repeat(100_001)}]);
    let many = json!(
        (0..41)
            .map(|_| json!({"role": "user", "content": "a"}))
            .collect::<Vec<_>>()
    );
    for payload in [
        body(json!({"api_key": "  "})),
        body(json!({"api_key": "bad key"})),
        body(json!({"api_key": "k".repeat(513)})),
        body(json!({"model": ""})),
        body(json!({"model": "bad model!"})),
        body(json!({"question": "   "})),
        body(json!({"question": long_question})),
        body(json!({"history": big_history})),
        body(json!({"history": many})),
    ] {
        assert_eq!(discuss(&app, note, payload).await.code(), 400);
    }
    assert_eq!(
        discuss(&app, note, body(json!({"provider": "other"})))
            .await
            .code(),
        422
    );
}

#[tokio::test]
async fn missing_and_trashed_notes_are_not_discussable() {
    let app = TestApp::new().await;
    enable(&app).await;
    assert_eq!(discuss(&app, 9999, body(json!({}))).await.code(), 404);
    let note = id(&app.named("gone").await);
    assert_eq!(
        app.delete(&format!("/api/notes/{note}"))
            .send()
            .await
            .code(),
        204
    );
    assert_eq!(discuss(&app, note, body(json!({}))).await.code(), 404);
}

#[tokio::test]
async fn invalid_requests_leave_the_note_and_schedule_untouched() {
    let app = TestApp::new().await;
    enable(&app).await;
    let note = app.named("keep").await;
    let before = app
        .get(&format!("/api/notes/{}", id(&note)))
        .send()
        .await
        .ok();
    discuss(&app, id(&note), body(json!({"question": ""}))).await;
    let after = app
        .get(&format!("/api/notes/{}", id(&note)))
        .send()
        .await
        .ok();
    assert_eq!(before, after);
}

#[tokio::test]
async fn requires_authentication() {
    let app = TestApp::with(|config| {
        config.auth_mode = notes_again_server::config::AuthMode::Local;
    })
    .await;
    let response = app
        .post("/api/ai/agent")
        .without_cookies()
        .json(body(json!({})))
        .send()
        .await;
    assert!(matches!(response.code(), 401 | 403));
}

async fn chat(app: &TestApp, payload: Value) -> Res {
    app.post("/api/chat").json(payload).send().await
}

#[tokio::test]
async fn library_chat_needs_a_scope_and_matching_passages_before_any_provider_call() {
    let app = TestApp::new().await;
    enable(&app).await;
    let trashed = app
        .note(json!({ "name": "Gone", "content": "zebra stripes explained at length" }))
        .await;
    app.delete(&format!("/api/notes/{}", id(&trashed)))
        .send()
        .await;
    app.note(json!({ "name": "Other", "content": "completely unrelated text" }))
        .await;

    assert_eq!(chat(&app, body(json!({}))).await.code(), 400);
    for scope in [
        json!({ "kind": "notes", "ids": [] }),
        json!({ "kind": "notes", "ids": (1..=11).collect::<Vec<_>>() }),
        json!({ "kind": "unknown" }),
    ] {
        let code = chat(&app, body(json!({ "scope": scope }))).await.code();
        assert!(code == 400 || code == 422, "{code}");
    }
    assert_eq!(
        chat(
            &app,
            body(json!({ "scope": { "kind": "library" }, "api_key": " " }))
        )
        .await
        .code(),
        400
    );
    let none = chat(
        &app,
        body(json!({ "scope": { "kind": "library" }, "question": "Tell me about zebra stripes" })),
    )
    .await;
    assert_eq!(none.code(), 422);
}

async fn upstream(reply: &'static str) -> (String, tokio::task::JoinHandle<String>) {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/v1", listener.local_addr().unwrap());
    let task = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut seen = Vec::new();
        let mut chunk = [0u8; 8192];
        loop {
            let n = socket.read(&mut chunk).await.unwrap();
            seen.extend_from_slice(&chunk[..n]);
            let text = String::from_utf8_lossy(&seen).to_string();
            if let Some(split) = text.find("\r\n\r\n") {
                let length = text
                    .lines()
                    .find_map(|l| {
                        l.to_ascii_lowercase()
                            .strip_prefix("content-length:")
                            .map(|v| v.trim().parse::<usize>().unwrap())
                    })
                    .unwrap_or(0);
                if seen.len() >= split + 4 + length {
                    break;
                }
            }
        }
        socket.write_all(reply.as_bytes()).await.unwrap();
        String::from_utf8_lossy(&seen).to_string()
    });
    (url, task)
}

#[tokio::test]
async fn provider_settings_are_kept_encrypted_and_never_returned() {
    let app = TestApp::new().await;
    enable(&app).await;
    assert_eq!(
        app.get("/api/ai/config").send().await.json()["configured"],
        false
    );
    let saved = app
        .put("/api/ai/config")
        .json(json!({"provider": "openai", "model": "gpt-test", "api_key": "sk-very-secret"}))
        .send()
        .await;
    assert_eq!(saved.code(), 200);
    assert!(!saved.text().contains("sk-very-secret"));
    let view = app.get("/api/ai/config").send().await.json();
    assert_eq!(view["has_key"], true);
    assert_eq!(view["model"], "gpt-test");
    assert!(!view.to_string().contains("sk-very-secret"));

    let again = app
        .put("/api/ai/config")
        .json(json!({"provider": "openai", "model": "gpt-other"}))
        .send()
        .await;
    assert_eq!(again.json()["has_key"], true);

    let stored: String =
        sqlx::query_scalar("SELECT value FROM device_settings WHERE key = 'ai_config'")
            .fetch_one(&app.state.db)
            .await
            .unwrap();
    assert!(!stored.contains("sk-very-secret"));

    assert_eq!(app.delete("/api/ai/config").send().await.code(), 200);
    assert_eq!(
        app.get("/api/ai/config").send().await.json()["configured"],
        false
    );
}

#[tokio::test]
async fn provider_settings_reject_unsafe_addresses_and_keyless_remote() {
    let app = TestApp::new().await;
    enable(&app).await;
    for payload in [
        json!({"provider": "openai", "model": "m"}),
        json!({"provider": "openai", "model": "bad model", "api_key": "k"}),
        json!({"provider": "openai", "model": "m", "base_url": "http://example.com/v1"}),
        json!({"provider": "openai", "model": "m", "base_url": "https://user:pw@example.com/v1"}),
        json!({"provider": "openai", "model": "m", "base_url": "https://example.com/v1?x=1"}),
        json!({"provider": "openai", "model": "m", "base_url": "ftp://localhost/v1"}),
    ] {
        let response = app.put("/api/ai/config").json(payload.clone()).send().await;
        assert_eq!(response.code(), 400, "{payload}");
    }
    let ok = app
        .put("/api/ai/config")
        .json(json!({"provider": "openai", "model": "llama3", "base_url": "http://localhost:11434/v1"}))
        .send()
        .await;
    assert_eq!(ok.code(), 200);
    assert_eq!(ok.json()["has_key"], false);
}

#[tokio::test]
async fn stored_settings_drive_requests_and_the_connection_test() {
    let app = TestApp::new().await;
    enable(&app).await;
    let note = id(&app.named("n").await);
    let missing = app
        .post("/api/ai/agent")
        .json(json!({"stored": true, "question": "hi", "note_id": note}))
        .send()
        .await;
    assert_eq!(missing.code(), 400);
    assert_eq!(app.post("/api/ai/test").send().await.code(), 400);

    let (url, seen) = upstream(
        "HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ncontent-length: 0\r\nconnection: close\r\n\r\n",
    )
    .await;
    app.put("/api/ai/config")
        .json(json!({"provider": "openai", "model": "local-1", "base_url": url, "api_key": "sk-local"}))
        .send()
        .await
        .ok();
    let tested = app.post("/api/ai/test").send().await;
    assert_eq!(tested.code(), 200, "{}", tested.text());
    let sent = seen.await.unwrap();
    let lower = sent.to_ascii_lowercase();
    assert!(sent.starts_with("POST /v1/chat/completions"));
    assert!(lower.contains("authorization: bearer sk-local"));
    assert!(sent.contains("\"max_tokens\"") && sent.contains("\"model\":\"local-1\""));

    let (url, _) =
        upstream("HTTP/1.1 401 No\r\ncontent-length: 0\r\nconnection: close\r\n\r\n").await;
    app.put("/api/ai/config")
        .json(json!({"provider": "openai", "model": "local-1", "base_url": url}))
        .send()
        .await
        .ok();
    let rejected = app.post("/api/ai/test").send().await;
    assert_eq!(rejected.code(), 502);
    assert!(rejected.text().contains("rejected the API key"));
}

#[tokio::test]
async fn conversations_are_saved_listed_replaced_and_deleted() {
    let app = TestApp::new().await;
    enable(&app).await;
    let turns =
        json!([{"id": "t1", "question": "Why?", "answer": "Because [1].", "status": "done"}]);
    let created = app
        .post("/api/ai/threads")
        .json(json!({"title": "  ATP  ", "scope": {"kind": "library"}, "turns": turns}))
        .send()
        .await
        .ok();
    let id = created["id"].as_i64().unwrap();
    let list = app.get("/api/ai/threads").send().await.json();
    assert_eq!(list[0]["title"], "ATP");
    assert_eq!(list[0]["scope"]["kind"], "library");
    let shown = app
        .get(&format!("/api/ai/threads/{id}"))
        .send()
        .await
        .json();
    assert_eq!(shown["turns"][0]["answer"], "Because [1].");
    app.put(&format!("/api/ai/threads/{id}"))
        .json(json!({"title": "", "scope": {"kind": "library"}, "turns": []}))
        .send()
        .await
        .ok();
    let shown = app
        .get(&format!("/api/ai/threads/{id}"))
        .send()
        .await
        .json();
    assert_eq!(shown["title"], "Untitled chat");
    assert_eq!(shown["turns"].as_array().unwrap().len(), 0);
    let huge = json!([{"answer": "x".repeat(600_000)}]);
    let rejected = app
        .post("/api/ai/threads")
        .json(json!({"title": "big", "scope": {}, "turns": huge}))
        .send()
        .await;
    assert_eq!(rejected.code(), 400);
    assert_eq!(app.get("/api/ai/threads/999").send().await.code(), 404);
    app.delete(&format!("/api/ai/threads/{id}"))
        .send()
        .await
        .ok();
    assert_eq!(
        app.get("/api/ai/threads")
            .send()
            .await
            .json()
            .as_array()
            .unwrap()
            .len(),
        0
    );
}

#[tokio::test]
async fn the_kill_switch_defaults_from_an_existing_config_and_blocks_every_ai_route() {
    let app = TestApp::new().await;
    let fresh = app.get("/api/ai/config").send().await.json();
    assert_eq!(fresh["enabled"], false);
    assert_eq!(fresh["configured"], false);
    let note = id(&app.named("n").await);
    for response in [
        app.post("/api/chat")
            .json(body(json!({"scope": {"kind": "library"}})))
            .send()
            .await,
        discuss(&app, note, body(json!({}))).await,
        app.post("/api/ai/test").send().await,
        app.get("/api/ai/threads").send().await,
        app.post("/api/ai/threads")
            .json(json!({"title": "t", "scope": {}, "turns": []}))
            .send()
            .await,
        app.get("/api/ai/threads/1").send().await,
        app.delete("/api/ai/threads/1").send().await,
    ] {
        assert_eq!(response.code(), 403, "{}", response.text());
        assert!(response.detail().contains("turned off"));
    }

    app.put("/api/ai/config")
        .json(json!({"provider": "openai", "model": "m", "api_key": "k"}))
        .send()
        .await
        .ok();
    assert_eq!(
        app.get("/api/ai/config").send().await.json()["enabled"],
        true
    );
    assert_eq!(app.get("/api/ai/threads").send().await.code(), 200);

    let off = app
        .put("/api/ai/enabled")
        .json(json!({"enabled": false}))
        .send()
        .await
        .ok();
    assert_eq!(off["enabled"], false);
    assert_eq!(off["configured"], true);
    assert_eq!(app.get("/api/ai/threads").send().await.code(), 403);
    assert_eq!(app.post("/api/ai/test").send().await.code(), 403);

    app.put("/api/ai/enabled")
        .json(json!({"enabled": true}))
        .send()
        .await
        .ok();
    app.post("/api/ai/threads")
        .json(json!({"title": "kept", "scope": {}, "turns": []}))
        .send()
        .await
        .ok();
    app.put("/api/ai/enabled")
        .json(json!({"enabled": false}))
        .send()
        .await
        .ok();
    let removed = app.delete("/api/ai/data").send().await.ok();
    assert_eq!(removed["configured"], false);
    assert_eq!(removed["enabled"], false);
    app.put("/api/ai/enabled")
        .json(json!({"enabled": true}))
        .send()
        .await
        .ok();
    assert_eq!(
        app.get("/api/ai/threads")
            .send()
            .await
            .json()
            .as_array()
            .unwrap()
            .len(),
        0
    );
}

#[tokio::test]
async fn the_kill_switch_needs_authentication() {
    let app = TestApp::with(|config| {
        config.auth_mode = notes_again_server::config::AuthMode::Local;
    })
    .await;
    let response = app
        .put("/api/ai/enabled")
        .without_cookies()
        .json(json!({"enabled": true}))
        .send()
        .await;
    assert!(matches!(response.code(), 401 | 403));
}

#[tokio::test]
async fn a_saved_key_is_never_reused_for_another_server() {
    let app = TestApp::new().await;
    enable(&app).await;
    app.put("/api/ai/config")
        .json(json!({"provider": "openai", "model": "m", "api_key": "sk-first"}))
        .send()
        .await
        .ok();
    let kept = app
        .put("/api/ai/config")
        .json(json!({"provider": "openai", "model": "m2"}))
        .send()
        .await
        .ok();
    assert_eq!(kept["has_key"], true);
    for other in [
        json!({"provider": "anthropic", "model": "m"}),
        json!({"provider": "openai", "model": "m", "base_url": "https://other.example/v1", "source": "other"}),
    ] {
        let response = app.put("/api/ai/config").json(other).send().await;
        if response.code() == 200 {
            assert_eq!(response.ok()["has_key"], false);
        } else {
            assert_eq!(response.code(), 400);
        }
    }
}

#[tokio::test]
async fn the_model_list_works_offline_and_only_while_ai_is_on() {
    let app = TestApp::new().await;
    assert_eq!(app.get("/api/ai/catalog").send().await.code(), 403);
    enable(&app).await;
    let catalog = app.get("/api/ai/catalog?refresh=true").send().await.ok();
    let providers = catalog["providers"].as_array().unwrap();
    assert!(providers.len() > 10);
    assert_eq!(providers[0]["id"], "openrouter");
    assert_eq!(providers[0]["wire"], "openai");
    assert!(providers[0]["models"].as_array().unwrap().len() > 20);
    assert!(catalog["updated_at"].is_null());
}
