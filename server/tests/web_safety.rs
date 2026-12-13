mod common;

use axum::http::Method;
use common::{TestApp, json};
use notes_again_server::config::AuthMode;

fn note() -> serde_json::Value {
    json!({ "name": "From elsewhere", "content": "x" })
}

#[tokio::test]
async fn refuses_writes_that_another_site_sends() {
    let app = TestApp::new().await;
    for (site, origin) in [
        ("cross-site", "https://evil.example"),
        ("same-site", "http://127.0.0.1:9999"),
    ] {
        let res = app
            .post("/api/notes/create")
            .header("sec-fetch-site", site)
            .header("origin", origin)
            .raw("text/plain", serde_json::to_vec(&note()).unwrap())
            .send()
            .await;
        assert_eq!(res.code(), 403, "{}", res.text());
    }
}

#[tokio::test]
async fn keeps_accepting_the_app_its_dev_server_and_extensions() {
    let app = TestApp::with(|config| {
        config.cors_origins = vec!["http://localhost:5273".into()];
    })
    .await;
    for (site, origin) in [
        ("same-origin", "http://127.0.0.1:8000"),
        ("same-site", "http://localhost:5273"),
        ("none", "chrome-extension://abcdefgh"),
        ("cross-site", "moz-extension://abcdefgh"),
    ] {
        app.post("/api/notes/create")
            .header("sec-fetch-site", site)
            .header("origin", origin)
            .json(note())
            .send()
            .await
            .ok();
    }
    app.post("/api/notes/create").json(note()).send().await.ok();
    app.req(Method::GET, "/api/notes/list")
        .header("sec-fetch-site", "cross-site")
        .header("origin", "https://evil.example")
        .send()
        .await
        .ok();
}

#[tokio::test]
async fn pages_cannot_be_framed_by_other_sites() {
    let app = TestApp::new().await;
    let res = app.get("/healthz").send().await;
    assert_eq!(
        res.header("content-security-policy").as_deref(),
        Some("frame-ancestors 'self'")
    );
    assert_eq!(
        res.header("x-content-type-options").as_deref(),
        Some("nosniff")
    );
}

#[tokio::test]
async fn signed_out_requests_cannot_send_large_bodies() {
    let app = TestApp::with(|config| config.auth_mode = AuthMode::Local).await;
    for path in ["/api/auth/login", "/api/auth/token"] {
        let res = app
            .post(path)
            .json(json!({ "username": "a", "password": "x".repeat(200_000) }))
            .send()
            .await;
        assert_eq!(res.code(), 413, "{path}: {}", res.text());
    }
}
