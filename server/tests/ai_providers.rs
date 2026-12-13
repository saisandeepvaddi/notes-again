mod common;

use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use common::*;
use serde_json::{Value, json};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

type Seen = Arc<Mutex<Vec<(String, Value)>>>;

async fn mock(replies: Vec<(u16, &'static str, String)>) -> (String, Seen) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/v1", listener.local_addr().unwrap());
    let seen: Seen = Arc::default();
    let log = seen.clone();
    let mut queue: VecDeque<_> = replies.into();
    tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            let mut bytes = Vec::new();
            let mut chunk = [0u8; 8192];
            loop {
                let n = socket.read(&mut chunk).await.unwrap_or(0);
                if n == 0 {
                    break;
                }
                bytes.extend_from_slice(&chunk[..n]);
                let text = String::from_utf8_lossy(&bytes).to_string();
                let Some(split) = text.find("\r\n\r\n") else {
                    continue;
                };
                let length = text
                    .lines()
                    .find_map(|l| {
                        l.to_ascii_lowercase()
                            .strip_prefix("content-length:")
                            .map(|v| v.trim().parse::<usize>().unwrap())
                    })
                    .unwrap_or(0);
                if bytes.len() >= split + 4 + length {
                    let path = text.split(' ').nth(1).unwrap_or_default().to_string();
                    let body = serde_json::from_str(&text[split + 4..]).unwrap_or(Value::Null);
                    log.lock().unwrap().push((path, body));
                    break;
                }
            }
            let (status, kind, payload) =
                queue
                    .pop_front()
                    .unwrap_or((500, "text/plain", "empty".into()));
            let head = format!(
                "HTTP/1.1 {status} X\r\ncontent-type: {kind}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
                payload.len()
            );
            let _ = socket.write_all(head.as_bytes()).await;
            let _ = socket.write_all(payload.as_bytes()).await;
        }
    });
    (url, seen)
}

async fn configure(app: &TestApp, body: Value) {
    app.put("/api/ai/config").json(body).send().await.ok();
    app.put("/api/ai/enabled")
        .json(json!({"enabled": true}))
        .send()
        .await
        .ok();
}

async fn ask(app: &TestApp) -> String {
    let response = app
        .post("/api/ai/agent")
        .json(json!({"stored": true, "question": "What do I know?"}))
        .send()
        .await;
    assert_eq!(response.code(), 200, "{}", response.text());
    response.text()
}

fn answer() -> (u16, &'static str, String) {
    let body = json!({"output": [{"type": "message", "content": [{"type": "output_text", "text": "Nothing yet."}]}], "usage": {}});
    (200, "application/json", body.to_string())
}

#[tokio::test]
async fn an_openai_key_uses_the_responses_api_with_tools() {
    let (url, seen) = mock(vec![answer()]).await;
    let app = TestApp::with(|config| config.ai_endpoints.openai_api = url.clone()).await;
    configure(
        &app,
        json!({"provider": "openai", "model": "gpt-6.2-sol", "api_key": "sk-test"}),
    )
    .await;
    let stream = ask(&app).await;
    assert!(stream.contains("Nothing yet."), "{stream}");
    let seen = seen.lock().unwrap();
    assert_eq!(seen[0].0, "/v1/responses");
    assert_eq!(seen[0].1["tools"][0]["name"], "search_notes");
}

#[tokio::test]
async fn the_providers_reason_is_shown_without_the_key() {
    let refusal =
        json!({"error": {"message": "The model `x` does not exist for key sk-secret-123."}});
    let (url, _) = mock(vec![(404, "application/json", refusal.to_string())]).await;
    let app = TestApp::new().await;
    configure(
        &app,
        json!({"provider": "anthropic", "model": "x", "base_url": url, "api_key": "sk-secret-123"}),
    )
    .await;
    let stream = ask(&app).await;
    assert!(stream.contains("does not exist"), "{stream}");
    assert!(!stream.contains("sk-secret-123"), "{stream}");
}

#[tokio::test]
async fn claude_gets_its_thinking_back_after_using_a_tool() {
    let events = |list: &[Value]| {
        list.iter()
            .map(|event| format!("data: {event}\n\n"))
            .collect::<String>()
    };
    let first = events(&[
        json!({"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":"","signature":""}}),
        json!({"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"Look it up."}}),
        json!({"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"sig=="}}),
        json!({"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"t1","name":"search_notes","input":{}}}),
        json!({"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\"query\":\"x\"}"}}),
        json!({"type":"message_stop"}),
    ]);
    let second = events(&[
        json!({"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}),
        json!({"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Done."}}),
        json!({"type":"message_stop"}),
    ]);
    let (url, seen) = mock(vec![
        (200, "text/event-stream", first),
        (200, "text/event-stream", second),
    ])
    .await;
    let app = TestApp::new().await;
    configure(
        &app,
        json!({"provider": "anthropic", "model": "claude-sonnet-5-5", "base_url": url, "api_key": "k"}),
    )
    .await;
    let stream = ask(&app).await;
    assert!(stream.contains("Done."), "{stream}");
    let seen = seen.lock().unwrap();
    let turn = &seen[1].1["messages"][1]["content"];
    assert_eq!(
        turn[0],
        json!({"type":"thinking","thinking":"Look it up.","signature":"sig=="})
    );
    assert_eq!(turn[1]["type"], "tool_use");
}
