use axum::extract::State;
use axum::routing::post;
use axum::{Json, Router};
use serde::Deserialize;
use sqlx::AssertSqlSafe;

use super::{
    NewNote, NoteResponse, default_algorithm, insert_note, live_note, live_project, note_response,
};
use crate::db::models::{PROJECT_COLUMNS, ProjectRow, TAG_COLUMNS, TagRow, new_uid};
use crate::db::{BEGIN_WRITE, Conn};
use crate::error::{ApiResult, Body, P};
use crate::state::AppState;
use crate::time::Ts;

pub const TEMPLATES_PROJECT: &str = "Templates";

#[derive(Deserialize, Default, PartialEq)]
#[serde(rename_all = "kebab-case")]
enum Mode {
    #[default]
    Copy,
    Template,
    FromTemplate,
}

#[derive(Deserialize)]
struct DuplicateBody {
    #[serde(default)]
    mode: Mode,
    #[serde(default)]
    project_id: Option<i64>,
}

async fn templates_project(conn: &mut Conn) -> Result<ProjectRow, sqlx::Error> {
    let existing: Option<ProjectRow> = sqlx::query_as(AssertSqlSafe(format!(
        "SELECT {PROJECT_COLUMNS} FROM projects WHERE lower(projects.name) = lower(?) AND deleted_at IS NULL"
    )))
    .bind(TEMPLATES_PROJECT)
    .fetch_optional(&mut *conn)
    .await?;
    match existing {
        Some(project) => Ok(project),
        None => crate::groups::insert_project(conn, TEMPLATES_PROJECT, false).await,
    }
}

async fn copy_attachments(
    conn: &mut Conn,
    from: &str,
    to: &str,
    content: String,
) -> Result<String, sqlx::Error> {
    let files: Vec<(String, String, String, i64, String)> = sqlx::query_as(
        "SELECT uid, name, mime, size, hash FROM attachments WHERE note_uid = ? ORDER BY id",
    )
    .bind(from)
    .fetch_all(&mut *conn)
    .await?;
    let mut content = content;
    for (uid, name, mime, size, hash) in files {
        let link = format!("attachment:{uid}");
        if !content.contains(&link) {
            continue;
        }
        let copy = new_uid();
        sqlx::query(
            "INSERT INTO attachments (uid, note_uid, name, mime, size, hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&copy)
        .bind(to)
        .bind(name)
        .bind(mime)
        .bind(size)
        .bind(hash)
        .bind(Ts::now())
        .execute(&mut *conn)
        .await?;
        content = content.replace(&link, &format!("attachment:{copy}"));
    }
    Ok(content)
}

async fn duplicate_note(
    State(state): State<AppState>,
    P(note_id): P<i64>,
    Body(body): Body<DuplicateBody>,
) -> ApiResult<Json<NoteResponse>> {
    let mut tx = state.db.begin_with(BEGIN_WRITE).await?;
    let source = live_note(&mut tx, note_id).await?;
    let tags: Vec<TagRow> = sqlx::query_as(AssertSqlSafe(format!(
        "SELECT {TAG_COLUMNS} FROM tags WHERE id IN (SELECT tag_id FROM note_tags WHERE note_id = ?) ORDER BY id"
    )))
    .bind(note_id)
    .fetch_all(&mut *tx)
    .await?;
    let project = match body.mode {
        Mode::Copy => match source.project_id {
            Some(id) => live_project(&mut tx, id).await.ok(),
            None => None,
        },
        Mode::Template => Some(templates_project(&mut tx).await?),
        Mode::FromTemplate => match body.project_id {
            Some(id) => Some(live_project(&mut tx, id).await?),
            None => None,
        },
    };
    let project_paused = project.as_ref().is_some_and(|p| p.paused);
    let (in_review, paused) = match body.mode {
        Mode::Copy => (source.in_review, source.paused_at.is_some()),
        Mode::Template => (false, false),
        Mode::FromTemplate => (true, project_paused),
    };
    let name = if body.mode == Mode::Copy {
        format!("{} (copy)", source.name.trim_end())
    } else {
        source.name.clone()
    };
    let uid = new_uid();
    let content = copy_attachments(&mut tx, &source.uid, &uid, source.content.clone()).await?;
    let algorithm = default_algorithm(&mut tx).await?;
    let copy = insert_note(
        &mut tx,
        NewNote {
            uid: Some(&uid),
            name: &name,
            content: &content,
            algorithm,
            difficulty_tag: tags.iter().find(|t| t.is_difficulty),
            tag_ids: tags
                .iter()
                .filter(|t| !t.is_difficulty)
                .map(|t| t.id)
                .collect(),
            project_id: project.map(|p| p.id),
            first_reminder_at: Ts::now(),
            paused,
            in_review,
            created_at: None,
            updated_at: None,
        },
        None,
    )
    .await?;
    let response = note_response(&mut tx, copy).await?;
    tx.commit().await?;
    Ok(Json(response))
}

pub fn router() -> Router<AppState> {
    Router::new().route("/notes/{note_id}/duplicate", post(duplicate_note))
}
