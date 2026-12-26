use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256, Sha512};
use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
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
            // Query GitHub API for latest x86_64-pc-windows-msvc install_only.tar.gz
            let api = "https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest";
            let resp = client.get(api).send().await.map_err(|e| e.to_string())?;
            if !resp.status().is_success() {
                return Err(format!(
                    "GitHub API returned HTTP {} while resolving Python release.",
                    resp.status().as_u16()
                ));
            }
            let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
            let assets = val["assets"]
                .as_array()
                .ok_or("Python release returned no assets.")?;
            let chosen = select_python_asset(assets)
                .ok_or("No Python 3.12 x86_64-pc-windows-msvc install_only.tar.gz asset found in latest release.")?;
            let sha = fetch_python_checksum(&client, assets, &chosen.0).await?;
            Ok((chosen.1, "3.12".into(), Some(sha)))
        }
        "cpp" | "c" => {
            let api = "https://api.github.com/repos/brechtsanders/winlibs_mingw/releases/latest";
            let resp = client.get(api).send().await.map_err(|e| e.to_string())?;
            if !resp.status().is_success() {
                return Err(format!(
                    "GitHub API returned HTTP {} while resolving WinLibs GCC release.",
                    resp.status().as_u16()
                ));
            }
            let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
            let assets = val["assets"]
                .as_array()
                .ok_or("WinLibs release returned no assets.")?;
            let mut chosen: Option<(String, String, Option<String>)> = None;
            for a in assets {
                let name = a["name"].as_str().unwrap_or("");
                if name.contains("x86_64-posix-seh-gcc")
                    && name.contains("ucrt")
                    && name.ends_with(".zip")
                {
                    let url = a["browser_download_url"].as_str().unwrap_or("").to_string();
                    let digest = a["digest"]
                        .as_str()
                        .and_then(|d| d.strip_prefix("sha256:"))
                        .map(|h| h.to_lowercase());
                    chosen = Some((name.to_string(), url, digest));
                    break;
                }
            }
            let (asset_name, url, asset_digest) =
                chosen.ok_or("No WinLibs MinGW UCRT zip asset found.")?;
            let sha = match asset_digest {
                Some(h) if h.len() == 64 => h,
                _ => fetch_winlibs_checksum(&client, assets, &asset_name).await?,
            };
            let ver = val["tag_name"].as_str().unwrap_or("mingw").to_string();
            Ok((url, ver, Some(sha)))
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

/// Compute total archive size from Content-Range (`bytes start-end/total`) or Content-Length.
pub fn parse_total_size(
    status_partial: bool,
    existing_bytes: u64,
    content_length: Option<u64>,
    content_range: Option<&str>,
) -> u64 {
    if let Some(cr) = content_range {
        if let Some((_, total_str)) = cr.rsplit_once('/') {
            if let Ok(total) = total_str.trim().parse::<u64>() {
                return total;
            }
        }
    }
    match content_length {
        Some(len) if status_partial => existing_bytes + len,
        Some(len) => len,
        None => existing_bytes,
    }
}

/// Resumable, stall-detecting downloader with HTTP Range resume, per-chunk 20s stall timeout,
/// and up to 5 automatic retries with backoff so slow/flaky downloads always finish cleanly.
pub async fn download_with_resume<F>(
    client: &reqwest::Client,
    url: &str,
    dest_path: &Path,
    label: &str,
    cancel: Option<&Arc<AtomicBool>>,
    mut on_tick: F,
) -> Result<u64, String>
where
    F: FnMut(u64, u64, String),
{
    const MAX_ATTEMPTS: u32 = 8;
    const STALL_TIMEOUT: Duration = Duration::from_secs(25);
    let mut last_err = String::from("Download failed");

    for attempt in 1..=MAX_ATTEMPTS {
        if cancel.map(|c| c.load(Ordering::Relaxed)).unwrap_or(false) {
            return Err("Cancelled".into());
        }

        let existing = fs::metadata(dest_path).map(|m| m.len()).unwrap_or(0);
        if attempt > 1 {
            let mb = existing as f64 / (1024.0 * 1024.0);
            let msg = if existing > 0 {
                format!("Resuming {} from {:.1} MB (retry {}/{})…", label, mb, attempt, MAX_ATTEMPTS)
            } else {
                format!("Retrying {} (attempt {}/{})…", label, attempt, MAX_ATTEMPTS)
            };
            on_tick(existing, 0, msg);
            tokio::time::sleep(Duration::from_secs(attempt as u64)).await;
        }

        let mut req = client.get(url);
        if existing > 0 {
            req = req.header("Range", format!("bytes={}-", existing));
        }

        let resp = match tokio::time::timeout(STALL_TIMEOUT, req.send()).await {
            Ok(Ok(r)) => r,
            Ok(Err(e)) => {
                last_err = format!("Network error: {}", e);
                continue;
            }
            Err(_) => {
                last_err = "Connection stalled while waiting for server".into();
                continue;
            }
        };

        let status = resp.status();
        // 416 Range Not Satisfiable usually means the file is already fully downloaded
        if status.as_u16() == 416 && existing > 1024 {
            on_tick(existing, existing, format!("{} already downloaded", label));
            return Ok(existing);
        }
        if !status.is_success() {
            last_err = format!("HTTP {}", status.as_u16());
            continue;
        }

        let is_partial = status.as_u16() == 206;
        let cr = resp
            .headers()
            .get("content-range")
            .and_then(|v| v.to_str().ok())
            .map(|s| s.to_string());
        let total = parse_total_size(is_partial, existing, resp.content_length(), cr.as_deref());

        let mut file = if is_partial && existing > 0 {
            OpenOptions::new()
                .create(true)
                .append(true)
                .open(dest_path)
                .map_err(|e| e.to_string())?
        } else {
            File::create(dest_path).map_err(|e| e.to_string())?
        };
        let mut downloaded = if is_partial { existing } else { 0 };
        let mut stream = resp.bytes_stream();
        let mut failed_attempt = false;

        loop {
            if cancel.map(|c| c.load(Ordering::Relaxed)).unwrap_or(false) {
                return Err("Cancelled".into());
            }
            match tokio::time::timeout(STALL_TIMEOUT, stream.next()).await {
                Ok(Some(Ok(bytes))) => {
                    file.write_all(&bytes).map_err(|e| e.to_string())?;
                    downloaded += bytes.len() as u64;
                    on_tick(downloaded, total, format!("Downloading {}…", label));
                }
                Ok(Some(Err(e))) => {
                    last_err = format!("Stream interrupted: {}", e);
                    failed_attempt = true;
                    break;
                }
                Ok(None) => break, // stream finished cleanly
                Err(_) => {
                    last_err = "Download stalled — auto-resuming".into();
                    failed_attempt = true;
                    break;
                }
            }
        }
        let _ = file.flush();
        drop(file);

        if !failed_attempt && (total == 0 || downloaded >= total) {
            return Ok(downloaded);
        }
        if !failed_attempt && total > 0 && downloaded < total {
            last_err = format!("Incomplete download ({} / {} bytes)", downloaded, total);
        }
    }

    Err(format!("Failed after {} attempts: {}", MAX_ATTEMPTS, last_err))
}

/// Select the best Python 3.12 Windows x64 `install_only.tar.gz` asset from GitHub release JSON.
fn select_python_asset(assets: &[serde_json::Value]) -> Option<(String, String)> {
    // Prefer full install_only.tar.gz; fallback to install_only_stripped.tar.gz
    for suffix in ["-install_only.tar.gz", "-install_only_stripped.tar.gz"] {
        for a in assets {
            let name = a["name"].as_str().unwrap_or("");
            if name.contains("3.12")
                && name.contains("x86_64-pc-windows-msvc")
                && name.ends_with(suffix)
            {
                if let Some(url) = a["browser_download_url"].as_str() {
                    return Some((name.to_string(), url.to_string()));
                }
            }
        }
    }
    None
}

/// Extract the matching SHA-256 hash for `asset_name` from a standard `SHA256SUMS` file.
fn parse_sha256_sums(sums_text: &str, asset_name: &str) -> Option<String> {
    for line in sums_text.lines() {
        let mut parts = line.split_whitespace();
        let Some(hash) = parts.next() else { continue };
        let Some(file) = parts.next() else { continue };
        let clean_file = file.trim_start_matches('*');
        if (clean_file == asset_name || clean_file.ends_with(&format!("/{}", asset_name)))
            && hash.len() == 64
            && hash.chars().all(|c| c.is_ascii_hexdigit())
        {
            return Some(hash.to_lowercase());
        }
    }
    None
}

async fn fetch_python_checksum(
    client: &reqwest::Client,
    assets: &[serde_json::Value],
    asset_name: &str,
) -> Result<String, String> {
    let sums_url = assets
        .iter()
        .find(|a| a["name"].as_str() == Some("SHA256SUMS"))
        .and_then(|a| a["browser_download_url"].as_str())
        .ok_or("Publisher SHA256SUMS file missing from Python release — refusing unverified install.")?;
    let resp = client.get(sums_url).send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("Failed to download Python SHA256SUMS (HTTP {}).", resp.status().as_u16()));
    }
    let body = resp.text().await.map_err(|e| e.to_string())?;
    parse_sha256_sums(&body, asset_name).ok_or_else(|| {
        format!("Checksum for {} not found in Python SHA256SUMS — refusing unverified install.", asset_name)
    })
}

async fn fetch_winlibs_checksum(
    client: &reqwest::Client,
    assets: &[serde_json::Value],
    asset_name: &str,
) -> Result<String, String> {
    let sidecar_name = format!("{}.sha256", asset_name);
    let sidecar_url = assets
        .iter()
        .find(|a| a["name"].as_str() == Some(sidecar_name.as_str()))
        .and_then(|a| a["browser_download_url"].as_str())
        .ok_or_else(|| {
            format!(
                "Publisher checksum ({}) missing from WinLibs release — refusing unverified install.",
                sidecar_name
            )
        })?;
    let resp = client.get(sidecar_url).send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!(
            "Failed to download WinLibs checksum (HTTP {}).",
            resp.status().as_u16()
        ));
    }
    let body = resp.text().await.map_err(|e| e.to_string())?;
    parse_sidecar_sha256(&body).ok_or_else(|| {
        format!("Invalid checksum format in {} — refusing unverified install.", sidecar_name)
    })
}

fn parse_sidecar_sha256(text: &str) -> Option<String> {
    let tok = text.split_whitespace().next()?;
    if tok.len() == 64 && tok.chars().all(|c| c.is_ascii_hexdigit()) {
        Some(tok.to_lowercase())
    } else {
        None
    }
}

fn sha512_file(path: &Path) -> Result<String, String> {
    let mut f = File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = Sha512::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = f.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

/// Verify an archive against an expected SHA-256 (64 hex chars) or SHA-512 (128 hex chars) digest.
/// Returns the computed SHA-256 digest (for manifest storage) on success.
fn verify_archive_checksum(path: &Path, expected_hex: &str) -> Result<(String, bool), String> {
    let exp = expected_hex.trim();
    let actual_sha256 = sha256_file(path)?;
    match exp.len() {
        64 => Ok((actual_sha256.clone(), actual_sha256.eq_ignore_ascii_case(exp))),
        128 => {
            let actual_sha512 = sha512_file(path)?;
            Ok((actual_sha256, actual_sha512.eq_ignore_ascii_case(exp)))
        }
        _ => Err(format!(
            "Unsupported checksum length ({} hex chars); expected SHA-256 (64) or SHA-512 (128).",
            exp.len()
        )),
    }
}

fn sha256_file(path: &Path) -> Result<String, String> {
    let mut f = File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = f.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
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
    let is_tar_gz = url.to_ascii_lowercase().ends_with(".tar.gz");
    let stage_dir = vault_dir().join(format!(".staging-{}", id));
    let target_dir = vault_dir().join(&id);
    // Keep existing .staging archive so interrupted downloads can resume!
    fs::create_dir_all(&stage_dir).map_err(|e| e.to_string())?;
    let zip_path = stage_dir.join(if is_tar_gz { "archive.tar.gz" } else { "archive.zip" });

    let client = reqwest::Client::builder()
        .user_agent("PolyForge-IDE/1.0")
        .connect_timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;

    let label = format!("{} {}", id.to_uppercase(), version);
    let mut downloaded = match download_with_resume(&client, &url, &zip_path, &label, Some(&cancel), |dl, tot, msg| {
        let _ = on_progress.send(VaultProgress {
            id: id.clone(),
            status: "downloading".into(),
            downloaded: dl,
            total: tot,
            message: msg,
        });
    })
    .await
    {
        Ok(n) => n,
        Err(e) if e == "Cancelled" => {
            let _ = fs::remove_dir_all(&stage_dir);
            let _ = on_progress.send(VaultProgress {
                id: id.clone(),
                status: "cancelled".into(),
                downloaded: 0,
                total: 0,
                message: "Download cancelled".into(),
            });
            return Err(e);
        }
        Err(e) => return Err(e),
    };

    let exp = expected_sha
        .as_deref()
        .ok_or("Publisher checksum is missing — refusing to extract an unverified archive.")?;
    let algo = if exp.trim().len() == 128 { "SHA-512" } else { "SHA-256" };
    let _ = on_progress.send(VaultProgress {
        id: id.clone(),
        status: "verifying".into(),
        downloaded,
        total: downloaded,
        message: format!("Verifying {} checksum…", algo),
    });
    let (mut actual_sha, mut ok) = verify_archive_checksum(&zip_path, exp)?;
    if !ok {
        // Corrupt partial archive: delete and do one clean fresh redownload automatically!
        let _ = fs::remove_file(&zip_path);
        let _ = on_progress.send(VaultProgress {
            id: id.clone(),
            status: "downloading".into(),
            downloaded: 0,
            total: 0,
            message: format!("{} mismatch — performing clean redownload…", algo),
        });
        downloaded = download_with_resume(&client, &url, &zip_path, &label, Some(&cancel), |dl, tot, msg| {
            let _ = on_progress.send(VaultProgress {
                id: id.clone(),
                status: "downloading".into(),
                downloaded: dl,
                total: tot,
                message: msg,
            });
        })
        .await?;
        let (re_sha, re_ok) = verify_archive_checksum(&zip_path, exp)?;
        actual_sha = re_sha;
        ok = re_ok;
        if !ok {
            let _ = fs::remove_dir_all(&stage_dir);
            return Err(format!("{} checksum mismatch after clean redownload", algo));
        }
    }
    let total = downloaded;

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
        let extract_dir = stage_clone.join("extracted");
        let _ = fs::remove_dir_all(&extract_dir);
        fs::create_dir_all(&extract_dir).map_err(|e| e.to_string())?;
        if is_tar_gz {
            let mut cmd = std::process::Command::new("tar.exe");
            cmd.arg("-xf")
                .arg(&zip_clone)
                .arg("-C")
                .arg(&extract_dir);
            #[cfg(target_os = "windows")]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x08000000);
            }
            let out = cmd.output().map_err(|e| format!("Failed to run tar.exe: {}", e))?;
            if !out.status.success() {
                return Err(format!(
                    "Failed to extract tar.gz: {}",
                    String::from_utf8_lossy(&out.stderr)
                ));
            }
        } else {
            let f = File::open(&zip_clone).map_err(|e| e.to_string())?;
            let mut archive = zip::ZipArchive::new(f).map_err(|e| e.to_string())?;
            archive.extract(&extract_dir).map_err(|e| e.to_string())?;
        }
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
    if id == "python" {
        if dir.join("python.exe").exists() {
            return dir.to_string_lossy().to_string();
        }
        if dir.join("python").join("python.exe").exists() {
            return dir.join("python").to_string_lossy().to_string();
        }
    }
    if id == "csharp" && dir.join("dotnet.exe").exists() {
        return dir.to_string_lossy().to_string();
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_total_size_from_content_range_and_length() {
        assert_eq!(parse_total_size(true, 1000, Some(500), Some("bytes 1000-1499/5000")), 5000);
        assert_eq!(parse_total_size(true, 1000, Some(500), None), 1500);
        assert_eq!(parse_total_size(false, 0, Some(2048), None), 2048);
    }

    #[test]
    fn selects_python_install_only_tar_gz() {
        let assets = vec![
            serde_json::json!({
                "name": "cpython-3.12.9+20250212-x86_64-pc-windows-msvc-debug-full.tar.gz",
                "browser_download_url": "https://example.com/debug.tar.gz"
            }),
            serde_json::json!({
                "name": "cpython-3.12.9+20250212-x86_64-pc-windows-msvc-install_only.tar.gz",
                "browser_download_url": "https://example.com/install_only.tar.gz"
            }),
        ];
        let (name, url) = select_python_asset(&assets).expect("should match install_only.tar.gz");
        assert!(name.ends_with("-install_only.tar.gz"));
        assert_eq!(url, "https://example.com/install_only.tar.gz");
    }

    #[test]
    fn parses_sha256_sums_and_sidecar() {
        let hash = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let sums = format!("{} *cpython-3.12.9-install_only.tar.gz\n", hash);
        assert_eq!(
            parse_sha256_sums(&sums, "cpython-3.12.9-install_only.tar.gz").as_deref(),
            Some(hash)
        );
        assert_eq!(parse_sidecar_sha256(&format!("{}  winlibs.zip\n", hash)).as_deref(), Some(hash));
        assert!(parse_sidecar_sha256("not-a-hash").is_none());
    }

    #[test]
    fn verify_archive_checksum_checks_sha256_and_sha512() {
        let tmp = std::env::temp_dir().join("polyforge_checksum_test.bin");
        fs::write(&tmp, b"hello polyforge").unwrap();
        let sha256_ok = sha256_file(&tmp).unwrap();
        let sha512_ok = sha512_file(&tmp).unwrap();
        assert!(verify_archive_checksum(&tmp, &sha256_ok).unwrap().1);
        assert!(verify_archive_checksum(&tmp, &sha512_ok).unwrap().1);
        let wrong_512 = "0".repeat(128);
        assert!(!verify_archive_checksum(&tmp, &wrong_512).unwrap().1);
        assert!(verify_archive_checksum(&tmp, "abcd").is_err());
        let _ = fs::remove_file(&tmp);
    }
}
