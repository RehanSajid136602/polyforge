use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolchainInfo {
    pub id: String,          // "c" | "cpp" | "csharp" | "python" | "java"
    pub label: String,       // "C" | "C++" | "C#" | "Python" | "Java"
    pub compiler: String,    // "GCC" | "G++" | ".NET" | "Python" | "OpenJDK"
    pub version: Option<String>,
    pub path: Option<String>,
    pub available: bool,
    pub source: String,      // "vault" | "system" | "venv" | "missing"
}

fn run_version_cmd(exe: &str, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new(exe);
    cmd.args(args);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let out = cmd.output().ok()?;
    let combined = format!(
        "{}\n{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    let first_line = combined.lines().find(|l| !l.trim().is_empty())?.trim().to_string();
    Some(first_line)
}

fn extract_semver(text: &str) -> String {
    let re = regex::Regex::new(r"(\d+\.\d+(?:\.\d+)?)").unwrap();
    if let Some(m) = re.find(text) {
        m.as_str().to_string()
    } else {
        text.chars().take(18).collect()
    }
}

fn find_in_path(exe: &str) -> Option<String> {
    let mut cmd = Command::new("where");
    cmd.arg(exe);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let first = text.lines().map(|l| l.trim()).find(|l| !l.is_empty() && Path::new(l).exists())?;
    Some(first.to_string())
}

fn find_in_vault_manifest(id: &str, exe_name: &str) -> Option<String> {
    let manifest = crate::toolchains::vault::load_manifest();
    let entry = manifest.installed.get(id)?;
    let p = Path::new(&entry.bin_dir).join(exe_name);
    if p.exists() {
        Some(p.to_string_lossy().to_string())
    } else {
        None
    }
}

fn find_in_vault(relative_candidates: &[&str]) -> Option<String> {
    let vault_root = crate::toolchains::vault::vault_dir();
    if !vault_root.exists() {
        return None;
    }
    for rel in relative_candidates {
        let p = vault_root.join(rel);
        if p.exists() {
            return Some(p.to_string_lossy().to_string());
        }
    }
    // Check one nested folder inside each tool directory (e.g. mingw64/bin/g++.exe)
    if let Ok(entries) = std::fs::read_dir(&vault_root) {
        for entry in entries.filter_map(|e| e.ok()) {
            let sub = entry.path();
            if sub.is_dir() {
                for rel in relative_candidates {
                    let p = sub.join(rel);
                    if p.exists() {
                        return Some(p.to_string_lossy().to_string());
                    }
                }
            }
        }
    }
    None
}

pub fn find_workspace_venv(workspace_root: Option<&str>) -> Option<PathBuf> {
    let root = workspace_root?;
    for venv_name in [".venv", "venv", "env"] {
        let candidate = Path::new(root).join(venv_name).join("Scripts").join("python.exe");
        if candidate.exists() {
            return Some(candidate);
        }
    }
    None
}

pub fn resolve_compiler(lang: &str, workspace_root: Option<&str>, custom_path: Option<&str>) -> ToolchainInfo {
    if let Some(cp) = custom_path.filter(|s| !s.trim().is_empty() && Path::new(s).exists()) {
        let raw_v = run_version_cmd(cp, &[if lang == "java" { "-version" } else { "--version" }]);
        return ToolchainInfo {
            id: lang.to_string(),
            label: lang_label(lang).to_string(),
            compiler: lang_compiler(lang).to_string(),
            version: raw_v.map(|v| extract_semver(&v)),
            path: Some(cp.to_string()),
            available: true,
            source: "custom".to_string(),
        };
    }

    match lang {
        "c" => detect_c_or_cpp("c", "gcc.exe", "GCC"),
        "cpp" => detect_c_or_cpp("cpp", "g++.exe", "G++"),
        "csharp" => {
            if let Some(vp) = find_in_vault_manifest("csharp", "dotnet.exe")
                .or_else(|| find_in_vault(&["dotnet/dotnet.exe", "dotnet.exe"]))
            {
                let ver = run_version_cmd(&vp, &["--version"]).map(|v| extract_semver(&v));
                return ToolchainInfo {
                    id: "csharp".into(), label: "C#".into(), compiler: ".NET".into(),
                    version: ver, path: Some(vp), available: true, source: "vault".into(),
                };
            }
            let sys = find_in_path("dotnet.exe")
                .or_else(|| {
                    let p = Path::new(r"C:\Program Files\dotnet\dotnet.exe");
                    p.exists().then(|| p.to_string_lossy().to_string())
                });
            if let Some(p) = sys {
                let ver = run_version_cmd(&p, &["--version"]).map(|v| extract_semver(&v));
                ToolchainInfo {
                    id: "csharp".into(), label: "C#".into(), compiler: ".NET".into(),
                    version: ver, path: Some(p), available: true, source: "system".into(),
                }
            } else {
                ToolchainInfo {
                    id: "csharp".into(), label: "C#".into(), compiler: ".NET".into(),
                    version: None, path: None, available: false, source: "missing".into(),
                }
            }
        }
        "python" => {
            if let Some(venv_py) = find_workspace_venv(workspace_root) {
                let p = venv_py.to_string_lossy().to_string();
                let ver = run_version_cmd(&p, &["--version"]).map(|v| extract_semver(&v));
                return ToolchainInfo {
                    id: "python".into(), label: "Python".into(), compiler: "Python (.venv)".into(),
                    version: ver, path: Some(p), available: true, source: "venv".into(),
                };
            }
            if let Some(vp) = find_in_vault_manifest("python", "python.exe")
                .or_else(|| find_in_vault(&["python/python.exe", "python/python/python.exe", "python/install/python.exe", "python.exe"]))
            {
                let ver = run_version_cmd(&vp, &["--version"]).map(|v| extract_semver(&v));
                return ToolchainInfo {
                    id: "python".into(), label: "Python".into(), compiler: "Python".into(),
                    version: ver, path: Some(vp), available: true, source: "vault".into(),
                };
            }
            if let Some(p) = find_in_path("python.exe") {
                let ver = run_version_cmd(&p, &["--version"]).map(|v| extract_semver(&v));
                ToolchainInfo {
                    id: "python".into(), label: "Python".into(), compiler: "Python".into(),
                    version: ver, path: Some(p), available: true, source: "system".into(),
                }
            } else {
                ToolchainInfo {
                    id: "python".into(), label: "Python".into(), compiler: "Python".into(),
                    version: None, path: None, available: false, source: "missing".into(),
                }
            }
        }
        "java" => {
            if let Some(vp) = find_in_vault_manifest("java", "java.exe")
                .or_else(|| find_in_vault(&["java/bin/java.exe", "bin/java.exe"]))
            {
                let ver = run_version_cmd(&vp, &["-version"]).map(|v| extract_semver(&v));
                return ToolchainInfo {
                    id: "java".into(), label: "Java".into(), compiler: "Temurin JDK".into(),
                    version: ver, path: Some(vp), available: true, source: "vault".into(),
                };
            }
            if let Some(p) = find_in_path("java.exe") {
                let ver = run_version_cmd(&p, &["-version"]).map(|v| extract_semver(&v));
                ToolchainInfo {
                    id: "java".into(), label: "Java".into(), compiler: "OpenJDK".into(),
                    version: ver, path: Some(p), available: true, source: "system".into(),
                }
            } else {
                ToolchainInfo {
                    id: "java".into(), label: "Java".into(), compiler: "Java".into(),
                    version: None, path: None, available: false, source: "missing".into(),
                }
            }
        }
        _ => ToolchainInfo {
            id: lang.into(), label: lang.into(), compiler: "Unknown".into(),
            version: None, path: None, available: false, source: "missing".into(),
        },
    }
}

fn detect_c_or_cpp(id: &str, exe: &str, compiler_name: &str) -> ToolchainInfo {
    let vault_rel = if id == "c" {
        ["mingw64/bin/gcc.exe", "cpp/mingw64/bin/gcc.exe", "bin/gcc.exe"]
    } else {
        ["mingw64/bin/g++.exe", "cpp/mingw64/bin/g++.exe", "bin/g++.exe"]
    };
    if let Some(vp) = find_in_vault_manifest("cpp", exe)
        .or_else(|| find_in_vault_manifest("c", exe))
        .or_else(|| find_in_vault(&vault_rel))
    {
        let ver = run_version_cmd(&vp, &["--version"]).map(|v| extract_semver(&v));
        return ToolchainInfo {
            id: id.into(),
            label: lang_label(id).into(),
            compiler: compiler_name.into(),
            version: ver,
            path: Some(vp),
            available: true,
            source: "vault".into(),
        };
    }
    let sys = find_in_path(exe).or_else(|| {
        for cand in [
            format!(r"C:\msys64\ucrt64\bin\{}", exe),
            format!(r"C:\msys64\mingw64\bin\{}", exe),
        ] {
            if Path::new(&cand).exists() {
                return Some(cand);
            }
        }
        None
    });
    if let Some(p) = sys {
        let ver = run_version_cmd(&p, &["--version"]).map(|v| extract_semver(&v));
        ToolchainInfo {
            id: id.into(),
            label: lang_label(id).into(),
            compiler: compiler_name.into(),
            version: ver,
            path: Some(p),
            available: true,
            source: "system".into(),
        }
    } else {
        ToolchainInfo {
            id: id.into(),
            label: lang_label(id).into(),
            compiler: compiler_name.into(),
            version: None,
            path: None,
            available: false,
            source: "missing".into(),
        }
    }
}

fn lang_label(lang: &str) -> &'static str {
    match lang {
        "c" => "C",
        "cpp" => "C++",
        "csharp" => "C#",
        "python" => "Python",
        "java" => "Java",
        _ => "Unknown",
    }
}

fn lang_compiler(lang: &str) -> &'static str {
    match lang {
        "c" => "GCC",
        "cpp" => "G++",
        "csharp" => ".NET",
        "python" => "Python",
        "java" => "JDK",
        _ => "Unknown",
    }
}

#[tauri::command]
pub async fn detect_toolchains(
    workspace_root: Option<String>,
    custom_paths: Option<std::collections::HashMap<String, String>>,
) -> Result<Vec<ToolchainInfo>, String> {
    tokio::task::spawn_blocking(move || {
        let ws = workspace_root.as_deref();
        let cp = |id: &str| {
            custom_paths
                .as_ref()
                .and_then(|m| m.get(id))
                .map(|s| s.as_str())
        };
        Ok(vec![
            resolve_compiler("c", ws, cp("c")),
            resolve_compiler("cpp", ws, cp("cpp")),
            resolve_compiler("csharp", ws, cp("csharp")),
            resolve_compiler("python", ws, cp("python")),
            resolve_compiler("java", ws, cp("java")),
        ])
    })
    .await
    .map_err(|e| e.to_string())?
}
