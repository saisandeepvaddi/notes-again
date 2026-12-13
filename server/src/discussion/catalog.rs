use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::LazyLock;
use std::time::{Duration, SystemTime};

use axum::extract::State;
use axum::{Json, extract::Query};
use serde::{Deserialize, Serialize};

use super::{Provider, validate_base_url, validate_model};
use crate::error::ApiError;
use crate::state::AppState;

pub const SOURCE: &str = "https://models.dev/api.json";
const SNAPSHOT: &str = include_str!("catalog-snapshot.json");
const MAX_BYTES: usize = 40 * 1024 * 1024;
const TTL: Duration = Duration::from_secs(24 * 60 * 60);
const TIMEOUT: Duration = Duration::from_secs(20);

const FIRST: [&str; 12] = [
    "openrouter",
    "openai",
    "anthropic",
    "google",
    "xai",
    "mistral",
    "deepseek",
    "groq",
    "togetherai",
    "fireworks-ai",
    "cerebras",
    "moonshotai",
];

const STALE_AFTER_DAYS: i64 = 150;

const MAJOR_VENDORS: [&str; 10] = [
    "openai",
    "anthropic",
    "google",
    "x-ai",
    "xai",
    "deepseek",
    "mistralai",
    "meta",
    "qwen",
    "moonshotai",
];

const SPECIALISED: [&str; 14] = [
    "healthcare",
    "customtools",
    "deep-research",
    "image",
    "banana",
    "gemma",
    "audio",
    "tts",
    "embed",
    "-live",
    "non-reasoning",
    "contributor",
    "-latest",
    "-exp",
];

fn everyday(provider: &str, id: &str) -> bool {
    if id.starts_with('~') || id.ends_with(":free") || id.ends_with(":tee") {
        return false;
    }
    if SPECIALISED.iter().any(|word| id.contains(word)) {
        return false;
    }
    !matches!(provider, "openrouter" | "vercel")
        || id
            .split_once('/')
            .is_some_and(|(vendor, _)| MAJOR_VENDORS.contains(&vendor))
}

fn line(id: &str) -> String {
    id.split(['-', '_'])
        .map(|part| {
            part.chars()
                .filter(|c| !c.is_ascii_digit() && *c != '.')
                .collect::<String>()
        })
        .filter(|part| !part.is_empty() && part != "v")
        .collect::<Vec<_>>()
        .join("-")
}

fn current(models: Vec<Model>) -> Vec<Model> {
    let day = |model: &Model| {
        model
            .released
            .as_deref()
            .and_then(|date| chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d").ok())
    };
    let newest = models.iter().filter_map(day).max();
    let mut seen = std::collections::HashSet::new();
    models
        .into_iter()
        .filter(|model| {
            newest
                .zip(day(model))
                .is_none_or(|(newest, date)| (newest - date).num_days() <= STALE_AFTER_DAYS)
        })
        .filter(|model| model.released.is_none() || seen.insert(line(&model.id)))
        .collect()
}

#[derive(Deserialize)]
struct RawProvider {
    #[serde(default)]
    name: String,
    #[serde(default)]
    npm: String,
    #[serde(default)]
    api: Option<String>,
    #[serde(default)]
    doc: Option<String>,
    #[serde(default)]
    models: BTreeMap<String, RawModel>,
}

#[derive(Deserialize)]
struct RawModel {
    #[serde(default)]
    name: String,
    #[serde(default)]
    release_date: Option<String>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    tool_call: bool,
    #[serde(default)]
    modalities: Modalities,
}

#[derive(Default, Deserialize)]
struct Modalities {
    #[serde(default)]
    output: Option<Vec<String>>,
}

#[derive(Serialize)]
pub(super) struct Model {
    id: String,
    name: String,
    released: Option<String>,
}

#[derive(Serialize)]
pub(super) struct Entry {
    id: String,
    name: String,
    wire: Provider,
    base_url: Option<String>,
    doc: Option<String>,
    models: Vec<Model>,
}

fn endpoint(id: &str, raw: &RawProvider) -> Option<(Provider, Option<String>)> {
    let fixed = |url: &str| Some((Provider::Openai, Some(url.to_string())));
    match id {
        "openai" => return Some((Provider::Openai, None)),
        "anthropic" => return Some((Provider::Anthropic, None)),
        "google" => return fixed("https://generativelanguage.googleapis.com/v1beta/openai"),
        "xai" => return fixed("https://api.x.ai/v1"),
        "mistral" => return fixed("https://api.mistral.ai/v1"),
        "groq" => return fixed("https://api.groq.com/openai/v1"),
        "togetherai" => return fixed("https://api.together.xyz/v1"),
        "cerebras" => return fixed("https://api.cerebras.ai/v1"),
        "cohere" => return fixed("https://api.cohere.ai/compatibility/v1"),
        "perplexity" => return fixed("https://api.perplexity.ai"),
        "deepinfra" => return fixed("https://api.deepinfra.com/v1/openai"),
        "vercel" => return fixed("https://ai-gateway.vercel.sh/v1"),
        "github-copilot" => return None,
        _ => {}
    }
    let wire = match raw.npm.as_str() {
        "@ai-sdk/openai-compatible" | "@openrouter/ai-sdk-provider" => Provider::Openai,
        "@ai-sdk/anthropic" => Provider::Anthropic,
        _ => return None,
    };
    let url = raw.api.as_deref()?.trim_end_matches('/');
    if url.contains('$') || validate_base_url(url).is_err() {
        return None;
    }
    Some((wire, Some(url.to_string())))
}

fn parse(text: &str) -> Option<Vec<Entry>> {
    let raw: BTreeMap<String, serde_json::Value> = serde_json::from_str(text).ok()?;
    let mut entries: Vec<Entry> = raw
        .into_iter()
        .filter_map(|(id, value)| {
            let raw: RawProvider = serde_json::from_value(value).ok()?;
            let (wire, base_url) = endpoint(&id, &raw)?;
            let mut models: Vec<Model> = raw
                .models
                .into_iter()
                .filter(|(model_id, model)| {
                    model.tool_call
                        && model.status.as_deref() != Some("deprecated")
                        && model.modalities.output.as_ref().is_none_or(|kinds| {
                            !kinds.is_empty() && kinds.iter().all(|kind| kind == "text")
                        })
                        && validate_model(model_id).is_ok()
                        && everyday(&id, model_id)
                })
                .map(|(model_id, model)| Model {
                    name: if model.name.is_empty() {
                        model_id.clone()
                    } else {
                        model.name
                    },
                    id: model_id,
                    released: model.release_date,
                })
                .collect();
            if models.is_empty() {
                return None;
            }
            models.sort_by(|a, b| {
                b.released
                    .cmp(&a.released)
                    .then(a.id.len().cmp(&b.id.len()))
                    .then(a.id.cmp(&b.id))
            });
            let models = current(models);
            Some(Entry {
                name: if raw.name.is_empty() {
                    id.clone()
                } else {
                    raw.name
                },
                id,
                wire,
                base_url,
                doc: raw.doc,
                models,
            })
        })
        .collect();
    let rank = |entry: &Entry| {
        FIRST
            .iter()
            .position(|id| *id == entry.id)
            .unwrap_or(FIRST.len())
    };
    entries.sort_by(|a, b| {
        rank(a)
            .cmp(&rank(b))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    (!entries.is_empty()).then_some(entries)
}

fn cache_path(state: &AppState) -> PathBuf {
    state.config.db_path.with_file_name("ai-catalog.json")
}

async fn download(url: &str) -> Option<String> {
    static CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
        reqwest::Client::builder()
            .timeout(TIMEOUT)
            .build()
            .expect("a catalog HTTP client")
    });
    let mut response = CLIENT.get(url).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        bytes.extend_from_slice(&chunk);
        if bytes.len() > MAX_BYTES {
            return None;
        }
    }
    String::from_utf8(bytes).ok()
}

fn age(path: &PathBuf) -> Option<(SystemTime, Duration)> {
    let written = std::fs::metadata(path).ok()?.modified().ok()?;
    Some((written, written.elapsed().unwrap_or_default()))
}

#[derive(Serialize)]
pub(super) struct Catalog {
    providers: Vec<Entry>,
    updated_at: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct Refresh {
    #[serde(default)]
    refresh: bool,
}

pub(super) async fn catalog(
    State(state): State<AppState>,
    Query(query): Query<Refresh>,
) -> Result<Json<Catalog>, ApiError> {
    super::config::require_enabled(&state).await?;
    let path = cache_path(&state);
    let source = &state.config.ai_catalog_url;
    let stale = age(&path).is_none_or(|(_, age)| age > TTL);
    if !source.is_empty()
        && (stale || query.refresh)
        && let Some(text) = download(source).await
        && parse(&text).is_some()
    {
        let _ = std::fs::write(&path, &text);
    }
    let cached = std::fs::read_to_string(&path)
        .ok()
        .and_then(|text| parse(&text));
    let (providers, updated_at) = match cached {
        Some(providers) => (
            providers,
            age(&path)
                .map(|(written, _)| chrono::DateTime::<chrono::Utc>::from(written).to_rfc3339()),
        ),
        None => (
            parse(SNAPSHOT).ok_or_else(|| ApiError::internal("Could not read the model list."))?,
            None,
        ),
    };
    let mut providers = providers;
    if super::config::load(&state)
        .await
        .is_some_and(|stored| stored.chatgpt.is_some())
        && let Ok(token) = super::signin::access_token(&state).await
    {
        let models: Vec<Model> = super::signin::chatgpt_models(&state, &token)
            .await
            .into_iter()
            .map(|(id, name)| Model {
                id,
                name,
                released: None,
            })
            .collect();
        if !models.is_empty() {
            providers.insert(
                0,
                Entry {
                    id: "chatgpt".into(),
                    name: "ChatGPT plan".into(),
                    wire: Provider::Responses,
                    base_url: None,
                    doc: Some("https://chatgpt.com/settings/usage".into()),
                    models,
                },
            );
        }
    }
    Ok(Json(Catalog {
        providers,
        updated_at,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_bundled_list_covers_the_main_providers_newest_first() {
        let entries = parse(SNAPSHOT).unwrap();
        let ids: Vec<&str> = entries.iter().map(|e| e.id.as_str()).collect();
        assert_eq!(&ids[..4], ["openrouter", "openai", "anthropic", "google"]);
        for entry in &entries {
            assert!(!entry.models.is_empty(), "{}", entry.id);
            assert!(
                entry
                    .models
                    .windows(2)
                    .all(|pair| pair[0].released >= pair[1].released),
                "{}",
                entry.id
            );
            if let Some(url) = &entry.base_url {
                assert!(validate_base_url(url).is_ok(), "{url}");
            }
        }
    }

    fn listed(provider: &str, models: &[(&str, &str)]) -> Vec<String> {
        let models: serde_json::Map<String, serde_json::Value> = models
            .iter()
            .map(|(id, date)| {
                (
                    id.to_string(),
                    serde_json::json!({"tool_call": true, "release_date": date}),
                )
            })
            .collect();
        let text = serde_json::json!({ provider: {"npm": "@openrouter/ai-sdk-provider", "api": "https://ok.test/v1", "models": models}});
        parse(&text.to_string()).unwrap()[0]
            .models
            .iter()
            .map(|model| model.id.clone())
            .collect()
    }

    #[test]
    fn only_the_current_model_of_each_line_is_offered() {
        let ids = listed(
            "openai",
            &[
                ("gpt-6.3-astra", "2026-12-11"),
                ("gpt-6.3-astra-healthcare", "2026-12-11"),
                ("gpt-6.2-astra", "2026-11-17"),
                ("gpt-6.2-sol", "2026-11-17"),
                ("gpt-6-sol", "2026-09-22"),
                ("gpt-5.5-pro", "2026-04-23"),
            ],
        );
        assert_eq!(ids, ["gpt-6.3-astra", "gpt-6.2-sol"]);
        let ids = listed(
            "google",
            &[
                ("gemini-4-neon", "2026-11-18"),
                ("gemini-4-carbon", "2026-11-10"),
                ("gemini-3.8-flash", "2026-09-02"),
                ("gemini-flash-latest", "2026-09-02"),
                ("gemma-4-31b-it", "2026-09-02"),
                ("deep-research-preview-04-2026", "2026-11-01"),
            ],
        );
        assert_eq!(
            ids,
            ["gemini-4-neon", "gemini-4-carbon", "gemini-3.8-flash"]
        );
        let ids = listed(
            "openrouter",
            &[
                ("anthropic/claude-opus-5.5", "2026-09-22"),
                ("anthropic/claude-opus-5", "2026-07-24"),
                ("openai/gpt-6.2-sol:free", "2026-11-17"),
                ("~google/gemini-neon-latest", "2026-11-18"),
                ("tiny-lab/flint-1", "2026-12-01"),
            ],
        );
        assert_eq!(ids, ["anthropic/claude-opus-5.5"]);
    }

    #[test]
    fn unusable_providers_and_models_are_left_out() {
        let text = r#"{
            "ok": {"name": "Ok", "npm": "@ai-sdk/openai-compatible", "api": "https://ok.test/v1/",
                   "models": {"a": {"tool_call": true}, "old": {"tool_call": true, "status": "deprecated"},
                              "embed": {"tool_call": false}, "bad id!": {"tool_call": true},
                              "pic": {"tool_call": true, "modalities": {"output": ["text", "image"]}}}},
            "templated": {"npm": "@ai-sdk/openai-compatible", "api": "https://${HOST}/v1", "models": {"a": {"tool_call": true}}},
            "plain": {"npm": "@ai-sdk/openai-compatible", "api": "http://plain.test/v1", "models": {"a": {"tool_call": true}}},
            "cloud": {"npm": "@ai-sdk/amazon-bedrock", "models": {"a": {"tool_call": true}}},
            "broken": 4
        }"#;
        let entries = parse(text).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].base_url.as_deref(), Some("https://ok.test/v1"));
        assert_eq!(entries[0].models.len(), 1);
        assert!(parse("<html>").is_none() && parse("{}").is_none());
    }
}
