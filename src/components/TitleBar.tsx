import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Bug,
  Columns2,
  FolderGit2,
  FolderOpen,
  Hammer,
  Minus,
  PanelBottom,
  PanelLeft,
  Play,
  Search,
  Settings,
  Square,
  Maximize2,
  X,
  Camera,
} from "lucide-react";
import { LANGUAGE_META } from "../lib/languages";
import type { LanguageId, ToolchainInfo } from "../lib/types";

interface TitleBarProps {
  workspaceName: string | null;
  branch: string | null;
  dirty: boolean;
  activeLanguage: LanguageId;
  activeToolchain: ToolchainInfo | undefined;
  isRunning: boolean;
  showWorkspaceControls: boolean;
  sidebarOpen: boolean;
  dockOpen: boolean;
  splitOpen: boolean;
  onOpenFolder: () => void;
  onGoWelcome: () => void;
  onOpenPalette: () => void;
  onRun: () => void;
  onDebug: () => void;
  onBuild: () => void;
  onStop: () => void;
  onToggleSidebar: () => void;
  onToggleDock: () => void;
  onToggleSplit: () => void;
  onOpenSettings: () => void;
  onExportProofCard: () => void;
}

export function TitleBar({
  workspaceName,
  branch,
  dirty,
  activeLanguage,
  activeToolchain,
  isRunning,
  showWorkspaceControls,
  sidebarOpen,
  dockOpen,
  splitOpen,
  onOpenFolder,
  onGoWelcome,
  onOpenPalette,
  onRun,
  onDebug,
  onBuild,
  onStop,
  onToggleSidebar,
  onToggleDock,
  onToggleSplit,
  onOpenSettings,
  onExportProofCard,
}: TitleBarProps) {
  const win = (() => {
    try {
      return getCurrentWindow();
    } catch {
      return null;
    }
  })();

  const langMeta = LANGUAGE_META[activeLanguage];
  const toolchainLabel =
    activeLanguage === "text" || activeLanguage === "json"
      ? langMeta.shortLabel
      : `${langMeta.shortLabel} · ${activeToolchain?.compiler || langMeta.defaultCompiler}`;

  return (
    <header
      data-tauri-drag-region
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest(".tauri-no-drag")) return;
        win?.toggleMaximize();
      }}
      className="h-[42px] shrink-0 bg-[#13161C] border-b border-[#222731] flex items-center justify-between px-2.5 gap-2 select-none"
    >
      {/* Left Cluster */}
      <div className="flex items-center gap-2 min-w-0 tauri-no-drag">
        <button
          onClick={onGoWelcome}
          className="flex items-center gap-2 px-1.5 py-1 rounded-lg hover:bg-[#1C2028] transition-colors cursor-pointer"
          title="PolyForge Launchpad"
          aria-label="PolyForge Launchpad"
        >
          <span className="w-5 h-5 rounded-lg bg-[#0D0F12] border border-[#242933] flex items-center justify-center">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
              <path
                d="M4 3.5L9.5 8L4 12.5"
                stroke="#22C55E"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M9.5 12.5H12.5"
                stroke="#ECEFF4"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#ECEFF4]">
            PolyForge
          </span>
        </button>

        {workspaceName && (
          <button
            onClick={onOpenFolder}
            className="flex items-center gap-1.5 h-[26px] px-2 rounded-lg bg-[#1C2028] border border-[#242933] text-[12px] text-[#ECEFF4] hover:bg-[#232833] transition-colors max-w-[160px] truncate cursor-pointer"
            title="Switch Workspace Folder (Ctrl+O)"
          >
            <FolderOpen size={13} strokeWidth={1.5} className="text-[#7A8294] shrink-0" />
            <span className="truncate">{workspaceName}</span>
          </button>
        )}

        {branch && (
          <div
            className="flex items-center gap-1.5 h-[24px] px-2 rounded-full bg-[#15181E] border border-[#222731] text-[11px] font-mono-tabular text-[#7A8294] max-w-[130px] truncate"
            title={`Git branch: ${branch}${dirty ? " (uncommitted changes)" : ""}`}
          >
            <FolderGit2 size={12} strokeWidth={1.5} className="shrink-0" />
            <span className="truncate">{branch}</span>
            {dirty && <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />}
          </div>
        )}
      </div>

      {/* Center Unified Command Bar */}
      <div className="flex-1 flex justify-center min-w-0 px-2" data-tauri-drag-region>
        <button
          onClick={onOpenPalette}
          className="tauri-no-drag w-full max-w-[380px] h-[27px] px-2.5 rounded-lg bg-[#0D0F12] border border-[#242933] hover:border-[#2f3644] flex items-center justify-between gap-2 text-[12px] text-[#7A8294] transition-colors cursor-pointer"
          aria-label="Open Command Palette"
        >
          <span className="flex items-center gap-2 truncate">
            <Search size={13} strokeWidth={1.5} className="shrink-0" />
            <span className="truncate">Search files, run commands…</span>
          </span>
          <span className="keycap-badge shrink-0">Ctrl+K</span>
        </button>
      </div>

      {/* Right Cluster: Execution + Panel Toggles + Window Controls */}
      <div className="flex items-center gap-2 shrink-0 tauri-no-drag">
        {showWorkspaceControls && (
          <div className="flex items-center gap-1 p-0.5 rounded-[8px] bg-[#0D0F12] border border-[#222731]">
            {/* Read-only Auto-Detected Toolchain Pill */}
            <div
              className="flex items-center gap-1.5 h-[26px] px-2 rounded-lg text-[11px] font-mono-tabular text-[#ECEFF4] bg-[#15181E] border border-[#222731]"
              title={
                activeToolchain?.available
                  ? `Auto-detected ${activeToolchain.compiler} ${activeToolchain.version || ""}`
                  : `Auto-detected ${langMeta.label}`
              }
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: langMeta.color }}
              />
              <span className="whitespace-nowrap">{toolchainLabel}</span>
            </div>

            {/* Strictly Icon-Only Tactile Execution Buttons */}
            <button
              onClick={onRun}
              disabled={isRunning}
              aria-label="Run (Ctrl+F5)"
              title="Run (Ctrl+F5)"
              className="keycap-emerald h-[26px] w-[28px] rounded-lg flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <Play size={13} strokeWidth={2} fill="currentColor" />
            </button>
            <button
              onClick={onDebug}
              aria-label="Debug (F5)"
              title="Debug (F5)"
              className="keycap-btn h-[26px] w-[26px] rounded-lg flex items-center justify-center text-[#F59E0B] cursor-pointer"
            >
              <Bug size={13} strokeWidth={1.5} />
            </button>
            <button
              onClick={onBuild}
              disabled={isRunning}
              aria-label="Build (Ctrl+Shift+B)"
              title="Build (Ctrl+Shift+B)"
              className="keycap-btn h-[26px] w-[26px] rounded-lg flex items-center justify-center text-[#ECEFF4] cursor-pointer disabled:opacity-45"
            >
              <Hammer size={13} strokeWidth={1.5} />
            </button>
            <button
              onClick={onStop}
              disabled={!isRunning}
              aria-label="Stop (Shift+F5)"
              title="Stop (Shift+F5)"
              className={`h-[26px] w-[26px] rounded-lg flex items-center justify-center border transition-colors ${
                isRunning
                  ? "bg-[#3B1211] border-[#FF5449]/60 text-[#FF5449] hover:bg-[#4d1715] cursor-pointer"
                  : "bg-[#15181E] border-[#222731] text-[#4B5263] cursor-not-allowed"
              }`}
            >
              <Square size={11} strokeWidth={2} fill={isRunning ? "currentColor" : "none"} />
            </button>
          </div>
        )}

        {/* Layout Toggles */}
        <div className="flex items-center gap-0.5">
          {showWorkspaceControls && (
            <>
              <button
                onClick={onExportProofCard}
                title="Export Proof Card (PNG / Markdown)"
                aria-label="Export Proof Card"
                className="h-[26px] w-[26px] rounded-lg flex items-center justify-center text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028] transition-colors cursor-pointer"
              >
                <Camera size={14} strokeWidth={1.5} />
              </button>
              <button
                onClick={onToggleSidebar}
                title="Toggle Left Sidebar (Ctrl+B)"
                aria-label="Toggle Left Sidebar"
                className={`h-[26px] w-[26px] rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  sidebarOpen
                    ? "text-[#ECEFF4] bg-[#1C2028]"
                    : "text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028]"
                }`}
              >
                <PanelLeft size={14} strokeWidth={1.5} />
              </button>
              <button
                onClick={onToggleDock}
                title="Toggle Bottom Dock (Ctrl+`)"
                aria-label="Toggle Bottom Dock"
                className={`h-[26px] w-[26px] rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  dockOpen
                    ? "text-[#ECEFF4] bg-[#1C2028]"
                    : "text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028]"
                }`}
              >
                <PanelBottom size={14} strokeWidth={1.5} />
              </button>
              <button
                onClick={onToggleSplit}
                title="Toggle Split Side-by-Side (Run Both)"
                aria-label="Toggle Split Editor"
                className={`h-[26px] w-[26px] rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  splitOpen
                    ? "text-[#22C55E] bg-[#003915]"
                    : "text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028]"
                }`}
              >
                <Columns2 size={14} strokeWidth={1.5} />
              </button>
            </>
          )}
          <button
            onClick={onOpenSettings}
            title="Settings (Ctrl+,)"
            aria-label="Settings"
            className="h-[26px] w-[26px] rounded-lg flex items-center justify-center text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028] transition-colors cursor-pointer"
          >
            <Settings size={14} strokeWidth={1.5} />
          </button>
        </div>

        {/* Custom Windows 11 Controls */}
        <div className="flex items-center pl-1 border-l border-[#222731]">
          <button
            onClick={() => win?.minimize()}
            aria-label="Minimize"
            className="h-[28px] w-[32px] rounded-lg flex items-center justify-center text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028] transition-colors cursor-pointer"
          >
            <Minus size={13} strokeWidth={1.5} />
          </button>
          <button
            onClick={() => win?.toggleMaximize()}
            aria-label="Maximize or Restore"
            className="h-[28px] w-[32px] rounded-lg flex items-center justify-center text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028] transition-colors cursor-pointer"
          >
            <Maximize2 size={11} strokeWidth={1.5} />
          </button>
          <button
            onClick={() => win?.close()}
            aria-label="Close"
            className="h-[28px] w-[32px] rounded-lg flex items-center justify-center text-[#7A8294] hover:text-white hover:bg-[#FF5449] transition-colors cursor-pointer"
          >
            <X size={14} strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </header>
  );
}
