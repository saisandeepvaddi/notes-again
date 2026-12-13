use futures_util::StreamExt;
use serde_json::{Value, json};
use std::collections::BTreeMap;
use tokio::sync::mpsc;

use super::{DiscussionRequest, MAX_OUTPUT, Provider, provider};
use crate::error::ApiError;

const MAX_FRAME: usize = 256 * 1024;
const MAX_ARGUMENTS: usize = 512 * 1024;

pub(super) enum Failure {
    Rejected(ApiError),
    Failed(ApiError),
}

pub(super) struct Reply {
    pub body: Value,
    pub streamed: bool,
    pub truncated: bool,
}

#[derive(Default)]
struct Tool {
    id: String,
    name: String,
    arguments: String,
}

#[derive(Default)]
struct Assembled {
    text: String,
    tools: BTreeMap<u64, Tool>,
    thoughts: BTreeMap<u64, Value>,
    input: u64,
    output: u64,
    items: Vec<Value>,
    truncated: bool,
    done: bool,
}

fn broken(message: &str) -> Failure {
    Failure::Failed(ApiError::new(
        axum::http::StatusCode::BAD_GATEWAY,
        message.to_string(),
    ))
}

impl Assembled {
    fn take(&mut self, provider: Provider, event: &Value) -> Result<Option<String>, Failure> {
        if event.get("error").is_some() || event["type"] == "error" {
            return Err(broken("The provider interrupted this response."));
        }
        let mut delta = None;
        match provider {
            Provider::Responses => match event["type"].as_str().unwrap_or_default() {
                "response.output_text.delta" => {
                    delta = event["delta"].as_str().map(str::to_string);
                }
                "response.output_item.done" => self.items.push(event["item"].clone()),
                kind @ ("response.completed" | "response.incomplete") => {
                    let usage = &event["response"]["usage"];
                    self.input = usage["input_tokens"].as_u64().unwrap_or(0);
                    self.output = usage["output_tokens"].as_u64().unwrap_or(0);
                    if self.items.is_empty()
                        && let Some(items) = event["response"]["output"].as_array()
                    {
                        self.items = items.clone();
                    }
                    self.truncated = kind == "response.incomplete";
                    self.done = true;
                }
                "response.failed" => return Err(broken("The provider interrupted this response.")),
                _ => {}
            },
            Provider::Openai => {
                let choice = &event["choices"][0];
                delta = choice["delta"]["content"].as_str().map(str::to_string);
                for call in choice["delta"]["tool_calls"]
                    .as_array()
                    .into_iter()
                    .flatten()
                {
                    let tool = self
                        .tools
                        .entry(call["index"].as_u64().unwrap_or(0))
                        .or_default();
                    if let Some(id) = call["id"].as_str() {
                        tool.id = id.to_string();
                    }
                    if let Some(name) = call["function"]["name"].as_str() {
                        tool.name.push_str(name);
                    }
                    if let Some(part) = call["function"]["arguments"].as_str() {
                        tool.arguments.push_str(part);
                    }
                }
                if let Some(reason) = choice["finish_reason"].as_str() {
                    self.truncated = reason == "length";
                    self.done = true;
                }
                if event["usage"].is_object() {
                    self.input = event["usage"]["prompt_tokens"].as_u64().unwrap_or(0);
                    self.output = event["usage"]["completion_tokens"].as_u64().unwrap_or(0);
                }
            }
            Provider::Anthropic => {
                let index = event["index"].as_u64().unwrap_or(0);
                match event["type"].as_str().unwrap_or_default() {
                    "message_start" => {
                        self.input = event["message"]["usage"]["input_tokens"]
                            .as_u64()
                            .unwrap_or(0);
                    }
                    "content_block_start"
                        if matches!(
                            event["content_block"]["type"].as_str(),
                            Some("thinking" | "redacted_thinking")
                        ) =>
                    {
                        self.thoughts.insert(index, event["content_block"].clone());
                    }
                    "content_block_start" if event["content_block"]["type"] == "tool_use" => {
                        let tool = self.tools.entry(index).or_default();
                        tool.id = event["content_block"]["id"]
                            .as_str()
                            .unwrap_or_default()
                            .into();
                        tool.name = event["content_block"]["name"]
                            .as_str()
                            .unwrap_or_default()
                            .into();
                    }
                    "content_block_delta" => {
                        delta = event["delta"]["text"].as_str().map(str::to_string);
                        if let Some(block) = self.thoughts.get_mut(&index) {
                            for (field, key) in
                                [("thinking", "thinking"), ("signature", "signature")]
                            {
                                if let Some(part) = event["delta"][key].as_str() {
                                    let so_far = block[field].as_str().unwrap_or_default();
                                    block[field] = json!(format!("{so_far}{part}"));
                                }
                            }
                        }
                        if let Some(part) = event["delta"]["partial_json"].as_str() {
                            self.tools
                                .entry(index)
                                .or_default()
                                .arguments
                                .push_str(part);
                        }
                    }
                    "message_delta" => {
                        self.output = event["usage"]["output_tokens"].as_u64().unwrap_or(0);
                        self.truncated = event["delta"]["stop_reason"] == "max_tokens";
                    }
                    "message_stop" => self.done = true,
                    _ => {}
                }
            }
        }
        if let Some(text) = &delta {
            self.text.push_str(text);
        }
        if self.text.len() > MAX_OUTPUT
            || self
                .tools
                .values()
                .map(|t| t.arguments.len())
                .sum::<usize>()
                > MAX_ARGUMENTS
            || self.items.len() > 64
        {
            return Err(broken("The response exceeded its size limit."));
        }
        Ok(delta.filter(|text| !text.is_empty()))
    }

    fn body(self, provider: Provider) -> Value {
        match provider {
            Provider::Responses => {
                json!({"output": self.items, "usage": {"input_tokens": self.input, "output_tokens": self.output}})
            }
            Provider::Openai => {
                let mut message = json!({"role": "assistant", "content": self.text});
                if !self.tools.is_empty() {
                    message["tool_calls"] = self
                        .tools
                        .into_values()
                        .map(|t| json!({"id": t.id, "type": "function", "function": {"name": t.name, "arguments": t.arguments}}))
                        .collect();
                }
                json!({"choices": [{"message": message}], "usage": {"prompt_tokens": self.input, "completion_tokens": self.output}})
            }
            Provider::Anthropic => {
                let mut content: Vec<Value> = self.thoughts.into_values().collect();
                if !self.text.is_empty() {
                    content.push(json!({"type": "text", "text": self.text}));
                }
                content.extend(self.tools.into_values().map(|t| {
                    let input: Value = serde_json::from_str(&t.arguments).unwrap_or(json!({}));
                    json!({"type": "tool_use", "id": t.id, "name": t.name, "input": input})
                }));
                json!({"content": content, "usage": {"input_tokens": self.input, "output_tokens": self.output}})
            }
        }
    }
}

pub(super) async fn turn(
    request: &DiscussionRequest,
    mut payload: Value,
    separate: bool,
    tx: &mpsc::Sender<Value>,
) -> Result<Reply, Failure> {
    payload["stream"] = json!(true);
    if matches!(request.provider, Provider::Openai) {
        payload["stream_options"] = json!({"include_usage": true});
    }
    let response = provider::open(request, &payload)
        .await
        .map_err(Failure::Failed)?;
    let status = response.status().as_u16();
    if !response.status().is_success() {
        let error = provider::refusal(request, response).await;
        return Err(match status {
            400 | 422 => Failure::Rejected(error),
            _ => Failure::Failed(error),
        });
    }
    let streamed = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.starts_with("text/event-stream"));
    if !streamed {
        let body = response
            .json::<Value>()
            .await
            .map_err(|_| broken("The provider returned an unreadable response."))?;
        return Ok(Reply {
            body,
            streamed: false,
            truncated: false,
        });
    }

    let mut upstream = response.bytes_stream();
    let mut buffer: Vec<u8> = Vec::new();
    let mut assembled = Assembled::default();
    let mut first = true;
    while let Some(chunk) = upstream.next().await {
        let chunk = chunk.map_err(|_| broken("Connection to the provider was interrupted."))?;
        buffer.extend_from_slice(&chunk);
        while let Some(end) = buffer.iter().position(|&b| b == b'\n') {
            let line: Vec<u8> = buffer.drain(..=end).collect();
            let line = std::str::from_utf8(&line)
                .map_err(|_| broken("The provider sent invalid text."))?;
            let Some(data) = line.trim_end().strip_prefix("data:") else {
                continue;
            };
            let data = data.trim_start();
            if data == "[DONE]" {
                assembled.done = true;
                continue;
            }
            let event: Value = serde_json::from_str(data)
                .map_err(|_| broken("The provider sent an unreadable stream."))?;
            if let Some(mut text) = assembled.take(request.provider, &event)? {
                if first && separate {
                    text.insert_str(0, "\n\n");
                }
                first = false;
                let _ = tx.send(json!({"type":"delta","text":text})).await;
            }
        }
        if buffer.len() > MAX_FRAME {
            return Err(broken("The provider's stream exceeded its size limit."));
        }
    }
    if !assembled.done {
        return Err(broken("The provider closed the stream before finishing."));
    }
    let truncated = assembled.truncated;
    Ok(Reply {
        body: assembled.body(request.provider),
        streamed: true,
        truncated,
    })
}
