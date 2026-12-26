use crate::diagnostics::{parse_diagnostics, CompilerDiagnostic};
use crate::toolchains::autograph::build_plan_for_file_with_std;
use crate::toolchains::detect::resolve_compiler;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri::State;

#[derive(Default)]
pub struct RunnerState {
    cancel_flag: Arc<AtomicBool>,
    is_running: Arc<AtomicBool>,
    active_job: Arc<Mutex<Option<usize>>>,
    live_stdin: Arc<Mutex<Option<fs::File>>>,
    live_pty_writer: Arc<Mutex<Option<Box<dyn Write + Send>>>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunStreamEvent {
    pub stream: String, // "stdout" | "stderr" | "system" | "metrics"
    pub text: String,
    pub metrics: Option<ExecutionMetrics>,
    pub diagnostics: Option<Vec<CompilerDiagnostic>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutionMetrics {
    pub language: String,
    pub compiler: String,
    pub version: String,
    pub flags: String,
    pub compile_ms: u64,
    pub run_ms: u64,
    pub run_delta_pct: Option<f64>,
    pub peak_memory_bytes: u64,
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
    pub diagnostics: Vec<CompilerDiagnostic>,
    pub timed_out: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TestCase {
    pub id: String,
    pub name: String,
    pub stdin: String,
    pub expected_stdout: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TestCaseResult {
    pub id: String,
    pub name: String,
    pub passed: bool,
    pub actual_stdout: String,
    pub expected_stdout: String,
    pub stderr: String,
    pub run_ms: u64,
    pub peak_memory_bytes: u64,
    pub exit_code: i32,
    pub timed_out: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunBothResult {
    pub left: ExecutionMetrics,
    pub right: ExecutionMetrics,
    pub outputs_match: bool,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct HistoryCache {
    entries: HashMap<String, u64>,
}

fn history_path(workspace_root: &str) -> PathBuf {
    let dir = Path::new(workspace_root).join(".polyforge");
    let _ = fs::create_dir_all(&dir);
    dir.join("history.json")
}

fn load_prev_run_ms(workspace_root: &str, key: &str) -> Option<u64> {
    let raw = fs::read_to_string(history_path(workspace_root)).ok()?;
    let cache: HistoryCache = serde_json::from_str(&raw).ok()?;
    cache.entries.get(key).copied()
}

fn save_run_ms(workspace_root: &str, key: &str, run_ms: u64) {
    let p = history_path(workspace_root);
    let mut cache: HistoryCache = fs::read_to_string(&p)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    cache.entries.insert(key.to_string(), run_ms);
    if let Ok(json) = serde_json::to_string_pretty(&cache) {
        let _ = fs::write(p, json);
    }
}

fn build_output_dir(workspace_root: &str, language: &str) -> PathBuf {
    let dir = Path::new(workspace_root)
        .join(".polyforge")
        .join("build")
        .join(language);
    let _ = fs::create_dir_all(&dir);
    dir
}

/// Incremental UTF-8 decoder that buffers incomplete trailing byte sequences
/// across chunk boundaries so multi-byte characters are never split.
struct Utf8ChunkDecoder {
    pending: Vec<u8>,
}

impl Utf8ChunkDecoder {
    fn new() -> Self {
        Self { pending: Vec::new() }
    }

    fn push(&mut self, bytes: &[u8]) -> String {
        self.pending.extend_from_slice(bytes);
        let mut out = String::new();
        loop {
            match std::str::from_utf8(&self.pending) {
                Ok(valid) => {
                    out.push_str(valid);
                    self.pending.clear();
                    break;
                }
                Err(e) => {
                    let valid_up_to = e.valid_up_to();
                    if valid_up_to > 0 {
                        // Safety: guaranteed valid UTF-8 up to valid_up_to
                        out.push_str(
                            std::str::from_utf8(&self.pending[..valid_up_to]).unwrap_or_default(),
                        );
                    }
                    match e.error_len() {
                        Some(len) => {
                            // Invalid byte sequence — emit replacement char and skip it
                            out.push('\u{FFFD}');
                            self.pending.drain(..valid_up_to + len);
                        }
                        None => {
                            // Incomplete multi-byte char at end — keep for next chunk
                            self.pending.drain(..valid_up_to);
                            break;
                        }
                    }
                }
            }
        }
        out
    }

    fn flush(&mut self) -> String {
        if self.pending.is_empty() {
            return String::new();
        }
        let s = String::from_utf8_lossy(&self.pending).into_owned();
        self.pending.clear();
        s
    }
}

fn spawn_output_flusher(
    shared: Arc<Mutex<String>>,
    done: Arc<AtomicBool>,
    stream: &'static str,
    ch: Channel<RunStreamEvent>,
) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        while !done.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(16));
            let chunk = {
                if let Ok(mut g) = shared.lock() {
                    if g.is_empty() {
                        None
                    } else {
                        Some(std::mem::take(&mut *g))
                    }
                } else {
                    None
                }
            };
            if let Some(text) = chunk {
                let _ = ch.send(RunStreamEvent {
                    stream: stream.into(),
                    text,
                    metrics: None,
                    diagnostics: None,
                });
            }
        }
        // Final drain
        if let Ok(mut g) = shared.lock() {
            if !g.is_empty() {
                let _ = ch.send(RunStreamEvent {
                    stream: stream.into(),
                    text: std::mem::take(&mut *g),
                    metrics: None,
                    diagnostics: None,
                });
            }
        }
    })
}

#[cfg(target_os = "windows")]
fn run_with_job_object(
    exe: &str,
    args: &[String],
    cwd: &str,
    stdin_data: &str,
    timeout_ms: u64,
    cancel_flag: Option<&Arc<AtomicBool>>,
) -> Result<(String, String, i32, u64, u64, bool), String> {
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::io::FromRawHandle;
    use windows_sys::Win32::Foundation::{
        CloseHandle, HANDLE, INVALID_HANDLE_VALUE, WAIT_OBJECT_0, WAIT_TIMEOUT,
    };
    use windows_sys::Win32::Security::SECURITY_ATTRIBUTES;
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectBasicAccountingInformation,
        JobObjectExtendedLimitInformation, QueryInformationJobObject, SetInformationJobObject,
        TerminateJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };
    use windows_sys::Win32::System::Pipes::CreatePipe;
    use windows_sys::Win32::System::Threading::{
        CreateProcessW, GetExitCodeProcess, ResumeThread, WaitForSingleObject,
        CREATE_NO_WINDOW, CREATE_SUSPENDED, PROCESS_INFORMATION, STARTF_USESTDHANDLES,
        STARTUPINFOW,
    };

    fn quote_arg(a: &str) -> String {
        if a.contains(' ') || a.contains('\t') || a.contains('"') || a.is_empty() {
            format!("\"{}\"", a.replace('"', "\\\""))
        } else {
            a.to_string()
        }
    }

    let mut cmdline = quote_arg(exe);
    for a in args {
        cmdline.push(' ');
        cmdline.push_str(&quote_arg(a));
    }
    let mut cmdline_w: Vec<u16> = cmdline.encode_utf16().chain(std::iter::once(0)).collect();
    let cwd_w: Vec<u16> = std::ffi::OsStr::new(cwd)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let sa = SECURITY_ATTRIBUTES {
            nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: std::ptr::null_mut(),
            bInheritHandle: 1,
        };

        let mut stdin_read: HANDLE = std::ptr::null_mut();
        let mut stdin_write: HANDLE = std::ptr::null_mut();
        let mut stdout_read: HANDLE = std::ptr::null_mut();
        let mut stdout_write: HANDLE = std::ptr::null_mut();
        let mut stderr_read: HANDLE = std::ptr::null_mut();
        let mut stderr_write: HANDLE = std::ptr::null_mut();

        if CreatePipe(&mut stdin_read, &mut stdin_write, &sa, 0) == 0
            || CreatePipe(&mut stdout_read, &mut stdout_write, &sa, 0) == 0
            || CreatePipe(&mut stderr_read, &mut stderr_write, &sa, 0) == 0
        {
            return Err("Failed to create Win32 pipes".to_string());
        }

        // Ensure parent-side handles are not inherited
        use windows_sys::Win32::Foundation::{SetHandleInformation, HANDLE_FLAG_INHERIT};
        SetHandleInformation(stdin_write, HANDLE_FLAG_INHERIT, 0);
        SetHandleInformation(stdout_read, HANDLE_FLAG_INHERIT, 0);
        SetHandleInformation(stderr_read, HANDLE_FLAG_INHERIT, 0);

        // Create Win32 Job Object with KILL_ON_JOB_CLOSE
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if !job.is_null() && job != INVALID_HANDLE_VALUE {
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const _,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
        }

        let mut si: STARTUPINFOW = std::mem::zeroed();
        si.cb = std::mem::size_of::<STARTUPINFOW>() as u32;
        si.dwFlags = STARTF_USESTDHANDLES;
        si.hStdInput = stdin_read;
        si.hStdOutput = stdout_write;
        si.hStdError = stderr_write;

        let mut pi: PROCESS_INFORMATION = std::mem::zeroed();

        // Spawn suspended inside no-window mode
        let ok = CreateProcessW(
            std::ptr::null(),
            cmdline_w.as_mut_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            1,
            CREATE_SUSPENDED | CREATE_NO_WINDOW,
            std::ptr::null(),
            cwd_w.as_ptr(),
            &si,
            &mut pi,
        );

        // Close child ends in parent
        CloseHandle(stdin_read);
        CloseHandle(stdout_write);
        CloseHandle(stderr_write);

        if ok == 0 {
            CloseHandle(stdin_write);
            CloseHandle(stdout_read);
            CloseHandle(stderr_read);
            if !job.is_null() {
                CloseHandle(job);
            }
            return Err(format!("Failed to launch process: {}", exe));
        }

        // Attach suspended process to Job Object before resuming
        if !job.is_null() && job != INVALID_HANDLE_VALUE {
            AssignProcessToJobObject(job, pi.hProcess);
        }

        let stdin_handle = stdin_write as usize;
        let stdin_bytes = stdin_data.as_bytes().to_vec();

        let start = Instant::now();
        ResumeThread(pi.hThread);

        // Write stdin on a dedicated thread AFTER resuming the child so large
        // inputs (1 MB+) cannot deadlock on a full Win32 pipe buffer.
        let in_thread = std::thread::spawn(move || {
            let mut f = fs::File::from_raw_handle(stdin_handle as _);
            if !stdin_bytes.is_empty() {
                let _ = f.write_all(&stdin_bytes);
                let _ = f.flush();
            }
            drop(f);
        });

        // Read stdout & stderr on helper threads to avoid pipe deadlocks
        let out_handle = stdout_read as usize;
        let out_thread = std::thread::spawn(move || {
            let mut f = fs::File::from_raw_handle(out_handle as _);
            let mut buf = Vec::new();
            let _ = f.read_to_end(&mut buf);
            String::from_utf8_lossy(&buf).replace("\r\n", "\n")
        });
        let err_handle = stderr_read as usize;
        let err_thread = std::thread::spawn(move || {
            let mut f = fs::File::from_raw_handle(err_handle as _);
            let mut buf = Vec::new();
            let _ = f.read_to_end(&mut buf);
            String::from_utf8_lossy(&buf).replace("\r\n", "\n")
        });

        let mut timed_out = false;
        let deadline = start + Duration::from_millis(timeout_ms);
        loop {
            let wait_res = WaitForSingleObject(pi.hProcess, 25);
            if wait_res == WAIT_OBJECT_0 {
                break;
            }
            if wait_res == WAIT_TIMEOUT {
                let cancelled = cancel_flag.map(|f| f.load(Ordering::Relaxed)).unwrap_or(false);
                if cancelled || Instant::now() >= deadline {
                    timed_out = !cancelled;
                    if !job.is_null() && job != INVALID_HANDLE_VALUE {
                        TerminateJobObject(job, 1);
                    }
                    WaitForSingleObject(pi.hProcess, 500);
                    break;
                }
            } else {
                break;
            }
        }

        let run_ms = start.elapsed().as_millis() as u64;
        let mut exit_code: u32 = 0;
        GetExitCodeProcess(pi.hProcess, &mut exit_code);

        // Query PeakProcessMemoryUsed from Job Object
        let mut peak_mem: u64 = 0;
        if !job.is_null() && job != INVALID_HANDLE_VALUE {
            let mut ext_info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            let mut ret_len: u32 = 0;
            if QueryInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &mut ext_info as *mut _ as *mut _,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                &mut ret_len,
            ) != 0
            {
                peak_mem = ext_info.PeakProcessMemoryUsed as u64;
            }
            // Also touch basic accounting constant cleanly if needed
            let _ = JobObjectBasicAccountingInformation;
            CloseHandle(job);
        }

        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);

        let stdout = out_thread.join().unwrap_or_default();
        let stderr = err_thread.join().unwrap_or_default();
        let _ = in_thread.join();

        Ok((stdout, stderr, exit_code as i32, run_ms, peak_mem, timed_out))
    }
}

fn compile_for_build(
    file_path: &str,
    language: &str,
    workspace_root: &str,
    cancel_flag: Option<&Arc<AtomicBool>>,
    custom_path: Option<&str>,
    standard: Option<&str>,
) -> Result<(String, Vec<String>, u64, String, String, String, String), String> {
    let tc = resolve_compiler(language, Some(workspace_root), custom_path);
    if !tc.available {
        return Err(format!(
            "{} toolchain is not installed. Open Settings → Languages & Toolchains to install it in 1 click.",
            tc.label
        ));
    }
    let exe_path = tc.path.clone().unwrap_or_default();
    let version = tc.version.clone().unwrap_or_else(|| "unknown".into());
    let plan = build_plan_for_file_with_std(file_path, language, standard);
    let flags_str = plan.extra_flags.join(" ");

    match language {
        "c" | "cpp" => compile_if_needed(file_path, language, workspace_root, cancel_flag, custom_path, standard),
        "python" => {
            let args = vec!["-m".into(), "py_compile".into(), file_path.into()];
            let (stdout, stderr, exit_code, ms, _mem, timed_out) =
                run_with_job_object(&exe_path, &args, workspace_root, "", 30_000, cancel_flag)?;
            let combined = format!("{}{}", stderr, stdout);
            if timed_out {
                return Err(format!("__COMPILE_FAIL__Build timed out after 30s.\n{}__MS__{}", combined, ms));
            }
            if exit_code != 0 {
                return Err(format!("__COMPILE_FAIL__{}__MS__{}", combined, ms));
            }
            Ok((exe_path, args, ms, tc.compiler, version, "-m py_compile".into(), stderr))
        }
        "java" => {
            let out_dir = build_output_dir(workspace_root, "java");
            let javac_path = Path::new(&exe_path)
                .parent()
                .map(|p| p.join(if cfg!(windows) { "javac.exe" } else { "javac" }))
                .filter(|p| p.exists())
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|| "javac".to_string());
            let args = vec![
                "-d".into(),
                out_dir.to_string_lossy().to_string(),
                file_path.into(),
            ];
            let (stdout, stderr, exit_code, ms, _mem, timed_out) =
                run_with_job_object(&javac_path, &args, workspace_root, "", 30_000, cancel_flag)?;
            let combined = format!("{}{}", stderr, stdout);
            if timed_out {
                return Err(format!("__COMPILE_FAIL__Build timed out after 30s.\n{}__MS__{}", combined, ms));
            }
            if exit_code != 0 {
                return Err(format!("__COMPILE_FAIL__{}__MS__{}", combined, ms));
            }
            Ok((javac_path, args, ms, "javac".into(), version, "-d".into(), stderr))
        }
        "csharp" => {
            // Check for a .csproj in the file's directory first; otherwise use .NET 10 file-based build
            let file_dir = Path::new(file_path).parent();
            let csproj = file_dir
                .and_then(|d| fs::read_dir(d).ok())
                .and_then(|entries| {
                    entries
                        .filter_map(|e| e.ok())
                        .map(|e| e.path())
                        .find(|p| p.extension().and_then(|x| x.to_str()) == Some("csproj"))
                });
            let target = csproj
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|| file_path.to_string());
            let args = vec!["build".into(), "--nologo".into(), target];
            let (stdout, stderr, exit_code, ms, _mem, timed_out) =
                run_with_job_object(&exe_path, &args, workspace_root, "", 60_000, cancel_flag)?;
            let combined = format!("{}{}", stderr, stdout);
            if timed_out {
                return Err(format!("__COMPILE_FAIL__Build timed out after 60s.\n{}__MS__{}", combined, ms));
            }
            if exit_code != 0 {
                return Err(format!("__COMPILE_FAIL__{}__MS__{}", combined, ms));
            }
            Ok((exe_path, args, ms, tc.compiler, version, flags_str, stderr))
        }
        _ => compile_if_needed(file_path, language, workspace_root, cancel_flag, custom_path, standard),
    }
}

fn compile_if_needed(
    file_path: &str,
    language: &str,
    workspace_root: &str,
    cancel_flag: Option<&Arc<AtomicBool>>,
    custom_path: Option<&str>,
    standard: Option<&str>,
) -> Result<(String, Vec<String>, u64, String, String, String, String), String> {
    let tc = resolve_compiler(language, Some(workspace_root), custom_path);
    if !tc.available {
        return Err(format!("{} toolchain is not installed. Open Settings → Languages & Toolchains to install it in 1 click.", tc.label));
    }
    let exe_path = tc.path.clone().unwrap_or_default();
    let version = tc.version.clone().unwrap_or_else(|| "unknown".into());
    let plan = build_plan_for_file_with_std(file_path, language, standard);
    let flags_str = plan.extra_flags.join(" ");

    match language {
        "c" | "cpp" => {
            let out_dir = build_output_dir(workspace_root, language);
            let stem = Path::new(file_path)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("main");
            let bin_path = out_dir.join(format!("{}.exe", stem));
            let bin_str = bin_path.to_string_lossy().to_string();

            let mut args: Vec<String> = Vec::new();
            for f in &plan.extra_flags {
                if !f.starts_with("-l") {
                    args.push(f.clone());
                }
            }
            for inc in &plan.include_dirs {
                args.push("-I".into());
                args.push(inc.clone());
            }
            for src in &plan.sources {
                args.push(src.clone());
            }
            args.push("-o".into());
            args.push(bin_str.clone());
            for f in &plan.extra_flags {
                if f.starts_with("-l") {
                    args.push(f.clone());
                }
            }

            let (stdout, stderr, exit_code, compile_ms, _mem, timed_out) =
                run_with_job_object(&exe_path, &args, workspace_root, "", 45_000, cancel_flag)?;
            let combined = format!("{}{}", stderr, stdout);
            if timed_out {
                return Err(format!(
                    "__COMPILE_FAIL__Compilation timed out after 45s.\n{}__MS__{}",
                    combined, compile_ms
                ));
            }
            if cancel_flag.map(|f| f.load(Ordering::Relaxed)).unwrap_or(false) {
                return Err(format!(
                    "__COMPILE_FAIL__Compilation cancelled by user.\n{}__MS__{}",
                    combined, compile_ms
                ));
            }
            if exit_code != 0 {
                return Err(format!("__COMPILE_FAIL__{}__MS__{}", combined, compile_ms));
            }
            Ok((bin_str, vec![], compile_ms, tc.compiler, version, flags_str, stderr))
        }
        "csharp" => {
            // .NET 10 file-based app support (`dotnet run <file.cs>`)
            Ok((exe_path, vec!["run".into(), "--nologo".into(), file_path.into()], 0, tc.compiler, version, flags_str, String::new()))
        }
        "java" => {
            // Prefer JDK 22+ multi-file source launcher (`java Main.java`), fallback javac
            Ok((exe_path, vec![file_path.into()], 0, tc.compiler, version, "source-launch".into(), String::new()))
        }
        _ => Ok((exe_path, vec!["-u".into(), file_path.into()], 0, tc.compiler, version, "-u".into(), String::new())),
    }
}

pub fn execute_single_sync(
    file_path: &str,
    language: &str,
    workspace_root: &str,
    stdin_data: &str,
    timeout_ms: u64,
    cancel_flag: Option<&Arc<AtomicBool>>,
    custom_path: Option<&str>,
    standard: Option<&str>,
) -> ExecutionMetrics {
    let cwd = if Path::new(workspace_root).exists() {
        workspace_root.to_string()
    } else {
        Path::new(file_path)
            .parent()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|| ".".to_string())
    };

    match compile_if_needed(file_path, language, &cwd, cancel_flag, custom_path, standard) {
        Ok((run_exe, run_args, compile_ms, compiler, version, flags, compile_warnings)) => {
            match run_with_job_object(&run_exe, &run_args, &cwd, stdin_data, timeout_ms, cancel_flag) {
                Ok((stdout, stderr, exit_code, run_ms, peak_mem, timed_out)) => {
                    let combined_err = format!("{}{}", compile_warnings, stderr);
                    let diags = parse_diagnostics(language, &combined_err);
                    let prev = load_prev_run_ms(&cwd, file_path);
                    let delta = prev.and_then(|p| {
                        if p == 0 { None } else { Some(((run_ms as f64 - p as f64) / p as f64) * 100.0) }
                    });
                    if exit_code == 0 && !timed_out {
                        save_run_ms(&cwd, file_path, run_ms);
                    }
                    ExecutionMetrics {
                        language: language.into(),
                        compiler,
                        version,
                        flags,
                        compile_ms,
                        run_ms,
                        run_delta_pct: delta,
                        peak_memory_bytes: peak_mem,
                        exit_code,
                        stdout,
                        stderr: combined_err,
                        diagnostics: diags,
                        timed_out,
                    }
                }
                Err(e) => ExecutionMetrics {
                    language: language.into(),
                    compiler,
                    version,
                    flags,
                    compile_ms,
                    run_ms: 0,
                    run_delta_pct: None,
                    peak_memory_bytes: 0,
                    exit_code: -1,
                    stdout: String::new(),
                    stderr: e,
                    diagnostics: vec![],
                    timed_out: false,
                },
            }
        }
        Err(err) => {
            if let Some(rest) = err.strip_prefix("__COMPILE_FAIL__") {
                let (msg, ms_str) = rest.split_once("__MS__").unwrap_or((rest, "0"));
                let compile_ms = ms_str.parse::<u64>().unwrap_or(0);
                let diags = parse_diagnostics(language, msg);
                ExecutionMetrics {
                    language: language.into(),
                    compiler: language.into(),
                    version: String::new(),
                    flags: String::new(),
                    compile_ms,
                    run_ms: 0,
                    run_delta_pct: None,
                    peak_memory_bytes: 0,
                    exit_code: 1,
                    stdout: String::new(),
                    stderr: msg.to_string(),
                    diagnostics: diags,
                    timed_out: false,
                }
            } else {
                ExecutionMetrics {
                    language: language.into(),
                    compiler: language.into(),
                    version: String::new(),
                    flags: String::new(),
                    compile_ms: 0,
                    run_ms: 0,
                    run_delta_pct: None,
                    peak_memory_bytes: 0,
                    exit_code: -1,
                    stdout: String::new(),
                    stderr: err,
                    diagnostics: vec![],
                    timed_out: false,
                }
            }
        }
    }
}

#[cfg(target_os = "windows")]
fn run_interactive_with_job_object(
    exe: &str,
    args: &[String],
    cwd: &str,
    timeout_ms: Option<u64>,
    cancel_flag: &Arc<AtomicBool>,
    live_stdin: &Arc<Mutex<Option<fs::File>>>,
    on_event: &Channel<RunStreamEvent>,
) -> Result<(String, String, i32, u64, u64, bool), String> {
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::io::FromRawHandle;
    use windows_sys::Win32::Foundation::{
        CloseHandle, SetHandleInformation, HANDLE, HANDLE_FLAG_INHERIT, INVALID_HANDLE_VALUE,
        WAIT_OBJECT_0, WAIT_TIMEOUT,
    };
    use windows_sys::Win32::Security::SECURITY_ATTRIBUTES;
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        QueryInformationJobObject, SetInformationJobObject, TerminateJobObject,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };
    use windows_sys::Win32::System::Pipes::CreatePipe;
    use windows_sys::Win32::System::Threading::{
        CreateProcessW, GetExitCodeProcess, ResumeThread, WaitForSingleObject, CREATE_NO_WINDOW,
        CREATE_SUSPENDED, PROCESS_INFORMATION, STARTF_USESTDHANDLES, STARTUPINFOW,
    };

    fn quote_arg(a: &str) -> String {
        if a.contains(' ') || a.contains('\t') || a.contains('"') || a.is_empty() {
            format!("\"{}\"", a.replace('"', "\\\""))
        } else {
            a.to_string()
        }
    }

    let mut cmdline = quote_arg(exe);
    for a in args {
        cmdline.push(' ');
        cmdline.push_str(&quote_arg(a));
    }
    let mut cmdline_w: Vec<u16> = cmdline.encode_utf16().chain(std::iter::once(0)).collect();
    let cwd_w: Vec<u16> = std::ffi::OsStr::new(cwd)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let sa = SECURITY_ATTRIBUTES {
            nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: std::ptr::null_mut(),
            bInheritHandle: 1,
        };

        let mut stdin_read: HANDLE = std::ptr::null_mut();
        let mut stdin_write: HANDLE = std::ptr::null_mut();
        let mut stdout_read: HANDLE = std::ptr::null_mut();
        let mut stdout_write: HANDLE = std::ptr::null_mut();
        let mut stderr_read: HANDLE = std::ptr::null_mut();
        let mut stderr_write: HANDLE = std::ptr::null_mut();

        if CreatePipe(&mut stdin_read, &mut stdin_write, &sa, 0) == 0
            || CreatePipe(&mut stdout_read, &mut stdout_write, &sa, 0) == 0
            || CreatePipe(&mut stderr_read, &mut stderr_write, &sa, 0) == 0
        {
            return Err("Failed to create Win32 pipes".to_string());
        }

        SetHandleInformation(stdin_write, HANDLE_FLAG_INHERIT, 0);
        SetHandleInformation(stdout_read, HANDLE_FLAG_INHERIT, 0);
        SetHandleInformation(stderr_read, HANDLE_FLAG_INHERIT, 0);

        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if !job.is_null() && job != INVALID_HANDLE_VALUE {
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const _,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
        }

        let mut si: STARTUPINFOW = std::mem::zeroed();
        si.cb = std::mem::size_of::<STARTUPINFOW>() as u32;
        si.dwFlags = STARTF_USESTDHANDLES;
        si.hStdInput = stdin_read;
        si.hStdOutput = stdout_write;
        si.hStdError = stderr_write;

        let mut pi: PROCESS_INFORMATION = std::mem::zeroed();
        let ok = CreateProcessW(
            std::ptr::null(),
            cmdline_w.as_mut_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            1,
            CREATE_SUSPENDED | CREATE_NO_WINDOW,
            std::ptr::null(),
            cwd_w.as_ptr(),
            &si,
            &mut pi,
        );

        CloseHandle(stdin_read);
        CloseHandle(stdout_write);
        CloseHandle(stderr_write);

        if ok == 0 {
            CloseHandle(stdin_write);
            CloseHandle(stdout_read);
            CloseHandle(stderr_read);
            if !job.is_null() {
                CloseHandle(job);
            }
            return Err(format!("Failed to launch process: {}", exe));
        }

        if !job.is_null() && job != INVALID_HANDLE_VALUE {
            AssignProcessToJobObject(job, pi.hProcess);
        }

        // Publish live stdin writer so Output tab can stream user input immediately
        if let Ok(mut guard) = live_stdin.lock() {
            *guard = Some(fs::File::from_raw_handle(stdin_write as _));
        }

        let start = Instant::now();
        ResumeThread(pi.hThread);

        // Stream stdout live with timer-based flushing, incremental UTF-8 decoding,
        // and runaway-output throttle (max ~512KB captured in memory)
        let out_handle = stdout_read as usize;
        let out_ch = on_event.clone();
        let out_thread = std::thread::spawn(move || {
            let mut f = fs::File::from_raw_handle(out_handle as _);
            let mut buf = [0u8; 4096];
            let mut decoder = Utf8ChunkDecoder::new();
            let mut total = String::new();
            let shared_pending = Arc::new(Mutex::new(String::new()));
            let done = Arc::new(AtomicBool::new(false));
            let flusher = spawn_output_flusher(shared_pending.clone(), done.clone(), "stdout", out_ch.clone());
            let mut truncated = false;
            loop {
                match f.read(&mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        let chunk = decoder.push(&buf[..n]).replace("\r\n", "\n");
                        if chunk.is_empty() {
                            continue;
                        }
                        if total.len() < 512 * 1024 {
                            total.push_str(&chunk);
                            if let Ok(mut g) = shared_pending.lock() {
                                g.push_str(&chunk);
                                if g.len() >= 1024 {
                                    let _ = out_ch.send(RunStreamEvent {
                                        stream: "stdout".into(),
                                        text: std::mem::take(&mut *g),
                                        metrics: None,
                                        diagnostics: None,
                                    });
                                }
                            }
                        } else if !truncated {
                            truncated = true;
                            let _ = out_ch.send(RunStreamEvent {
                                stream: "system".into(),
                                text: "\n[Output throttled after 512 KB]\n".into(),
                                metrics: None,
                                diagnostics: None,
                            });
                        }
                    }
                }
            }
            let tail = decoder.flush().replace("\r\n", "\n");
            if !tail.is_empty() && total.len() < 512 * 1024 {
                total.push_str(&tail);
                if let Ok(mut g) = shared_pending.lock() {
                    g.push_str(&tail);
                }
            }
            done.store(true, Ordering::Relaxed);
            let _ = flusher.join();
            total
        });

        let err_handle = stderr_read as usize;
        let err_ch = on_event.clone();
        let err_thread = std::thread::spawn(move || {
            let mut f = fs::File::from_raw_handle(err_handle as _);
            let mut buf = [0u8; 4096];
            let mut decoder = Utf8ChunkDecoder::new();
            let mut total = String::new();
            let shared_pending = Arc::new(Mutex::new(String::new()));
            let done = Arc::new(AtomicBool::new(false));
            let flusher = spawn_output_flusher(shared_pending.clone(), done.clone(), "stderr", err_ch);
            loop {
                match f.read(&mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        let chunk = decoder.push(&buf[..n]).replace("\r\n", "\n");
                        if chunk.is_empty() {
                            continue;
                        }
                        if total.len() < 256 * 1024 {
                            total.push_str(&chunk);
                            if let Ok(mut g) = shared_pending.lock() {
                                g.push_str(&chunk);
                            }
                        }
                    }
                }
            }
            let tail = decoder.flush().replace("\r\n", "\n");
            if !tail.is_empty() && total.len() < 256 * 1024 {
                total.push_str(&tail);
                if let Ok(mut g) = shared_pending.lock() {
                    g.push_str(&tail);
                }
            }
            done.store(true, Ordering::Relaxed);
            let _ = flusher.join();
            total
        });

        let mut timed_out = false;
        let deadline = timeout_ms.map(|ms| start + Duration::from_millis(ms));
        loop {
            let wait_res = WaitForSingleObject(pi.hProcess, 25);
            if wait_res == WAIT_OBJECT_0 {
                break;
            }
            if wait_res == WAIT_TIMEOUT {
                let cancelled = cancel_flag.load(Ordering::Relaxed);
                let hit_deadline = deadline.map(|d| Instant::now() >= d).unwrap_or(false);
                if cancelled || hit_deadline {
                    timed_out = !cancelled;
                    if !job.is_null() && job != INVALID_HANDLE_VALUE {
                        TerminateJobObject(job, 1);
                    }
                    WaitForSingleObject(pi.hProcess, 500);
                    break;
                }
            } else {
                break;
            }
        }

        // Drop live stdin handle on exit
        if let Ok(mut guard) = live_stdin.lock() {
            *guard = None;
        }

        let run_ms = start.elapsed().as_millis() as u64;
        let mut exit_code: u32 = 0;
        GetExitCodeProcess(pi.hProcess, &mut exit_code);

        let mut peak_mem: u64 = 0;
        if !job.is_null() && job != INVALID_HANDLE_VALUE {
            let mut ext_info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            let mut ret_len: u32 = 0;
            if QueryInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &mut ext_info as *mut _ as *mut _,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                &mut ret_len,
            ) != 0
            {
                peak_mem = ext_info.PeakProcessMemoryUsed as u64;
            }
            CloseHandle(job);
        }

        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);

        let stdout = out_thread.join().unwrap_or_default();
        let stderr = err_thread.join().unwrap_or_default();

        Ok((stdout, stderr, exit_code as i32, run_ms, peak_mem, timed_out))
    }
}

fn describe_exit_code(code: i32) -> Option<&'static str> {
    match code as u32 {
        0xC0000005 => Some("CRASH: Segmentation fault / Access violation (0xC0000005)"),
        0xC0000094 => Some("CRASH: Integer division by zero (0xC0000094)"),
        0xC00000FD => Some("CRASH: Stack overflow (0xC00000FD)"),
        0xC0000409 => Some("CRASH: Stack buffer overrun (0xC0000409)"),
        _ => None,
    }
}

/// Strip ANSI/VT100 escape sequences emitted by ConPTY so plain-text Output stays readable.
fn strip_ansi_escapes(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\x1b' {
            match chars.peek() {
                Some('[') => {
                    chars.next();
                    // CSI sequence ends with a byte in 0x40..=0x7E
                    while let Some(nc) = chars.next() {
                        if ('@'..='~').contains(&nc) {
                            break;
                        }
                    }
                }
                Some(']') => {
                    chars.next();
                    // OSC sequence ends with BEL (\x07) or ST (ESC \)
                    while let Some(nc) = chars.next() {
                        if nc == '\x07' {
                            break;
                        }
                        if nc == '\x1b' && chars.peek() == Some(&'\\') {
                            chars.next();
                            break;
                        }
                    }
                }
                Some(_) => {
                    chars.next();
                }
                None => {}
            }
        } else if c != '\r' {
            out.push(c);
        }
    }
    out
}

#[cfg(target_os = "windows")]
fn run_interactive_with_conpty(
    exe: &str,
    args: &[String],
    cwd: &str,
    cancel_flag: &Arc<AtomicBool>,
    live_pty_writer: &Arc<Mutex<Option<Box<dyn Write + Send>>>>,
    on_event: &Channel<RunStreamEvent>,
) -> Result<(String, String, i32, u64, u64, bool), String> {
    use portable_pty::{native_pty_system, CommandBuilder, PtySize};

    let pty_system = native_pty_system();
    let pair = pty_system
        .openpty(PtySize {
            rows: 30,
            cols: 120,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| format!("Failed to open ConPTY for interactive run: {}", e))?;

    let mut cmd = CommandBuilder::new(exe);
    for a in args {
        cmd.arg(a);
    }
    cmd.cwd(cwd);

    let mut child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| format!("Failed to launch process in ConPTY: {}", e))?;
    drop(pair.slave);

    let mut reader = pair
        .master
        .try_clone_reader()
        .map_err(|e| format!("Failed to clone ConPTY reader: {}", e))?;
    let writer = pair
        .master
        .take_writer()
        .map_err(|e| format!("Failed to take ConPTY writer: {}", e))?;

    if let Ok(mut g) = live_pty_writer.lock() {
        *g = Some(writer);
    }

    let start = Instant::now();
    let out_ch = on_event.clone();
    let out_thread = std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        let mut decoder = Utf8ChunkDecoder::new();
        let mut total = String::new();
        let shared_pending = Arc::new(Mutex::new(String::new()));
        let done = Arc::new(AtomicBool::new(false));
        let flusher =
            spawn_output_flusher(shared_pending.clone(), done.clone(), "stdout", out_ch.clone());
        let mut truncated = false;
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let decoded = decoder.push(&buf[..n]);
                    let clean = strip_ansi_escapes(&decoded);
                    if clean.is_empty() {
                        continue;
                    }
                    if total.len() < 512 * 1024 {
                        total.push_str(&clean);
                        if let Ok(mut g) = shared_pending.lock() {
                            g.push_str(&clean);
                            if g.len() >= 1024 {
                                let _ = out_ch.send(RunStreamEvent {
                                    stream: "stdout".into(),
                                    text: std::mem::take(&mut *g),
                                    metrics: None,
                                    diagnostics: None,
                                });
                            }
                        }
                    } else if !truncated {
                        truncated = true;
                        let _ = out_ch.send(RunStreamEvent {
                            stream: "system".into(),
                            text: "\n[Output throttled after 512 KB]\n".into(),
                            metrics: None,
                            diagnostics: None,
                        });
                    }
                }
            }
        }
        let tail = strip_ansi_escapes(&decoder.flush());
        if !tail.is_empty() && total.len() < 512 * 1024 {
            total.push_str(&tail);
            if let Ok(mut g) = shared_pending.lock() {
                g.push_str(&tail);
            }
        }
        done.store(true, Ordering::Relaxed);
        let _ = flusher.join();
        total
    });

    let mut exit_code: i32 = 0;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                exit_code = status.exit_code() as i32;
                break;
            }
            Ok(None) => {
                if cancel_flag.load(Ordering::Relaxed) {
                    let _ = child.kill();
                    let _ = child.wait();
                    exit_code = 1;
                    break;
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            Err(_) => break,
        }
    }

    if let Ok(mut g) = live_pty_writer.lock() {
        *g = None;
    }
    drop(pair.master);

    let run_ms = start.elapsed().as_millis() as u64;
    let stdout = out_thread.join().unwrap_or_default();
    Ok((stdout, String::new(), exit_code, run_ms, 0, false))
}

#[tauri::command]
pub fn send_run_stdin(state: State<'_, RunnerState>, data: String) -> Result<(), String> {
    if let Ok(mut pty_guard) = state.live_pty_writer.lock() {
        if let Some(w) = pty_guard.as_mut() {
            let normalized = data.replace("\r\n", "\n").replace('\n', "\r\n");
            w.write_all(normalized.as_bytes()).map_err(|e| e.to_string())?;
            w.flush().map_err(|e| e.to_string())?;
            return Ok(());
        }
    }
    let mut guard = state.live_stdin.lock().map_err(|e| e.to_string())?;
    let Some(f) = guard.as_mut() else {
        return Err("No active process accepting stdin".to_string());
    };
    f.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
    f.flush().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn close_run_stdin(state: State<'_, RunnerState>) -> Result<(), String> {
    if let Ok(mut pty_guard) = state.live_pty_writer.lock() {
        if let Some(w) = pty_guard.as_mut() {
            // Send Ctrl+Z + Enter (Windows EOF in console/ConPTY)
            let _ = w.write_all(b"\x1a\r\n");
            let _ = w.flush();
        }
    }
    let mut guard = state.live_stdin.lock().map_err(|e| e.to_string())?;
    *guard = None;
    Ok(())
}

#[tauri::command]
pub async fn run_code(
    state: State<'_, RunnerState>,
    file_path: String,
    language: String,
    workspace_root: String,
    stdin_data: Option<String>,
    custom_path: Option<String>,
    standard: Option<String>,
    on_event: Channel<RunStreamEvent>,
) -> Result<ExecutionMetrics, String> {
    // Prevent overlapping duplicate runs on rapid double-click / double F5
    if state
        .is_running
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("A program is already running. Stop it before starting a new run.".into());
    }
    state.cancel_flag.store(false, Ordering::Relaxed);
    let cancel = state.cancel_flag.clone();
    let is_running = state.is_running.clone();
    let live_stdin = state.live_stdin.clone();
    let live_pty_writer = state.live_pty_writer.clone();
    let _ = stdin_data;
    let ch = on_event.clone();

    let metrics = tokio::task::spawn_blocking(move || {
        let cwd = if Path::new(&workspace_root).exists() {
            workspace_root.clone()
        } else {
            Path::new(&file_path)
                .parent()
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|| ".".to_string())
        };

        let result = match compile_if_needed(
            &file_path,
            &language,
            &cwd,
            Some(&cancel),
            custom_path.as_deref(),
            standard.as_deref(),
        ) {
            Ok((run_exe, run_args, compile_ms, compiler, version, flags, compile_warnings)) => {
                if !compile_warnings.is_empty() {
                    let _ = ch.send(RunStreamEvent {
                        stream: "stderr".into(),
                        text: compile_warnings.clone(),
                        metrics: None,
                        diagnostics: None,
                    });
                }
                let run_result = if cfg!(target_os = "windows") {
                    run_interactive_with_conpty(
                        &run_exe,
                        &run_args,
                        &cwd,
                        &cancel,
                        &live_pty_writer,
                        &ch,
                    )
                    .or_else(|_| {
                        run_interactive_with_job_object(
                            &run_exe,
                            &run_args,
                            &cwd,
                            None,
                            &cancel,
                            &live_stdin,
                            &ch,
                        )
                    })
                } else {
                    run_interactive_with_job_object(
                        &run_exe,
                        &run_args,
                        &cwd,
                        None,
                        &cancel,
                        &live_stdin,
                        &ch,
                    )
                };
                match run_result {
                    Ok((stdout, stderr, exit_code, run_ms, peak_mem, timed_out)) => {
                        let crash_note = describe_exit_code(exit_code);
                        if let Some(note) = crash_note {
                            let _ = ch.send(RunStreamEvent {
                                stream: "stderr".into(),
                                text: format!("\n{}\n", note),
                                metrics: None,
                                diagnostics: None,
                            });
                        }
                        let combined_err = format!(
                            "{}{}{}",
                            compile_warnings,
                            stderr,
                            crash_note.map(|n| format!("\n{}\n", n)).unwrap_or_default()
                        );
                        let diags = parse_diagnostics(&language, &combined_err);
                        let prev = load_prev_run_ms(&cwd, &file_path);
                        let delta = prev.and_then(|p| {
                            if p == 0 {
                                None
                            } else {
                                Some(((run_ms as f64 - p as f64) / p as f64) * 100.0)
                            }
                        });
                        if exit_code == 0 && !timed_out {
                            save_run_ms(&cwd, &file_path, run_ms);
                        }
                        ExecutionMetrics {
                            language,
                            compiler,
                            version,
                            flags,
                            compile_ms,
                            run_ms,
                            run_delta_pct: delta,
                            peak_memory_bytes: peak_mem,
                            exit_code,
                            stdout,
                            stderr: combined_err,
                            diagnostics: diags,
                            timed_out,
                        }
                    }
                    Err(e) => ExecutionMetrics {
                        language,
                        compiler,
                        version,
                        flags,
                        compile_ms,
                        run_ms: 0,
                        run_delta_pct: None,
                        peak_memory_bytes: 0,
                        exit_code: -1,
                        stdout: String::new(),
                        stderr: e,
                        diagnostics: vec![],
                        timed_out: false,
                    },
                }
            }
            Err(err) => {
                if let Some(rest) = err.strip_prefix("__COMPILE_FAIL__") {
                    let (msg, ms_str) = rest.split_once("__MS__").unwrap_or((rest, "0"));
                    let compile_ms = ms_str.parse::<u64>().unwrap_or(0);
                    let diags = parse_diagnostics(&language, msg);
                    let _ = ch.send(RunStreamEvent {
                        stream: "stderr".into(),
                        text: msg.to_string(),
                        metrics: None,
                        diagnostics: Some(diags.clone()),
                    });
                    ExecutionMetrics {
                        language: language.clone(),
                        compiler: language,
                        version: String::new(),
                        flags: String::new(),
                        compile_ms,
                        run_ms: 0,
                        run_delta_pct: None,
                        peak_memory_bytes: 0,
                        exit_code: 1,
                        stdout: String::new(),
                        stderr: msg.to_string(),
                        diagnostics: diags,
                        timed_out: false,
                    }
                } else {
                    let _ = ch.send(RunStreamEvent {
                        stream: "stderr".into(),
                        text: err.clone(),
                        metrics: None,
                        diagnostics: None,
                    });
                    ExecutionMetrics {
                        language: language.clone(),
                        compiler: language,
                        version: String::new(),
                        flags: String::new(),
                        compile_ms: 0,
                        run_ms: 0,
                        run_delta_pct: None,
                        peak_memory_bytes: 0,
                        exit_code: -1,
                        stdout: String::new(),
                        stderr: err,
                        diagnostics: vec![],
                        timed_out: false,
                    }
                }
            }
        };
        is_running.store(false, Ordering::SeqCst);
        result
    })
    .await
    .map_err(|e| e.to_string())?;

    let _ = on_event.send(RunStreamEvent {
        stream: "metrics".into(),
        text: String::new(),
        metrics: Some(metrics.clone()),
        diagnostics: Some(metrics.diagnostics.clone()),
    });

    Ok(metrics)
}

#[tauri::command]
pub async fn build_code(
    state: State<'_, RunnerState>,
    file_path: String,
    language: String,
    workspace_root: String,
    custom_path: Option<String>,
    standard: Option<String>,
) -> Result<ExecutionMetrics, String> {
    state.cancel_flag.store(false, Ordering::Relaxed);
    let cancel = state.cancel_flag.clone();
    tokio::task::spawn_blocking(move || {
        match compile_for_build(
            &file_path,
            &language,
            &workspace_root,
            Some(&cancel),
            custom_path.as_deref(),
            standard.as_deref(),
        ) {
            Ok((_bin, _args, compile_ms, compiler, version, flags, warnings)) => {
                let diags = parse_diagnostics(&language, &warnings);
                Ok(ExecutionMetrics {
                    language,
                    compiler,
                    version,
                    flags,
                    compile_ms,
                    run_ms: 0,
                    run_delta_pct: None,
                    peak_memory_bytes: 0,
                    exit_code: 0,
                    stdout: "Build succeeded.\n".into(),
                    stderr: warnings,
                    diagnostics: diags,
                    timed_out: false,
                })
            }
            Err(err) => {
                let (msg, ms) = if let Some(rest) = err.strip_prefix("__COMPILE_FAIL__") {
                    let (m, s) = rest.split_once("__MS__").unwrap_or((rest, "0"));
                    (m.to_string(), s.parse::<u64>().unwrap_or(0))
                } else {
                    (err, 0)
                };
                let diags = parse_diagnostics(&language, &msg);
                Ok(ExecutionMetrics {
                    language,
                    compiler: String::new(),
                    version: String::new(),
                    flags: String::new(),
                    compile_ms: ms,
                    run_ms: 0,
                    run_delta_pct: None,
                    peak_memory_bytes: 0,
                    exit_code: 1,
                    stdout: String::new(),
                    stderr: msg,
                    diagnostics: diags,
                    timed_out: false,
                })
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn stop_execution(state: State<'_, RunnerState>) {
    state.cancel_flag.store(true, Ordering::Relaxed);
    if let Ok(mut guard) = state.live_stdin.lock() {
        *guard = None;
    }
    if let Ok(mut pty_guard) = state.live_pty_writer.lock() {
        *pty_guard = None;
    }
    let _ = &state.active_job;
}

fn tests_file_path(workspace_root: &str) -> PathBuf {
    let dir = Path::new(workspace_root).join(".polyforge");
    let _ = fs::create_dir_all(&dir);
    dir.join("tests.json")
}

#[tauri::command]
pub async fn load_test_cases(workspace_root: String) -> Result<Vec<TestCase>, String> {
    tokio::task::spawn_blocking(move || {
        let p = tests_file_path(&workspace_root);
        if !p.exists() {
            return Ok(Vec::new());
        }
        let raw = fs::read_to_string(p).unwrap_or_default();
        Ok(serde_json::from_str(&raw).unwrap_or_default())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn save_test_cases(workspace_root: String, cases: Vec<TestCase>) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let p = tests_file_path(&workspace_root);
        let json = serde_json::to_string_pretty(&cases).map_err(|e| e.to_string())?;
        fs::write(p, json).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn normalize_output(s: &str) -> String {
    s.replace("\r\n", "\n")
        .lines()
        .map(|l| l.trim_end())
        .collect::<Vec<_>>()
        .join("\n")
        .trim_end()
        .to_string()
}

#[tauri::command]
pub async fn run_batch_tests(
    state: State<'_, RunnerState>,
    file_path: String,
    language: String,
    workspace_root: String,
    cases: Vec<TestCase>,
    custom_path: Option<String>,
    standard: Option<String>,
) -> Result<Vec<TestCaseResult>, String> {
    state.cancel_flag.store(false, Ordering::Relaxed);
    let cancel = state.cancel_flag.clone();
    tokio::task::spawn_blocking(move || {
        let (run_exe, run_args, _compile_ms, _c, _v, _f, _w) =
            compile_if_needed(
                &file_path,
                &language,
                &workspace_root,
                Some(&cancel),
                custom_path.as_deref(),
                standard.as_deref(),
            )
            .map_err(|e| e.replace("__COMPILE_FAIL__", ""))?;

        // Bound concurrency to at most 4 parallel test runners so large suites don't flood the OS
        let max_workers = 4usize.min(cases.len().max(1));
        let queue = Arc::new(Mutex::new(
            cases
                .into_iter()
                .enumerate()
                .collect::<std::collections::VecDeque<(usize, TestCase)>>(),
        ));
        let results_slot: Arc<Mutex<Vec<(usize, TestCaseResult)>>> =
            Arc::new(Mutex::new(Vec::new()));

        let workers: Vec<_> = (0..max_workers)
            .map(|_| {
                let q = queue.clone();
                let out = results_slot.clone();
                let exe = run_exe.clone();
                let args = run_args.clone();
                let cwd = workspace_root.clone();
                let cancel_ref = cancel.clone();
                std::thread::spawn(move || loop {
                    if cancel_ref.load(Ordering::Relaxed) {
                        break;
                    }
                    let item = q.lock().ok().and_then(|mut g| g.pop_front());
                    let Some((idx, tc)) = item else {
                        break;
                    };
                    let res = match run_with_job_object(
                        &exe,
                        &args,
                        &cwd,
                        &tc.stdin,
                        3_000,
                        Some(&cancel_ref),
                    ) {
                        Ok((stdout, stderr, exit_code, run_ms, peak_mem, timed_out)) => {
                            let cancelled = cancel_ref.load(Ordering::Relaxed);
                            let passed = !cancelled
                                && !timed_out
                                && exit_code == 0
                                && normalize_output(&stdout) == normalize_output(&tc.expected_stdout);
                            TestCaseResult {
                                id: tc.id,
                                name: tc.name,
                                passed,
                                actual_stdout: stdout,
                                expected_stdout: tc.expected_stdout,
                                stderr: if cancelled {
                                    "Cancelled by user.".into()
                                } else {
                                    stderr
                                },
                                run_ms,
                                peak_memory_bytes: peak_mem,
                                exit_code,
                                timed_out,
                            }
                        }
                        Err(e) => TestCaseResult {
                            id: tc.id,
                            name: tc.name,
                            passed: false,
                            actual_stdout: String::new(),
                            expected_stdout: tc.expected_stdout,
                            stderr: e,
                            run_ms: 0,
                            peak_memory_bytes: 0,
                            exit_code: -1,
                            timed_out: false,
                        },
                    };
                    if let Ok(mut g) = out.lock() {
                        g.push((idx, res));
                    }
                })
            })
            .collect();

        for w in workers {
            let _ = w.join();
        }

        let mut collected = results_slot
            .lock()
            .map(|mut g| std::mem::take(&mut *g))
            .unwrap_or_default();
        collected.sort_by_key(|(idx, _)| *idx);
        Ok(collected.into_iter().map(|(_, r)| r).collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn run_both_compare(
    state: State<'_, RunnerState>,
    left_path: String,
    left_lang: String,
    right_path: String,
    right_lang: String,
    workspace_root: String,
    stdin_data: Option<String>,
    custom_paths: Option<HashMap<String, String>>,
    standards: Option<HashMap<String, String>>,
) -> Result<RunBothResult, String> {
    state.cancel_flag.store(false, Ordering::Relaxed);
    let cancel1 = state.cancel_flag.clone();
    let cancel2 = state.cancel_flag.clone();
    let stdin = stdin_data.unwrap_or_default();
    let ws1 = workspace_root.clone();
    let ws2 = workspace_root;
    let s1 = stdin.clone();
    let s2 = stdin;
    let l_cp = custom_paths.as_ref().and_then(|m| m.get(&left_lang)).cloned();
    let r_cp = custom_paths.as_ref().and_then(|m| m.get(&right_lang)).cloned();
    let l_std = standards.as_ref().and_then(|m| m.get(&left_lang)).cloned();
    let r_std = standards.as_ref().and_then(|m| m.get(&right_lang)).cloned();

    let (l_res, r_res) = tokio::join!(
        tokio::task::spawn_blocking(move || execute_single_sync(
            &left_path,
            &left_lang,
            &ws1,
            &s1,
            15_000,
            Some(&cancel1),
            l_cp.as_deref(),
            l_std.as_deref(),
        )),
        tokio::task::spawn_blocking(move || execute_single_sync(
            &right_path,
            &right_lang,
            &ws2,
            &s2,
            15_000,
            Some(&cancel2),
            r_cp.as_deref(),
            r_std.as_deref(),
        )),
    );

    let left = l_res.map_err(|e| e.to_string())?;
    let right = r_res.map_err(|e| e.to_string())?;
    let both_ok =
        left.exit_code == 0 && right.exit_code == 0 && !left.timed_out && !right.timed_out;
    let outputs_match = both_ok
        && normalize_output(&left.stdout) == normalize_output(&right.stdout);

    let faster = if !both_ok {
        if left.timed_out || right.timed_out {
            "One or both timed out".into()
        } else {
            "One or both failed".into()
        }
    } else if left.run_ms > 0 && right.run_ms > 0 {
        if left.run_ms <= right.run_ms {
            format!("{} {:.1}× faster", left.language.to_uppercase(), right.run_ms as f64 / left.run_ms as f64)
        } else {
            format!("{} {:.1}× faster", right.language.to_uppercase(), left.run_ms as f64 / right.run_ms as f64)
        }
    } else {
        "Timing captured".into()
    };

    let ram = if left.peak_memory_bytes > 0 && right.peak_memory_bytes > 0 {
        if left.peak_memory_bytes <= right.peak_memory_bytes {
            format!(" · {:.1}× less RAM", right.peak_memory_bytes as f64 / left.peak_memory_bytes as f64)
        } else {
            format!(" · {:.1}× less RAM", left.peak_memory_bytes as f64 / right.peak_memory_bytes as f64)
        }
    } else {
        String::new()
    };

    Ok(RunBothResult {
        left,
        right,
        outputs_match,
        summary: format!("{}{}", faster, ram),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn utf8_decoder_preserves_split_multibyte_chars() {
        let sample = "Hello 🌍 سلام";
        let bytes = sample.as_bytes();
        let mut dec = Utf8ChunkDecoder::new();
        let mut out = String::new();
        // Feed 1 byte at a time to force every multi-byte char to split across boundaries
        for b in bytes {
            out.push_str(&dec.push(&[*b]));
        }
        out.push_str(&dec.flush());
        assert_eq!(out, sample);
    }

    #[test]
    fn strip_ansi_removes_csi_and_cr() {
        let raw = "\x1b[?9001h\x1b[32mEnter age: \x1b[0m\r\n";
        assert_eq!(strip_ansi_escapes(raw), "Enter age: \n");
    }

    #[test]
    fn normalize_output_handles_crlf_and_trailing_ws() {
        assert_eq!(normalize_output("a  \r\nb\t\r\n\r\n"), "a\nb");
    }
}
