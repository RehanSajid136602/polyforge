# PolyForge — Agent Operating Guide

> **Single Source of Truth:** Read this file before touching any code, config, or toolchain logic.

## Mission

Build **PolyForge**, a zero-config, install-and-run, minimalist polyglot desktop IDE for Windows 11 supporting **C, C++, C#, Python, and Java**. Built on Tauri v2 + Rust for native speed, minimal footprint, and direct Win32/ConPTY integration.

## Locked Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Desktop Shell | **Tauri v2** | Frameless Windows 11 window, IPC Commands & streaming `Channel` |
| Backend Runtime | **Rust** (`tokio`, `windows`, `portable-pty`) | Async process runner, Win32 Job Objects, ConPTY shell, Git wrapper, Vault |
| Frontend UI | **React 19 + TypeScript + Tailwind CSS v4** | Strict TS, `lucide-react` uniform `1.5px` stroke icons |
| Code Editor | **CodeMirror 6** | Custom obsidian theme, folding, breakpoints, inline ghost pills, `@codemirror/merge` split diff |
| Terminal | **xterm.js** (`@xterm/xterm`, `addon-fit`) | Interactive Windows ConPTY shell & program I/O (`cin` / `scanf` / `input()` / `Scanner`) |
| Package Manager | **pnpm** | Exclusively `pnpm` (never `npm`, `npx`, or `yarn`) |
| Target OS | **Windows 11 (x64)** | Crisp 1px hairlines at 100% and 150% DPI |

## Mandatory Reading Before Changes

- **Colors, fonts, radii, keycaps, motion:** [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)
- **Window chrome, dimensions, all 6 screen layouts, shortcuts:** [docs/SCREENS_AND_UX.md](docs/SCREENS_AND_UX.md)
- **Tauri v2 IPC, toolchain detection, Auto-Graph, Job Objects, Vault:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Build phases and acceptance criteria:** [docs/ROADMAP.md](docs/ROADMAP.md)

## Strict Guardrails

1. **Zero UI-Thread Blocking:** All file I/O, search, `git.exe`, compiler probes, process execution, and vault downloads run asynchronously in Rust (`tokio` / blocking pool) with streaming Tauri IPC `Channel`.
2. **Icon-Only Execution Cluster:** Title bar Play / Debug / Build / Stop and floating Debug Control Pill buttons are strictly icon-only tactile keycaps with accessible `aria-label`, tooltips, and shortcut badges.
3. **Typography & Design Discipline:** UI sans is **`Plus Jakarta Sans`** (fallback **`Geist`**). Code, breadcrumbs, keycaps, and terminal are **`JetBrains Mono`** with tabular figures. **Never** use `Inter`, `Roboto`, or `Arial`. Zero minimap, zero bulky activity bars, zero neon purple gradients.
4. **Honest Live Status Only:** Never display hardcoded fake LSP/compiler states. Status bar reflects real detected toolchains, active file language, and actual build/run telemetry.
5. **Win32 Job Objects:** Child compile/run processes spawn suspended (`CREATE_SUSPENDED | CREATE_NO_WINDOW`), attach to a Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`), and report `PeakProcessMemoryUsed` on exit.

## Verification Commands

```powershell
# Rust unit tests
cd src-tauri; cargo test

# Frontend type-check & production bundle
pnpm build

# Full Tauri Windows release binary & NSIS/MSI installer
pnpm tauri build
```

## Notes

- Legacy C#/Avalonia source is archived in `_legacy_avalonia/` for historical reference.
- Git integration wraps system `git.exe`.
- Portable Toolchain Vault installs to `%LOCALAPPDATA%\PolyForge\toolchains\` without modifying Windows system `PATH`.
