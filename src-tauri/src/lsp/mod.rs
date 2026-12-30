pub mod bridge;

use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::ipc::Channel;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalLspStatus {
    pub language: String,
    pub server_name: Option<String>,
    pub server_path: Option<String>,
    pub version: Option<String>,
    pub available: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClangdProgress {
    pub status: String, // "downloading" | "extracting" | "registering" | "ready" | "error"
    pub downloaded: u64,
    pub total: u64,
    pub message: String,
}

fn find_exe(name: &str) -> Option<String> {
    let mut cmd = Command::new("where");
    cmd.arg(name);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(|l| l.trim())
        .find(|l| !l.is_empty() && Path::new(l).exists())
        .map(|s| s.to_string())
}

fn find_clangd_in_vault() -> Option<String> {
    let base = crate::toolchains::vault::vault_dir().join("clangd");
    if !base.exists() {
        return None;
    }
    let direct = base.join("bin").join("clangd.exe");
    if direct.exists() {
        return Some(direct.to_string_lossy().to_string());
    }
    if let Ok(entries) = fs::read_dir(&base) {
        for e in entries.filter_map(|e| e.ok()) {
            let p = e.path().join("bin").join("clangd.exe");
            if p.exists() {
                return Some(p.to_string_lossy().to_string());
            }
        }
    }
    None
}

fn read_clangd_version(exe: &str) -> Option<String> {
    let mut cmd = Command::new(exe);
    cmd.arg("--version");
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let out = cmd.output().ok()?;
    let txt = String::from_utf8_lossy(&out.stdout);
    let re = regex::Regex::new(r"(\d+\.\d+(?:\.\d+)?)").ok()?;
    re.find(&txt).map(|m| m.as_str().to_string())
}

/// Pure function: append a directory to a `;`-separated PATH string with case-insensitive deduplication.
pub fn dedup_path_append(current_path: &str, new_dir: &str) -> (String, bool) {
    let clean_new = new_dir.trim().trim_end_matches('\\');
    let parts: Vec<&str> = current_path
        .split(';')
        .map(|p| p.trim())
        .filter(|p| !p.is_empty())
        .collect();
    if parts
        .iter()
        .any(|p| p.trim_end_matches('\\').eq_ignore_ascii_case(clean_new))
    {
        return (parts.join(";"), false);
    }
    let mut next = parts;
    next.push(clean_new);
    (next.join(";"), true)
}

/// Pure function: select the official `clangd-windows-<tag>.zip` asset from a GitHub Release JSON payload.
pub fn select_windows_clangd_asset(release_json: &serde_json::Value) -> Option<(String, String)> {
    let tag = release_json
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or("latest")
        .to_string();
    let assets = release_json.get("assets")?.as_array()?;
    for a in assets {
        let name = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
        if name.starts_with("clangd-windows-") && name.ends_with(".zip") {
            let url = a.get("browser_download_url").and_then(|v| v.as_str())?;
            return Some((url.to_string(), tag));
        }
    }
    None
}

/// Verify that sibling `lib/clang/` exists next to `bin/clangd.exe` so built-in headers
/// (`stddef.h`, `stdarg.h`) remain intact after extraction.
pub fn has_clangd_builtin_headers(clangd_exe: &Path) -> bool {
    let Some(bin_dir) = clangd_exe.parent() else {
        return false;
    };
    let Some(root_dir) = bin_dir.parent() else {
        return false;
    };
    root_dir.join("lib").join("clang").is_dir()
}

/// Resolve comma-separated `--query-driver` patterns matching both system MinGW-w64
/// (`g++.exe` / `gcc.exe`) and the Portable Toolchain Vault path when present.
pub fn resolve_clangd_query_drivers() -> Option<String> {
    let mut patterns: Vec<String> = Vec::new();
    let mut push_unique = |raw: String| {
        let norm = raw.replace('\\', "/");
        if !norm.is_empty() && !patterns.iter().any(|p| p.eq_ignore_ascii_case(&norm)) {
            patterns.push(norm);
        }
    };

    // Active detected system / vault C & C++ compilers
    for lang in ["cpp", "c"] {
        let tc = crate::toolchains::detect::resolve_compiler(lang, None, None);
        if let Some(p) = tc.path {
            push_unique(p);
        }
    }

    // Portable Toolchain Vault MinGW-w64 glob fallback
    let vault_root = crate::toolchains::vault::vault_dir();
    if vault_root.exists() {
        let glob = vault_root.join("*").join("bin").join("g++.exe");
        push_unique(glob.to_string_lossy().to_string());
        let nested_glob = vault_root.join("*").join("mingw64").join("bin").join("g++.exe");
        push_unique(nested_glob.to_string_lossy().to_string());
    }

    if patterns.is_empty() {
        None
    } else {
        Some(patterns.join(","))
    }
}

/// Pure function: high-speed clangd launch arguments keeping C/C++ preambles cached in RAM.
pub fn build_clangd_args(query_driver: Option<&str>) -> Vec<String> {
    let cpus = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4)
        .clamp(2, 16);
    let mut args = vec![
        "--pch-storage=memory".to_string(),
        "--background-index".to_string(),
        format!("-j={}", cpus),
        "--completion-style=detailed".to_string(),
        "--header-insertion=iwyu".to_string(),
    ];
    if let Some(driver) = query_driver.filter(|s| !s.trim().is_empty()) {
        args.push(format!("--query-driver={}", driver.replace('\\', "/")));
    }
    args
}

#[tauri::command]
pub fn get_clangd_launch_args() -> Vec<String> {
    let drivers = resolve_clangd_query_drivers();
    build_clangd_args(drivers.as_deref())
}

#[tauri::command]
pub async fn detect_local_lsp(language: String) -> Result<LocalLspStatus, String> {
    tokio::task::spawn_blocking(move || {
        if language == "c" || language == "cpp" {
            if let Some(vp) = find_clangd_in_vault() {
                let version = read_clangd_version(&vp);
                return Ok(LocalLspStatus {
                    language,
                    server_name: Some("clangd".to_string()),
                    server_path: Some(vp),
                    version,
                    available: true,
                });
            }
        }
        let candidates: &[(&str, &str)] = match language.as_str() {
            "c" | "cpp" => &[("clangd", "clangd.exe")],
            "python" => &[
                ("basedpyright", "basedpyright-langserver.exe"),
                ("pyright", "pyright-langserver.exe"),
                ("jedi", "jedi-language-server.exe"),
            ],
            "csharp" => &[("csharp-ls", "csharp-ls.exe"), ("omnisharp", "OmniSharp.exe")],
            "java" => &[("jdtls", "jdtls.bat")],
            _ => &[],
        };
        for (label, exe) in candidates {
            if let Some(path) = find_exe(exe) {
                let version = if *label == "clangd" {
                    read_clangd_version(&path)
                } else {
                    None
                };
                return Ok(LocalLspStatus {
                    language,
                    server_name: Some((*label).to_string()),
                    server_path: Some(path),
                    version,
                    available: true,
                });
            }
        }
        Ok(LocalLspStatus {
            language,
            server_name: None,
            server_path: None,
            version: None,
            available: false,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Pure function: extract `<tag>` from a GitHub `/releases/latest` redirect URL and build the Windows ZIP URL.
pub fn build_clangd_url_from_redirect(final_url: &str) -> Option<(String, String)> {
    let idx = final_url.find("/releases/tag/")?;
    let tag = final_url[idx + "/releases/tag/".len()..]
        .split(['?', '#', '/'])
        .next()?
        .trim();
    if tag.is_empty() {
        return None;
    }
    let dl = format!(
        "https://github.com/clangd/clangd/releases/download/{}/clangd-windows-{}.zip",
        tag, tag
    );
    Some((dl, tag.to_string()))
}

const CLANGD_FALLBACK_TAG: &str = "23.1.0";
const CLANGD_FALLBACK_URL: &str =
    "https://github.com/clangd/clangd/releases/download/23.1.0/clangd-windows-23.1.0.zip";

async fn resolve_clangd_release(client: &reqwest::Client) -> (String, String, Option<String>) {
    let mut api_err: Option<String> = None;

    // 1. Primary: GitHub API with proper Accept + User-Agent + HTTP status check
    match client
        .get("https://api.github.com/repos/clangd/clangd/releases/latest")
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => {
            if let Ok(json) = resp.json::<serde_json::Value>().await {
                if let Some((url, tag)) = select_windows_clangd_asset(&json) {
                    return (url, tag, None);
                }
                api_err = Some("GitHub API response did not contain a clangd-windows-*.zip asset.".into());
            }
        }
        Ok(resp) => {
            api_err = Some(format!("GitHub API returned HTTP {}.", resp.status().as_u16()));
        }
        Err(e) => {
            api_err = Some(format!("GitHub API error: {}", e));
        }
    }

    // 2. Fallback 1: Zero-rate-limit HTML redirect resolve (`.../releases/latest` -> `.../releases/tag/<tag>`)
    if let Ok(resp) = client
        .get("https://github.com/clangd/clangd/releases/latest")
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Some((url, tag)) = build_clangd_url_from_redirect(resp.url().as_str()) {
                return (url, tag, api_err);
            }
        }
    }

    // 3. Fallback 2: Verified stable fallback release
    (
        CLANGD_FALLBACK_URL.to_string(),
        CLANGD_FALLBACK_TAG.to_string(),
        api_err,
    )
}

#[tauri::command]
pub async fn install_clangd(on_progress: Channel<ClangdProgress>) -> Result<LocalLspStatus, String> {
    let _ = on_progress.send(ClangdProgress {
        status: "downloading".into(),
        downloaded: 0,
        total: 0,
        message: "Resolving latest clangd Windows release…".into(),
    });

    // Use connect_timeout (NOT total .timeout!) so large downloads never abort mid-body with "error decoding response body"
    let client = reqwest::Client::builder()
        .user_agent("PolyForge-IDE/1.0")
        .connect_timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;

    let (dl_url, tag, api_note) = resolve_clangd_release(&client).await;

    let target_dir = crate::toolchains::vault::vault_dir().join("clangd");
    let stage_dir = crate::toolchains::vault::vault_dir().join(".staging-clangd");
    // Preserve partial clangd.zip across retries so HTTP Range resume works!
    fs::create_dir_all(&stage_dir).map_err(|e| e.to_string())?;
    let zip_path = stage_dir.join("clangd.zip");

    let label = format!("clangd {}", tag);
    let downloaded = match crate::toolchains::vault::download_with_resume(
        &client,
        &dl_url,
        &zip_path,
        &label,
        None,
        |dl, tot, msg| {
            let _ = on_progress.send(ClangdProgress {
                status: "downloading".into(),
                downloaded: dl,
                total: tot,
                message: msg,
            });
        },
    )
    .await
    {
        Ok(n) => n,
        Err(e) => {
            let detail = api_note.map(|n| format!(" ({})", n)).unwrap_or_default();
            let msg = format!("{}{}", e, detail);
            let _ = on_progress.send(ClangdProgress {
                status: "error".into(),
                downloaded: 0,
                total: 0,
                message: msg.clone(),
            });
            return Err(msg);
        }
    };
    let total = downloaded;

    if downloaded < 1024 {
        let _ = fs::remove_dir_all(&stage_dir);
        let msg = format!("Downloaded clangd archive was empty or invalid ({} bytes).", downloaded);
        let _ = on_progress.send(ClangdProgress {
            status: "error".into(),
            downloaded: 0,
            total: 0,
            message: msg.clone(),
        });
        return Err(msg);
    }

    let _ = on_progress.send(ClangdProgress {
        status: "extracting".into(),
        downloaded,
        total,
        message: "Extracting clangd to PolyForge Vault…".into(),
    });

    let zip_clone = zip_path.clone();
    let stage_clone = stage_dir.clone();
    let target_clone = target_dir.clone();
    tokio::task::spawn_blocking(move || {
        let f = File::open(&zip_clone).map_err(|e| e.to_string())?;
        let mut archive = zip::ZipArchive::new(f).map_err(|e| e.to_string())?;
        let extracted = stage_clone.join("extracted");
        fs::create_dir_all(&extracted).map_err(|e| e.to_string())?;
        archive.extract(&extracted).map_err(|e| e.to_string())?;
        if target_clone.exists() {
            let _ = fs::remove_dir_all(&target_clone);
        }
        fs::rename(&extracted, &target_clone).map_err(|e| e.to_string())?;
        let _ = fs::remove_dir_all(&stage_clone);
        Ok::<(), String>(())
    })
    .await
    .map_err(|e| e.to_string())??;

    let exe_path = find_clangd_in_vault()
        .ok_or_else(|| "clangd.exe not found after extraction.".to_string())?;
    if !has_clangd_builtin_headers(Path::new(&exe_path)) {
        return Err(
            "Extracted clangd archive is missing sibling lib/clang/ built-in headers (stddef.h/stdarg.h)."
                .to_string(),
        );
    }
    let _bin_dir = PathBuf::from(&exe_path)
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    let version = read_clangd_version(&exe_path);
    let _ = on_progress.send(ClangdProgress {
        status: "ready".into(),
        downloaded,
        total,
        message: format!("clangd {} ready (Vault-only)", version.as_deref().unwrap_or(&tag)),
    });

    Ok(LocalLspStatus {
        language: "cpp".into(),
        server_name: Some("clangd".into()),
        server_path: Some(exe_path),
        version,
        available: true,
    })
}

/// Auto-generate a minimal `.polyforge/compile_commands.json` so `clangd` resolves C/C++ headers zero-config.
#[tauri::command]
pub async fn ensure_compile_commands(
    workspace_root: String,
    file_path: String,
    standard: String,
) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        // Never overwrite a user-maintained compile_commands.json or compile_flags.txt
        let ws = Path::new(&workspace_root);
        let user_cc = ws.join("compile_commands.json");
        if user_cc.exists() {
            return Ok(user_cc.to_string_lossy().to_string());
        }
        let user_cf = ws.join("compile_flags.txt");
        if user_cf.exists() {
            return Ok(user_cf.to_string_lossy().to_string());
        }

        let pf_dir = ws.join(".polyforge");
        fs::create_dir_all(&pf_dir).map_err(|e| e.to_string())?;
        let out_path = pf_dir.join("compile_commands.json");

        let plan = crate::toolchains::autograph::discover_cpp_graph_with_std(
            &file_path,
            Some(&standard),
        );
        let is_c_entry = {
            let ext = Path::new(&file_path)
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            ext == "c" || (standard.starts_with('c') && !standard.starts_with("c++"))
        };
        let mut base_flags: Vec<String> = plan
            .extra_flags
            .into_iter()
            .filter(|f| !f.starts_with("-l"))
            .collect();
        if is_c_entry {
            for f in &mut base_flags {
                if f.starts_with("-std=c++") {
                    *f = format!("-std={}", if standard.starts_with('c') && !standard.starts_with("c++") { &standard } else { "c17" });
                }
            }
        }
        let include_flags: Vec<String> = plan
            .include_dirs
            .into_iter()
            .flat_map(|inc| vec!["-I".to_string(), inc])
            .collect();

        let mut sources = plan.sources;
        if sources.is_empty() {
            sources.push(file_path.clone());
        } else if !sources.iter().any(|s| s.eq_ignore_ascii_case(&file_path)) {
            sources.insert(0, file_path.clone());
        }

        let entries: Vec<serde_json::Value> = sources
            .into_iter()
            .map(|src| {
                let src_is_c = Path::new(&src)
                    .extension()
                    .and_then(|s| s.to_str())
                    .map(|e| e.eq_ignore_ascii_case("c"))
                    .unwrap_or(is_c_entry);
                let mut arguments: Vec<String> = vec![if src_is_c { "gcc" } else { "g++" }.into()];
                arguments.extend(base_flags.iter().cloned());
                arguments.extend(include_flags.iter().cloned());
                arguments.push("-c".into());
                arguments.push(src.clone());
                serde_json::json!({
                    "directory": workspace_root,
                    "arguments": arguments,
                    "file": src
                })
            })
            .collect();

        let json = serde_json::to_string_pretty(&entries).map_err(|e| e.to_string())?;
        fs::write(&out_path, json).map_err(|e| e.to_string())?;
        Ok(out_path.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn selects_windows_clangd_zip_asset() {
        let json = serde_json::json!({
            "tag_name": "23.1.0",
            "assets": [
                {"name": "clangd-linux-23.1.0.zip", "browser_download_url": "https://example.com/linux.zip"},
                {"name": "clangd-windows-23.1.0.zip", "browser_download_url": "https://example.com/win.zip"}
            ]
        });
        let (url, tag) = select_windows_clangd_asset(&json).unwrap();
        assert_eq!(tag, "23.1.0");
        assert_eq!(url, "https://example.com/win.zip");
    }

    #[test]
    fn builds_clangd_url_from_github_redirect() {
        let (url, tag) =
            build_clangd_url_from_redirect("https://github.com/clangd/clangd/releases/tag/23.1.0")
                .unwrap();
        assert_eq!(tag, "23.1.0");
        assert_eq!(
            url,
            "https://github.com/clangd/clangd/releases/download/23.1.0/clangd-windows-23.1.0.zip"
        );
    }

    #[test]
    fn deduplicates_user_path_safely() {
        let (updated, changed) = dedup_path_append(r"C:\Tools\bin;C:\Python", r"C:\clangd\bin");
        assert!(changed);
        assert!(updated.contains(r"C:\clangd\bin"));

        let (_same, changed2) = dedup_path_append(r"C:\Tools\bin;C:\clangd\bin\", r"c:\clangd\bin");
        assert!(!changed2);
    }

    #[test]
    fn builds_high_speed_clangd_args() {
        let args = build_clangd_args(Some(r"C:\mingw64\bin\g++.exe,C:\Vault\mingw64\bin\g++.exe"));
        assert!(args.contains(&"--pch-storage=memory".to_string()));
        assert!(args.contains(&"--background-index".to_string()));
        assert!(args
            .iter()
            .any(|a| a == "--query-driver=C:/mingw64/bin/g++.exe,C:/Vault/mingw64/bin/g++.exe"));
    }

    #[test]
    fn verifies_sibling_lib_clang_headers() {
        let dir = std::env::temp_dir().join(format!("pf_clangd_hdr_{}", uuid::Uuid::new_v4()));
        let bin = dir.join("bin");
        let inc = dir.join("lib").join("clang").join("23").join("include");
        fs::create_dir_all(&bin).unwrap();
        let exe = bin.join("clangd.exe");
        fs::write(&exe, b"").unwrap();
        assert!(!has_clangd_builtin_headers(&exe));
        fs::create_dir_all(&inc).unwrap();
        assert!(has_clangd_builtin_headers(&exe));
        let _ = fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn generates_valid_compile_commands_json() {
        let dir = std::env::temp_dir().join(format!("pf_cc_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("main.cpp").to_string_lossy().to_string();
        let out = ensure_compile_commands(
            dir.to_string_lossy().to_string(),
            file,
            "c++23".into(),
        )
        .await
        .unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&fs::read_to_string(&out).unwrap()).unwrap();
        assert!(parsed.is_array());
        assert_eq!(parsed[0]["arguments"][0], "g++");
        assert_eq!(parsed[0]["arguments"][1], "-std=c++23");

        let c_file = dir.join("helper.c");
        fs::write(&c_file, "int add(int a, int b) { return a + b; }\n").unwrap();
        let out_c = ensure_compile_commands(
            dir.to_string_lossy().to_string(),
            c_file.to_string_lossy().to_string(),
            "c17".into(),
        )
        .await
        .unwrap();
        let parsed_c: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&out_c).unwrap()).unwrap();
        assert_eq!(parsed_c[0]["arguments"][0], "gcc");
        let _ = fs::remove_dir_all(&dir);
    }
}
