# PolyForge — Implementation Roadmap

> 5 phased milestones from empty repo to shipped Native AOT Windows 11 installer. Every phase ends with a passing `dotnet publish -c Release -r win-x64` AOT verification gate.

## Phase 1: Avalonia Shell, Theme & Welcome Screen

**Goal:** Runnable Native AOT Windows 11 desktop shell implementing [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) tokens and Screens 1 (chrome frame) & 2 (Welcome Launchpad).

- **Deliverables:**
  - `PolyForge.slnx` with all 5 projects (`Core`, `Editor`, `Toolchains`, `Git`, `App`) + `tests/` skeletons.
  - `app.manifest` (`PerMonitorV2`), `Tokens.axaml` (exact `Brush.*`, `Font.*`, `Radius.*`, `Space.*`, `Metric.*` keys), bundled `Plus Jakarta Sans` & `JetBrains Mono`.
  - Tactile hardware keycap button styles (`1px` inner top highlight, `100ms` hover, `0.5px` press offset).
  - Custom `42px` frameless title bar (drag region, Workspace Switcher stub, centered `Ctrl+K` trigger, icon-only Execution Cluster stub, layout toggles, window controls).
  - `44px` slim left icon rail, collapsible `220px` side drawer container, collapsible `180px` bottom dock container, `24px` status bar.
  - **Screen 2 — Welcome & Quick-Start Launchpad:** Open Folder (`Ctrl+O`), New Project (`Ctrl+Shift+N`), Clone Repo (`Ctrl+Shift+G`), 5 Scratchpad tiles, filterable Recent Workspaces list persisted via `PolyForgeJsonContext`, bottom toolchain pill placeholders.
- **Acceptance Criteria:**
  - [ ] `dotnet build` and `dotnet publish -c Release -r win-x64 --self-contained true` succeed with **0** `IL2026`/`IL3050` warnings.
  - [ ] Cold start to painted Welcome frame measures **< 200ms** on Windows 11 x64 Release AOT binary.
  - [ ] Verified visually at **100% and 150% DPI**: crisp `1px` hairlines, no clipped text, `Plus Jakarta Sans` / `JetBrains Mono` loaded (zero Inter/Roboto/Arial).
  - [ ] Drawer/dock toggle animations respect `160ms cubic-bezier(0.2, 0, 0, 1)`.
  - [ ] Execution Cluster buttons are strictly icon-only with tooltips and `AutomationProperties.Name`.

---

## Phase 2: Editor Core, TextMate Highlighting & Polyglot File Tree

**Goal:** Real multi-tab code editing across all 5 languages with custom PolyForge syntax colors and fast Explorer navigation.

- **Deliverables:**
  - `PolyForge.Editor` wrapping `Avalonia.AvaloniaEdit` `12.0.0`, `AvaloniaEdit.TextMate` `12.0.0`, `TextMateSharp.Grammars` `3.x`.
  - Custom PolyForge TextMate theme mapping Cyan `#67E8F9`, Emerald `#4AE176`, Amber `#FFB95F`, Comment Slate `#7A8294` onto `#0E1013` canvas.
  - Zero-minimap editor with line numbers, folding margin, breakpoint gutter toggle (`F9`), current-line band, bracket highlighting.
  - `34px` tabs (dirty dot, close, reorder/scroll, `Ctrl+W`) + `24px` monospace breadcrumbs (folder / file path segment).
  - `220px` collapsible Explorer: async directory loader, `FileSystemWatcher` incremental updates, colored language file icons (`C`/`C++`/`C#`/`Python`/`Java`), New File/Folder, inline rename, delete.
  - Async file load/save preserving encoding (default UTF-8 no BOM) and CRLF/LF line endings (`Ctrl+S` / `Ctrl+Shift+S`).
- **Acceptance Criteria:**
  - [ ] Opening `.c`, `.cpp`, `.cs`, `.py`, and `.java` files applies distinct PolyForge TextMate grammars and Explorer badge colors.
  - [ ] Editing a 10,000-line file maintains smooth scrolling with zero UI-thread freezes.
  - [ ] TextMateSharp grammars load cleanly inside the **published Native AOT binary** (not just `dotnet run`).
  - [ ] Breakpoint dots persist in gutter per file path across tab switches.
  - [ ] Unit tests cover file encoding/EOL preservation and Explorer tree sorting/filtering.

---

## Phase 3: Toolchain Engine, `forge.json`, Execution Cluster & ConPTY Terminal

**Goal:** True zero-config "open and press Play" build/run loop for C, C++, C#, Python, and Java with real interactive stdin/stdout.

- **Deliverables:**
  - `PolyForge.Toolchains` auto-detection probes for GCC/Clang, G++/Clang++ (C++23 default), .NET 10 SDK, Python 3/`.venv`, and OpenJDK (`javac`/`java`), cached in `toolchains.json`.
  - `forge.json` schema parser/serializer via `PolyForgeJsonContext` + single-file zero-config fallback + Instant Scratchpad creation & launch.
  - Live Welcome bottom toolchain readiness pills + Execution Cluster `[Language · Toolchain ▾]` dropdown.
  - `System.Diagnostics.Process` async runner with `ArgumentList`, bounded channel UI batching, Windows Job Object + `Kill(entireProcessTree: true)`, and diagnostic parsers populating the `Problems` dock tab (click diagnostic jumps to `file:line:col`).
  - Native Windows **ConPTY** host (`[LibraryImport("kernel32.dll")]`) + managed VT/ANSI parser + virtualized `JetBrains Mono` terminal canvas in `Terminal` dock tab.
- **Acceptance Criteria:**
  - [ ] Pressing Play (`Ctrl+F5`) or Build (`Ctrl+Shift+B`) compiles & runs starter programs in C, C++23, C# (.NET 10), Python 3, and Java end-to-end when toolchains are installed.
  - [ ] Interactive console input (`scanf`, `std::cin`, `Console.ReadLine`, `input()`, `Scanner`) works inside the native ConPTY terminal with zero WebView2.
  - [ ] Stopping an infinite loop (`Shift+F5`) terminates the entire process tree within `500ms` with zero orphaned child processes.
  - [ ] Compiler errors appear in `Problems` with accurate `file:line:col` click-to-jump navigation.
  - [ ] Unit tests cover all 5 diagnostic parsers, `forge.json` round-trip AOT serialization, and toolchain command generation.

---

## Phase 4: Command Palette (`Ctrl+K`), Lazy LSP & Settings View

**Goal:** Fast keyboard-first navigation, optional non-blocking language intelligence, and full toolchain control (Screens 3 & 6).

- **Deliverables:**
  - **Screen 3 — Command Palette (`Ctrl+K`):** `620px` floating modal, dimmed backdrop, `Files` / `Commands` / `Symbols` / `Languages` mode pills (`Tab` cycling), fuzzy matcher, grouped rows with shortcut keycaps, keyboard footer.
  - **Screen 6 — Languages & Toolchains Settings (`Ctrl+,`):** Left settings nav + 5 horizontal Language Profile cards with detected paths, `Browse…`, `Re-scan All`, standard/SDK dropdowns, Ready/Install pills (with copyable `winget` hint), and quick behavior toggles.
  - Minimal AOT-safe JSON-RPC 2.0 stdio LSP client (`clangd`, `csharp-ls`, `pyright`, `jdtls`) with lazy per-language startup, idle auto-shutdown, document sync, completions popup, diagnostics merge into `Problems`, breadcrumb symbol segment, and unobtrusive inline ghost hints.
- **Acceptance Criteria:**
  - [ ] `Ctrl+K` opens in `< 30ms` with instant fuzzy filtering across workspace files and registered commands.
  - [ ] App cold start remains **< 200ms** with zero LSP processes spawned until a matching file is opened.
  - [ ] Missing LSP binaries degrade silently to `LSP: Unavailable` in the status bar with zero error dialogs.
  - [ ] Changing compiler path or C++ standard in Settings persists immediately and drives the next Build/Run.
  - [ ] Published AOT build stays warning-free (`0` `IL2026`/`IL3050`).

---

## Phase 5: Debugger (DAP), Git Split Diff & Native AOT Installer

**Goal:** Ship-ready v1.0 completing Screens 4 & 5 plus one-click Windows 11 installation and auto-updates.

- **Deliverables:**
  - **Screen 4 — Active Debugger View:** Lazy DAP client (`lldb-dap`, `netcoredbg`, `debugpy`, `java-debug`), floating icon-only Debug Control Pill (`Continue`, `Step Over`, `Step Into`, `Step Out`, `Restart`, `Stop`), `240px` left Debug Drawer (`VARIABLES`, `WATCH`, `CALL STACK`), `#F59E0B` execution-line band + gutter arrow, inline end-of-line variable value pills, `Debug Console` REPL + `1 Hz` RAM/CPU micro-metrics.
  - **Screen 5 — Source Control & Split Diff:** `PolyForge.Git` wrapping `git.exe` (`status --porcelain=v2 -z`, `diff`, `add`, `reset`, `commit`, `restore`, `clone`, `init`), `240px` drawer with emerald Commit button & `M`/`A`/`D`/`U` badges, 50/50 synchronized Split Diff viewer with crimson/emerald tints and hunk navigation (`F7`/`Shift+F7`).
  - **Packaging & Release:** Velopack integration (`vpk pack`, `Setup.exe`, update feed check on background thread post-render), optional Inno Setup `.iss` script for enterprise per-machine installs, release smoke checklist on a clean Windows 11 VM.
- **Acceptance Criteria:**
  - [ ] Setting a breakpoint (`F9`), stepping (`F10`/`F11`), inspecting locals/watch, and viewing inline value pills works across at least C# (`netcoredbg`) and Python (`debugpy`), plus C/C++ (`lldb-dap`) and Java (`java-debug`) when adapters are installed.
  - [ ] Git drawer accurately stages/unstages/commits changes; Split Diff renders synchronized scrolling with subtle red/green tints and hunk jump buttons.
  - [ ] Velopack `Setup.exe` installs cleanly on Windows 11 x64 without admin privileges or pre-installed .NET runtime, and launches in **< 200ms**.
  - [ ] Zero native DLL load failures, zero orphaned processes on exit, zero `IL2026`/`IL3050` warnings.

---

## Explicitly Out of Scope (v1)

- Plugin/extension marketplace API.
- Remote SSH / Dev Containers / WSL host bridging.
- Integrated GUI designer, database browser, or webview markdown/browser panes.
- macOS / Linux installers (keep non-App libraries platform-clean, ship `win-x64` first).
