use axum::extract::State;
use axum::routing::get;
use axum::{Json, Router};
use serde::{Deserialize, Serialize};

use crate::db::Conn;
use crate::error::{ApiError, ApiResult, Q};
use crate::state::AppState;
use crate::time::Ts;

const HISTORY_DAYS: i64 = 30;
const FORECAST_DAYS: i64 = 14;
const MAX_OFFSET_MINUTES: i64 = 14 * 60;
const DUE_NOTES: &str =
    "notes.deleted_at IS NULL AND notes.in_review = 1 AND notes.paused_at IS NULL";

#[derive(Deserialize)]
struct StatsQuery {
    #[serde(default)]
    offset: i64,
}

#[derive(Serialize, sqlx::FromRow)]
struct Day {
    date: String,
    count: i64,
}

#[derive(Serialize)]
struct Recall {
    reviews: i64,
    remembered: i64,
}

#[derive(Serialize, sqlx::FromRow)]
struct Library {
    in_review: i64,
    paused: i64,
    note_only: i64,
}

#[derive(Serialize)]
struct Stats {
    reviewed_today: i64,
    total_reviews: i64,
    due_now: i64,
    streak: i64,
    recall: Recall,
    history: Vec<Day>,
    forecast: Vec<Day>,
    library: Library,
}

async fn history(conn: &mut Conn, now: Ts, shift: &str) -> Result<Vec<Day>, sqlx::Error> {
    sqlx::query_as(
        "WITH RECURSIVE days(back) AS (SELECT ?3 - 1 UNION ALL SELECT back - 1 FROM days WHERE back > 0), \
         counts(day, total) AS (SELECT date(reviewed_at, ?2), count(*) FROM reminders \
         WHERE reviewed_at IS NOT NULL AND deleted_at IS NULL GROUP BY 1) \
         SELECT date(?1, ?2, '-' || back || ' days') AS date, coalesce(total, 0) AS count FROM days \
         LEFT JOIN counts ON day = date(?1, ?2, '-' || back || ' days') ORDER BY date",
    )
    .bind(now)
    .bind(shift)
    .bind(HISTORY_DAYS)
    .fetch_all(conn)
    .await
}

async fn forecast(conn: &mut Conn, now: Ts, shift: &str) -> Result<Vec<Day>, sqlx::Error> {
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "WITH RECURSIVE days(ahead) AS (SELECT 0 UNION ALL SELECT ahead + 1 FROM days WHERE ahead < ?3 - 1), \
         counts(day, total) AS (SELECT max(date(remind_at, ?2), date(?1, ?2)), count(*) FROM reminders \
         JOIN notes ON notes.id = reminders.note_id WHERE reviewed_at IS NULL AND reminders.deleted_at IS NULL \
         AND {DUE_NOTES} GROUP BY 1) \
         SELECT date(?1, ?2, ahead || ' days') AS date, coalesce(total, 0) AS count FROM days \
         LEFT JOIN counts ON day = date(?1, ?2, ahead || ' days') ORDER BY date"
    )))
    .bind(now)
    .bind(shift)
    .bind(FORECAST_DAYS)
    .fetch_all(conn)
    .await
}

async fn streak(conn: &mut Conn, now: Ts, shift: &str) -> Result<i64, sqlx::Error> {
    let ago: Vec<i64> = sqlx::query_scalar(
        "SELECT DISTINCT CAST(julianday(date(?1, ?2)) - julianday(date(reviewed_at, ?2)) AS INTEGER) AS ago \
         FROM reminders WHERE reviewed_at IS NOT NULL AND deleted_at IS NULL AND ago >= 0 ORDER BY ago",
    )
    .bind(now)
    .bind(shift)
    .fetch_all(conn)
    .await?;
    let start = match ago.first() {
        Some(&first) if first <= 1 => first,
        _ => return Ok(0),
    };
    Ok(ago
        .iter()
        .zip(start..)
        .take_while(|(day, expected)| **day == *expected)
        .count() as i64)
}

async fn stats(State(state): State<AppState>, Q(query): Q<StatsQuery>) -> ApiResult<Json<Stats>> {
    if query.offset.abs() > MAX_OFFSET_MINUTES {
        return Err(ApiError::bad_request("Unknown time zone offset."));
    }
    let shift = format!("{:+} minutes", query.offset);
    let now = Ts::now();
    let mut tx = state.db.begin().await?;
    let history = history(&mut tx, now, &shift).await?;
    let forecast = forecast(&mut tx, now, &shift).await?;
    let streak = streak(&mut tx, now, &shift).await?;
    let (reviews, remembered): (i64, i64) = sqlx::query_as(
        "SELECT count(*), count(*) FILTER (WHERE rating <> 'again') FROM reminders \
         WHERE reviewed_at IS NOT NULL AND deleted_at IS NULL AND rating IS NOT NULL \
         AND date(reviewed_at, ?2) > date(?1, ?2, '-' || ?3 || ' days')",
    )
    .bind(now)
    .bind(&shift)
    .bind(HISTORY_DAYS)
    .fetch_one(&mut *tx)
    .await?;
    let total_reviews: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM reminders WHERE reviewed_at IS NOT NULL AND deleted_at IS NULL",
    )
    .fetch_one(&mut *tx)
    .await?;
    let due_now: i64 = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
        "SELECT count(DISTINCT notes.id) FROM reminders JOIN notes ON notes.id = reminders.note_id \
         WHERE reviewed_at IS NULL AND reminders.deleted_at IS NULL AND remind_at <= ? AND {DUE_NOTES}"
    )))
    .bind(now)
    .fetch_one(&mut *tx)
    .await?;
    let library: Library = sqlx::query_as(
        "SELECT count(*) FILTER (WHERE in_review = 1 AND paused_at IS NULL) AS in_review, \
         count(*) FILTER (WHERE in_review = 1 AND paused_at IS NOT NULL) AS paused, \
         count(*) FILTER (WHERE in_review = 0) AS note_only FROM notes WHERE deleted_at IS NULL",
    )
    .fetch_one(&mut *tx)
    .await?;
    Ok(Json(Stats {
        reviewed_today: history.last().map_or(0, |day| day.count),
        total_reviews,
        due_now,
        streak,
        recall: Recall {
            reviews,
            remembered,
        },
        history,
        forecast,
        library,
    }))
}

pub fn router() -> Router<AppState> {
    Router::new().route("/stats", get(stats))
}
