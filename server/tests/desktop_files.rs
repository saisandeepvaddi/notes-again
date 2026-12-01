mod common;

use std::fs;
use std::path::Path;

use common::*;
use notes_again_server::config::AuthMode;
use serde_json::json;

const SECRET: &str = "launch-secret";

async fn desktop() -> TestApp {
    let app = TestApp::with(|c| {
        c.auth_mode = AuthMode::Desktop;
        c.desktop_secret = Some(SECRET.into());
    })
    .await;
    assert_eq!(
        app.get(&format!("/api/auth/desktop?secret={SECRET}"))
            .send()
            .await
            .code(),
        303
    );
    app
}

fn path_of(dir: &Path, name: &str) -> String {
    fs::canonicalize(dir)
        .unwrap()
        .join(name)
        .display()
        .to_string()
}

async fn open(app: &TestApp, path: &str, confirmed: bool) -> Res {
    app.post("/api/desktop/files/open")
        .json(json!({"path": path, "confirmed": confirmed}))
        .send()
        .await
}

#[tokio::test]
async fn file_routes_only_exist_in_the_desktop_app() {
    let app = TestApp::new().await;
    assert_eq!(
        app.get("/api/desktop/files/recent").send().await.code(),
        404
    );
}

#[tokio::test]
async fn opening_checks_the_path_type_and_asks_before_an_unknown_folder() {
    let app = desktop().await;
    let dir = tempfile::tempdir().unwrap();
    fs::write(dir.path().join("a.md"), "# Hello\n").unwrap();
    fs::write(dir.path().join("b.md"), "second").unwrap();
    fs::write(dir.path().join("c.exe"), "no").unwrap();
    fs::write(dir.path().join("bin.md"), [0xff, 0xfe, 0x00]).unwrap();

    assert_eq!(open(&app, "relative/a.md", true).await.code(), 400);
    assert_eq!(
        open(&app, &path_of(dir.path(), "missing.md"), true)
            .await
            .code(),
        404
    );
    assert_eq!(
        open(&app, &path_of(dir.path(), "c.exe"), true).await.code(),
        400
    );
    assert_eq!(
        open(&app, &path_of(dir.path(), "bin.md"), true)
            .await
            .code(),
        422
    );

    let asked = open(&app, &path_of(dir.path(), "a.md"), false).await;
    assert_eq!(asked.code(), 409);
    assert!(asked.detail().starts_with("confirm:"));

    let opened = open(&app, &path_of(dir.path(), "a.md"), true).await.ok();
    assert_eq!(opened["content"], "# Hello\n");
    assert_eq!(opened["name"], "a.md");
    assert_eq!(opened["hash"].as_str().unwrap().len(), 64);

    assert_eq!(
        open(&app, &path_of(dir.path(), "b.md"), false).await.code(),
        200
    );
}

#[tokio::test]
async fn saving_needs_an_opened_file_and_detects_outside_changes() {
    let app = desktop().await;
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("note.md");
    fs::write(&file, "one").unwrap();
    let shown = path_of(dir.path(), "note.md");

    let refused = app
        .put("/api/desktop/files/save")
        .json(json!({"path": shown, "content": "x", "force": true}))
        .send()
        .await;
    assert_eq!(refused.code(), 403);
    assert_eq!(fs::read_to_string(&file).unwrap(), "one");

    let opened = open(&app, &shown, true).await.ok();
    let saved = app
        .put("/api/desktop/files/save")
        .json(json!({"path": shown, "content": "two", "expected_hash": opened["hash"]}))
        .send()
        .await;
    assert_eq!(saved.code(), 200);
    assert_eq!(fs::read_to_string(&file).unwrap(), "two");
    let leftovers: Vec<_> = fs::read_dir(dir.path())
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().to_string())
        .collect();
    assert_eq!(leftovers, vec!["note.md".to_string()]);

    fs::write(&file, "changed elsewhere").unwrap();
    let stale = app
        .put("/api/desktop/files/save")
        .json(json!({"path": shown, "content": "three", "expected_hash": saved.json()["hash"]}))
        .send()
        .await;
    assert_eq!(stale.code(), 409);
    assert!(stale.detail().starts_with("changed:"));
    assert_eq!(fs::read_to_string(&file).unwrap(), "changed elsewhere");

    let forced = app
        .put("/api/desktop/files/save")
        .json(json!({"path": shown, "content": "three", "force": true}))
        .send()
        .await;
    assert_eq!(forced.code(), 200);
    assert_eq!(fs::read_to_string(&file).unwrap(), "three");

    fs::remove_file(&file).unwrap();
    let missing = app
        .put("/api/desktop/files/save")
        .json(json!({"path": shown, "content": "four", "expected_hash": forced.json()["hash"]}))
        .send()
        .await;
    assert_eq!(missing.code(), 409);
    assert!(missing.detail().starts_with("missing:"));
}

#[tokio::test]
async fn save_as_creates_a_file_next_to_a_real_folder_only() {
    let app = desktop().await;
    let dir = tempfile::tempdir().unwrap();
    let target = path_of(dir.path(), "copy");
    let created = app
        .post("/api/desktop/files/save-as")
        .json(json!({"path": target, "content": "body"}))
        .send()
        .await;
    assert_eq!(created.code(), 200);
    assert_eq!(created.json()["name"], "copy.md");
    assert_eq!(
        fs::read_to_string(dir.path().join("copy.md")).unwrap(),
        "body"
    );
    assert_eq!(
        app.put("/api/desktop/files/save")
            .json(
                json!({"path": path_of(dir.path(), "copy.md"), "content": "again", "force": true})
            )
            .send()
            .await
            .code(),
        200
    );
    let nowhere = app
        .post("/api/desktop/files/save-as")
        .json(json!({"path": path_of(dir.path(), "no/such/dir/x.md"), "content": "b"}))
        .send()
        .await;
    assert_eq!(nowhere.code(), 400);
}

#[tokio::test]
async fn assets_are_read_only_and_stay_inside_the_files_folder() {
    let app = desktop().await;
    let dir = tempfile::tempdir().unwrap();
    let outside = tempfile::tempdir().unwrap();
    fs::create_dir(dir.path().join("img")).unwrap();
    fs::write(dir.path().join("doc.md"), "![x](img/p.png)").unwrap();
    fs::write(dir.path().join("img/p.png"), [0x89, b'P', b'N', b'G']).unwrap();
    fs::write(dir.path().join("icon.svg"), "<svg/>").unwrap();
    fs::write(outside.path().join("secret.png"), "secret").unwrap();
    let doc = path_of(dir.path(), "doc.md");
    let asset = |rel: &str| {
        format!(
            "/api/desktop/files/asset?file={}&rel={}",
            urlenc(&doc),
            urlenc(rel)
        )
    };

    assert_eq!(app.get(&asset("img/p.png")).send().await.code(), 403);
    open(&app, &doc, true).await.ok();
    let image = app.get(&asset("img/p.png")).send().await;
    assert_eq!(image.code(), 200);
    assert_eq!(image.header("content-type").as_deref(), Some("image/png"));
    assert!(
        image
            .header("content-security-policy")
            .unwrap()
            .contains("sandbox")
    );

    let escape = format!(
        "../{}/secret.png",
        outside.path().file_name().unwrap().to_string_lossy()
    );
    assert!(matches!(
        app.get(&asset(&escape)).send().await.code(),
        403 | 404
    ));
    assert_eq!(app.get(&asset("/etc/passwd")).send().await.code(), 400);
    assert_eq!(app.get(&asset("icon.svg")).send().await.code(), 400);

    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(
            outside.path().join("secret.png"),
            dir.path().join("link.png"),
        )
        .unwrap();
        assert_eq!(app.get(&asset("link.png")).send().await.code(), 403);
    }
}

#[tokio::test]
async fn recent_files_keep_the_last_twenty_paths_and_can_be_cleared() {
    let app = desktop().await;
    let dir = tempfile::tempdir().unwrap();
    for index in 0..22 {
        fs::write(dir.path().join(format!("n{index}.md")), "x").unwrap();
        open(&app, &path_of(dir.path(), &format!("n{index}.md")), true)
            .await
            .ok();
    }
    let recent = app.get("/api/desktop/files/recent").send().await.json();
    let list = recent.as_array().unwrap();
    assert_eq!(list.len(), 20);
    assert!(list[0]["path"].as_str().unwrap().ends_with("n21.md"));
    assert!(
        !list
            .iter()
            .any(|item| item["path"].as_str().unwrap().ends_with("n0.md"))
    );
    assert_eq!(
        app.delete("/api/desktop/files/recent")
            .send()
            .await
            .json()
            .as_array()
            .unwrap()
            .len(),
        0
    );
}

fn urlenc(value: &str) -> String {
    percent_encoding::utf8_percent_encode(value, percent_encoding::NON_ALPHANUMERIC).to_string()
}
