use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::ipc::Channel;
use tauri::State;

pub const MAX_LSP_RESTARTS: u32 = 3;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LspEvent {
    pub key: String, // "<language>::<workspace_root>"
    pub kind: String, // "message" | "exit" | "error"
    pub payload: String,
}

struct LspSession {
    child: Child,
    stdin: ChildStdin,
    restarts: u32,
}

#[derive(Default)]
pub struct LspManager {
    sessions: Arc<Mutex<HashMap<String, LspSession>>>,
}

impl LspManager {
    pub fn stop_all(&self) {
        if let Ok(mut map) = self.sessions.lock() {
            for (_, mut s) in map.drain() {
                let _ = s.child.kill();
                let _ = s.child.wait();
            }
        }
    }
}

/// Encode a JSON-RPC message with standard LSP `Content-Length` framing.
pub fn encode_lsp_frame(json: &str) -> Vec<u8> {
    format!("Content-Length: {}\r\n\r\n{}", json.len(), json).into_bytes()
}

/// Read a single `Content-Length`-framed JSON-RPC message from a buffered reader.
pub fn read_lsp_frame<R: BufRead>(reader: &mut R) -> std::io::Result<Option<String>> {
    let mut content_length: Option<usize> = None;
    let mut line = String::new();
    loop {
        line.clear();
        let n = reader.read_line(&mut line)?;
        if n == 0 {
            return Ok(None);
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            break;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            if k.trim().eq_ignore_ascii_case("Content-Length") {
                content_length = v.trim().parse::<usize>().ok();
            }
        }
    }
    let Some(len) = content_length else {
        return Ok(None);
    };
    let mut buf = vec![0u8; len];
    reader.read_exact(&mut buf)?;
    Ok(Some(String::from_utf8_lossy(&buf).into_owned()))
}

fn session_key(language: &str, workspace_root: &str) -> String {
    format!("{}::{}", language.to_lowercase(), workspace_root)
}

#[tauri::command]
pub fn lsp_start(
    state: State<'_, LspManager>,
    language: String,
    workspace_root: String,
    command: String,
    args: Vec<String>,
    on_event: Channel<LspEvent>,
) -> Result<String, String> {
    let key = session_key(&language, &workspace_root);
    let mut map = state.sessions.lock().map_err(|e| e.to_string())?;
    let prev_restarts = if let Some(mut old) = map.remove(&key) {
        let _ = old.child.kill();
        let _ = old.child.wait();
        old.restarts
    } else {
        0
    };
    if prev_restarts >= MAX_LSP_RESTARTS {
        return Err(format!(
            "Language server for {} exceeded max restarts ({}).",
            language, MAX_LSP_RESTARTS
        ));
    }

    let mut cmd = Command::new(&command);
    cmd.args(&args)
        .current_dir(&workspace_root)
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
        .map_err(|e| format!("Failed to start LSP server '{}': {}", command, e))?;
    let stdin = child.stdin.take().ok_or("Failed to open LSP stdin")?;
    let stdout = child.stdout.take().ok_or("Failed to open LSP stdout")?;

    let ev_key = key.clone();
    std::thread::spawn(move || {
        let mut reader = BufReader::new(stdout);
        loop {
            match read_lsp_frame(&mut reader) {
                Ok(Some(msg)) => {
                    if on_event
                        .send(LspEvent {
                            key: ev_key.clone(),
                            kind: "message".into(),
                            payload: msg,
                        })
                        .is_err()
                    {
                        break;
                    }
                }
                Ok(None) => {
                    let _ = on_event.send(LspEvent {
                        key: ev_key.clone(),
                        kind: "exit".into(),
                        payload: "LSP stream closed".into(),
                    });
                    break;
                }
                Err(e) => {
                    let _ = on_event.send(LspEvent {
                        key: ev_key.clone(),
                        kind: "error".into(),
                        payload: e.to_string(),
                    });
                    break;
                }
            }
        }
    });

    map.insert(
        key.clone(),
        LspSession {
            child,
            stdin,
            restarts: prev_restarts + 1,
        },
    );
    Ok(key)
}

#[tauri::command]
pub fn lsp_send(
    state: State<'_, LspManager>,
    language: String,
    workspace_root: String,
    json: String,
) -> Result<(), String> {
    let key = session_key(&language, &workspace_root);
    let mut map = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = map
        .get_mut(&key)
        .ok_or_else(|| format!("No active LSP session for {}", key))?;
    let frame = encode_lsp_frame(&json);
    session.stdin.write_all(&frame).map_err(|e| e.to_string())?;
    session.stdin.flush().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn lsp_stop(
    state: State<'_, LspManager>,
    language: String,
    workspace_root: String,
) -> Result<(), String> {
    let key = session_key(&language, &workspace_root);
    let mut map = state.sessions.lock().map_err(|e| e.to_string())?;
    if let Some(mut s) = map.remove(&key) {
        let _ = s.child.kill();
        let _ = s.child.wait();
    }
    Ok(())
}

#[tauri::command]
pub fn lsp_stop_all(state: State<'_, LspManager>) {
    state.stop_all();
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn lsp_frame_roundtrips_json_and_utf8() {
        let msg = r#"{"jsonrpc":"2.0","id":1,"result":{"label":"سلام"}}"#;
        let framed = encode_lsp_frame(msg);
        let mut cursor = Cursor::new(framed);
        let decoded = read_lsp_frame(&mut cursor).unwrap().unwrap();
        assert_eq!(decoded, msg);
    }

    #[test]
    fn lsp_frame_handles_eof_cleanly() {
        let mut cursor = Cursor::new(Vec::<u8>::new());
        assert!(read_lsp_frame(&mut cursor).unwrap().is_none());
    }
}
