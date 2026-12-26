use crate::lsp::bridge::{encode_lsp_frame, read_lsp_frame};
use serde::{Deserialize, Serialize};
use std::io::{BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::ipc::Channel;
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DapAdapterInfo {
    pub language: String,
    pub adapter_name: String,
    pub command: Option<String>,
    pub args: Vec<String>,
    pub available: bool,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DapEvent {
    pub kind: String, // "message" | "exit" | "error"
    pub payload: String,
}

struct DapSession {
    child: Child,
    stdin: ChildStdin,
}

#[derive(Default)]
pub struct DapManager {
    active: Arc<Mutex<Option<DapSession>>>,
}

impl DapManager {
    pub fn stop(&self) {
        if let Ok(mut g) = self.active.lock() {
            if let Some(mut s) = g.take() {
                let _ = s.child.kill();
                let _ = s.child.wait();
            }
        }
    }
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

/// Pure function: parse GDB version output and check if GDB >= 14 (required for `-i=dap`).
pub fn parse_gdb_major_version(version_output: &str) -> Option<u32> {
    let re = regex::Regex::new(r"(\d+)\.\d+").ok()?;
    re.captures(version_output)?.get(1)?.as_str().parse::<u32>().ok()
}

#[tauri::command]
pub fn dap_detect_adapter(language: String) -> DapAdapterInfo {
    match language.as_str() {
        "c" | "cpp" => {
            if let Some(gdb) = find_exe("gdb.exe") {
                let mut cmd = Command::new(&gdb);
                cmd.arg("--version");
                #[cfg(target_os = "windows")]
                {
                    use std::os::windows::process::CommandExt;
                    cmd.creation_flags(0x08000000);
                }
                let ver_text = cmd
                    .output()
                    .ok()
                    .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
                    .unwrap_or_default();
                let major = parse_gdb_major_version(&ver_text).unwrap_or(0);
                DapAdapterInfo {
                    language,
                    adapter_name: "gdb-dap".into(),
                    command: Some(gdb),
                    args: vec!["-i=dap".into()],
                    available: major >= 14,
                    note: if major >= 14 {
                        format!("GDB {} ready with -i=dap.", major)
                    } else {
                        format!("Found GDB {} — version 14+ with Python support is required for DAP.", major)
                    },
                }
            } else {
                DapAdapterInfo {
                    language,
                    adapter_name: "gdb-dap".into(),
                    command: None,
                    args: vec!["-i=dap".into()],
                    available: false,
                    note: "Install WinLibs MinGW-w64 (includes GDB 14+) to enable debugging.".into(),
                }
            }
        }
        "python" => {
            let py = find_exe("python.exe");
            DapAdapterInfo {
                language,
                adapter_name: "debugpy".into(),
                command: py.clone(),
                args: vec!["-m".into(), "debugpy.adapter".into()],
                available: py.is_some(),
                note: "Uses debugpy.adapter inside PolyForge's tool venv.".into(),
            }
        }
        "csharp" => {
            let exe = find_exe("netcoredbg.exe");
            DapAdapterInfo {
                language,
                adapter_name: "netcoredbg".into(),
                command: exe.clone(),
                args: vec!["--interpreter=vscode".into()],
                available: exe.is_some(),
                note: "Uses netcoredbg DAP adapter for .NET 10.".into(),
            }
        }
        "java" => DapAdapterInfo {
            language,
            adapter_name: "java-debug".into(),
            command: None,
            args: vec![],
            available: false,
            note: "Loads Microsoft java-debug as a jdtls plugin bundle.".into(),
        },
        _ => DapAdapterInfo {
            language,
            adapter_name: "none".into(),
            command: None,
            args: vec![],
            available: false,
            note: "No debugger adapter for this language.".into(),
        },
    }
}

#[tauri::command]
pub fn dap_start(
    state: State<'_, DapManager>,
    command: String,
    args: Vec<String>,
    cwd: String,
    on_event: Channel<DapEvent>,
) -> Result<(), String> {
    state.stop();

    let mut cmd = Command::new(&command);
    cmd.args(&args)
        .current_dir(&cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start DAP adapter '{}': {}", command, e))?;
    let stdin = child.stdin.take().ok_or("Failed to open DAP stdin")?;
    let stdout = child.stdout.take().ok_or("Failed to open DAP stdout")?;

    std::thread::spawn(move || {
        let mut reader = BufReader::new(stdout);
        loop {
            match read_lsp_frame(&mut reader) {
                Ok(Some(msg)) => {
                    if on_event
                        .send(DapEvent {
                            kind: "message".into(),
                            payload: msg,
                        })
                        .is_err()
                    {
                        break;
                    }
                }
                Ok(None) => {
                    let _ = on_event.send(DapEvent {
                        kind: "exit".into(),
                        payload: "DAP adapter exited".into(),
                    });
                    break;
                }
                Err(e) => {
                    let _ = on_event.send(DapEvent {
                        kind: "error".into(),
                        payload: e.to_string(),
                    });
                    break;
                }
            }
        }
    });

    if let Ok(mut g) = state.active.lock() {
        *g = Some(DapSession { child, stdin });
    }
    Ok(())
}

#[tauri::command]
pub fn dap_send(state: State<'_, DapManager>, json: String) -> Result<(), String> {
    let mut g = state.active.lock().map_err(|e| e.to_string())?;
    let session = g.as_mut().ok_or("No active DAP session")?;
    let frame = encode_lsp_frame(&json);
    session.stdin.write_all(&frame).map_err(|e| e.to_string())?;
    session.stdin.flush().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn dap_stop(state: State<'_, DapManager>) {
    state.stop();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_gdb_major_version() {
        assert_eq!(parse_gdb_major_version("GNU gdb (GDB) 16.2"), Some(16));
        assert_eq!(parse_gdb_major_version("GNU gdb (GDB) 12.1.0"), Some(12));
        assert_eq!(parse_gdb_major_version("unknown"), None);
    }
}
