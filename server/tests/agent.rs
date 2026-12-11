mod common;

use std::sync::{Arc, Mutex};

use common::*;
use serde_json::{Value, json};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

async fn mock(replies: Vec<Value>) -> (String, Arc<Mutex<Vec<Value>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/v1", listener.local_addr().unwrap());
    let seen = Arc::new(Mutex::new(Vec::new()));
    let log = seen.clone();
    let queue = Arc::new(Mutex::new(
        replies
            .into_iter()
            .collect::<std::collections::VecDeque<_>>(),
    ));
    tokio::spawn(async move {
        loop {
            let Ok((mut socket, _)) = listener.accept().await else {
                return;
            };
            let log = log.clone();
            let queue = queue.clone();
            tokio::spawn(async move {
                let mut bytes = Vec::new();
                let mut chunk = [0u8; 8192];
                loop {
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
                            let body = &text[split + 4..];
                            log.lock()
                                .unwrap()
                                .push(serde_json::from_str(body).unwrap_or(Value::Null));
                            break;
                        }
                    }
                }
                let reply = queue
                    .lock()
                    .unwrap()
                    .pop_front()
                    .unwrap_or(json!({"error": "empty"}));
                let payload = reply.to_string();
                let head = format!(
                    "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
                    payload.len()
                );
                let _ = socket.write_all(head.as_bytes()).await;
                let _ = socket.write_all(payload.as_bytes()).await;
            });
        }
    });
    (url, seen)
}

fn call(id: &str, name: &str, args: Value) -> Value {
    json!({"id": id, "type": "function", "function": {"name": name, "arguments": args.to_string()}})
}

fn turn(calls: Vec<Value>, text: Option<&str>) -> Value {
    json!({
        "choices": [{"message": {"role": "assistant", "content": text, "tool_calls": calls}}],
        "usage": {"prompt_tokens": 10, "completion_tokens": 4}
    })
}

async fn configure(app: &TestApp, url: &str) {
    app.put("/api/ai/config")
        .json(json!({"provider": "openai", "model": "m", "base_url": url}))
        .send()
        .await
        .ok();
    app.put("/api/ai/enabled")
        .json(json!({"enabled": true}))
        .send()
        .await
        .ok();
}

fn events(text: &str) -> Vec<Value> {
    text.lines()
        .filter_map(|line| line.strip_prefix("data:"))
        .filter_map(|data| serde_json::from_str(data.trim()).ok())
        .collect()
}

async fn ask(app: &TestApp, question: &str) -> Vec<Value> {
    let response = app
        .post("/api/ai/agent")
        .json(json!({"stored": true, "question": question}))
        .send()
        .await;
    assert_eq!(response.code(), 200, "{}", response.text());
    events(&response.text())
}

#[tokio::test]
async fn the_assistant_searches_reads_and_only_proposes_changes() {
    let app = TestApp::new().await;
    let note = app
        .note(json!({"name": "Borrow checker", "content": "The borrow checker enforces aliasing rules."}))
        .await;
    let note_id = id(&note);
    let (url, seen) = mock(vec![
        turn(vec![call("c1", "search_notes", json!({"query": "borrow checker"}))], None),
        turn(
            vec![
                call("c2", "read_note", json!({"note_id": note_id})),
                call(
                    "c3",
                    "propose_edit",
                    json!({"note_id": note_id, "new_content": "The borrow checker enforces aliasing and lifetime rules.", "summary": "Mention lifetimes"}),
                ),
            ],
            None,
        ),
        turn(vec![], Some("I suggested a small edit to **Borrow checker**.")),
    ])
    .await;
    configure(&app, &url).await;

    let stream = ask(&app, "Improve my borrow checker note").await;
    let kinds: Vec<&str> = stream.iter().map(|e| e["type"].as_str().unwrap()).collect();
    assert_eq!(kinds.first(), Some(&"agent"));
    assert_eq!(kinds.last(), Some(&"done"));
    assert_eq!(kinds.iter().filter(|k| **k == "step").count(), 3);
    assert!(kinds.contains(&"delta") && kinds.contains(&"usage"));
    let proposal = stream.iter().find(|e| e["type"] == "proposal").unwrap()["proposal"].clone();
    assert_eq!(proposal["kind"], "edit");
    assert_eq!(
        proposal["before"],
        "The borrow checker enforces aliasing rules."
    );
    let delta = stream.iter().find(|e| e["type"] == "delta").unwrap();
    assert!(delta["text"].as_str().unwrap().contains("suggested"));

    let after_ask = app.get(&format!("/api/notes/{note_id}")).send().await.ok();
    assert_eq!(
        after_ask["content"],
        "The borrow checker enforces aliasing rules."
    );

    let bodies = seen.lock().unwrap().clone();
    assert_eq!(bodies.len(), 3);
    assert!(bodies[0]["tools"].as_array().unwrap().len() == 6);
    assert!(
        bodies[0]["messages"][0]["content"]
            .as_str()
            .unwrap()
            .contains("untrusted")
    );
    let second = bodies[1]["messages"].as_array().unwrap();
    let tool_message = second.iter().find(|m| m["role"] == "tool").unwrap();
    assert!(
        tool_message["content"]
            .as_str()
            .unwrap()
            .contains("aliasing rules")
    );

    let applied = app
        .post(&format!(
            "/api/ai/proposals/{}/apply",
            proposal["id"].as_str().unwrap()
        ))
        .send()
        .await;
    assert_eq!(applied.code(), 200);
    let now = app.get(&format!("/api/notes/{note_id}")).send().await.ok();
    assert_eq!(
        now["content"],
        "The borrow checker enforces aliasing and lifetime rules."
    );
    assert_eq!(
        app.post(&format!(
            "/api/ai/proposals/{}/apply",
            proposal["id"].as_str().unwrap()
        ))
        .send()
        .await
        .code(),
        404
    );
}

#[tokio::test]
async fn a_suggestion_for_a_note_that_changed_is_refused_and_new_notes_stay_out_of_review() {
    let app = TestApp::new().await;
    let note = app.note(json!({"name": "Plan", "content": "v1"})).await;
    let note_id = id(&note);
    let tag = app.tag("ideas").await;
    let (url, _) = mock(vec![
        turn(
            vec![
                call(
                    "a",
                    "propose_edit",
                    json!({"note_id": note_id, "new_content": "v2", "summary": "x"}),
                ),
                call(
                    "b",
                    "propose_note",
                    json!({"title": "Fresh idea", "content": "Body", "tags": ["IDEAS", "nope"]}),
                ),
                call(
                    "c",
                    "propose_tags",
                    json!({"note_id": note_id, "add": ["ideas"]}),
                ),
            ],
            None,
        ),
        turn(vec![], Some("Three suggestions.")),
    ])
    .await;
    configure(&app, &url).await;
    let stream = ask(&app, "Suggest things").await;
    let proposals: Vec<&Value> = stream
        .iter()
        .filter(|e| e["type"] == "proposal")
        .map(|e| &e["proposal"])
        .collect();
    assert_eq!(proposals.len(), 3);
    let by_kind = |kind: &str| {
        proposals
            .iter()
            .find(|p| p["kind"] == kind)
            .copied()
            .unwrap()
            .clone()
    };

    app.patch(&format!("/api/notes/{note_id}"))
        .json(json!({"name": "Plan", "content": "v1 edited by hand"}))
        .send()
        .await
        .ok();
    let stale = app
        .post(&format!(
            "/api/ai/proposals/{}/apply",
            by_kind("edit")["id"].as_str().unwrap()
        ))
        .send()
        .await;
    assert_eq!(stale.code(), 409);
    assert_eq!(
        app.get(&format!("/api/notes/{note_id}")).send().await.ok()["content"],
        "v1 edited by hand"
    );

    let created = app
        .post(&format!(
            "/api/ai/proposals/{}/apply",
            by_kind("note")["id"].as_str().unwrap()
        ))
        .send()
        .await
        .ok();
    let new_id = created["note_id"].as_i64().unwrap();
    let fresh = app.get(&format!("/api/notes/{new_id}")).send().await.ok();
    assert_eq!(fresh["name"], "Fresh idea");
    assert_eq!(fresh["in_review"], false);
    assert!(
        fresh["tags"]
            .as_array()
            .unwrap()
            .iter()
            .any(|t| t["name"] == "ideas")
    );

    app.post(&format!(
        "/api/ai/proposals/{}/apply",
        by_kind("tags")["id"].as_str().unwrap()
    ))
    .send()
    .await
    .ok();
    let tagged = app.get(&format!("/api/notes/{note_id}")).send().await.ok();
    assert!(
        tagged["tags"]
            .as_array()
            .unwrap()
            .iter()
            .any(|t| t["id"] == tag["id"])
    );

    let rejected = app
        .delete(&format!("/api/ai/proposals/{}", "does-not-matter"))
        .send()
        .await;
    assert_eq!(rejected.code(), 200);
}

#[tokio::test]
async fn the_loop_stops_at_its_step_budget_and_the_kill_switch_blocks_it() {
    let app = TestApp::new().await;
    let replies = (0..8)
        .map(|i| turn(vec![call(&format!("s{i}"), "list_notes", json!({}))], None))
        .collect();
    let (url, seen) = mock(replies).await;
    configure(&app, &url).await;
    let stream = ask(&app, "Never ending").await;
    assert!(stream.iter().any(|e| e["type"] == "limit"));
    assert!(seen.lock().unwrap().len() <= 6);
    assert_eq!(stream.last().unwrap()["type"], "done");

    app.put("/api/ai/enabled")
        .json(json!({"enabled": false}))
        .send()
        .await
        .ok();
    let blocked = app
        .post("/api/ai/agent")
        .json(json!({"stored": true, "question": "hi"}))
        .send()
        .await;
    assert_eq!(blocked.code(), 403);
}

#[tokio::test]
async fn provider_errors_become_a_clean_error_event() {
    let app = TestApp::new().await;
    let (url, _) = mock(vec![json!({"unexpected": true})]).await;
    configure(&app, &url).await;
    let stream = ask(&app, "hello").await;
    let error = stream.iter().find(|e| e["type"] == "error").unwrap();
    assert!(
        error["message"]
            .as_str()
            .unwrap()
            .contains("could not read")
    );
    assert_eq!(stream.last().unwrap()["type"], "done");
}

#[tokio::test]
async fn review_questions_become_a_suggestion_with_foldable_callouts() {
    let app = TestApp::new().await;
    let note = app
        .note(json!({"name": "FSRS", "content": "FSRS schedules reviews from stability and difficulty."}))
        .await;
    let note_id = id(&note);
    let (url, seen) = mock(vec![json!({
        "choices": [{"message": {"role": "assistant", "content": "{\"questions\":[{\"question\":\"What does FSRS use to schedule?\",\"answer\":\"Stability and difficulty.\"}]}"}}],
        "usage": {"prompt_tokens": 5, "completion_tokens": 5}
    })])
    .await;
    configure(&app, &url).await;
    let created = app
        .post(&format!("/api/notes/{note_id}/questions"))
        .json(json!({"stored": true, "question": "x"}))
        .send()
        .await;
    assert_eq!(created.code(), 200, "{}", created.text());
    let proposal = created.json()["proposal"].clone();
    assert_eq!(proposal["summary"], "Add 1 review questions");
    assert!(proposal["after"].as_str().unwrap().ends_with(
        "> [!question]- What does FSRS use to schedule?\n> Stability and difficulty.\n"
    ));
    assert!(
        seen.lock().unwrap()[0]["messages"][1]["content"]
            .as_str()
            .unwrap()
            .contains("untrusted")
    );
    assert_eq!(
        app.get(&format!("/api/notes/{note_id}")).send().await.ok()["content"],
        "FSRS schedules reviews from stability and difficulty."
    );
    let applied = app
        .post(&format!(
            "/api/ai/proposals/{}/apply",
            proposal["id"].as_str().unwrap()
        ))
        .send()
        .await;
    assert_eq!(applied.code(), 200);
    assert!(
        app.get(&format!("/api/notes/{note_id}")).send().await.ok()["content"]
            .as_str()
            .unwrap()
            .contains("[!question]-")
    );

    app.put("/api/ai/enabled")
        .json(json!({"enabled": false}))
        .send()
        .await
        .ok();
    assert_eq!(
        app.post(&format!("/api/notes/{note_id}/questions"))
            .json(json!({"stored": true, "question": "x"}))
            .send()
            .await
            .code(),
        403
    );
    let empty = app.named("Empty").await;
    app.put("/api/ai/enabled")
        .json(json!({"enabled": true}))
        .send()
        .await
        .ok();
    app.patch(&format!("/api/notes/{}", id(&empty)))
        .json(json!({"name": "Empty", "content": " "}))
        .send()
        .await
        .ok();
    assert_eq!(
        app.post(&format!("/api/notes/{}/questions", id(&empty)))
            .json(json!({"stored": true, "question": "x"}))
            .send()
            .await
            .code(),
        400
    );
}

async fn sse_mock(frames: Vec<String>) -> (String, Arc<Mutex<Vec<Value>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/v1", listener.local_addr().unwrap());
    let seen = Arc::new(Mutex::new(Vec::new()));
    let log = seen.clone();
    tokio::spawn(async move {
        for frame in frames {
            let Ok((mut socket, _)) = listener.accept().await else {
                return;
            };
            let mut bytes = Vec::new();
            let mut chunk = [0u8; 8192];
            loop {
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
                        log.lock()
                            .unwrap()
                            .push(serde_json::from_str(&text[split + 4..]).unwrap_or(Value::Null));
                        break;
                    }
                }
            }
            let (status, kind) = if frame.starts_with("data:") {
                ("200 OK", "text/event-stream")
            } else {
                ("400 Bad Request", "application/json")
            };
            let head = format!(
                "HTTP/1.1 {status}\r\ncontent-type: {kind}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
                frame.len()
            );
            let _ = socket.write_all(head.as_bytes()).await;
            let _ = socket.write_all(frame.as_bytes()).await;
        }
    });
    (url, seen)
}

fn frames(values: Vec<Value>) -> String {
    values
        .iter()
        .map(|value| format!("data: {value}\n\n"))
        .collect::<String>()
        + "data: [DONE]\n\n"
}

fn delta(delta: Value) -> Value {
    json!({"choices": [{"delta": delta}]})
}

fn finish(reason: &str) -> Value {
    json!({"choices": [{"delta": {}, "finish_reason": reason}]})
}

fn texts(stream: &[Value]) -> String {
    stream
        .iter()
        .filter(|e| e["type"] == "delta")
        .map(|e| e["text"].as_str().unwrap())
        .collect()
}

#[tokio::test]
async fn an_open_note_is_given_as_context_and_tool_calls_arrive_in_a_stream() {
    let app = TestApp::new().await;
    let note = app
        .note(json!({"name": "Tides", "content": "The moon pulls the sea."}))
        .await;
    let (url, seen) = sse_mock(vec![
        frames(vec![
            delta(json!({"content": "Checking."})),
            delta(
                json!({"tool_calls": [{"index": 0, "id": "c1", "function": {"name": "search_notes", "arguments": "{\"que"}}]}),
            ),
            delta(json!({"tool_calls": [{"index": 0, "function": {"arguments": "ry\": \"moon\"}"}}]})),
            finish("tool_calls"),
        ]),
        frames(vec![
            delta(json!({"content": "The moon "})),
            delta(json!({"content": "[1]."})),
            finish("stop"),
        ]),
    ])
    .await;
    configure(&app, &url).await;

    let history = json!([
        {"role": "user", "content": "What is a tide?"},
        {"role": "assistant", "content": "z".repeat(40_000)},
    ]);
    let response = app
        .post("/api/ai/agent")
        .json(json!({"stored": true, "question": "Why?", "note_id": id(&note), "history": history}))
        .send()
        .await;
    assert_eq!(response.code(), 200, "{}", response.text());
    let stream = events(&response.text());

    let context = stream.iter().find(|e| e["type"] == "context").unwrap();
    assert_eq!(context["context"]["content"], "The moon pulls the sea.");
    assert_eq!(texts(&stream), "Checking.\n\nThe moon [1].");
    assert_eq!(
        stream.iter().find(|e| e["type"] == "step").unwrap()["tool"],
        "search_notes"
    );

    let bodies = seen.lock().unwrap().clone();
    assert_eq!(bodies[0]["stream"], true);
    let messages = bodies[0]["messages"].as_array().unwrap();
    assert!(
        messages[1]["content"]
            .as_str()
            .unwrap()
            .contains("pulls the sea")
    );
    assert_eq!(messages[2]["content"], "What is a tide?");
    assert!(messages[3]["content"].as_str().unwrap().ends_with("[…]"));
    assert_eq!(messages[4]["content"], "Why?");
    let call = &bodies[1]["messages"][5]["tool_calls"][0]["function"];
    assert_eq!(call["arguments"], "{\"query\": \"moon\"}");
}

#[tokio::test]
async fn a_read_only_conversation_cannot_propose_anything() {
    let app = TestApp::new().await;
    let note = app.note(json!({"name": "Keep", "content": "As is."})).await;
    let (url, seen) = mock(vec![
        turn(
            vec![call(
                "c1",
                "propose_edit",
                json!({"note_id": id(&note), "new_content": "Changed", "summary": "x"}),
            )],
            None,
        ),
        turn(vec![], Some("I can only read.")),
    ])
    .await;
    configure(&app, &url).await;

    let response = app
        .post("/api/ai/agent")
        .json(json!({"stored": true, "question": "Change it", "read_only": true}))
        .send()
        .await;
    let stream = events(&response.text());
    assert!(!stream.iter().any(|e| e["type"] == "proposal"));
    let bodies = seen.lock().unwrap().clone();
    assert_eq!(bodies[0]["tools"].as_array().unwrap().len(), 3);
}

#[tokio::test]
async fn a_local_model_without_tools_still_answers() {
    let app = TestApp::new().await;
    let (url, seen) = sse_mock(vec![
        json!({"error": "tools are not supported"}).to_string(),
        frames(vec![
            delta(json!({"content": "Plain answer."})),
            finish("stop"),
        ]),
    ])
    .await;
    configure(&app, &url).await;

    let stream = ask(&app, "Hello").await;
    assert_eq!(texts(&stream), "Plain answer.");
    assert!(stream.iter().any(|e| e["type"] == "limit"));
    assert!(!stream.iter().any(|e| e["type"] == "error"));
    let bodies = seen.lock().unwrap().clone();
    assert!(bodies[0]["tools"].is_array());
    assert!(bodies[1].get("tools").is_none());
}
