#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if notes_again_server::cli::wants_cli(&args) {
        std::process::exit(notes_again_desktop_lib::run_cli(args));
    }
    notes_again_desktop_lib::run()
}
