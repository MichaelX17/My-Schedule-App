use std::path::{Path, PathBuf};

/// Resolves the directory containing the running Linux binary.
///
/// When launched as an `.AppImage`, the kernel mounts the squashfs inside `/tmp/.mount_*`,
/// while `APPIMAGE` points to the real `.AppImage` file on disk. Preferring `APPIMAGE`'s
/// parent directory ensures portable `data/` lives beside the `.AppImage` rather than
/// falling back because of the `/tmp` mount point!
pub fn executable_dir() -> Option<PathBuf> {
    if let Ok(appimage) = std::env::var("APPIMAGE") {
        let trimmed = appimage.trim();
        if !trimmed.is_empty() {
            let path = PathBuf::from(trimmed);
            if let Some(parent) = path.parent() {
                return Some(parent.to_path_buf());
            }
        }
    }

    std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(Path::to_path_buf))
}

/// Returns the path of the running `.AppImage` if launched from an AppImage bundle.
pub fn current_appimage_path() -> Option<PathBuf> {
    std::env::var("APPIMAGE")
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
}
