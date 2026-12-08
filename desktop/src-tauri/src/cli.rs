use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use notes_again_server::cli::Report;

fn bundle(exe: &Path) -> Option<PathBuf> {
    exe.ancestors()
        .find(|path| path.extension().is_some_and(|ext| ext == "app"))
        .map(Path::to_path_buf)
}

fn launch_commands(exe: &Path, targets: &[String]) -> Vec<(PathBuf, Vec<String>)> {
    if cfg!(target_os = "macos") {
        if let Some(app) = bundle(exe) {
            let mut args = vec!["-a".to_string(), app.display().to_string()];
            args.extend(targets.iter().cloned());
            return vec![(PathBuf::from("/usr/bin/open"), args)];
        }
    }
    if targets.is_empty() {
        return vec![(exe.to_path_buf(), vec![])];
    }
    targets
        .iter()
        .map(|target| (exe.to_path_buf(), vec![target.clone()]))
        .collect()
}

fn launch(targets: &[String]) -> Result<(), String> {
    let exe = std::env::current_exe()
        .and_then(std::fs::canonicalize)
        .map_err(|e| e.to_string())?;
    for (program, args) in launch_commands(&exe, targets) {
        Command::new(program)
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("Couldn't open Notes Again: {e}"))?;
    }
    Ok(())
}

pub fn run(args: Vec<String>) -> i32 {
    let result = notes_again_server::cli::run(args).and_then(|report: Report| {
        let _ = std::io::stdout().write_all(report.output.as_bytes());
        if report.launch {
            launch(&report.open)?;
        }
        Ok(())
    });
    match result {
        Ok(()) => 0,
        Err(error) => {
            eprintln!("{}", error.trim_end());
            1
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[cfg(target_os = "macos")]
    fn a_bundled_app_is_opened_through_the_system() {
        let exe = Path::new("/Applications/Notes Again.app/Contents/MacOS/notes-again-desktop");
        let commands = launch_commands(exe, &["/tmp/a.md".to_string()]);
        assert_eq!(commands[0].0, Path::new("/usr/bin/open"));
        assert_eq!(
            commands[0].1,
            ["-a", "/Applications/Notes Again.app", "/tmp/a.md"]
        );
    }

    #[test]
    fn a_bare_binary_is_started_once_per_target() {
        let exe = Path::new("/opt/notes-again-desktop");
        assert_eq!(launch_commands(exe, &[]), [(exe.to_path_buf(), vec![])]);
        assert_eq!(launch_commands(exe, &["a".into(), "b".into()]).len(), 2);
    }
}
