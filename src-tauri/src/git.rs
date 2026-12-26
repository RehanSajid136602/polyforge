use serde::{Deserialize, Serialize};
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitFileStatus {
    pub path: String,
    pub status: String,
    pub staged: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitRepoStatus {
    pub is_repo: bool,
    pub branch: Option<String>,
    pub files: Vec<GitFileStatus>,
    pub dirty: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitDiffPair {
    pub original: String,
    pub modified: String,
    pub path: String,
}

fn run_git(cwd: &str, args: &[&str]) -> Result<std::process::Output, String> {
    let mut cmd = Command::new("git");
    cmd.current_dir(cwd).args(args);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    cmd.output().map_err(|e| format!("git failed: {}", e))
}

fn repo_root(cwd: &str) -> Option<String> {
    let out = run_git(cwd, &["rev-parse", "--show-toplevel"]).ok()?;
    if !out.status.success() {
        return None;
    }
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

/// Parse `git status --porcelain=v1 -z` output (NUL-separated, unquoted UTF-8).
/// For renames/copies (`R`/`C`), git emits `XY <new>\0<old>\0`, so we consume the old path entry.
fn parse_porcelain_z(raw: &[u8]) -> Vec<GitFileStatus> {
    let mut files = Vec::new();
    let mut parts = raw.split(|&b| b == 0).filter(|s| !s.is_empty());
    while let Some(entry) = parts.next() {
        if entry.len() < 4 {
            continue;
        }
        let x = entry[0] as char;
        let y = entry[1] as char;
        if entry[2] != b' ' {
            continue;
        }
        let rel = String::from_utf8_lossy(&entry[3..]).to_string();
        if x == 'R' || x == 'C' || y == 'R' || y == 'C' {
            // Consume the trailing original-path token emitted by `-z` for renames/copies
            let _old = parts.next();
        }
        if x != ' ' && x != '?' {
            files.push(GitFileStatus {
                path: rel.clone(),
                status: x.to_string(),
                staged: true,
            });
        }
        if y != ' ' {
            files.push(GitFileStatus {
                path: rel,
                status: if x == '?' {
                    "U".to_string()
                } else {
                    y.to_string()
                },
                staged: false,
            });
        }
    }
    files
}

#[tauri::command]
pub async fn git_status(cwd: String) -> Result<GitRepoStatus, String> {
    tokio::task::spawn_blocking(move || {
        let Some(root) = repo_root(&cwd) else {
            return Ok(GitRepoStatus {
                is_repo: false,
                branch: None,
                files: Vec::new(),
                dirty: false,
            });
        };

        let branch = run_git(&root, &["branch", "--show-current"])
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .filter(|s| !s.is_empty());

        let files = match run_git(&root, &["status", "--porcelain=v1", "-z"]) {
            Ok(st) if st.status.success() => parse_porcelain_z(&st.stdout),
            _ => Vec::new(),
        };
        let dirty = !files.is_empty();
        Ok(GitRepoStatus {
            is_repo: true,
            branch,
            files,
            dirty,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_stage(cwd: String, path: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let root = repo_root(&cwd).unwrap_or(cwd);
        let out = run_git(&root, &["add", "--", &path])?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_unstage(cwd: String, path: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let root = repo_root(&cwd).unwrap_or(cwd);
        let out = run_git(&root, &["reset", "HEAD", "--", &path])?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_commit(cwd: String, message: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let root = repo_root(&cwd).unwrap_or(cwd);
        let out = run_git(&root, &["commit", "-m", &message])?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).to_string();
            let stdout = String::from_utf8_lossy(&out.stdout).to_string();
            return Err(if err.trim().is_empty() { stdout } else { err });
        }
        Ok(String::from_utf8_lossy(&out.stdout).to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_init(cwd: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let out = run_git(&cwd, &["init"])?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_clone(url: String, dest_dir: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let mut cmd = Command::new("git");
        cmd.args(["clone", &url]).current_dir(&dest_dir);
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        let out = cmd.output().map_err(|e| format!("git clone failed: {}", e))?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
        let repo_name = url
            .trim_end_matches('/')
            .rsplit('/')
            .next()
            .unwrap_or("repo")
            .trim_end_matches(".git");
        Ok(std::path::Path::new(&dest_dir)
            .join(repo_name)
            .to_string_lossy()
            .to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn git_diff_content(cwd: String, rel_path: String) -> Result<GitDiffPair, String> {
    tokio::task::spawn_blocking(move || {
        let root = repo_root(&cwd).unwrap_or(cwd);
        let normalized = rel_path.replace('\\', "/");
        let spec = format!("HEAD:{}", normalized);
        let original = run_git(&root, &["show", &spec])
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).replace("\r\n", "\n"))
            .unwrap_or_default();
        let full = std::path::Path::new(&root).join(&rel_path);
        let modified = std::fs::read_to_string(&full)
            .unwrap_or_default()
            .replace("\r\n", "\n");
        Ok(GitDiffPair {
            original,
            modified,
            path: full.to_string_lossy().to_string(),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_porcelain_z_handles_rename_and_unicode() {
        let mut raw = Vec::new();
        raw.extend_from_slice(b"R  new name.cpp\0old name.cpp\0");
        raw.extend_from_slice("?? سلام.py\0".as_bytes());
        raw.extend_from_slice(b"MM src/main.cpp\0");
        let parsed = parse_porcelain_z(&raw);
        assert_eq!(parsed.len(), 4);
        assert_eq!(parsed[0].path, "new name.cpp");
        assert_eq!(parsed[0].status, "R");
        assert!(parsed[0].staged);
        assert_eq!(parsed[1].path, "سلام.py");
        assert_eq!(parsed[1].status, "U");
        assert!(!parsed[1].staged);
        assert_eq!(parsed[2].path, "src/main.cpp");
        assert!(parsed[2].staged);
        assert_eq!(parsed[3].path, "src/main.cpp");
        assert!(!parsed[3].staged);
    }
}
