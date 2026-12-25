# PolyForge — Screens & UX Specification

> Authoritative layout, component, state, and shortcut contract for all 6 finalized PolyForge screens. All dimensions are logical DIPs scaled cleanly at 150% DPI on Windows 11.

## Global Shell Grid (Workspace / Debug / Git / Settings)

```text
+-------------------------------------------------------------------------+
| 42px Frameless Title Bar (Drag Region + Switcher + Ctrl+K + Exec Pill)  |
+----+------------------+-------------------------------------------------+
|    | 220px / 240px    | 34px Tab Bar                                    |
| 44 | Collapsible      +-------------------------------------------------+
| px | Side Drawer      | 24px Breadcrumbs (JetBrains Mono)               |
|    | (Explorer /      +-------------------------------------------------+
| R  |  Debug / Git)    |                                                 |
| a  |                  | Main Canvas (Obsidian #0E1013, Zero Minimap)    |
| i  |                  |                                                 |
| l  |                  +-------------------------------------------------+
|    |                  | 180px Collapsible Bottom Dock                   |
|    |                  | (Terminal | Output | Problems | Debug Console)  |
+----+------------------+-------------------------------------------------+
| 24px Status Bar (Branch/Lang | Encoding | Ln, Col | Toolchain | LSP)    |
+-------------------------------------------------------------------------+
```

- All docked borders are `1px` hairlines (`Brush.Border.Hairline` `#242933` or `Brush.Border.Subtle` `#222731`).
- Splitters support drag-resize with min/max clamps and double-click to reset to default width/height.

---

## Screen 1: Main Polyglot Workspace

### Layout & Dimensions

| Region | Size | Surface | Key Components |
| --- | --- | --- | --- |
| **Frameless Title Bar** | `42px` height | `#13161C` | Left: app mark, **Workspace Switcher** pill (`10px` radius), **Git Branch** pill (truncated branch + dirty dot). Center: **`Ctrl+K` unified command bar** (`300px–420px` responsive width, clickable trigger displaying `Search or run…` + `Ctrl+K` keycap). Right: **Execution Cluster** (`[Language · Toolchain ▾]` selector + **icon-only** Play, Debug, Build, Stop tactile keycap buttons), layout toggles (Left Drawer, Bottom Dock), custom window controls (Min, Max/Restore, Close). |
| **Left Icon Rail** | `44px` width | `#13161C` | Vertical icon-only buttons (`32x32` hit target, `6px` radius): Explorer, Search, Source Control (with numeric badge when dirty), Debug. Bottom-pinned: Languages & Toolchains Settings. Active item shows `2px` `#F59E0B` or `#22C55E` left edge indicator + `#ECEFF4` icon. |
| **Collapsible Explorer** | `220px` default (`160px–420px`) | `#15181E` | Header (`EXPLORER` uppercase `label-sm` + New File, New Folder, Collapse All icon buttons). Virtualized file tree with **colored language file icons** (`Brush.Lang.*`), indent `12px`/level, git status letter tint (`M`/`A`/`U`), inline rename textbox, drag-and-drop move. |
| **Tab Bar** | `34px` height | `#15181E` | Horizontal scrollable document tabs (`6px` icon, filename, unsaved dot morphing to `×` close on hover). Active tab fills `#0E1013` seamlessly into editor canvas with `1px` top accent line (`#22C55E` or language tint) and no bottom hairline. |
| **Breadcrumbs** | `24px` height | `#0E1013` | `JetBrains Mono` `code-xs`, `1px` `#1A1E26` bottom border. Displays `folder / file.ext › Symbol` (symbol segment populated lazily once LSP is ready; click jumps or opens symbol picker). |
| **Editor Canvas** | Flex `*` | `#0E1013` | AvaloniaEdit 12 with **zero minimap**. Line numbers (`#7A8294`, tabular mono), clickable **breakpoint gutter** (`16px`), **folding margin** (`12px`), subtle current-line band (`#13161C`), bracket-pair highlight, and **inline ghost hints** (italic `#7A8294` parameter/type/return hints rendered unobtrusively inline). |
| **Bottom Dock** | `180px` default (`100px–480px`) | `#13161C` | `28px` header strip with tabs: **`Terminal`**, **`Output`**, **`Problems`** (numeric error/warning badges), **`Debug Console`**. Right actions: Clear, Split/Maximize, Close. Body uses `JetBrains Mono` `code-sm`. |
| **Status Bar** | `24px` height | `#13161C` | Left: language badge + active toolchain (`C++23 · Clang++`), encoding (`UTF-8`), line ending (`LF`/`CRLF`), indent (`4 spaces`). Right: `Ln X, Col Y` (tabular mono), Problems summary, LSP state pill (`Idle` / `Starting…` / `Ready`), update indicator (when Velopack finds one). |

### Execution Cluster Rules

- **Language · Toolchain Selector Pill (`▾`):** Shows colored language dot, language label, and short toolchain (e.g., `● C++ · Clang++`). Opens compact dropdown to switch active target/profile from `forge.json` or detected toolchains.
- **Icon-Only Buttons (strict):**
  - **Play** (`F5` run or `Ctrl+F5` run without debug): Signal Emerald `#22C55E` fill, `#002109` icon.
  - **Debug** (`F5`): Neutral keycap `#1C2028`, amber bug/play glyph `#F59E0B`.
  - **Build** (`Ctrl+Shift+B`): Neutral keycap `#1C2028`, hammer glyph.
  - **Stop** (`Shift+F5`): Enabled only during active run/build/debug; `#3B1211` / `#FF5449` icon when active, dimmed when idle.

### Key States

- **No open files:** Calm Obsidian `#0E1013` empty canvas showing PolyForge wordmark + 3 keycap hints (`Ctrl+K` Command Palette, `Ctrl+O` Open Folder, `Ctrl+N` New Scratch File).
- **Building / Running:** Play pulses gently (or swaps to subtle spinner ring), Stop activates, Output/Terminal reveals automatically if configured in `forge.json`.
- **Window Inactive:** Border dims subtly, title bar controls mute to `#7A8294`.

---

## Screen 2: Welcome & Quick-Start Launchpad

Replaces the main workspace when launched without a folder argument (or when closing the active workspace). Uses the `42px` frameless title bar (without Execution Cluster or branch pill) and `24px` status bar.

### Layout & Components

- **Centered Container (`max-width: 960px`, padding `32px`)** on `#0D0F12`:
  1. **Brand Header:** Minimal PolyForge geometric mark + short subtitle (`"Zero-config polyglot IDE"`).
  2. **Primary Action Row (3 equal tactile keycap cards, `10px` radius):**
     - **Open Folder** (`Ctrl+O`) — Signal Emerald subtle border on hover.
     - **New Project** (`Ctrl+Shift+N`) — Launches compact template picker for C / C++ / C# / Python / Java (creates folder + starter file + `forge.json`).
     - **Clone Repo** (`Ctrl+Shift+G`) — Inline URL + destination picker backed by `git clone`.
  3. **Instant Scratchpads (5 horizontal tiles, equal width, `8px` radius):**
     - One-click launch straight into a runnable temp file with zero project boilerplate: **C**, **C++**, **C#**, **Python**, **Java**.
     - Each tile carries its `Brush.Lang.*` top accent/icon badge, default standard (`C17`, `C++23`, `.NET 10`, `Py 3`, `JDK`), and `Click to code` hover micro-state.
  4. **Recent Workspaces List:**
     - Header with **inline filter input** (`Filter recent…`, instant keyboard filtering).
     - Compact rows (`#15181E` card container, `1px` `#222731` separators): workspace name, muted truncated path, detected language dots, last-opened relative timestamp, hover pin/remove actions.
  5. **Bottom Toolchain Readiness Bar (pinned above status bar):**
     - 5 horizontal pills (`Radius.Full`) for **C**, **C++**, **C#**, **Python**, **Java**.
     - States: `#22C55E` dot + version (`GCC 14.2`, `.NET 10.0`, `Py 3.13`, `JDK 21`) or `#F59E0B` dot + `Not found` (click navigates directly to Screen 6).

---

## Screen 3: Command Palette (`Ctrl+K`)

Centered floating modal anchored `18%` from top edge over a `rgba(13, 15, 18, 0.72)` dimmed backdrop.

### Layout & Dimensions

- **Width:** `620px` fixed (clamped to `window.Width - 48px`).
- **Max Height:** `460px`, `#1C2028` elevated fill, `1px` `#242933` border, `12px` radius, `BoxShadow="0 8 24 0 #66000000"`.
- **Header Input (`44px` height):** Search glyph, `JetBrains Mono` / `Plus Jakarta Sans` input, clear `×` when non-empty.
- **Mode Pills Row (`32px` height, `1px` `#222731` bottom border):**
  - `Files` (default) | `Commands` (`>`) | `Symbols` (`@`) | `Languages` (`:`)
  - Active pill: `#242933` fill, `#ECEFF4` text, `1px` subtle top highlight. `Tab` / `Shift+Tab` cycles modes.
- **Results List (`ScrollViewer`, max 10 visible rows, `36px` row height):**
  - Grouped headers (`ACTIONS`, `RECENT FILES`, `SYMBOLS`, `LANGUAGES`) in uppercase `label-sm`.
  - Each row: `16px` icon (colored for language files), title with matched substring highlighted (`#22C55E` or `#ECEFF4` bold), muted path/context, right-aligned **keycap shortcut badge** (`Radius.XS`, `JetBrains Mono` `code-xs`).
  - Selected row: `#242933` background with `2px` `#22C55E` left accent tick.
- **Keyboard Footer (`30px` height, `#15181E` fill, `1px` `#222731` top border):**
  - Keycap legend: `↑↓ Navigate` · `↵ Select` · `Tab Mode` · `Esc Close`.

### Behavior

- Fuzzy scoring runs synchronously on small cached indices (< 5ms) or asynchronously off UI thread for large repos.
- `Symbols` mode triggers lazy LSP query only if a file is open; otherwise displays graceful `"Open a file to browse symbols"` empty state.

---

## Screen 4: Active Debugger View

Overlay transformation of Screen 1 activated when starting a debug session (`F5`).

### Layout & Components

- **Floating Debug Control Pill:**
  - Centered top overlay floating `10px` below the title bar (draggable horizontally along top edge, snaps back to center).
  - Elevated `#1C2028`, `1px` `#242933` border, `8px` radius, `BoxShadow="0 8 24 0 #66000000"`, tactile hardware keycaps.
  - **6 strictly icon-only buttons:** `Continue` (`F5`, emerald glyph), `Step Over` (`F10`), `Step Into` (`F11`), `Step Out` (`Shift+F11`), `Restart` (`Ctrl+Shift+F5`), `Stop` (`Shift+F5`, crimson glyph).
- **Left Debug Drawer (`240px` default, replaces Explorer while active or selected via rail):**
  - 3 collapsible accordion sections (`label-sm` uppercase headers with add/refresh icon actions):
    - **`VARIABLES`:** Hierarchical Locals / Arguments / Globals tree (`name : type = value`, amber value flash on change).
    - **`WATCH`:** Editable expressions list with inline `+` add box and live evaluation.
    - **`CALL STACK`:** Frame rows (function name, muted `file:line`, active top frame highlighted `#472A00` / `#FFDDB8`). Clicking switches editor line & locals context.
- **Editor Debug Visuals:**
  - **Amber execution-line highlight:** `#24F59E0B` full-width band + `2px` `#F59E0B` left edge bar + amber gutter arrow glyph.
  - **Breakpoints:** Solid `#FF5449` dot (verified), hollow ring (unbound/pending), amber diamond (conditional).
  - **Inline end-of-line variable value pills:** Positioned `16px` past line content on executed/nearby lines (`Radius.XS`, `#1C2028` fill, `1px` `#242933` border, `JetBrains Mono` `code-xs`, `#FFDDB8` text). Never shifts code layout; clipped cleanly if line extends past viewport.
- **Bottom Dock (`Debug Console` auto-focused):**
  - REPL expression input (`> `) at bottom + structured stdout/stderr/DAP log output.
  - Header right **micro-metrics strip** (tabular mono `code-xs`): `RAM 42.1 MB` · `CPU 1.8%` sampled at `1 Hz` from target process tree.

---

## Screen 5: Source Control (Git) & Split Diff View

Activated via the left rail Source Control icon (`Ctrl+Shift+G`).

### Layout & Components

- **Left Source Control Drawer (`240px` default):**
  - Header: `SOURCE CONTROL` + Refresh, Pull, Push icon buttons.
  - **Commit Input Area:** Multi-line `#0E1013` box (`1px` `#242933`, placeholder `"Commit message (Ctrl+Enter)"`), full-width **Signal Emerald Commit button** (`#22C55E`, `#002109` text, disabled when message empty or nothing staged).
  - **`STAGED CHANGES` section:** List rows with file icon, filename, muted directory, right-aligned status badge (`M` `#F59E0B`, `A` `#22C55E`, `D` `#FF5449`, `R` `#67E8F9`), hover `-` unstage icon.
  - **`CHANGES` section:** Same row layout with `U` (untracked `#7A8294`) support + hover `+` stage and revert icons.
- **50/50 Split Diff Viewer (replaces active editor pane for selected git item):**
  - Shared `34px` tab header (`file.ext (Working Tree)` with left/right labels `HEAD` vs `Working Tree` and **hunk navigation icons**: Previous Hunk, Next Hunk, Stage/Revert Hunk, Inline/Split toggle).
  - Two synchronized `AvaloniaEdit` panes (`50%` / `50%` separated by `1px` `#242933` hairline). Shared vertical scroll offset and aligned phantom filler lines for asymmetric inserts/deletes.
  - Subtle line tints: `Brush.Diff.RemovedBg` (`#19FF5449`) on left deletions, `Brush.Diff.AddedBg` (`#1922C55E`) on right additions, slightly stronger `#38...` inline word-level diff spans.
  - Read-only left pane; editable right pane when viewing Working Tree diff.

### Empty / Uninitialized States

- Folder not a git repo: crisp card with `"Not a Git repository"` + `Initialize Repository` button.
- Missing `git.exe`: inline warning pill linking to download guidance + re-detect action.

---

## Screen 6: Languages & Toolchains Settings

Opens as a dedicated view tab (or overlay route) from the rail Settings icon (`Ctrl+,`).

### Layout & Components

- **Left Settings Nav (`200px`, `#15181E`):**
  - `General`, `Editor`, **`Languages & Toolchains`** (default active), `Terminal`, `Keybindings`, `Updates`.
- **Main Content (`#0E1013`, max-width `880px`, padding `24px`):**
  - Top bar: title `"Languages & Toolchains"` + **`Re-scan All`** secondary keycap button.
  - **5 Horizontal Language Profile Cards** (stacked vertically, `10px` radius, `#15181E` fill, `1px` `#242933` border, `16px` padding):
    1. **C** (`#64748B`) — GCC / Clang auto-detected path, Standard (`C11` / `C17` / `C23`), Ready/Install status dot.
    2. **C++** (`#3B82F6`) — G++ / Clang++ auto-detected path, Standard (`C++17` / `C++20` / `C++23`), Ready/Install status dot.
    3. **C#** (`#9B72F2`) — .NET SDK path, Target Framework (`net10.0` / `net9.0` / `net8.0`), Ready/Install status dot.
    4. **Python** (`#EAB308`) — Python 3 / `.venv` path, Interpreter selector dropdown, Ready/Install status dot.
    5. **Java** (`#F97316`) — OpenJDK (`javac`/`java`) path, JDK version selector, Ready/Install status dot.
  - **Each Card Structure:**
    - Left: Language color badge + name + **status dot/pill** (`● Ready · 14.2` emerald or `● Install` amber with copyable `winget` command / official link).
    - Middle: Read-only monospace detected path + `Browse…` icon button + **Standard / SDK dropdown**.
    - Bottom compact row: **Quick behavior toggles** (e.g., `Format on Save`, `Lazy LSP`, `Extra Warnings (-Wall)` / `Auto-activate .venv`).

---

## Global Keyboard Shortcuts

| Shortcut | Action | Scope |
| --- | --- | --- |
| `Ctrl+K` | Open Command Palette (Files mode) | Global |
| `Ctrl+Shift+P` | Open Command Palette (Commands mode) | Global |
| `Ctrl+O` | Open Folder | Global |
| `Ctrl+Shift+N` | New Project | Global |
| `Ctrl+S` / `Ctrl+Shift+S` | Save / Save All | Editor |
| `Ctrl+W` | Close Active Tab | Editor |
| `Ctrl+B` | Toggle Left Drawer | Workspace |
| `Ctrl+\`` | Toggle Bottom Dock (Terminal) | Workspace |
| `Ctrl+Shift+E` | Focus Explorer | Workspace |
| `Ctrl+Shift+G` | Focus Source Control | Workspace |
| `Ctrl+,` | Open Languages & Toolchains Settings | Global |
| `Ctrl+Shift+B` | Build Active Target | Workspace |
| `Ctrl+F5` | Run Without Debugging | Workspace |
| `F5` | Start Debugging / Continue | Workspace / Debug |
| `Shift+F5` | Stop Execution / Debugging | Workspace / Debug |
| `Ctrl+Shift+F5` | Restart Debug Session | Debug |
| `F9` | Toggle Breakpoint | Editor |
| `F10` / `F11` / `Shift+F11` | Step Over / Step Into / Step Out | Debug |
| `Ctrl+Enter` | Commit Staged Changes | Source Control |
| `F7` / `Shift+F7` | Next / Previous Diff Hunk | Split Diff |
