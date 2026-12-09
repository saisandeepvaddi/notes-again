fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "read_ai_key",
            "write_ai_key",
            "forget_ai_key",
            "take_open_requests",
            "install_command",
        ]),
    ))
    .expect("failed to run the Tauri build script");
}
