use std::path::{Path, PathBuf};

fn app_of(exe: &Path) -> PathBuf {
    exe.ancestors()
        .find(|path| path.extension().is_some_and(|ext| ext == "app"))
        .unwrap_or(exe)
        .to_path_buf()
}

pub fn run(args: Vec<String>) -> i32 {
    let app = std::env::current_exe()
        .and_then(std::fs::canonicalize)
        .ok()
        .map(|exe| app_of(&exe));
    notes_again_server::cli::main(args, app)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_command_opens_the_bundle_it_ships_in() {
        let exe = Path::new("/Applications/Notes Again.app/Contents/MacOS/notes-again-desktop");
        assert_eq!(app_of(exe), Path::new("/Applications/Notes Again.app"));
        assert_eq!(app_of(Path::new("/opt/app")), Path::new("/opt/app"));
    }
}
