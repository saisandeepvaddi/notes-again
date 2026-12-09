mod common;

use std::path::Path;

use common::TestApp;
use notes_again_server::cli::{Report, execute, wants_cli};

async fn run(app: &TestApp, args: &[&str], stdin: Option<&str>) -> Result<Report, String> {
    let db = app.path("test.db").display().to_string();
    let mut all = vec!["notesagain".to_string(), "--db".to_string(), db];
    all.extend(args.iter().map(|a| a.to_string()));
    let cwd = app.path("");
    let input = stdin.map(str::to_string);
    execute(all, &cwd, move || input).await
}

async fn out(app: &TestApp, args: &[&str]) -> String {
    run(app, args, None).await.unwrap().output
}

#[test]
fn only_the_command_name_or_its_installer_selects_the_cli() {
    let args = |all: &[&str]| all.iter().map(|a| a.to_string()).collect::<Vec<_>>();
    assert!(wants_cli(&args(&["/usr/local/bin/notesagain", "a.md"])));
    assert!(wants_cli(&args(&["notesagain"])));
    assert!(wants_cli(&args(&["/x/notes-again-desktop", "install-cli"])));
    assert!(!wants_cli(&args(&["/x/notes-again-desktop", "a.md"])));
    assert!(!wants_cli(&args(&["/x/notes-again-desktop"])));
}

#[tokio::test]
async fn create_find_and_show_a_note() {
    let app = TestApp::new().await;
    let made = run(
        &app,
        &["new", "Heaps", "-p", "Algorithms", "-t", "trees"],
        Some("A heap keeps the smallest item on top."),
    )
    .await
    .unwrap();
    assert!(made.output.starts_with("Created note "));
    assert!(made.open.is_empty());
    assert!(out(&app, &["list"]).await.contains("Heaps  [Algorithms]"));
    assert!(
        out(&app, &["list", "-p", "algorithms"])
            .await
            .contains("Heaps")
    );
    assert!(
        out(&app, &["search", "smallest", "item"])
            .await
            .contains("Heaps")
    );
    assert_eq!(out(&app, &["list", "--due"]).await, "No notes.\n");
    let id = made
        .output
        .trim_end_matches(".\n")
        .rsplit(' ')
        .next()
        .unwrap();
    let shown = out(&app, &["show", id]).await;
    assert!(shown.contains("# Heaps"));
    assert!(shown.contains("smallest item on top"));
}

#[tokio::test]
async fn open_resolves_files_notes_and_links_without_touching_the_app() {
    let app = TestApp::new().await;
    std::fs::write(app.path("idea.md"), "# Idea").unwrap();
    let note = app.named("Linked").await;
    let uid = note["uid"].as_str().unwrap();
    let id = note["id"].to_string();
    let report = run(&app, &["idea.md", &id, "notesagain://search?q=a"], None)
        .await
        .unwrap();
    assert!(report.launch);
    assert!(Path::new(&report.open[0]).is_absolute());
    assert!(report.open[0].ends_with("idea.md"));
    assert_eq!(report.open[1], format!("notesagain://note/{uid}"));
    assert_eq!(report.open[2], "notesagain://search?q=a");
    assert!(run(&app, &["missing.md"], None).await.is_err());
    assert!(run(&app, &["open", "424242"], None).await.is_err());
    assert!(run(&app, &[], None).await.unwrap().launch);
}

#[tokio::test]
async fn import_a_folder_then_export_it_again() {
    let app = TestApp::new().await;
    let vault = app.path("vault/Cooking");
    std::fs::create_dir_all(&vault).unwrap();
    std::fs::write(vault.join("Stock.md"), "Simmer, never boil.").unwrap();

    let preview = out(&app, &["import", "vault", "--dry-run"]).await;
    assert!(preview.contains("would import 1 notes"), "{preview}");
    assert_eq!(out(&app, &["list"]).await, "No notes.\n");

    let done = out(&app, &["import", "vault"]).await;
    assert!(done.contains("imported 1 notes"), "{done}");
    assert!(out(&app, &["list"]).await.contains("Stock  [Cooking]"));

    out(&app, &["export", "out"]).await;
    let exported = std::fs::read_to_string(app.path("out/Cooking/stock.md"))
        .or_else(|_| std::fs::read_to_string(app.path("out/Cooking/Stock.md")))
        .unwrap();
    assert!(exported.contains("Simmer, never boil."));

    out(&app, &["export", "all.json"]).await;
    assert!(
        std::fs::read_to_string(app.path("all.json"))
            .unwrap()
            .contains("Simmer")
    );
    assert!(run(&app, &["export", "all.json"], None).await.is_err());
    assert!(run(&app, &["export", "vault"], None).await.is_err());
}

#[tokio::test]
async fn a_missing_library_is_reported_not_created() {
    let app = TestApp::new().await;
    let missing = app.path("nowhere.db");
    let args = ["notesagain", "--db", "nowhere.db", "list"].map(str::to_string);
    let error = execute(args.to_vec(), &app.path(""), || None)
        .await
        .unwrap_err();
    assert!(error.contains("No library at"));
    assert!(!missing.exists());
}

#[test]
fn a_named_app_or_bundle_is_opened_through_the_system_on_macos() {
    use notes_again_server::cli::launch_commands;
    use std::path::PathBuf;

    let bundle = Path::new("/Applications/Notes Again.app");
    let commands = launch_commands(bundle, &["/tmp/a.md".to_string()]);
    if cfg!(target_os = "macos") {
        assert_eq!(commands[0].0, PathBuf::from("/usr/bin/open"));
        assert_eq!(
            commands[0].1,
            ["-a", "/Applications/Notes Again.app", "/tmp/a.md"]
        );
    }
    let binary = Path::new("/opt/notes-again-desktop");
    assert_eq!(launch_commands(binary, &["a".into(), "b".into()]).len(), 2);
    assert_eq!(
        launch_commands(binary, &[]),
        [(binary.to_path_buf(), vec![])]
    );
}

#[cfg(unix)]
#[test]
fn linking_replaces_an_old_link_but_never_a_file() {
    use notes_again_server::cli::link_command;
    let dir = tempfile::tempdir().unwrap();
    let bin = dir.path().join("bin");
    let first = link_command(Path::new("/opt/old"), &bin).unwrap();
    link_command(Path::new("/opt/new"), &bin).unwrap();
    assert_eq!(std::fs::read_link(&first).unwrap(), Path::new("/opt/new"));
    std::fs::remove_file(&first).unwrap();
    std::fs::write(&first, "mine").unwrap();
    assert!(link_command(Path::new("/opt/new"), &bin).is_err());
    assert_eq!(std::fs::read_to_string(&first).unwrap(), "mine");
}
