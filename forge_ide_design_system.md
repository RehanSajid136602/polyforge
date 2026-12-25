---
name: "Forge IDE"
description: "Precision hardware-inspired dark minimalism for a Windows 11 desktop code IDE built for just-install-and-run simplicity."
---

## Overview

Forge IDE embodies precision hardware-inspired dark minimalism—crisp, calm, and tactile, avoiding cluttered menus, neon purple gradients, and generic IDE chrome. Every surface is anchored by deep matte obsidian and elevated graphite separated by razor-sharp 1px hairline borders. Interactive controls feel like physical keycaps with subtle inner top highlights, crisp borders, and clear keyboard shortcut badges, keeping the code editor canvas as the undisputed hero.

## Colors

The palette is built for a calm, high-contrast dark-mode coding environment. Deep matte obsidian (`#0E1013`) grounds the editor canvas so code breathes without halation, while elevated graphite (`#15181E`) and 1px hairline borders (`#242933`) delineate collapsible panels and drawers. Signal emerald (`#22C55E`) is reserved strictly for the primary Run action and build success states, paired with warm amber (`#F59E0B`) for active indicators, badges, and language keywords.

```yaml
colors:
  obsidian: "#0E1013"
  graphite: "#15181E"
  hairline: "#242933"
  off-white: "#ECEFF4"
  slate: "#7A8294"
  signal-emerald: "#22C55E"
  on-signal-emerald: "#002109"
  warm-amber: "#F59E0B"
  on-warm-amber: "#2A1700"
  surface: "#0E1013"
  on-surface: "#ECEFF4"
  surface-container: "#15181E"
  on-surface-container: "#ECEFF4"
  surface-container-high: "#1C2028"
  on-surface-container-high: "#ECEFF4"
  surface-container-highest: "#242933"
  outline: "#242933"
  outline-variant: "#1A1E26"
  primary: "#22C55E"
  on-primary: "#002109"
  primary-container: "#003915"
  on-primary-container: "#6BFF8F"
  secondary: "#F59E0B"
  on-secondary: "#2A1700"
  secondary-container: "#472A00"
  on-secondary-container: "#FFDDB8"
  syntax-cyan: "#67E8F9"
  syntax-emerald: "#4AE176"
  syntax-amber: "#FFB95F"
  syntax-comment: "#7A8294"
  danger: "#FF5449"
```

## Typography

**Plus Jakarta Sans** provides crisp geometric clarity for UI labels, tabs, file tree items, and status metadata, while **JetBrains Mono** delivers tabular precision and generous readability for C# source code, line numbers, keycap shortcuts, and terminal output.

```yaml
typography:
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: -0.1px
  title-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  label-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.2px
  code-md:
    fontFamily: "JetBrains Mono"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  code-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 19px
    letterSpacing: 0px
  code-xs:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.2px
```

## Layout & Spacing

The desktop IDE shell uses a rigid, edge-to-edge CSS Grid workspace frame (`1920x1080`) with zero wasted margins. A 4px base spacing step governs internal component padding, tab spacing, and tree indentation. Chrome stays compact—44px title bar, 220px collapsible explorer, 185px collapsible output drawer, and 26px status bar—so the code editor canvas dominates the viewport.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
```

## Elevation & Depth

Hierarchy relies on **tonal surface stepping** and **1px hairline borders** (`#242933`) rather than drop shadows. Tactile keycap buttons in the floating dark-glass action pill use a crisp 1px top inner highlight (`inset 0 1px 0 rgba(255,255,255,0.08)`) and a subtle bottom edge to evoke machined hardware switches.

## Shapes

Sharp, disciplined radii keep the workspace feeling engineered rather than bubbly: 4px for keycap badges and inline diagnostic pills, 6px for file tree selection pills and icon buttons, and 8px–10px for the floating action pill and project switcher.

```yaml
rounded:
  xs: 4px
  sm: 6px
  DEFAULT: 8px
  md: 10px
  lg: 12px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel immediate and mechanical, landing within 100ms–150ms with crisp ease-out deceleration. Hovering tactile keycaps brightens the surface subtly without shifting layout; active clicks depress slightly (`translateY(0.5px)`).

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  drawer-toggle:
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

Interface copy is terse, technical, and action-oriented. Use sentence case for status messages and labels, title case for tab titles and command names, and tabular monospace figures for line/column coordinates, build timings, and exit codes. Never use marketing fluff or verbose tooltips.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`

## Do's and Don'ts

- **Do** keep the code editor canvas (`#0E1013`) spacious and dominant with generous line spacing and zero minimap.
- **Do** style interactive toolbar buttons as tactile hardware keycaps with 1px top inner highlights and subtle keyboard shortcut pills.
- **Don't** use neon purple gradients, heavy drop shadows, bulky activity bars, or generic IDE ribbons.
- **Don't** use Inter, Roboto, or Arial anywhere in the interface.
