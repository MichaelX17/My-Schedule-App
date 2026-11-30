use std::path::{Path, PathBuf};

/// Resolves the directory containing the running Windows executable (`MyScheduleApp.exe`
/// or `my-schedule-app.exe`).
pub fn executable_dir() -> Option<PathBuf> {
    std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(Path::to_path_buf))
}

/// Returns the full path of the running Windows executable.
pub fn current_executable_path() -> Option<PathBuf> {
    std::env::current_exe().ok()
}
