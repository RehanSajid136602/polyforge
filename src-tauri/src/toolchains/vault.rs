use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::ipc::Channel;
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultProgress {
    pub id: String,
    pub status: String, // "downloading" | "verifying" | "extracting" | "ready" | "error" | "cancelled"
    pub downloaded: u64,
    pub total: u64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct VaultManifest {
    pub installed: HashMap<String, VaultEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultEntry {
    pub id: String,
    pub version: String,
    pub install_dir: String,
    pub bin_dir: String,
    pub sha256: String,
}

#[derive(Default)]
pub struct VaultState {
    cancels: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
}

pub fn vault_dir() -> PathBuf {
    let dir = crate::fs_ops::app_data_dir().join("toolchains");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn manifest_path() -> PathBuf {
    vault_dir().join("vault.json")
}

pub fn load_manifest() -> VaultManifest {
    fs::read_to_string(manifest_path())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_manifest(m: &VaultManifest) -> Result<(), String> {
    let json = serde_json::to_string_pretty(m).map_err(|e| e.to_string())?;
    fs::write(manifest_path(), json).map_err(|e| e.to_string())
}

pub fn get_vault_bin_dirs() -> Vec<String> {
    let m = load_manifest();
    m.installed
        .values()
        .map(|e| e.bin_dir.clone())
        .filter(|p| Path::new(p).exists())
        .collect()
}

async fn resolve_download_url(id: &str) -> Result<(String, String, Option<String>), String> {
    let client = reqwest::Client::builder()
        .user_agent("PolyForge/1.0")
        .build()
        .map_err(|e| e.to_string())?;

    match id {
        "java" => {
            // Adoptium REST API v3: Temurin JDK 25 LTS Windows x64 zip
            let api = "https://api.adoptium.net/v3/assets/latest/25/hotspot?architecture=x64&image_type=jdk&os=windows";
            let resp = client.get(api).send().await.map_err(|e| e.to_string())?;
            let list: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
            let bin = &list[0]["binary"]["package"];
            let url = bin["link"].as_str().ok_or("Adoptium API returned no download link")?.to_string();
            let ver = list[0]["release_name"].as_str().unwrap_or("25-LTS").to_string();
            let sha = bin["checksum"].as_str().map(|s| s.to_string());
            Ok((url, ver, sha))
        }
        "python" => {
            let url = "https://github.com/astral-sh/python-build-standalone/releases/latest".to_string();
            // Query GitHub API for latest x86_64-pc-windows-msvc install_only tar/zip fallback
            let api = "https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest";
            let resp = client.get(api).send().await.map_err(|e| e.to_string())?;
            let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
            if let Some(assets) = val["assets"].as_array() {
                for a in assets {
                    let name = a["name"].as_str().unwrap_or("");
                    if name.contains("3.12") && name.contains("x86_64-pc-windows-msvc") && name.ends_with(".zip") {
                        return Ok((
                            a["browser_download_url"].as_str().unwrap_or(&url).to_string(),
                            "3.12".into(),
                            None,
                        ));
                    }
                }
            }
            Err("No portable Python zip asset found in latest release.".into())
        }
        "cpp" | "c" => {
            let api = "https://api.github.com/repos/brechtsanders/winlibs_mingw/releases/latest";
            let resp = client.get(api).send().await.map_err(|e| e.to_string())?;
            let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
            if let Some(assets) = val["assets"].as_array() {
                for a in assets {
                    let name = a["name"].as_str().unwrap_or("");
                    if name.contains("x86_64-posix-seh-gcc") && name.contains("ucrt") && name.ends_with(".zip") {
                        return Ok((
                            a["browser_download_url"].as_str().unwrap_or("").to_string(),
                            val["tag_name"].as_str().unwrap_or("mingw").to_string(),
                            None,
                        ));
                    }
                }
            }
            Err("No WinLibs MinGW UCRT zip asset found.".into())
        }
        "csharp" => {
            let api = "https://dotnetcli.blob.core.windows.net/dotnet/release-metadata/10.0/releases.json";
            let resp = client.get(api).send().await.map_err(|e| e.to_string())?;
            let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
            if let Some(files) = val["releases"][0]["sdk"]["files"].as_array() {
                for f in files {
                    if f["rid"].as_str() == Some("win-x64")
                        && f["name"].as_str().map(|n| n.ends_with(".zip")).unwrap_or(false)
                    {
                        return Ok((
                            f["url"].as_str().unwrap_or("").to_string(),
                            val["releases"][0]["sdk"]["version"].as_str().unwrap_or("10.0").to_string(),
                            f["hash"].as_str().map(|s| s.to_string()),
                        ));
                    }
                }
            }
            Err("No portable .NET 10 SDK zip found.".into())
        }
        _ => Err(format!("Unknown vault toolchain id: {}", id)),
    }
}

#[tauri::command]
pub async fn get_vault_manifest() -> Result<VaultManifest, String> {
    tokio::task::spawn_blocking(|| Ok(load_manifest()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn cancel_vault_install(state: State<'_, VaultState>, id: String) {
    if let Ok(map) = state.cancels.lock() {
        if let Some(flag) = map.get(&id) {
            flag.store(true, Ordering::Relaxed);
        }
    }
}

#[tauri::command]
pub async fn install_vault_toolchain(
    state: State<'_, VaultState>,
    id: String,
    on_progress: Channel<VaultProgress>,
) -> Result<VaultEntry, String> {
    let cancel = Arc::new(AtomicBool::new(false));
    if let Ok(mut map) = state.cancels.lock() {
        map.insert(id.clone(), cancel.clone());
    }

    let _ = on_progress.send(VaultProgress {
        id: id.clone(),
        status: "downloading".into(),
        downloaded: 0,
        total: 0,
        message: "Resolving official portable archive…".into(),
    });

    let (url, version, expected_sha) = resolve_download_url(&id).await?;
    let stage_dir = vault_dir().join(format!(".staging-{}", id));
    let target_dir = vault_dir().join(&id);
    let _ = fs::remove_dir_all(&stage_dir);
    fs::create_dir_all(&stage_dir).map_err(|e| e.to_string())?;
    let zip_path = stage_dir.join("archive.zip");

    let client = reqwest::Client::builder()
        .user_agent("PolyForge/1.0")
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client.get(&url).send().await.map_err(|e| e.to_string())?;
    let total = resp.content_length().unwrap_or(0);
    let mut stream = resp.bytes_stream();
    let mut file = File::create(&zip_path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;

    while let Some(chunk) = stream.next().await {
        if cancel.load(Ordering::Relaxed) {
            let _ = fs::remove_dir_all(&stage_dir);
            let _ = on_progress.send(VaultProgress {
                id: id.clone(),
                status: "cancelled".into(),
                downloaded,
                total,
                message: "Download cancelled".into(),
            });
            return Err("Cancelled".into());
        }
        let bytes = chunk.map_err(|e| e.to_string())?;
        file.write_all(&bytes).map_err(|e| e.to_string())?;
        hasher.update(&bytes);
        downloaded += bytes.len() as u64;
        let _ = on_progress.send(VaultProgress {
            id: id.clone(),
            status: "downloading".into(),
            downloaded,
            total,
            message: format!("Downloading {} {}", id.to_uppercase(), version),
        });
    }
    drop(file);

    let actual_sha = hex::encode(hasher.finalize());
    let _ = on_progress.send(VaultProgress {
        id: id.clone(),
        status: "verifying".into(),
        downloaded,
        total,
        message: "Verifying SHA-256 checksum…".into(),
    });
    if let Some(exp) = expected_sha {
        if exp.len() == 64 && !actual_sha.eq_ignore_ascii_case(&exp) {
            let _ = fs::remove_dir_all(&stage_dir);
            return Err("SHA-256 checksum mismatch".into());
        }
    }

    let _ = on_progress.send(VaultProgress {
        id: id.clone(),
        status: "extracting".into(),
        downloaded,
        total,
        message: "Extracting portable toolchain…".into(),
    });

    let id_clone = id.clone();
    let zip_clone = zip_path.clone();
    let target_clone = target_dir.clone();
    let stage_clone = stage_dir.clone();
    tokio::task::spawn_blocking(move || {
        let f = File::open(&zip_clone).map_err(|e| e.to_string())?;
        let mut archive = zip::ZipArchive::new(f).map_err(|e| e.to_string())?;
        let extract_dir = stage_clone.join("extracted");
        fs::create_dir_all(&extract_dir).map_err(|e| e.to_string())?;
        archive.extract(&extract_dir).map_err(|e| e.to_string())?;
        if target_clone.exists() {
            let _ = fs::remove_dir_all(&target_clone);
        }
        fs::rename(&extract_dir, &target_clone).map_err(|e| e.to_string())?;
        let _ = fs::remove_dir_all(&stage_clone);
        Ok::<(), String>(())
    })
    .await
    .map_err(|e| e.to_string())??;

    // Determine bin directory
    let bin_dir = find_bin_dir(&target_dir, &id_clone);
    let entry = VaultEntry {
        id: id.clone(),
        version,
        install_dir: target_dir.to_string_lossy().to_string(),
        bin_dir,
        sha256: actual_sha,
    };
    let mut manifest = load_manifest();
    manifest.installed.insert(id.clone(), entry.clone());
    save_manifest(&manifest)?;

    let _ = on_progress.send(VaultProgress {
        id,
        status: "ready".into(),
        downloaded,
        total,
        message: "Installed to PolyForge Vault".into(),
    });
    Ok(entry)
}

fn find_bin_dir(dir: &Path, id: &str) -> String {
    if id == "python" || id == "csharp" {
        if dir.join("python.exe").exists() || dir.join("dotnet.exe").exists() {
            return dir.to_string_lossy().to_string();
        }
    }
    if dir.join("bin").exists() {
        return dir.join("bin").to_string_lossy().to_string();
    }
    if let Ok(entries) = fs::read_dir(dir) {
        for e in entries.filter_map(|e| e.ok()) {
            let sub = e.path();
            if sub.is_dir() && sub.join("bin").exists() {
                return sub.join("bin").to_string_lossy().to_string();
            }
        }
    }
    dir.to_string_lossy().to_string()
}
