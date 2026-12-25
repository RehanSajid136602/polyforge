# PolyForge

Ultra-fast, zero-config polyglot desktop IDE for **C, C++, C#, Python, and Java** on Windows 11.

Built with **Tauri v2**, **Rust**, **React 19**, **CodeMirror 6**, and **xterm.js**.

[![Release](https://img.shields.io/badge/release-v1.0.0-22C55E?style=flat-square)](https://github.com/RehanSajid136602/polyforge/releases/tag/v1.0.0)
[![Platform](https://img.shields.io/badge/platform-Windows%2011%20x64-13161C?style=flat-square)](https://github.com/RehanSajid136602/polyforge/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-222731?style=flat-square)](LICENSE)

[**Download v1.0.0 for Windows →**](https://github.com/RehanSajid136602/polyforge/releases/tag/v1.0.0)

---

## Screenshots

![PolyForge Workspace with Execution X-Ray and Batch Tests](docs/screenshots/workspace.png)

| Inline Plain-English Compiler Hint | Languages & Portable Toolchain Vault |
| :---: | :---: |
| ![Inline Error Hint](docs/screenshots/inline-error-hint.png) | ![Settings and Toolchains](docs/screenshots/settings-toolchains.png) |

---

## Six Signature Features

1. **Zero-Boilerplate Auto-Graph + 1-Click Eject** — Recursively scans local `#include "..."` headers in C/C++, auto-pairs matching sibling `.c`/`.cpp` files (auto-linking `-lstdc++exp` for `<print>` on MinGW GCC), runs `.cs` via `.NET 10` file-based apps, launches Java source files directly, and detects Python `.venv` automatically. Eject anytime to `CMakeLists.txt`, `.csproj`, or `pom.xml`.
2. **Execution X-Ray + Batch Test Cases** — Spawns child processes inside Win32 Job Objects (`CREATE_SUSPENDED`, `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`), reporting Compile vs. Run time, delta vs. previous run, Peak RAM (`PeakProcessMemoryUsed`), and exit code. Includes a `.polyforge/tests.json` drawer that compiles once and runs test cases concurrently with per-case timeouts.
3. **One-Click Portable Toolchain Vault** — Downloads, SHA-256 verifies, and extracts portable toolchains (`GCC/MinGW-w64`, `.NET 10`, `Python`, `Temurin JDK 25 LTS`) into `%LOCALAPPDATA%\PolyForge\toolchains\` without admin rights or touching Windows system `PATH`.
4. **Polyglot Side-by-Side ("Run Both")** — Open two files side by side with shared `stdin`, execute both concurrently in separate Win32 Job Objects, and compare output parity (`Outputs Match ✓` / `Diff Detected`) alongside speed and memory ratios.
5. **Inline Plain-English Compiler Translator + Floating Terminal AI Hint** — 55+ offline rules translate GCC/Clang, `CSxxxx`, `javac`, and Python errors into concise end-of-line ghost pills. When a run fails, an optional toggleable **AI Hint** pill opens a concise 1–2 sentence non-spoiler popover via OpenRouter, OpenAI, Anthropic, Gemini, NVIDIA NIM, Groq, Ollama, or custom OpenAI-compatible endpoints (keys stored in OS keyring).
6. **Instant Runnable Proof Cards** — Export a clean obsidian PNG card (code, language badge, compiler flags, telemetry, stdout) or copy a ready-to-share `.md` repro snippet in one click.

---

## Supported Languages & Auto-Detection

PolyForge detects language and toolchain automatically from the active file extension—zero manual language pickers.

| Language | Extensions | Default Runner | 1-Click Eject |
| --- | --- | --- | --- |
| **C** | `.c`, `.h` | GCC (`-std=c17 -O2 -Wall`) | `CMakeLists.txt` |
| **C++** | `.cpp`, `.cc`, `.cxx`, `.hpp`, `.hxx` | G++ (`-std=c++23 -O2 -Wall`) | `CMakeLists.txt` |
| **C#** | `.cs`, `.csproj`, `.sln`, `.slnx` | `.NET 10` (`dotnet run`) | `.csproj` |
| **Python** | `.py`, `.pyi` | `.venv` / `python -u` | — |
| **Java** | `.java` | OpenJDK / Temurin source launcher | `pom.xml` |

---

## Keyboard Shortcuts

| Action | Shortcut |
| --- | --- |
| Command Palette (Files) | `Ctrl+K` |
| Command Palette (Commands) | `Ctrl+Shift+P` |
| Open Folder | `Ctrl+O` |
| New Scratch File | `Ctrl+N` |
| Save Active File | `Ctrl+S` |
| Close Active Tab | `Ctrl+W` |
| Run Active File (Interactive Output) | `Ctrl+F5` |
| Build Active File | `Ctrl+Shift+B` |
| Debug / Continue | `F5` |
| Stop Execution | `Shift+F5` |
| Find / Replace | `Ctrl+F` / `Ctrl+H` |
| Toggle Line Comment | `Ctrl+/` |
| Toggle Left Sidebar | `Ctrl+B` |
| Toggle Bottom Dock | ``Ctrl+` `` |
| Open Settings | `Ctrl+,` |

---

## Quick Install (Windows 11 x64)

Download from [**GitHub Releases (v1.0.0)**](https://github.com/RehanSajid136602/polyforge/releases/tag/v1.0.0):

- **`PolyForge_1.0.0_x64-setup.exe`** — Recommended per-user NSIS installer.
- **`PolyForge_1.0.0_x64_en-US.msi`** — Standard Windows Installer package.
- **`PolyForge-1.0.0-win-x64-portable.exe`** — Standalone portable executable (no installation required).
- **`SHA256SUMS.txt`** — Checksums to verify file integrity.

> **Note:** v1.0.0 binaries are unsigned. If Windows SmartScreen displays a prompt, click **More info → Run anyway**.

---

## Build from Source

Prerequisites: Windows 11 x64, Node.js 20+, `pnpm`, Rust (stable), and WebView2.

```powershell
# Install frontend dependencies
pnpm install

# Run development app
pnpm tauri dev

# Run Rust tests & frontend production check
cd src-tauri; cargo test --quiet; cd ..
pnpm build

# Build release binary + NSIS & MSI installers
pnpm tauri build
```

---

## License

MIT License — see [LICENSE](LICENSE).
