# PolyForge — Design System

> Precision hardware-inspired dark minimalism for Windows 11. Matte obsidian canvas, stepped graphite panels, 1px hairline borders, tactile hardware keycaps, zero visual clutter.

## Baseline Reconciliation

This document supersedes [forge_ide_design_system.md](../forge_ide_design_system.md) where finalized PolyForge screens tightened dimensions or introduced deeper outer surfaces. All differences are explicitly reconciled below:

| Aspect | Legacy `forge_ide_design_system.md` | Finalized PolyForge Spec (Use This) |
| --- | --- | --- |
| Product Name | Forge IDE | **PolyForge** (workspace config remains `forge.json`) |
| Outer Obsidian Surface | `#0E1013` only | `#0D0F12` (window frame / recessed backdrop) + `#0E1013` (editor canvas) |
| Graphite Panel Surface | `#15181E` only | `#13161C` (icon rail / bottom dock / recessed chrome) + `#15181E` (explorer / drawers / tab strip) |
| Hairline Borders | `#242933` only | `#222731` (subtle panel/row dividers) + `#242933` (primary hairlines / control outlines) |
| Title Bar Height | `44px` | **`42px`** frameless custom title bar |
| Left Icon Rail | *(omitted)* | **`44px`** slim rail |
| Editor Tab Bar / Breadcrumbs | *(unspecified)* | **`34px`** tabs + **`24px`** breadcrumbs |
| Bottom Dock Height | `185px` | **`180px`** collapsible dock |
| Status Bar Height | `26px` | **`24px`** status bar |
| UI Sans Font | `Plus Jakarta Sans` | `Plus Jakarta Sans` primary, `Geist` accepted alternate/fallback |

---

## Color Palette

### Core Surfaces & Structural Borders

| Role | Hex | Usage |
| --- | --- | --- |
| Obsidian Deep | `#0D0F12` | Frameless window shell backdrop, dimmed modal scrim base, empty states |
| Obsidian Canvas | `#0E1013` | Code editor canvas, split diff canvas, active document body |
| Graphite Recessed | `#13161C` | Left 44px icon rail, 180px bottom dock body, title bar background, status bar |
| Graphite Panel | `#15181E` | Explorer drawer, Debug/Git drawers, tab strip, settings nav, card fill |
| Elevated Surface | `#1C2028` | Floating pills, Command Palette modal, dropdowns, hovered rows, keycap base |
| Hairline Subtle | `#222731` | Internal list separators, secondary control borders, inactive tab dividers |
| Hairline Primary | `#242933` | Panel edges, active keycap border, focus frame neutral, `surface-container-highest` |
| Outline Variant | `#1A1E26` | Breadcrumb underline, faint horizontal row rules, recessed input outline |

### Text & Iconography

| Role | Hex | Usage |
| --- | --- | --- |
| Off-White (Primary) | `#ECEFF4` | Active text, code foreground, headings, focused icons |
| Slate (Muted) | `#7A8294` | Secondary labels, inactive tabs, line numbers, comments, placeholder text |
| Disabled Slate | `#4B5263` | Disabled buttons, inactive shortcut hints *(derived low-emphasis step)* |

### Functional Accents

| Token | Hex | On / Pair | Container | On-Container | Usage |
| --- | --- | --- | --- | --- | --- |
| Signal Emerald | `#22C55E` | `#002109` | `#003915` | `#6BFF8F` | Primary Run action, build success, Git Commit, `A` (Added) badge, Ready dot |
| Warm Amber | `#F59E0B` | `#2A1700` | `#472A00` | `#FFDDB8` | Active indicators, Debug execution line, `M` (Modified) badge, warnings, Install dot |
| Danger Crimson | `#FF5449` | `#2B0300` | `#3B1211` | `#FFB4AD` | Breakpoints, compiler errors, Stop action hover, `D` (Deleted) badge, diff removals |

> **Diff Tint Rule:** Keep diff line backgrounds subtle so syntax highlighting stays legible:
> - Addition background: `rgba(34, 197, 94, 0.10)` (`#1922C55E` in Avalonia ARGB)
> - Deletion background: `rgba(255, 84, 73, 0.10)` (`#19FF5449` in Avalonia ARGB)
> - Active Debug execution line: `rgba(245, 158, 11, 0.14)` (`#24F59E0B`) with `2px` `#F59E0B` left gutter bar.

### Syntax Highlighting Tokens

Mapped onto `TextMateSharp` theme rules (never hardcode generic Dark+ blue/red noise):

| Token | Hex | Scope Targets |
| --- | --- | --- |
| Cyan | `#67E8F9` | Types, classes, structs, interfaces, namespaces, built-in constants |
| Emerald | `#4AE176` | Strings, char literals, escape sequences (slightly muted `#22C55E` inside quotes) |
| Amber | `#FFB95F` | Keywords, control flow, modifiers, preprocessor directives, annotations |
| Off-White | `#ECEFF4` | Identifiers, punctuation, operators, function calls |
| Comment Slate | `#7A8294` | Line/block comments, XML/JSDoc/docstrings (italic optional) |
| Number / Error | `#F59E0B` / `#FF5449` | Numeric literals (`#FFB95F`) / invalid tokens (`#FF5449`) |

### Language Badge Palette

Used identically across Explorer file icons, tabs, Execution Cluster pill, Scratchpad tiles, and Language Profile cards:

| Language | Hex | File Badge Glyphs / Extensions |
| --- | --- | --- |
| **C** | `#64748B` | `.c`, `.h` |
| **C++** | `#3B82F6` | `.cpp`, `.cc`, `.cxx`, `.hpp`, `.hxx` |
| **C#** | `#9B72F2` | `.cs`, `.csproj`, `.slnx`, `.sln` |
| **Python** | `#EAB308` | `.py`, `.pyi` |
| **Java** | `#F97316` | `.java`, `.pom`, `.gradle` |

> **Constraint:** `#9B72F2` is scoped strictly to the C# language badge—never use purple for gradients, buttons, or UI chrome.

---

## Typography

### Font Families

- **UI Sans:** `Plus Jakarta Sans` (primary, bundled as `AvaloniaResource` `.ttf`/`.otf`), fallback `Geist`, then system sans.
- **Monospace:** `JetBrains Mono` (bundled as `AvaloniaResource`), used for editor code, line numbers, breadcrumbs, keycap shortcut badges, `Ln X, Col Y`, build timings, exit codes, and ConPTY terminal. Always enable tabular figures (`FontFeature` `tnum`).
- **Explicitly Banned:** `Inter`, `Roboto`, and `Arial` must never appear in any style, resource, or fallback list.

### Type Scale (Logical DIPs)

| Style Key | Family | Size | Weight | Line Height | Tracking | Usage |
| --- | --- | --- | --- | --- | --- | --- |
| `title-md` | Plus Jakarta Sans | `14px` | `600` (SemiBold) | `20px` | `-0.1px` | Modal titles, Welcome headings, Settings headers |
| `title-sm` | Plus Jakarta Sans | `13px` | `600` (SemiBold) | `18px` | `0px` | Drawer headers, card titles |
| `body-md` | Plus Jakarta Sans | `13px` | `400` (Regular) | `20px` | `0px` | Body copy, settings descriptions, modal items |
| `body-sm` | Plus Jakarta Sans | `12px` | `400` (Regular) | `18px` | `0px` | Explorer items, status text, tooltips |
| `label-lg` | Plus Jakarta Sans | `13px` | `500` (Medium) | `18px` | `0px` | Primary buttons, workspace switcher |
| `label-md` | Plus Jakarta Sans | `12px` | `500` (Medium) | `16px` | `0.1px` | Tab labels, dock tab labels, mode pills |
| `label-sm` | Plus Jakarta Sans | `11px` | `600` (SemiBold) | `14px` | `0.4px` | Uppercase drawer section headers (`VARIABLES`, `WATCH`, `CALL STACK`) |
| `code-md` | JetBrains Mono | `14px` | `400` (Regular) | `24px` | `0px` | Editor source code (default zoom) |
| `code-sm` | JetBrains Mono | `12px` | `400` (Regular) | `19px` | `0px` | Terminal, Output, Debug Console, Split Diff compact mode |
| `code-xs` | JetBrains Mono | `11px` | `500` (Medium) | `14px` | `0.2px` | Keycap badges, breadcrumbs, inline variable value pills, status coordinates |

---

## Spacing, Shape & Elevation

### Spacing Scale (`4px` Base)

| Token | Value | Typical Use |
| --- | --- | --- |
| `Space.XS` | `4px` | Gap between icon and badge, keycap padding, inline pill gap |
| `Space.SM` | `8px` | Control padding, toolbar cluster gap, list row vertical gap |
| `Space.MD` | `12px` | Panel horizontal padding, card inner padding, tab spacing |
| `Space.LG` | `16px` | Drawer/modal inner margin, Launchpad grid gutter |
| `Space.XL` | `24px` | Section separation in Welcome / Settings views |
| `Space.2XL` | `32px` | Outer Launchpad padding, generous empty-state breathing room |

### Border Radii

| Token | Value | Usage |
| --- | --- | --- |
| `Radius.XS` | `4px` | Keycap shortcut badges, inline diagnostic/variable pills, `M`/`A`/`D` badges |
| `Radius.SM` | `6px` | Explorer selection row, icon buttons, inputs, dropdown triggers |
| `Radius.Default` | `8px` | Floating Execution Cluster pill, Debug Control Pill, Scratchpad cards |
| `Radius.MD` | `10px` | Workspace switcher popover, language profile cards, toast pills |
| `Radius.LG` | `12px` | Command Palette (`Ctrl+K`) modal |
| `Radius.Full` | `9999px` | Status dots, branch pill, mode pills, toolchain readiness pills |

### Tonal Elevation & 1px Hairlines

- **Hierarchy rule:** Step surface luminance (`#0D0F12` → `#0E1013` → `#13161C` → `#15181E` → `#1C2028`) and separate regions with **`1px` hairline borders** (`#222731` / `#242933`).
- **Shadows:** Disabled on docked chrome and cards. Permitted **only** on truly floating overlays (Command Palette `Ctrl+K`, Debug Control Pill, context menus): `BoxShadow="0 8 24 0 #66000000"`.
- **150% DPI Snapping:** Set `UseLayoutRounding="True"` and `RenderOptions.EdgeMode="Unspecified"` on root `Window` so `1px` hairlines render crisp at 150% Windows 11 scaling without blurry double-lines.

### Tactile Hardware Keycap Spec

All primary interactive keycap controls (Execution Cluster buttons, Debug Control Pill buttons, Command Palette shortcut badges, Play button) share machined hardware styling:

- **Fill:** `#1C2028` (neutral) or `#22C55E` (Run/Play primary) or `#003915` (active emerald toggle).
- **Outer Border:** `1px` `#242933` (neutral), `#16A34A` / `#22C55E` (emerald).
- **Top Inner Highlight:** `inset 0 1px 0 rgba(255,255,255,0.08)` — implemented in Avalonia via a clipped `1px` top `Border`/`Rectangle` inside the button template filled with `#14FFFFFF` (or `#33FFFFFF` on Signal Emerald Run button).
- **Bottom Edge Shade:** `1px` bottom inner edge `#26000000` (subtle depth, never glossy).
- **Hover State:** Brighten fill ~6% (`#242933` neutral / `#2BD368` emerald) without shifting layout or size.
- **Pressed State:** `RenderTransform="translateY(0.5px)"` + remove top highlight glow.
- **Focus Visible:** `1px` crisp `#22C55E` or `#F59E0B` outline ring (`2px` offset inside modals).

---

## Motion & Micro-Interactions

Mechanical, immediate, zero bounce:

| Token | Duration | Easing | Usage |
| --- | --- | --- | --- |
| `Motion.StateChange` | `100ms` | `ease-out` (`CubicEaseOut`) | Keycap hover/press, tab switch, pill selection, focus border |
| `Motion.DrawerToggle` | `160ms` | `cubic-bezier(0.2, 0, 0, 1)` | Explorer collapse, Bottom Dock expand/collapse, Debug/Git drawer reveal |
| `Motion.OverlayOpen` | `120ms` | `cubic-bezier(0.2, 0, 0, 1)` | Command Palette (`Ctrl+K`) fade + `4px` Y-offset settle |

- Honor Windows `SPI_GETCLIENTAREAANIMATION` (reduced motion preference): skip transitions when disabled.
- Never animate editor text buffer height, scroll position, or line rendering.

---

## Voice & Copy Rules

- Terse, technical, action-oriented. Zero marketing fluff.
- **Sentence case:** status messages, tooltips, settings descriptions (`"No compiler detected"`).
- **Title case:** tab titles, command names, modal actions (`"Open Folder"`, `"Format Document"`).
- **Uppercase tracked (`label-sm`):** drawer section headers (`VARIABLES`, `WATCH`, `CALL STACK`, `STAGED`, `CHANGES`).
- **Tabular monospace:** `Ln 142, Col 18`, `42 ms`, `exit 0`, `RAM 18.4 MB`.

---

## Avalonia `ResourceDictionary` Mapping

Define all tokens in `src/PolyForge.App/Styles/Tokens.axaml` (colors, brushes, radii, spacing, typography). Bind via `{DynamicResource ...}` only where theme overrides apply; prefer `{StaticResource ...}` in compiled templates for performance.

| Design Token | Avalonia Resource Key | Value |
| --- | --- | --- |
| Obsidian Deep | `Brush.Surface.ObsidianDeep` | `#FF0D0F12` |
| Obsidian Canvas | `Brush.Surface.Obsidian` | `#FF0E1013` |
| Graphite Recessed | `Brush.Surface.GraphiteDeep` | `#FF13161C` |
| Graphite Panel | `Brush.Surface.Graphite` | `#FF15181E` |
| Elevated Surface | `Brush.Surface.Elevated` | `#FF1C2028` |
| Hairline Subtle | `Brush.Border.Subtle` | `#FF222731` |
| Hairline Primary | `Brush.Border.Hairline` | `#FF242933` |
| Outline Variant | `Brush.Border.Variant` | `#FF1A1E26` |
| Text Primary | `Brush.Text.Primary` | `#FFECEFF4` |
| Text Muted | `Brush.Text.Muted` | `#FF7A8294` |
| Text Disabled | `Brush.Text.Disabled` | `#FF4B5263` |
| Signal Emerald | `Brush.Accent.Emerald` | `#FF22C55E` |
| On Signal Emerald | `Brush.Accent.OnEmerald` | `#FF002109` |
| Emerald Container | `Brush.Accent.EmeraldContainer` | `#FF003915` |
| On Emerald Container | `Brush.Accent.OnEmeraldContainer` | `#FF6BFF8F` |
| Warm Amber | `Brush.Accent.Amber` | `#FFF59E0B` |
| On Warm Amber | `Brush.Accent.OnAmber` | `#FF2A1700` |
| Amber Container | `Brush.Accent.AmberContainer` | `#FF472A00` |
| On Amber Container | `Brush.Accent.OnAmberContainer` | `#FFFFDDB8` |
| Danger Crimson | `Brush.Accent.Crimson` | `#FFFF5449` |
| Crimson Container | `Brush.Accent.CrimsonContainer` | `#FF3B1211` |
| On Crimson Container | `Brush.Accent.OnCrimsonContainer` | `#FFFFB4AD` |
| Diff Add Tint | `Brush.Diff.AddedBg` | `#1922C55E` |
| Diff Remove Tint | `Brush.Diff.RemovedBg` | `#19FF5449` |
| Debug Line Tint | `Brush.Debug.ActiveLineBg` | `#24F59E0B` |
| Keycap Top Highlight | `Brush.Keycap.InnerHighlight` | `#14FFFFFF` |
| Syntax Cyan | `Brush.Syntax.Cyan` | `#FF67E8F9` |
| Syntax Emerald | `Brush.Syntax.Emerald` | `#FF4AE176` |
| Syntax Amber | `Brush.Syntax.Amber` | `#FFFFB95F` |
| Syntax Comment | `Brush.Syntax.Comment` | `#FF7A8294` |
| Lang Badge C | `Brush.Lang.C` | `#FF64748B` |
| Lang Badge C++ | `Brush.Lang.Cpp` | `#FF3B82F6` |
| Lang Badge C# | `Brush.Lang.CSharp` | `#FF9B72F2` |
| Lang Badge Python | `Brush.Lang.Python` | `#FFEAB308` |
| Lang Badge Java | `Brush.Lang.Java` | `#FFF97316` |
| UI Font | `Font.UI` | `avares://PolyForge.App/Assets/Fonts#Plus Jakarta Sans, Geist` |
| Mono Font | `Font.Mono` | `avares://PolyForge.App/Assets/Fonts#JetBrains Mono` |
| Radii | `Radius.XS` / `SM` / `Default` / `MD` / `LG` / `Full` | `4` / `6` / `8` / `10` / `12` / `9999` |
| Spacing | `Space.XS` .. `Space.2XL` | `4, 8, 12, 16, 24, 32` |
| Shell Metrics | `Metric.TitleBarHeight` / `RailWidth` / `ExplorerWidth` / `TabBarHeight` / `BreadcrumbHeight` / `BottomDockHeight` / `StatusBarHeight` | `42` / `44` / `220` / `34` / `24` / `180` / `24` |
