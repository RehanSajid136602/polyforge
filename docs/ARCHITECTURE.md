# PolyForge — Technical Architecture (Tauri v2 + Rust + React)

> High-craft, minimalist, zero-config polyglot desktop IDE for Windows 11 supporting **C, C++, C#, Python, and Java**.

## Architecture Overview

```mermaid
flowchart TD
  UI["React 19 + TypeScript + Tailwind v4"]
  CM["CodeMirror 6 (Editor, Split Diff, Inline Pills)"]
  XT["xterm.js (Interactive ConPTY Terminal)"]
  IPC["Tauri v2 Invoke + Streaming IPC Channels"]
  RUST["Rust Core (tokio, serde, walkdir, regex)"]
  TC["toolchains/ (Auto-Graph, Eject, Job Objects, X-Ray)"]
  ERR["diagnostics.rs (50+ Plain-English Compiler Rules)"]
  PTY["pty.rs (portable-pty Windows ConPTY)"]
  GIT["git.rs (git.exe CLI wrapper)"]
  VAULT["vault.rs (Portable Toolchain Vault)"]

  UI --> CM
  UI --> XT
  UI --> IPC
  IPC --> RUST
  RUST --> TC
  RUST --> ERR
  RUST --> PTY
  RUST --> GIT
  RUST --> VAULT
```

## Directory Layout

- `src/` — React 19 frontend, Tailwind v4 obsidian tokens (`src/styles/tokens.css`), CodeMirror 6 wrapper, xterm.js terminal, interactive Explorer, Full-Text Search, Settings, Command Palette, Git Split Diff, Debug Drawer, Batch Tests, Proof Card exporter, Side-by-Side "Run Both".
- `src-tauri/src/` — Rust backend:
  - `main.rs` / `lib.rs` — Tauri v2 builder, commands registration, app state.
  - `fs_ops.rs` — Async file tree, read/write (UTF-8, EOL preserve), create/rename/delete/move, reveal in Explorer, workspace search (`Aa`, `ab`, `.*`), recent workspaces.
  - `pty.rs` — Multi-session Windows ConPTY manager (`portable-pty`) with PowerShell / CMD / Git Bash detection, streaming output channel, resize, write, kill.
  - `git.rs` — `git.exe` wrapper (`status --porcelain=v1 -z`, `branch`, `stage`, `unstage`, `commit`, `diff`, `init`, `clone`).
  - `diagnostics.rs` — Fast (<1ms) offline parser + embedded 50+ plain-English error rule set covering GCC/Clang, `dotnet` (`CSxxxx`), `javac`, and Python, plus optional local Ollama / BYO API fallback.
  - `toolchains/` —
    - `detect.rs` — Auto-detect system & Vault-installed GCC/G++, .NET 10, Python 3 / `.venv`, and OpenJDK (`java`/`javac`).
    - `autograph.rs` — Recursive C/C++ `#include "..."` graph & sibling `.c`/`.cpp` auto-pairing (`-std=c++23 -O2`, auto `-lstdc++exp` for `<print>` on MinGW GCC), `.cs` file-based run (`dotnet run <file.cs>`), JDK 22+ multi-file launcher with `javac` fallback, Python `.venv` auto-detect, plus 1-click Eject to `CMakeLists.txt`, `.csproj`, and `pom.xml`.
    - `runner.rs` — Win32 Job Object execution engine (`CREATE_SUSPENDED | CREATE_NO_WINDOW`, `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, `PeakProcessMemoryUsed`), separate Compile vs Run timing, `.polyforge/history.json` metric deltas, batch test runner (`.polyforge/tests.json`), and concurrent Side-by-Side "Run Both".
    - `vault.rs` — Streaming downloader with progress + cancel, SHA-256 verification, atomic staging extraction into `%LOCALAPPDATA%\PolyForge\toolchains\`, and `vault.json` persistence without touching system `PATH`.
- `_legacy_avalonia/` — Archived previous C#/Avalonia implementation.

## Design System Alignment

`docs/DESIGN_SYSTEM.md` and `docs/SCREENS_AND_UX.md` remain the locked visual source of truth. Fonts (`Plus Jakarta Sans` and `JetBrains Mono`) are bundled offline in `public/fonts/`.

## Build & Verification

- `cargo test` (inside `src-tauri/`)
- `pnpm build` (TypeScript check + Vite bundle)
- `pnpm tauri build` (Release Windows binary + NSIS/MSI installer)
