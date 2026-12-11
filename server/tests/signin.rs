mod common;

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use common::jwt::*;
use common::*;
use serde_json::{Value, json};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

#[derive(Clone)]
struct Seen {
    line: String,
    head: String,
    body: String,
}

type Handler = Arc<dyn Fn(&Seen) -> (u16, String) + Send + Sync>;

async fn provider(handler: Handler) -> (String, Arc<Mutex<Vec<Seen>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let seen = Arc::new(Mutex::new(Vec::new()));
    let log = seen.clone();
    tokio::spawn(async move {
        loop {
            let Ok((mut socket, _)) = listener.accept().await else {
                return;
            };
            let log = log.clone();
            let handler = handler.clone();
            tokio::spawn(async move {
                let mut bytes = Vec::new();
                let mut chunk = [0u8; 8192];
                let request = loop {
                    let n = socket.read(&mut chunk).await.unwrap_or(0);
                    if n == 0 {
                        return;
                    }
                    bytes.extend_from_slice(&chunk[..n]);
                    let text = String::from_utf8_lossy(&bytes).to_string();
                    if let Some(split) = text.find("\r\n\r\n") {
                        let length = text
                            .lines()
                            .find_map(|l| {
                                l.to_ascii_lowercase()
                                    .strip_prefix("content-length:")
                                    .map(|v| v.trim().parse::<usize>().unwrap())
                            })
                            .unwrap_or(0);
                        if bytes.len() >= split + 4 + length {
                            break Seen {
                                line: text.lines().next().unwrap_or_default().to_string(),
                                head: text[..split].to_ascii_lowercase(),
                                body: text[split + 4..].to_string(),
                            };
                        }
                    }
                };
                log.lock().unwrap().push(request.clone());
                let (status, body) = handler(&request);
                let kind = if body.starts_with("data:") {
                    "text/event-stream"
                } else {
                    "application/json"
                };
                let head = format!(
                    "HTTP/1.1 {status} X\r\ncontent-type: {kind}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
                    body.len()
                );
                let _ = socket.write_all(head.as_bytes()).await;
                let _ = socket.write_all(body.as_bytes()).await;
            });
        }
    });
    (url, seen)
}

async fn app(url: &str) -> TestApp {
    let url = url.to_string();
    let app = TestApp::with(move |config| {
        config.ai_endpoints.openrouter = url.clone();
        config.ai_endpoints.openai_auth = url.clone();
        config.ai_endpoints.openai_api = format!("{url}/v1");
    })
    .await;
    app.put("/api/ai/enabled")
        .json(json!({"enabled": true}))
        .send()
        .await
        .ok();
    app
}

async fn begin(app: &TestApp, service: &str) -> (String, HashMap<String, String>) {
    let started = app
        .post(&format!("/api/ai/signin/{service}"))
        .json(json!({"origin": "http://127.0.0.1:4000"}))
        .send()
        .await
        .ok();
    let url = url::Url::parse(started["url"].as_str().unwrap()).unwrap();
    (
        started["attempt"].as_str().unwrap().to_string(),
        url.query_pairs().into_owned().collect(),
    )
}

async fn status(app: &TestApp, attempt: &str) -> Value {
    app.get(&format!("/api/ai/signin/attempts/{attempt}"))
        .send()
        .await
        .ok()
}

fn events(values: &[Value]) -> String {
    values
        .iter()
        .map(|value| format!("data: {value}\n\n"))
        .collect()
}

#[tokio::test]
async fn openrouter_sign_in_saves_a_key_without_showing_it() {
    let (url, seen) = provider(Arc::new(|_| {
        (200, json!({"key": "sk-or-secret"}).to_string())
    }))
    .await;
    let app = app(&url).await;
    let (attempt, query) = begin(&app, "openrouter").await;
    assert_eq!(query["code_challenge_method"], "S256");
    assert!(query["callback_url"].starts_with("http://localhost:4000/ai-signin/callback?state="));
    assert_eq!(status(&app, &attempt).await["status"], "pending");

    let page = app
        .get(&format!("/ai-signin/callback?state={attempt}&code=abc"))
        .send()
        .await;
    assert!(page.text().contains("Signed in"), "{}", page.text());
    assert_eq!(status(&app, &attempt).await["status"], "done");
    let view = app.get("/api/ai/config").send().await.ok();
    assert_eq!(view["source"], "openrouter");
    assert_eq!(view["model"], "openrouter/auto");
    assert_eq!(view["has_key"], true);
    assert!(!view.to_string().contains("sk-or-secret"));
    let sent: Value = serde_json::from_str(&seen.lock().unwrap()[0].body).unwrap();
    assert_eq!(sent["code"], "abc");
    assert!(sent["code_verifier"].as_str().unwrap().len() >= 43);

    let again = app
        .get(&format!("/ai-signin/callback?state={attempt}&code=other"))
        .send()
        .await;
    assert!(again.text().contains("no longer valid"));
    assert_eq!(seen.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn unknown_or_cancelled_sign_ins_change_nothing() {
    let (url, seen) = provider(Arc::new(|_| (200, "{}".into()))).await;
    let app = app(&url).await;
    let forged = app
        .get("/ai-signin/callback?state=nope&code=abc")
        .send()
        .await;
    assert!(forged.text().contains("no longer valid"));
    let (attempt, _) = begin(&app, "openrouter").await;
    app.get(&format!(
        "/ai-signin/callback?state={attempt}&error=access_denied"
    ))
    .send()
    .await;
    assert_eq!(status(&app, &attempt).await["status"], "error");
    assert!(seen.lock().unwrap().is_empty());
    assert_eq!(
        app.get("/api/ai/config").send().await.ok()["configured"],
        false
    );
    let remote = app
        .post("/api/ai/signin/chatgpt")
        .json(json!({"origin": "https://notes.example.com"}))
        .send()
        .await;
    assert_eq!(remote.code(), 400);
}

#[tokio::test]
async fn chatgpt_sign_in_uses_the_plan_through_the_responses_api() {
    let signer = Arc::new(Signer::new("openai-key"));
    let signing = signer.clone();
    let nonce = Arc::new(Mutex::new(String::new()));
    let claimed = nonce.clone();
    let turns = Arc::new(Mutex::new(0));
    let count = turns.clone();
    let (url, seen) = provider(Arc::new(move |request: &Seen| {
        let line = &request.line;
        if line.contains("/oauth/token") {
            let refresh = request.body.contains("grant_type=refresh_token");
            let id_token = signing.sign(
                "openai-key",
                json!({"aud": "oaiapp_1", "iss": "https://auth.openai.com", "sub": "u", "email": "me@example.com",
                        "nonce": claimed.lock().unwrap().clone(), "iat": unix_now(), "exp": unix_now() + 600}),
            );
            return (200, json!({
                "access_token": if refresh { "access-2" } else { "access-1" },
                "refresh_token": "refresh-1", "id_token": id_token, "expires_in": 30,
                "scope": "openid chatgpt.tokens.use.direct"
            }).to_string());
        }
        if line.starts_with("GET /v1/models") {
            return (200, json!({"models": [
                {"slug": "hidden", "visibility": "hide"},
                {"slug": "gpt-plan", "display_name": "GPT Plan", "visibility": "list"}
            ]}).to_string());
        }
        if line.contains("/oauth/revoke") {
            return (200, "{}".into());
        }
        let mut turn = count.lock().unwrap();
        *turn += 1;
        let item = if *turn == 1 {
            json!({"type": "function_call", "call_id": "c1", "name": "search_notes", "arguments": "{\"query\":\"moon\"}"})
        } else {
            json!({"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "Tides."}]})
        };
        let mut frames = vec![];
        if *turn == 2 {
            frames.push(json!({"type": "response.output_text.delta", "delta": "Tides."}));
        }
        frames.push(json!({"type": "response.output_item.done", "item": item}));
        frames.push(json!({"type": "response.completed", "response": {"usage": {"input_tokens": 3, "output_tokens": 2}}}));
        (200, events(&frames))
    }))
    .await;
    let app = app(&url).await;
    app.state
        .jwks
        .insert(&format!("{url}/.well-known/jwks.json"), signer.jwks.clone())
        .await;

    let (attempt, query) = begin(&app, "chatgpt").await;
    assert_eq!(query["client_id"], "dynamic_agent_client");
    assert_eq!(
        query["redirect_uri"],
        "http://127.0.0.1:4000/ai-signin/callback"
    );
    assert!(query["ext_agent_host_id"].starts_with("urn:uuid:"));
    assert!(query["scope"].contains("chatgpt.tokens.use.direct"));
    *nonce.lock().unwrap() = query["nonce"].clone();
    let page = app
        .get(&format!(
            "/ai-signin/callback?state={attempt}&code=abc&client_id=oaiapp_1"
        ))
        .send()
        .await;
    assert_eq!(
        status(&app, &attempt).await["status"],
        "done",
        "{}",
        page.text()
    );
    let view = app.get("/api/ai/config").send().await.ok();
    assert_eq!(view["provider"], "responses");
    assert_eq!(view["model"], "gpt-plan");
    assert_eq!(view["account"], "me@example.com");
    assert!(!view.to_string().contains("access-1") && !view.to_string().contains("refresh-1"));
    let catalog = app.get("/api/ai/catalog").send().await.ok();
    assert_eq!(catalog["providers"][0]["id"], "chatgpt");
    assert_eq!(
        catalog["providers"][0]["models"].as_array().unwrap().len(),
        1
    );

    let answer = app
        .post("/api/ai/agent")
        .json(json!({"stored": true, "question": "Why tides?"}))
        .send()
        .await;
    assert_eq!(answer.code(), 200, "{}", answer.text());
    assert!(answer.text().contains("Tides."), "{}", answer.text());
    assert!(answer.text().contains("search_notes"));

    let requests = seen.lock().unwrap().clone();
    let calls: Vec<&Seen> = requests
        .iter()
        .filter(|r| r.line.starts_with("POST /v1/responses"))
        .collect();
    assert_eq!(calls.len(), 2);
    assert!(calls[0].head.contains("authorization: bearer access-2"));
    let first: Value = serde_json::from_str(&calls[0].body).unwrap();
    assert_eq!(first["store"], false);
    assert_eq!(first["stream"], true);
    assert!(first.get("max_output_tokens").is_none() && first.get("tools").is_none());
    assert_eq!(first["input"][0]["type"], "additional_tools");
    let second: Value = serde_json::from_str(&calls[1].body).unwrap();
    let input = second["input"].as_array().unwrap();
    assert!(input.iter().any(|i| i["type"] == "function_call"));
    assert_eq!(input.last().unwrap()["type"], "function_call_output");

    let (_, again) = begin(&app, "chatgpt").await;
    assert_eq!(again["client_id"], "oaiapp_1");

    app.delete("/api/ai/config").send().await.ok();
    let requests = seen.lock().unwrap().clone();
    assert!(
        requests
            .iter()
            .any(|r| r.line.contains("/oauth/revoke") && r.body.contains("token=refresh-1"))
    );
    assert_eq!(
        app.get("/api/ai/config").send().await.ok()["configured"],
        false
    );
}
