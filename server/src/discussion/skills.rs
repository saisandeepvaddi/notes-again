use axum::extract::State;
use axum::http::{HeaderValue, header};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Extension, Json, Router};
use serde::Serialize;

use super::config::require_enabled;
use crate::auth::Identity;
use crate::error::{ApiError, ApiResult};
use crate::state::AppState;

pub(crate) const FILES: [(&str, &str); 5] = [
    (
        "notes-again/SKILL.md",
        include_str!("../../../skills/notes-again/SKILL.md"),
    ),
    (
        "notes-again/scripts/na.sh",
        include_str!("../../../skills/notes-again/scripts/na.sh"),
    ),
    (
        "notes-again-research/SKILL.md",
        include_str!("../../../skills/notes-again-research/SKILL.md"),
    ),
    (
        "notes-again-decks/SKILL.md",
        include_str!("../../../skills/notes-again-decks/SKILL.md"),
    ),
    (
        "notes-again-server/SKILL.md",
        include_str!("../../../skills/notes-again-server/SKILL.md"),
    ),
];

#[derive(Serialize)]
struct SkillInfo {
    name: String,
    description: String,
    files: Vec<&'static str>,
}

fn field(text: &str, key: &str) -> String {
    text.lines()
        .skip(1)
        .take_while(|line| line.trim() != "---")
        .find_map(|line| line.strip_prefix(key)?.strip_prefix(':'))
        .map(|value| value.trim().to_string())
        .unwrap_or_default()
}

fn skills() -> Vec<SkillInfo> {
    FILES
        .iter()
        .filter(|(path, _)| path.ends_with("/SKILL.md"))
        .map(|(path, text)| {
            let folder = path.trim_end_matches("/SKILL.md");
            SkillInfo {
                name: field(text, "name"),
                description: field(text, "description"),
                files: FILES
                    .iter()
                    .map(|(file, _)| *file)
                    .filter(|file| file.starts_with(&format!("{folder}/")))
                    .collect(),
            }
        })
        .collect()
}

async fn list(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
) -> ApiResult<Json<Vec<SkillInfo>>> {
    identity.require_session()?;
    require_enabled(&state).await?;
    Ok(Json(skills()))
}

async fn download(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
) -> ApiResult<Response> {
    identity.require_session()?;
    require_enabled(&state).await?;
    let mut zip = crate::zip::ZipWriter::new();
    for (path, text) in FILES {
        zip.add(path, text.as_bytes()).map_err(ApiError::internal)?;
    }
    let mut response = zip.finish().map_err(ApiError::internal)?.into_response();
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/zip"),
    );
    headers.insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_static("attachment; filename=\"notes-again-skills.zip\""),
    );
    Ok(response)
}

pub(super) fn router() -> Router<AppState> {
    Router::new()
        .route("/ai/skills", get(list))
        .route("/ai/skills/download", get(download))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_skill_has_a_name_and_description() {
        let all = skills();
        assert_eq!(all.len(), 4);
        for skill in all {
            assert!(skill.name.starts_with("notes-again"));
            assert!(skill.description.len() > 40, "{}", skill.name);
            assert!(skill.files.iter().all(|f| f.starts_with(&skill.name)));
        }
    }
}
