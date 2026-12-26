use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::{Arc, Mutex};
use tauri::ipc::Channel;
use tauri::State;

pub struct PtySession {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn portable_pty::Child + Send + Sync>,
}

#[derive(Default)]
pub struct PtyManager {
    sessions: Arc<Mutex<HashMap<String, PtySession>>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellProfile {
    pub id: String,
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PtyOutput {
    pub session_id: String,
    pub data: String,
    pub exited: bool,
}

fn find_git_bash() -> Option<String> {
    let candidates = [
        r"C:\Program Files\Git\bin\bash.exe",
        r"C:\Program Files\Git\usr\bin\bash.exe",
        r"C:\Program Files (x86)\Git\bin\bash.exe",
    ];
    for c in candidates {
        if std::path::Path::new(c).exists() {
            return Some(c.to_string());
        }
    }
    None
}

#[tauri::command]
pub fn list_available_shells() -> Vec<ShellProfile> {
    let mut shells = vec![
        ShellProfile {
            id: "powershell".to_string(),
            name: "PowerShell".to_string(),
            path: "powershell.exe".to_string(),
        },
        ShellProfile {
            id: "cmd".to_string(),
            name: "Command Prompt".to_string(),
            path: "cmd.exe".to_string(),
        },
    ];
    if let Some(bash) = find_git_bash() {
        shells.push(ShellProfile {
            id: "gitbash".to_string(),
            name: "Git Bash".to_string(),
            path: bash,
        });
    }
    shells
}

#[tauri::command]
pub async fn pty_spawn(
    state: State<'_, PtyManager>,
    session_id: String,
    shell_id: Option<String>,
    cwd: Option<String>,
    cols: Option<u16>,
    rows: Option<u16>,
    on_output: Channel<PtyOutput>,
) -> Result<(), String> {
    // Kill existing session with same id if any
    if let Ok(mut map) = state.sessions.lock() {
        if let Some(mut old) = map.remove(&session_id) {
            let _ = old.child.kill();
        }
    }

    let pty_system = native_pty_system();
    let pair = pty_system
        .openpty(PtySize {
            rows: rows.unwrap_or(24).max(4),
            cols: cols.unwrap_or(80).max(20),
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| format!("Failed to open ConPTY: {}", e))?;

    let mut cmd = match shell_id.as_deref() {
        Some("cmd") => {
            let mut cb = CommandBuilder::new("cmd.exe");
            cb.args(["/K", "chcp 65001 >nul"]);
            cb
        }
        Some("gitbash") => {
            if let Some(bash) = find_git_bash() {
                let mut cb = CommandBuilder::new(bash);
                cb.arg("-i");
                cb
            } else {
                let mut cb = CommandBuilder::new("powershell.exe");
                cb.args([
                    "-NoLogo",
                    "-NoExit",
                    "-Command",
                    "[Console]::InputEncoding = [System.Text.Encoding]::UTF8; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; chcp 65001 | Out-Null",
                ]);
                cb
            }
        }
        _ => {
            let mut cb = CommandBuilder::new("powershell.exe");
            cb.args([
                "-NoLogo",
                "-NoExit",
                "-Command",
                "[Console]::InputEncoding = [System.Text.Encoding]::UTF8; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; chcp 65001 | Out-Null",
            ]);
            cb
        }
    };
    cmd.env("PYTHONUTF8", "1");
    cmd.env("PYTHONIOENCODING", "utf-8");

    if let Some(dir) = cwd.as_deref() {
        if !dir.is_empty() && std::path::Path::new(dir).exists() {
            cmd.cwd(dir);
        }
    }

    // Prepend Vault toolchain bin dirs if present
    let vault_bins = crate::toolchains::vault::get_vault_bin_dirs();
    if !vault_bins.is_empty() {
        let current_path = std::env::var("PATH").unwrap_or_default();
        let joined = format!("{};{}", vault_bins.join(";"), current_path);
        cmd.env("PATH", joined);
    }

    let child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| format!("Failed to spawn shell: {}", e))?;

    let mut reader = pair
        .master
        .try_clone_reader()
        .map_err(|e| format!("Failed to clone PTY reader: {}", e))?;
    let writer = pair
        .master
        .take_writer()
        .map_err(|e| format!("Failed to take PTY writer: {}", e))?;

    if let Ok(mut map) = state.sessions.lock() {
        map.insert(
            session_id.clone(),
            PtySession {
                master: pair.master,
                writer,
                child,
            },
        );
    }

    let sid = session_id.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        loop {
            match reader.read(&mut buf) {
                Ok(0) => {
                    let _ = on_output.send(PtyOutput {
                        session_id: sid.clone(),
                        data: String::new(),
                        exited: true,
                    });
                    break;
                }
                Ok(n) => {
                    let text = String::from_utf8_lossy(&buf[..n]).to_string();
                    if on_output
                        .send(PtyOutput {
                            session_id: sid.clone(),
                            data: text,
                            exited: false,
                        })
                        .is_err()
                    {
                        break;
                    }
                }
                Err(_) => {
                    let _ = on_output.send(PtyOutput {
                        session_id: sid.clone(),
                        data: String::new(),
                        exited: true,
                    });
                    break;
                }
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub fn pty_write(state: State<'_, PtyManager>, session_id: String, data: String) -> Result<(), String> {
    let mut map = state.sessions.lock().map_err(|e| e.to_string())?;
    let Some(session) = map.get_mut(&session_id) else {
        return Err("Terminal session not found".to_string());
    };
    session
        .writer
        .write_all(data.as_bytes())
        .map_err(|e| e.to_string())?;
    let _ = session.writer.flush();
    Ok(())
}

#[tauri::command]
pub fn pty_resize(
    state: State<'_, PtyManager>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    let map = state.sessions.lock().map_err(|e| e.to_string())?;
    if let Some(session) = map.get(&session_id) {
        session
            .master
            .resize(PtySize {
                rows: rows.max(4),
                cols: cols.max(20),
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn pty_kill(state: State<'_, PtyManager>, session_id: String) -> Result<(), String> {
    let mut map = state.sessions.lock().map_err(|e| e.to_string())?;
    if let Some(mut session) = map.remove(&session_id) {
        let _ = session.child.kill();
    }
    Ok(())
}
