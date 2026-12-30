use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri::State;

pub const MAX_LSP_RESTARTS: u32 = 3;
pub const MAX_LSP_FRAME_BYTES: usize = 32 * 1024 * 1024; // 32 MiB safety cap
const HEALTHY_UPTIME_RESET: Duration = Duration::from_secs(10);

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
    started_at: Instant,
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
    let mut saw_header = false;
    let mut line = String::new();
    loop {
        line.clear();
        let n = reader.read_line(&mut line)?;
        if n == 0 {
            if saw_header {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::UnexpectedEof,
                    "LSP stream ended mid-header",
                ));
            }
            return Ok(None);
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            break;
        }
        saw_header = true;
        if let Some((k, v)) = trimmed.split_once(':') {
            if k.trim().eq_ignore_ascii_case("Content-Length") {
                content_length = v.trim().parse::<usize>().ok();
            }
        }
    }
    let Some(len) = content_length else {
        if saw_header {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                "Missing Content-Length header in LSP message",
            ));
        }
        return Ok(None);
    };
    if len > MAX_LSP_FRAME_BYTES {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            format!("LSP frame exceeds cap ({} bytes)", len),
        ));
    }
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
        let was_healthy = old.started_at.elapsed() >= HEALTHY_UPTIME_RESET;
        let _ = old.child.kill();
        let _ = old.child.wait();
        if was_healthy { 0 } else { old.restarts }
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
        .stderr(Stdio::piped());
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
    let stderr = child.stderr.take();

    let stderr_tail: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
    if let Some(err_stream) = stderr {
        let tail_ref = stderr_tail.clone();
        std::thread::spawn(move || {
            let reader = BufReader::new(err_stream);
            for line in reader.lines().map_while(Result::ok) {
                let t = line.trim();
                if t.is_empty() {
                    continue;
                }
                if let Ok(mut buf) = tail_ref.lock() {
                    if buf.len() >= 12 {
                        buf.remove(0);
                    }
                    buf.push(t.to_string());
                }
            }
        });
    }

    let ev_key = key.clone();
    let tail_for_exit = stderr_tail.clone();
    std::thread::spawn(move || {
        let mut reader = BufReader::new(stdout);
        let format_stderr = || {
            tail_for_exit
                .lock()
                .ok()
                .and_then(|v| v.last().cloned())
                .map(|last| format!(" ({})", last))
                .unwrap_or_default()
        };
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
                        payload: format!("LSP stream closed{}", format_stderr()),
                    });
                    break;
                }
                Err(e) => {
                    let _ = on_event.send(LspEvent {
                        key: ev_key.clone(),
                        kind: "error".into(),
                        payload: format!("{}{}", e, format_stderr()),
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
            started_at: Instant::now(),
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

    #[test]
    fn lsp_frame_rejects_missing_content_length_and_oversized_frames() {
        let mut missing = Cursor::new(b"X-Other: foo\r\n\r\n".to_vec());
        assert!(read_lsp_frame(&mut missing).is_err());

        let huge = format!("Content-Length: {}\r\n\r\n", MAX_LSP_FRAME_BYTES + 1);
        let mut cursor = Cursor::new(huge.into_bytes());
        assert!(read_lsp_frame(&mut cursor).is_err());
    }
}
