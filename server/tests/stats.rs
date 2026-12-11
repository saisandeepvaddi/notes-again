mod common;

use common::*;
use serde_json::Value;

async fn stats(app: &TestApp, offset: i64) -> Value {
    app.get(&format!("/api/stats?offset={offset}"))
        .send()
        .await
        .ok()
}

#[tokio::test]
async fn counts_reviews_recall_streak_and_what_is_coming() {
    let app = TestApp::new().await;
    let first = app.named("first").await;
    let second = app.named("second").await;
    app.named("waiting").await;
    app.note(json!({ "name": "plain", "in_review": false }))
        .await;
    app.review(&first, "good").await;
    app.review(&second, "again").await;
    app.exec(&format!(
        "UPDATE reminders SET reviewed_at = datetime('now', '-1 days') WHERE reviewed_at IS NOT NULL AND note_id = {}",
        id(&second)
    ))
    .await;

    let report = stats(&app, 0).await;

    assert_eq!(report["reviewed_today"], 1);
    assert_eq!(report["total_reviews"], 2);
    assert_eq!(report["streak"], 2);
    assert_eq!(report["recall"], json!({ "reviews": 2, "remembered": 1 }));
    assert_eq!(
        report["library"],
        json!({ "in_review": 3, "paused": 0, "note_only": 1 })
    );
    let history = report["history"].as_array().unwrap();
    assert_eq!(history.len(), 30);
    assert_eq!(history[29]["count"], 1);
    assert_eq!(history[28]["count"], 1);
    let forecast = report["forecast"].as_array().unwrap();
    assert_eq!(forecast.len(), 14);
    assert_eq!(forecast[0]["date"], history[29]["date"]);
    let coming: i64 = forecast.iter().map(|d| d["count"].as_i64().unwrap()).sum();
    assert!(coming >= report["due_now"].as_i64().unwrap());
    assert_eq!(report["due_now"], 1);
}

#[tokio::test]
async fn days_follow_the_callers_time_zone_and_a_gap_ends_the_streak() {
    let app = TestApp::new().await;
    let note = app.named("n").await;
    app.review(&note, "good").await;
    app.exec(
        "UPDATE reminders SET reviewed_at = date('now', '-3 days') || ' 23:30:00.000000' WHERE reviewed_at IS NOT NULL",
    )
    .await;

    let utc = stats(&app, 0).await;
    let east = stats(&app, 60).await;

    assert_eq!(utc["streak"], 0);
    let day = |report: &Value| {
        report["history"]
            .as_array()
            .unwrap()
            .iter()
            .find(|d| d["count"] == 1)
            .unwrap()["date"]
            .as_str()
            .unwrap()
            .to_string()
    };
    assert!(day(&east) > day(&utc));
    let refused = app.get("/api/stats?offset=100000").send().await;
    assert_eq!(refused.code(), 400);
}
