use regex::RegexBuilder;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub extension: Option<String>,
    pub children: Option<Vec<FileEntry>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileContent {
    pub path: String,
    pub content: String,
    pub eol: String,
    pub size_bytes: u64,
    pub is_binary: bool,
    pub has_bom: bool,
    pub is_read_only: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    pub path: String,
    pub rel_path: String,
    pub line: usize,
    pub column: usize,
    pub preview: String,
    pub match_start: usize,
    pub match_end: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentWorkspace {
    pub name: String,
    pub path: String,
    pub last_opened: String,
    pub languages: Vec<String>,
    pub pinned: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AppStateData {
    pub recent_workspaces: Vec<RecentWorkspace>,
    pub settings: serde_json::Value,
}

const IGNORED_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "bin",
    "obj",
    ".polyforge",
    "__pycache__",
    ".venv",
    "venv",
    "dist",
    ".vs",
    ".idea",
];

fn is_ignored_dir(name: &str) -> bool {
    let lower = name.to_lowercase();
    IGNORED_DIRS.iter().any(|d| *d == lower)
}

pub fn app_data_dir() -> PathBuf {
    let base = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("PolyForge");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn state_file_path() -> PathBuf {
    app_data_dir().join("state.json")
}

fn is_valid_recent_workspace(path_str: &str) -> bool {
    let p = Path::new(path_str);
    if !p.exists() || !p.is_dir() {
        return false;
    }
    let lower = path_str.to_lowercase();
    // Filter out temp/QA/font folders
    for bad in ["\\temp\\", "\\tmp\\", "qa-screenshots", "\\fonts", "\\windows\\", "appdata\\local\\temp"] {
        if lower.contains(bad) {
            return false;
        }
    }
    true
}

fn detect_workspace_languages(dir: &Path) -> Vec<String> {
    let mut langs = std::collections::BTreeSet::new();
    for entry in WalkDir::new(dir)
        .max_depth(3)
        .into_iter()
        .filter_entry(|e| !e.file_type().is_dir() || !is_ignored_dir(&e.file_name().to_string_lossy()))
        .filter_map(|e| e.ok())
    {
        if entry.file_type().is_file() {
            if let Some(ext) = entry.path().extension().and_then(|s| s.to_str()) {
                match ext.to_lowercase().as_str() {
                    "c" | "h" => { langs.insert("c".to_string()); }
                    "cpp" | "cc" | "cxx" | "hpp" | "hxx" => { langs.insert("cpp".to_string()); }
                    "cs" | "csproj" | "sln" | "slnx" => { langs.insert("csharp".to_string()); }
                    "py" | "pyi" => { langs.insert("python".to_string()); }
                    "java" => { langs.insert("java".to_string()); }
                    _ => {}
                }
            }
        }
    }
    langs.into_iter().collect()
}

fn build_tree(dir: &Path, max_depth: usize, current_depth: usize) -> Vec<FileEntry> {
    if current_depth > max_depth {
        return Vec::new();
    }
    let Ok(read_dir) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut dirs = Vec::new();
    let mut files = Vec::new();

    for entry in read_dir.filter_map(|e| e.ok()) {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name == ".git" || name == "node_modules" || name == "__pycache__" {
            continue;
        }
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
        if is_dir {
            // Keep bin, obj, dist, venv visible in Explorer (they remain skipped in full-text search)
            let children = if current_depth < max_depth {
                Some(build_tree(&path, max_depth, current_depth + 1))
            } else {
                Some(Vec::new())
            };
            dirs.push(FileEntry {
                name,
                path: path.to_string_lossy().to_string(),
                is_dir: true,
                extension: None,
                children,
            });
        } else {
            let ext = path.extension().and_then(|s| s.to_str()).map(|s| s.to_lowercase());
            files.push(FileEntry {
                name,
                path: path.to_string_lossy().to_string(),
                is_dir: false,
                extension: ext,
                children: None,
            });
        }
    }

    dirs.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    files.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    dirs.extend(files);
    dirs
}

#[tauri::command]
pub async fn list_dir_tree(root: String, max_depth: Option<usize>) -> Result<Vec<FileEntry>, String> {
    let depth = max_depth.unwrap_or(5);
    tokio::task::spawn_blocking(move || {
        let p = PathBuf::from(&root);
        if !p.exists() {
            return Err(format!("Directory does not exist: {}", root));
        }
        Ok(build_tree(&p, depth, 0))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn list_workspace_files(root: String) -> Result<Vec<String>, String> {
    tokio::task::spawn_blocking(move || {
        let base = PathBuf::from(&root);
        let mut results = Vec::new();
        for entry in WalkDir::new(&base)
            .max_depth(8)
            .into_iter()
            .filter_entry(|e| {
                !e.file_type().is_dir()
                    || e.depth() == 0
                    || !is_ignored_dir(&e.file_name().to_string_lossy())
            })
            .filter_map(|e| e.ok())
        {
            if entry.file_type().is_file() {
                results.push(entry.path().to_string_lossy().to_string());
                if results.len() >= 5000 {
                    break;
                }
            }
        }
        Ok(results)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn read_file_content(path: String) -> Result<FileContent, String> {
    tokio::task::spawn_blocking(move || {
        let p = PathBuf::from(&path);
        let bytes = fs::read(&p).map_err(|e| format!("Failed to read {}: {}", path, e))?;
        let size_bytes = bytes.len() as u64;
        // Detect binary files safely (null byte in first 1024 bytes)
        if bytes.iter().take(1024).any(|&b| b == 0) {
            return Ok(FileContent {
                path,
                content: String::new(),
                eol: "LF".into(),
                size_bytes,
                is_binary: true,
                has_bom: false,
                is_read_only: true,
            });
        }
        let has_bom = bytes.starts_with(&[0xEF, 0xBB, 0xBF]);
        let body = if has_bom { &bytes[3..] } else { &bytes[..] };
        let (raw, is_read_only) = match std::str::from_utf8(body) {
            Ok(s) => (s.to_string(), false),
            Err(_) => (String::from_utf8_lossy(body).to_string(), true),
        };
        let eol = if raw.contains("\r\n") { "CRLF" } else { "LF" }.to_string();
        let normalized = raw.replace("\r\n", "\n");
        Ok(FileContent {
            path,
            content: normalized,
            eol,
            size_bytes,
            is_binary: false,
            has_bom,
            is_read_only,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn write_file_content(
    path: String,
    content: String,
    eol: Option<String>,
    has_bom: Option<bool>,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let p = PathBuf::from(&path);
        let target_eol = eol.unwrap_or_else(|| "LF".to_string());
        let output = if target_eol.eq_ignore_ascii_case("CRLF") {
            content.replace("\r\n", "\n").replace('\n', "\r\n")
        } else {
            content.replace("\r\n", "\n")
        };
        let mut bytes = Vec::with_capacity(output.len() + 3);
        if has_bom.unwrap_or(false) {
            bytes.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
        }
        bytes.extend_from_slice(output.as_bytes());
        atomic_write(&p, &bytes)
    })
    .await
    .map_err(|e| e.to_string())?
}

const WINDOWS_RESERVED: &[&str] = &[
    "CON", "PRN", "AUX", "NUL",
    "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
    "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension(format!("tmp-{}", uuid::Uuid::new_v4()));
    fs::write(&tmp, bytes).map_err(|e| format!("Write failed: {}", e))?;
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Atomic commit failed: {}", e)
    })
}

fn validate_file_name(path: &Path) -> Result<(), String> {
    let full_str = path.to_string_lossy();
    if full_str.len() > 240 {
        return Err("Path is too long (>240 characters). Choose a shorter folder or filename.".to_string());
    }
    let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
        return Err("Invalid file or folder name".to_string());
    };
    if name.trim().is_empty() {
        return Err("Name cannot be empty".to_string());
    }
    if name.ends_with(' ') || name.ends_with('.') {
        return Err("Name cannot end with a space or period on Windows.".to_string());
    }
    for ch in ['<', '>', ':', '"', '/', '\\', '|', '?', '*'] {
        if name.contains(ch) {
            return Err(format!("Name cannot contain '{}'", ch));
        }
    }
    let stem = name.split('.').next().unwrap_or(name).to_ascii_uppercase();
    if WINDOWS_RESERVED.contains(&stem.as_str()) {
        return Err(format!("'{}' is a reserved Windows device name.", stem));
    }
    Ok(())
}

fn check_case_insensitive_collision(parent: &Path, name: &str, ignore_exact: Option<&Path>) -> Result<(), String> {
    if !parent.exists() {
        return Ok(());
    }
    let target_lower = name.to_lowercase();
    if let Ok(entries) = fs::read_dir(parent) {
        for entry in entries.filter_map(|e| e.ok()) {
            let entry_path = entry.path();
            if let Some(ign) = ignore_exact {
                if entry_path == ign {
                    continue;
                }
            }
            let existing = entry.file_name().to_string_lossy().to_string();
            if existing.to_lowercase() == target_lower {
                return Err(format!(
                    "A file or folder named \"{}\" already exists in this folder.",
                    existing
                ));
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn create_entry(path: String, is_dir: bool) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let p = PathBuf::from(&path);
        validate_file_name(&p)?;
        let name = p
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(&path)
            .to_string();
        if let Some(parent) = p.parent() {
            check_case_insensitive_collision(parent, &name, None)?;
        }
        if p.exists() {
            return Err(format!(
                "A file or folder named \"{}\" already exists in this folder.",
                name
            ));
        }
        if is_dir {
            fs::create_dir_all(&p).map_err(|e| format!("Failed to create folder: {}", e))?;
        } else {
            if let Some(parent) = p.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            fs::write(&p, b"").map_err(|e| format!("Failed to create file: {}", e))?;
        }
        Ok(p.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn rename_entry(old_path: String, new_path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let from = PathBuf::from(&old_path);
        let to = PathBuf::from(&new_path);
        validate_file_name(&to)?;
        let new_name = to
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(&new_path)
            .to_string();
        let case_only = from.to_string_lossy().eq_ignore_ascii_case(&to.to_string_lossy())
            && from != to;
        if !case_only {
            if let Some(parent) = to.parent() {
                check_case_insensitive_collision(parent, &new_name, Some(&from))?;
            }
            if to.exists() {
                return Err(format!(
                    "A file or folder named \"{}\" already exists in this folder.",
                    new_name
                ));
            }
        }
        if let Some(parent) = to.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        if case_only {
            // Two-step rename for Windows case-insensitive filesystem
            let tmp = from.with_file_name(format!("__pf_case_{}", uuid::Uuid::new_v4()));
            fs::rename(&from, &tmp).map_err(|e| format!("Rename failed: {}", e))?;
            fs::rename(&tmp, &to).map_err(|e| {
                let _ = fs::rename(&tmp, &from);
                format!("Rename failed: {}", e)
            })?;
        } else {
            fs::rename(&from, &to).map_err(|e| format!("Rename failed: {}", e))?;
        }
        Ok(to.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn move_entry(source_path: String, target_dir: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let src = PathBuf::from(&source_path);
        let dst_dir = PathBuf::from(&target_dir);
        let name = src
            .file_name()
            .ok_or_else(|| "Invalid source path".to_string())?;
        let name_str = name.to_string_lossy().to_string();
        let dst = dst_dir.join(name);
        if src == dst {
            return Ok(dst.to_string_lossy().to_string());
        }
        if dst.starts_with(&src) && src.is_dir() {
            return Err("Cannot move a folder into itself.".to_string());
        }
        check_case_insensitive_collision(&dst_dir, &name_str, Some(&src))?;
        if dst.exists() {
            return Err(format!(
                "A file or folder named \"{}\" already exists in this folder.",
                name_str
            ));
        }
        fs::rename(&src, &dst).map_err(|e| format!("Move failed: {}", e))?;
        Ok(dst.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn delete_entry(path: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let p = PathBuf::from(&path);
        if !p.exists() {
            return Ok(());
        }
        trash::delete(&p).map_err(|e| format!("Failed to move '{}' to Recycle Bin: {}", path, e))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn reveal_in_explorer(path: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let p = PathBuf::from(&path);
            let mut cmd = std::process::Command::new("explorer.exe");
            if p.is_file() {
                cmd.arg(format!("/select,{}", path));
            } else {
                cmd.arg(&path);
            }
            cmd.spawn().map_err(|e| e.to_string())?;
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn search_workspace(
    root: String,
    query: String,
    case_sensitive: bool,
    whole_word: bool,
    use_regex: bool,
) -> Result<Vec<SearchMatch>, String> {
    if query.trim().is_empty() {
        return Ok(Vec::new());
    }
    tokio::task::spawn_blocking(move || {
        let mut pattern = if use_regex {
            query.clone()
        } else {
            regex::escape(&query)
        };
        if whole_word {
            pattern = format!(r"\b(?:{})\b", pattern);
        }
        let re = RegexBuilder::new(&pattern)
            .case_insensitive(!case_sensitive)
            .build()
            .map_err(|e| format!("Invalid search pattern: {}", e))?;

        let base = PathBuf::from(&root);
        let mut matches = Vec::new();
        const MAX_MATCHES: usize = 500;

        for entry in WalkDir::new(&base)
            .max_depth(8)
            .into_iter()
            .filter_entry(|e| {
                !e.file_type().is_dir()
                    || e.depth() == 0
                    || !is_ignored_dir(&e.file_name().to_string_lossy())
            })
            .filter_map(|e| e.ok())
        {
            if matches.len() >= MAX_MATCHES {
                break;
            }
            if !entry.file_type().is_file() {
                continue;
            }
            let Ok(meta) = entry.metadata() else { continue };
            if meta.len() > 2 * 1024 * 1024 {
                continue;
            }
            let Ok(bytes) = fs::read(entry.path()) else { continue };
            if bytes.iter().take(512).any(|&b| b == 0) {
                continue; // skip binary files
            }
            let text = String::from_utf8_lossy(&bytes);
            let rel_path = entry
                .path()
                .strip_prefix(&base)
                .map(|p| p.to_string_lossy().replace('\\', "/"))
                .unwrap_or_else(|_| entry.file_name().to_string_lossy().to_string());
            let abs_path = entry.path().to_string_lossy().to_string();

            for (idx, line) in text.lines().enumerate() {
                if let Some(m) = re.find(line) {
                    let preview_line = if line.len() > 240 {
                        line.chars().take(240).collect::<String>()
                    } else {
                        line.to_string()
                    };
                    matches.push(SearchMatch {
                        path: abs_path.clone(),
                        rel_path: rel_path.clone(),
                        line: idx + 1,
                        column: m.start() + 1,
                        preview: preview_line,
                        match_start: m.start(),
                        match_end: m.end(),
                    });
                    if matches.len() >= MAX_MATCHES {
                        break;
                    }
                }
            }
        }
        Ok(matches)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn load_app_state() -> Result<AppStateData, String> {
    tokio::task::spawn_blocking(|| {
        let p = state_file_path();
        if !p.exists() {
            return Ok(AppStateData::default());
        }
        let raw = fs::read_to_string(&p).unwrap_or_default();
        let mut data: AppStateData = serde_json::from_str(&raw).unwrap_or_default();
        data.recent_workspaces
            .retain(|w| is_valid_recent_workspace(&w.path));
        Ok(data)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn save_app_settings(settings: serde_json::Value) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let p = state_file_path();
        let mut data: AppStateData = if p.exists() {
            fs::read_to_string(&p)
                .ok()
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default()
        } else {
            AppStateData::default()
        };
        data.settings = settings;
        // Never persist raw API keys into state.json (OS keyring only)
        if let Some(obj) = data.settings.as_object_mut() {
            obj.insert("aiApiKey".into(), serde_json::Value::String(String::new()));
        }
        let json = serde_json::to_string_pretty(&data).map_err(|e| e.to_string())?;
        atomic_write(&p, json.as_bytes())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_windows_reserved_and_trailing_chars() {
        assert!(validate_file_name(Path::new("C:\\tmp\\CON.cpp")).is_err());
        assert!(validate_file_name(Path::new("C:\\tmp\\nul.py")).is_err());
        assert!(validate_file_name(Path::new("C:\\tmp\\COM1.c")).is_err());
        assert!(validate_file_name(Path::new("C:\\tmp\\test.cpp.")).is_err());
        assert!(validate_file_name(Path::new("C:\\tmp\\foo ")).is_err());
        assert!(validate_file_name(Path::new("C:\\tmp\\valid_main.cpp")).is_ok());
    }

    #[test]
    fn atomic_write_persists_content() {
        let p = std::env::temp_dir().join(format!("pf_atomic_{}.json", uuid::Uuid::new_v4()));
        atomic_write(&p, br#"{"ok":true}"#).unwrap();
        assert_eq!(fs::read_to_string(&p).unwrap(), r#"{"ok":true}"#);
        let _ = fs::remove_file(&p);
    }

    #[tokio::test]
    async fn rejects_duplicate_file_folder_and_case_collision() {
        let dir = std::env::temp_dir().join(format!("pf_dup_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let f = dir.join("main.cpp").to_string_lossy().to_string();
        let f_upper = dir.join("Main.cpp").to_string_lossy().to_string();
        let sub = dir.join("src").to_string_lossy().to_string();
        let sub_upper = dir.join("SRC").to_string_lossy().to_string();

        // First file succeeds and returns path
        let created = create_entry(f.clone(), false).await.unwrap();
        assert_eq!(created, f);

        // Exact duplicate file fails with descriptive error
        let err_dup_file = create_entry(f.clone(), false).await.unwrap_err();
        assert!(err_dup_file.contains("already exists"), "got: {}", err_dup_file);

        // Case-insensitive duplicate file fails with descriptive error
        let err_case_file = create_entry(f_upper, false).await.unwrap_err();
        assert!(err_case_file.contains("already exists"), "got: {}", err_case_file);

        // First folder succeeds
        create_entry(sub.clone(), true).await.unwrap();

        // Duplicate folder & case-insensitive duplicate folder fail
        let err_dup_dir = create_entry(sub.clone(), true).await.unwrap_err();
        assert!(err_dup_dir.contains("already exists"), "got: {}", err_dup_dir);
        let err_case_dir = create_entry(sub_upper, true).await.unwrap_err();
        assert!(err_case_dir.contains("already exists"), "got: {}", err_case_dir);

        let _ = fs::remove_dir_all(&dir);
    }
}

#[tauri::command]
pub async fn record_recent_workspace(path: String) -> Result<Vec<RecentWorkspace>, String> {
    tokio::task::spawn_blocking(move || {
        let p = state_file_path();
        let mut data: AppStateData = if p.exists() {
            fs::read_to_string(&p)
                .ok()
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default()
        } else {
            AppStateData::default()
        };

        let wp = PathBuf::from(&path);
        if is_valid_recent_workspace(&path) {
            let name = wp
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| path.clone());
            let languages = detect_workspace_languages(&wp);
            let existing_pinned = data
                .recent_workspaces
                .iter()
                .find(|w| w.path.eq_ignore_ascii_case(&path))
                .map(|w| w.pinned)
                .unwrap_or(false);
            data.recent_workspaces
                .retain(|w| !w.path.eq_ignore_ascii_case(&path));
            data.recent_workspaces.insert(
                0,
                RecentWorkspace {
                    name,
                    path,
                    last_opened: chrono::Utc::now().to_rfc3339(),
                    languages,
                    pinned: existing_pinned,
                },
            );
            data.recent_workspaces.truncate(12);
        }

        let json = serde_json::to_string_pretty(&data).map_err(|e| e.to_string())?;
        fs::write(&p, json).map_err(|e| e.to_string())?;
        Ok(data.recent_workspaces)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn remove_recent_workspace(path: String) -> Result<Vec<RecentWorkspace>, String> {
    tokio::task::spawn_blocking(move || {
        let p = state_file_path();
        let mut data: AppStateData = if p.exists() {
            fs::read_to_string(&p)
                .ok()
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default()
        } else {
            AppStateData::default()
        };
        data.recent_workspaces
            .retain(|w| !w.path.eq_ignore_ascii_case(&path));
        let json = serde_json::to_string_pretty(&data).map_err(|e| e.to_string())?;
        fs::write(&p, json).map_err(|e| e.to_string())?;
        Ok(data.recent_workspaces)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn create_new_project(name: String, parent_dir: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let safe_name = name.trim();
        if safe_name.is_empty() {
            return Err("Project name cannot be empty".to_string());
        }
        let project_dir = PathBuf::from(&parent_dir).join(safe_name);
        let src_dir = project_dir.join("src");
        fs::create_dir_all(&src_dir).map_err(|e| format!("Failed to create project folder: {}", e))?;
        let main_file = src_dir.join("main.cpp");
        if !main_file.exists() {
            let starter = format!(
                "#include <iostream>\n\nint main() {{\n    std::cout << \"Hello from {}!\" << std::endl;\n    return 0;\n}}\n",
                safe_name
            );
            fs::write(&main_file, starter).map_err(|e| e.to_string())?;
        }
        Ok(project_dir.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn create_scratch_file(language: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
        let dir = app_data_dir().join("scratch").join(format!("{}-{}", language, stamp));
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let (filename, content) = match language.as_str() {
            "c" => ("main.c", "#include <stdio.h>\n\nint main(void) {\n    printf(\"Hello from C17!\\n\");\n    return 0;\n}\n"),
            "cpp" => ("main.cpp", "#include <iostream>\n#include <vector>\n\nint main() {\n    std::vector<int> nums = {1, 2, 3, 4, 5};\n    int sum = 0;\n    for (int n : nums) sum += n;\n    std::cout << \"Sum = \" << sum << std::endl;\n    return 0;\n}\n"),
            "csharp" => ("Program.cs", "Console.WriteLine(\"Hello from .NET 10!\");\n"),
            "python" => ("main.py", "nums = [1, 2, 3, 4, 5]\nprint(f\"Sum = {sum(nums)}\")\n"),
            "java" => ("Main.java", "public class Main {\n    public static void main(String[] args) {\n        System.out.println(\"Hello from Java!\");\n    }\n}\n"),
            _ => ("main.txt", ""),
        };
        let file_path = dir.join(filename);
        fs::write(&file_path, content).map_err(|e| e.to_string())?;
        Ok(file_path.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn save_base64_file(path: String, base64_data: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let stripped = base64_data
            .split_once(',')
            .map(|(_, b)| b)
            .unwrap_or(&base64_data);
        let bytes = base64_decode(stripped)?;
        let p = PathBuf::from(&path);
        if let Some(parent) = p.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        fs::write(&p, bytes).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn base64_decode(input: &str) -> Result<Vec<u8>, String> {
    const TABLE: &[i8; 256] = &{
        let mut t = [-1i8; 256];
        let mut i = 0u8;
        while i < 26 {
            t[(b'A' + i) as usize] = i as i8;
            t[(b'a' + i) as usize] = (i + 26) as i8;
            i += 1;
        }
        let mut d = 0u8;
        while d < 10 {
            t[(b'0' + d) as usize] = (d + 52) as i8;
            d += 1;
        }
        t[b'+' as usize] = 62;
        t[b'/' as usize] = 63;
        t
    };
    let clean: Vec<u8> = input.bytes().filter(|b| !b.is_ascii_whitespace()).collect();
    let mut out = Vec::with_capacity(clean.len() * 3 / 4);
    for chunk in clean.chunks(4) {
        if chunk.len() < 2 {
            break;
        }
        let a = TABLE[chunk[0] as usize];
        let b = TABLE[chunk[1] as usize];
        if a < 0 || b < 0 {
            return Err("Invalid base64 data".to_string());
        }
        out.push(((a as u8) << 2) | ((b as u8) >> 4));
        if chunk.len() > 2 && chunk[2] != b'=' {
            let c = TABLE[chunk[2] as usize];
            if c < 0 {
                return Err("Invalid base64 data".to_string());
            }
            out.push(((b as u8) << 4) | ((c as u8) >> 2));
            if chunk.len() > 3 && chunk[3] != b'=' {
                let d = TABLE[chunk[3] as usize];
                if d < 0 {
                    return Err("Invalid base64 data".to_string());
                }
                out.push(((c as u8) << 6) | (d as u8));
            }
        }
    }
    Ok(out)
}
