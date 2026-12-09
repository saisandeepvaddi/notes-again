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

fn temporary_location(exe: &Path) -> bool {
    exe.starts_with("/Volumes")
        || exe
            .components()
            .any(|part| part.as_os_str() == "AppTranslocation")
}

#[cfg(target_os = "macos")]
fn link_as_administrator(exe: &Path) -> Result<PathBuf, String> {
    const SCRIPT: &str = "on run argv\n\
        do shell script \"mkdir -p /usr/local/bin && ln -sfn \" & quoted form of item 1 of argv & \" /usr/local/bin/notesagain\" with administrator privileges\n\
        end run";
    let output = std::process::Command::new("/usr/bin/osascript")
        .args(["-e", SCRIPT])
        .arg(exe)
        .output()
        .map_err(|e| e.to_string())?;
    if output.status.success() {
        return Ok("/usr/local/bin/notesagain".into());
    }
    let error = String::from_utf8_lossy(&output.stderr);
    Err(if error.contains("-128") {
        "Cancelled. The command was not installed.".to_string()
    } else {
        format!("Couldn't install the command: {}", error.trim())
    })
}

#[cfg(target_os = "macos")]
fn link(exe: &Path) -> Result<PathBuf, String> {
    use notes_again_server::cli::link_command;
    let target = Path::new("/usr/local/bin");
    match link_command(exe, target) {
        Ok(link) => Ok(link),
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => Err(error.to_string()),
        Err(_) => link_as_administrator(exe),
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
fn link(exe: &Path) -> Result<PathBuf, String> {
    let home = std::env::var_os("HOME").ok_or("No home folder.")?;
    let folder = PathBuf::from(home).join(".local").join("bin");
    notes_again_server::cli::link_command(exe, &folder).map_err(|e| e.to_string())
}

#[cfg(not(unix))]
fn link(_exe: &Path) -> Result<PathBuf, String> {
    Err("On Windows, download notesagain from the releases page and put it on your PATH.".into())
}

fn install() -> Result<String, String> {
    if std::env::var_os("APPIMAGE").is_some() {
        return Err(
            "The AppImage can't install the command. Download notesagain from the releases page."
                .into(),
        );
    }
    let exe = std::env::current_exe()
        .and_then(std::fs::canonicalize)
        .map_err(|e| e.to_string())?;
    if temporary_location(&exe) {
        return Err("Move Notes Again to Applications, open it from there, and try again.".into());
    }
    link(&exe).map(|path| path.display().to_string())
}

#[tauri::command]
pub async fn install_command() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(install)
        .await
        .map_err(|e| e.to_string())?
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

    #[test]
    fn a_disk_image_or_translocated_app_is_not_linked() {
        assert!(temporary_location(Path::new(
            "/Volumes/Notes Again/Notes Again.app/x"
        )));
        assert!(temporary_location(Path::new(
            "/private/var/folders/a/AppTranslocation/B/d/Notes Again.app/x"
        )));
        assert!(!temporary_location(Path::new(
            "/Applications/Notes Again.app/x"
        )));
    }
}
