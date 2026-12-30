import { useEffect, useMemo, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  Braces,
  Check,
  Copy,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Keyboard,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { LANGUAGE_META, formatBytes } from "../lib/languages";
import {
  DEFAULT_LANG_OPTIONS,
  DEFAULT_SETTINGS,
  type AppSettings,
  type LanguageOptions,
  type ToolchainInfo,
  type VaultProgress,
} from "../lib/types";
import {
  CustomSelect,
  SegmentedControl,
  SettingGroup,
  SettingRow,
  ToggleSwitch,
} from "./settings/controls";

type Category =
  | "general"
  | "editor"
  | "toolchains"
  | "terminal"
  | "diagnostics"
  | "keybindings";

interface SettingsViewProps {
  settings: AppSettings;
  toolchains: ToolchainInfo[];
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onRescanToolchains: () => void;
  onPickPath: () => Promise<string | null>;
  onClose: () => void;
}

const CATEGORY_META: {
  id: Category;
  label: string;
  subtitle: string;
  icon: typeof Sliders;
  keywords: string;
}[] = [
  {
    id: "general",
    label: "General",
    subtitle: "Workspace startup, saving behavior, and default preferences.",
    icon: Sliders,
    keywords: "auto save files lazy lsp restore last workspace reset defaults",
  },
  {
    id: "editor",
    label: "Editor & Fonts",
    subtitle: "Typography, indentation, wrapping, and live code preview.",
    icon: Type,
    keywords: "font family jetbrains maple cascadia consolas size line height tab spaces brackets word wrap",
  },
  {
    id: "toolchains",
    label: "Languages & Toolchains",
    subtitle: "Auto-detected compilers and one-click portable installs in %LOCALAPPDATA%\\PolyForge\\toolchains.",
    icon: Cpu,
    keywords: "c c++ c# dotnet python java jdk gcc g++ vault compiler path standard venv format warnings",
  },
  {
    id: "terminal",
    label: "Terminal & Runner",
    subtitle: "Default interactive ConPTY shell and execution guardrails.",
    icon: Terminal,
    keywords: "powershell cmd git bash shell interactive terminal clear timeout run",
  },
  {
    id: "diagnostics",
    label: "Diagnostics & AI",
    subtitle: "Instant offline plain-English compiler hints and optional AI fallback.",
    icon: Sparkles,
    keywords: "inline error hints plain english rules ai fallback ollama openrouter gemini model api key cache",
  },
  {
    id: "keybindings",
    label: "Keybindings",
    subtitle: "Keyboard shortcuts across PolyForge navigation, editing, and execution.",
    icon: Keyboard,
    keywords: "shortcuts hotkeys ctrl f5 palette save run build debug stop sidebar terminal settings",
  },
];

const KEYBINDINGS: { action: string; keys: string[]; group: string }[] = [
  { action: "Command Palette", keys: ["Ctrl", "K"], group: "Navigation" },
  { action: "Commands Mode", keys: ["Ctrl", "Shift", "P"], group: "Navigation" },
  { action: "Open Folder", keys: ["Ctrl", "O"], group: "Navigation" },
  { action: "New Scratch File", keys: ["Ctrl", "N"], group: "Navigation" },
  { action: "Open Settings", keys: ["Ctrl", ","], group: "Navigation" },
  { action: "Toggle Sidebar", keys: ["Ctrl", "B"], group: "Layout" },
  { action: "Toggle Bottom Dock", keys: ["Ctrl", "`"], group: "Layout" },
  { action: "Save Active File", keys: ["Ctrl", "S"], group: "Editing" },
  { action: "Run Active File", keys: ["Ctrl", "F5"], group: "Execution" },
  { action: "Build Active File", keys: ["Ctrl", "Shift", "B"], group: "Execution" },
  { action: "Stop Execution", keys: ["Shift", "F5"], group: "Execution" },
];

const STANDARD_OPTIONS: Record<string, { value: string; label: string; mono: boolean }[]> = {
  c: [
    { value: "c11", label: "C11", mono: true },
    { value: "c17", label: "C17", mono: true },
    { value: "c23", label: "C23", mono: true },
  ],
  cpp: [
    { value: "c++17", label: "C++17", mono: true },
    { value: "c++20", label: "C++20", mono: true },
    { value: "c++23", label: "C++23", mono: true },
  ],
  csharp: [
    { value: "net8.0", label: ".NET 8", mono: true },
    { value: "net9.0", label: ".NET 9", mono: true },
    { value: "net10.0", label: ".NET 10", mono: true },
  ],
  python: [
    { value: "3.11", label: "Py 3.11", mono: true },
    { value: "3.12", label: "Py 3.12", mono: true },
    { value: "3.13", label: "Py 3.13", mono: true },
  ],
  java: [
    { value: "21", label: "JDK 21", mono: true },
    { value: "22", label: "JDK 22", mono: true },
    { value: "25", label: "JDK 25", mono: true },
  ],
};

function fontCssValue(family: string): string {
  switch (family) {
    case "Maple Mono":
      return '"Maple Mono", "JetBrains Mono", ui-monospace, monospace';
    case "Cascadia Code":
      return '"Cascadia Code", "JetBrains Mono", ui-monospace, monospace';
    case "Consolas":
      return 'Consolas, "JetBrains Mono", ui-monospace, monospace';
    default:
      return '"JetBrains Mono", ui-monospace, monospace';
  }
}

const PROVIDER_PRESETS = [
  { id: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", defaultModel: "google/gemini-2.5-flash" },
  { id: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1", defaultModel: "gpt-4o-mini" },
  { id: "anthropic", label: "Anthropic Claude", baseUrl: "https://api.anthropic.com/v1", defaultModel: "claude-3-5-haiku-latest" },
  { id: "gemini", label: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", defaultModel: "gemini-2.5-flash" },
  { id: "nvidia", label: "NVIDIA NIM", baseUrl: "https://integrate.api.nvidia.com/v1", defaultModel: "nvidia/nemotron-mini-4b-instruct" },
  { id: "groq", label: "Groq", baseUrl: "https://api.groq.com/openai/v1", defaultModel: "llama-3.1-8b-instant" },
  { id: "ollama", label: "Ollama (Local)", baseUrl: "http://localhost:11434/v1", defaultModel: "llama3.2" },
  { id: "custom", label: "Custom OpenAI-Compatible", baseUrl: "http://localhost:8000/v1", defaultModel: "" },
];

interface AiModelItem {
  id: string;
  label: string;
  recommended: boolean;
}

export function SettingsView({
  settings,
  toolchains,
  onUpdateSettings,
  onRescanToolchains,
  onPickPath,
  onClose,
}: SettingsViewProps) {
  const [cat, setCat] = useState<Category>("general");
  const [search, setSearch] = useState("");
  const [savedTick, setSavedTick] = useState(0);
  const [savedVisible, setSavedVisible] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [cacheCleared, setCacheCleared] = useState(false);
  const [keyFilter, setKeyFilter] = useState("");
  const [vaultProgress, setVaultProgress] = useState<Record<string, VaultProgress>>({});
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [clangdStatus, setClangdStatus] = useState<{
    available: boolean;
    version?: string | null;
    serverPath?: string | null;
  } | null>(null);
  const [clangdProg, setClangdProg] = useState<{
    status: string;
    downloaded: number;
    total: number;
    message: string;
  } | null>(null);
  const [clangdErr, setClangdErr] = useState<string | null>(null);
  const [clangdChecking, setClangdChecking] = useState(false);
  const [aiModels, setAiModels] = useState<AiModelItem[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsStatus, setModelsStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [modelSearch, setModelSearch] = useState("");
  const [keyInput, setKeyInput] = useState(settings.aiApiKey || "");
  const [keySaveErr, setKeySaveErr] = useState<string | null>(null);
  const [hasStoredKey, setHasStoredKey] = useState(false);
  const savedTimer = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const currentProvider = settings.aiProvider || "nvidia";
  const currentBaseUrl =
    settings.aiEndpoint ||
    PROVIDER_PRESETS.find((p) => p.id === currentProvider)?.baseUrl ||
    "https://integrate.api.nvidia.com/v1";

  const refreshModels = async (provId = currentProvider, base = currentBaseUrl, key = keyInput) => {
    setModelsLoading(true);
    setModelsStatus(null);
    try {
      const res = await invoke<{
        models: AiModelItem[];
        totalReturned: number;
        filteredCount: number;
      }>("fetch_ai_models", {
        providerId: provId,
        baseUrl: base,
        apiKey: key.trim() ? key.trim() : undefined,
      });
      setAiModels(res.models);
      setModelsStatus({
        ok: true,
        text: `✓ ${res.filteredCount} text models loaded`,
      });
      if (res.models.length > 0 && !res.models.some((m) => m.id === settings.aiModel)) {
        const rec = res.models.find((m) => m.recommended) || res.models[0];
        triggerUpdate({ aiModel: rec.id });
      }
    } catch (e) {
      setModelsStatus({ ok: false, text: String(e) });
    } finally {
      setModelsLoading(false);
    }
  };

  const recheckClangd = () => {
    setClangdChecking(true);
    setClangdErr(null);
    invoke<{ available: boolean; version?: string | null; serverPath?: string | null }>(
      "detect_local_lsp",
      { language: "cpp" }
    )
      .then((res) => setClangdStatus(res))
      .catch((e) => setClangdErr(String(e)))
      .finally(() => setClangdChecking(false));
  };

  useEffect(() => {
    if (cat !== "toolchains") return;
    recheckClangd();
  }, [cat]);

  const handleInstallClangd = async () => {
    setClangdErr(null);
    setClangdProg({
      status: "downloading",
      downloaded: 0,
      total: 0,
      message: "Resolving latest clangd Windows release…",
    });
    const ch = new Channel<{ status: string; downloaded: number; total: number; message: string }>();
    ch.onmessage = (msg) => {
      if (msg.status === "error") {
        setClangdProg(null);
        setClangdErr(msg.message);
      } else {
        setClangdProg(msg);
      }
    };
    try {
      const res = await invoke<{ available: boolean; version?: string | null; serverPath?: string | null }>(
        "install_clangd",
        { onProgress: ch }
      );
      setClangdStatus(res);
      setClangdProg(null);
    } catch (e) {
      setClangdProg(null);
      setClangdErr(String(e));
    }
  };

  useEffect(() => {
    if (cat !== "diagnostics") return;
    invoke<boolean>("has_ai_api_key", { providerId: currentProvider })
      .then((exists) => {
        setHasStoredKey(exists);
        if (exists || currentProvider === "ollama") {
          refreshModels(currentProvider, currentBaseUrl, keyInput);
        }
      })
      .catch(() => {});
  }, [cat, currentProvider]);

  const filteredModels = useMemo(() => {
    const mq = modelSearch.trim().toLowerCase();
    if (!mq) return aiModels;
    return aiModels.filter(
      (m) => m.id.toLowerCase().includes(mq) || m.label.toLowerCase().includes(mq)
    );
  }, [aiModels, modelSearch]);

  // Esc closes Settings cleanly (unless typing in a search input with text)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.activeElement === searchInputRef.current && search) {
          setSearch("");
          return;
        }
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, search]);

  useEffect(() => {
    return () => {
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
    };
  }, []);

  const triggerUpdate = (patch: Partial<AppSettings>) => {
    onUpdateSettings(patch);
    setSavedTick((t) => t + 1);
    setSavedVisible(true);
    if (savedTimer.current) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSavedVisible(false), 1600);
  };

  const getLangOpts = (id: string): LanguageOptions => ({
    ...DEFAULT_LANG_OPTIONS,
    ...(settings.languageOptions?.[id] || {}),
  });

  const updateLangOpt = (id: string, key: keyof LanguageOptions, value: boolean) => {
    const current = getLangOpts(id);
    triggerUpdate({
      languageOptions: {
        ...(settings.languageOptions || {}),
        [id]: { ...current, [key]: value },
      },
    });
  };

  const getStandard = (id: string): string => {
    if (id === "c") return settings.cStandard || "c17";
    if (id === "cpp") return settings.cppStandard || "c++23";
    if (id === "csharp") return settings.csharpTarget || "net10.0";
    if (id === "python") return settings.pythonMode || "3.12";
    return settings.javaVersion || "25";
  };

  const setStandard = (id: string, val: string) => {
    if (id === "c") triggerUpdate({ cStandard: val });
    else if (id === "cpp") triggerUpdate({ cppStandard: val });
    else if (id === "csharp") triggerUpdate({ csharpTarget: val });
    else if (id === "python") triggerUpdate({ pythonMode: val });
    else triggerUpdate({ javaVersion: val });
  };

  const installFromVault = async (id: string) => {
    setVaultError(null);
    const ch = new Channel<VaultProgress>();
    ch.onmessage = (msg) => {
      setVaultProgress((prev) => ({ ...prev, [id]: msg }));
    };
    try {
      await invoke("install_vault_toolchain", { id, onProgress: ch });
      onRescanToolchains();
    } catch (e) {
      setVaultError(String(e));
    }
  };

  const cancelVault = async (id: string) => {
    await invoke("cancel_vault_install", { id });
  };

  const q = search.trim().toLowerCase();
  const isMatch = (text: string) => Boolean(q) && text.toLowerCase().includes(q);

  const matchingCategories = useMemo(() => {
    if (!q) return CATEGORY_META;
    return CATEGORY_META.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.subtitle.toLowerCase().includes(q) ||
        c.keywords.toLowerCase().includes(q)
    );
  }, [q]);

  // Auto-switch to first matching category when searching
  useEffect(() => {
    if (q && matchingCategories.length > 0 && !matchingCategories.some((c) => c.id === cat)) {
      setCat(matchingCategories[0].id);
    }
  }, [q, matchingCategories, cat]);

  const activeMeta = CATEGORY_META.find((c) => c.id === cat) || CATEGORY_META[0];

  const filteredKeybindings = useMemo(() => {
    const kq = (keyFilter || search).trim().toLowerCase();
    if (!kq) return KEYBINDINGS;
    return KEYBINDINGS.filter(
      (k) =>
        k.action.toLowerCase().includes(kq) ||
        k.group.toLowerCase().includes(kq) ||
        k.keys.join("+").toLowerCase().includes(kq)
    );
  }, [keyFilter, search]);

  return (
    <div className="flex-1 flex bg-[#0E1013] overflow-hidden min-h-0">
      {/* Left Settings Sidebar (220px) */}
      <aside className="w-[220px] shrink-0 bg-[#13161C] border-r border-[#222731] flex flex-col">
        <div className="px-3 pt-3 pb-2.5 flex flex-col gap-2.5 border-b border-[#222731]">
          <button
            type="button"
            onClick={onClose}
            className="h-[28px] px-2 -ml-1 rounded-lg flex items-center justify-between text-[12px] font-medium text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028] transition-colors duration-110 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <ArrowLeft size={14} strokeWidth={1.5} />
              Back
            </span>
            <span className="keycap-badge text-[10px]">Esc</span>
          </button>

          <div className="relative">
            <Search
              size={12.5}
              strokeWidth={1.5}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7A8294] pointer-events-none"
            />
            <input
              ref={searchInputRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search settings…"
              className="w-full h-[30px] pl-8 pr-7 rounded-lg bg-[#0D0F12] border border-[#242933] text-[12px] text-[#ECEFF4] placeholder-[#7A8294] focus:outline-none focus:border-[#22C55E] transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#7A8294] hover:text-[#ECEFF4] cursor-pointer"
                aria-label="Clear search"
              >
                <X size={12} strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>

        <nav className="p-2 flex flex-col gap-0.5 overflow-y-auto">
          {matchingCategories.length === 0 ? (
            <div className="px-3 py-4 text-[12px] text-[#7A8294]">No matching settings.</div>
          ) : (
            matchingCategories.map((c) => {
              const Icon = c.icon;
              const active = cat === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCat(c.id)}
                  className={`relative h-[32px] px-2.5 rounded-lg flex items-center gap-2.5 text-[12.5px] transition-colors duration-110 cursor-pointer ${
                    active
                      ? "bg-[#1C2028] text-[#ECEFF4] font-medium"
                      : "text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028]/50"
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-[7px] bottom-[7px] w-[2px] rounded-r bg-[#22C55E]" />
                  )}
                  <Icon
                    size={14}
                    strokeWidth={1.5}
                    className={active ? "text-[#22C55E]" : "text-[#7A8294]"}
                  />
                  <span className="truncate">{c.label}</span>
                </button>
              );
            })
          )}
        </nav>
      </aside>

      {/* Right Scrollable Content Canvas */}
      <main className="flex-1 overflow-y-auto min-h-0">
        <div className="max-w-[760px] mx-auto px-10 pb-24">
          {/* Sticky Category Header */}
          <div className="sticky top-0 z-20 pt-8 pb-5 bg-[#0E1013]/95 backdrop-blur-sm border-b border-[#1A1E26] mb-6 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#ECEFF4]">
                {activeMeta.label}
              </h2>
              <p className="text-[12.5px] text-[#7A8294] mt-1">{activeMeta.subtitle}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0 pt-0.5">
              {/* Quiet auto-fading Saved micro-pill */}
              <div
                aria-live="polite"
                className={`h-[24px] px-2.5 rounded-full bg-[#003915] border border-[#22C55E]/35 flex items-center gap-1.5 text-[11px] font-medium text-[#6BFF8F] transition-all duration-150 ${
                  savedVisible ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-0.5 pointer-events-none"
                }`}
              >
                <svg
                  key={savedTick}
                  width="11"
                  height="11"
                  viewBox="0 0 16 16"
                  fill="none"
                  className="saved-check"
                >
                  <path
                    d="M3 8.5L6.5 12L13 4.5"
                    stroke="#6BFF8F"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Saved
              </div>

              {cat === "toolchains" && (
                <button
                  type="button"
                  onClick={onRescanToolchains}
                  className="keycap-btn h-[28px] px-2.5 rounded-lg text-[11.5px] text-[#ECEFF4] flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw size={12.5} strokeWidth={1.5} />
                  Re-scan All
                </button>
              )}
            </div>
          </div>

          {/* 1. GENERAL */}
          {cat === "general" && (
            <div className="flex flex-col gap-6">
              <SettingGroup title="Appearance & Theme">
                <SettingRow
                  title="3D Cartoon Dark Theme"
                  description="Switch between minimalist Obsidian and glossy floating 3D cartoon panels with a circular wipe transition."
                  highlight={isMatch("theme") || isMatch("cartoon") || isMatch("3d")}
                >
                  <ToggleSwitch
                    label="3D Cartoon Dark Theme"
                    checked={(settings.themeMode || "obsidian") === "cartoon-3d"}
                    onChange={(v) =>
                      triggerUpdate({ themeMode: v ? "cartoon-3d" : "obsidian" })
                    }
                  />
                </SettingRow>
                <div className="px-5 py-4 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => triggerUpdate({ themeMode: "obsidian" })}
                    className={`rounded-xl p-3 text-left border transition-all cursor-pointer ${
                      (settings.themeMode || "obsidian") === "obsidian"
                        ? "bg-[#0D0F12] border-[#22C55E]"
                        : "bg-[#0D0F12] border-[#222731] hover:border-[#323A49]"
                    }`}
                  >
                    <div className="h-[44px] rounded-lg bg-[#0E1013] border border-[#222731] p-2 flex items-center gap-1.5 mb-2">
                      <span className="w-3 h-full rounded bg-[#15181E]" />
                      <span className="flex-1 h-full rounded bg-[#13161C]" />
                      <span className="w-3 h-3 rounded-full bg-[#22C55E]" />
                    </div>
                    <div className="text-[12.5px] font-medium text-[#ECEFF4]">Obsidian Minimal</div>
                    <div className="text-[11px] text-[#8E97A8]">Flat matte precision chrome</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerUpdate({ themeMode: "cartoon-3d" })}
                    className={`rounded-xl p-3 text-left border transition-all cursor-pointer ${
                      settings.themeMode === "cartoon-3d"
                        ? "bg-[#16152B] border-[#A855F7]"
                        : "bg-[#16152B] border-[#28264A] hover:border-[#38BDF8]"
                    }`}
                  >
                    <div className="h-[44px] rounded-lg bg-[#121122] border-2 border-[#07060F] p-2 flex items-center gap-1.5 mb-2">
                      <span className="w-3 h-full rounded bg-[#3B82F6] border border-[#07060F]" />
                      <span className="flex-1 h-full rounded bg-[#1B1A32] border border-[#07060F]" />
                      <span className="w-3 h-3 rounded-full bg-[#34D399] border border-[#07060F]" />
                    </div>
                    <div className="text-[12.5px] font-medium text-[#ECEFF4]">Cartoon 3D Dark</div>
                    <div className="text-[11px] text-[#8E97A8]">Floating glossy arcade panels</div>
                  </button>
                </div>
              </SettingGroup>

              <SettingGroup title="Workspace & Saving">
                <SettingRow
                  title="Auto-save files"
                  description="Save modified buffers automatically before running or switching focus."
                  highlight={isMatch("auto-save") || isMatch("save")}
                >
                  <ToggleSwitch
                    label="Auto-save files"
                    checked={settings.autoSaveFiles ?? settings.autoSaveOnRun}
                    onChange={(v) => triggerUpdate({ autoSaveFiles: v, autoSaveOnRun: v })}
                  />
                </SettingRow>
                {/* Lazy LSP startup toggle hidden until Part 2 real LSP integration */}
                <SettingRow
                  title="Restore last workspace"
                  description="Reopen your previous folder and active tabs on next launch."
                  highlight={isMatch("restore") || isMatch("workspace")}
                >
                  <ToggleSwitch
                    label="Restore last workspace"
                    checked={settings.restoreLastWorkspace ?? true}
                    onChange={(v) => triggerUpdate({ restoreLastWorkspace: v })}
                  />
                </SettingRow>
              </SettingGroup>

              <SettingGroup title="Maintenance">
                <SettingRow
                  title="Reset to Defaults"
                  description="Restore all PolyForge preferences back to factory defaults."
                  highlight={isMatch("reset") || isMatch("defaults")}
                >
                  {!confirmReset ? (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="h-[30px] px-3 rounded-lg text-[12px] text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028] transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw size={13} strokeWidth={1.5} />
                      Reset…
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="keycap-btn h-[28px] px-2.5 rounded-lg text-[11.5px] text-[#ECEFF4] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerUpdate({ ...DEFAULT_SETTINGS });
                          setConfirmReset(false);
                        }}
                        className="h-[28px] px-2.5 rounded-lg text-[11.5px] font-medium bg-[#3B1211] border border-[#FF5449]/45 text-[#FFB4AD] hover:bg-[#4e1817] transition-colors cursor-pointer"
                      >
                        Confirm Reset
                      </button>
                    </div>
                  )}
                </SettingRow>
              </SettingGroup>
            </div>
          )}

          {/* 2. EDITOR & FONTS */}
          {cat === "editor" && (
            <div className="flex flex-col gap-6">
              <SettingGroup title="Typography">
                <SettingRow
                  title="Font family"
                  description="Monospace typeface used across the editor, breadcrumbs, and diffs."
                  highlight={isMatch("font") || isMatch("family")}
                >
                  <CustomSelect
                    ariaLabel="Font family"
                    value={settings.fontFamily || "JetBrains Mono"}
                    onChange={(v) => triggerUpdate({ fontFamily: v })}
                    options={[
                      { value: "JetBrains Mono", label: "JetBrains Mono", mono: true },
                      { value: "Maple Mono", label: "Maple Mono", mono: true },
                      { value: "Cascadia Code", label: "Cascadia Code", mono: true },
                      { value: "Consolas", label: "Consolas", mono: true },
                    ]}
                  />
                </SettingRow>

                <SettingRow
                  title="Font size"
                  description="Base code font size inside the editor canvas."
                  highlight={isMatch("size")}
                >
                  <CustomSelect
                    ariaLabel="Font size"
                    size="sm"
                    value={settings.fontSize}
                    onChange={(v) => triggerUpdate({ fontSize: Number(v) })}
                    options={[12, 13, 14, 15, 16, 18, 20].map((s) => ({
                      value: s,
                      label: `${s} px`,
                      mono: true,
                    }))}
                  />
                </SettingRow>

                <SettingRow
                  title="Line height"
                  description="Vertical breathing room between lines of code."
                  highlight={isMatch("line height")}
                >
                  <SegmentedControl
                    ariaLabel="Line height"
                    value={settings.lineHeight}
                    onChange={(v) => triggerUpdate({ lineHeight: Number(v) })}
                    options={[
                      { value: 1.5, label: "1.5" },
                      { value: 1.65, label: "1.65" },
                      { value: 1.8, label: "1.8" },
                    ]}
                  />
                </SettingRow>

                {/* Live Mini Code Preview */}
                <div className="px-5 py-4 bg-[#0D0F12]/70">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#7A8294]">
                      Live Preview
                    </span>
                    <span className="text-[10.5px] font-mono-tabular text-[#7A8294]">
                      {settings.fontFamily || "JetBrains Mono"} · {settings.fontSize}px · {settings.lineHeight}
                    </span>
                  </div>
                  <div
                    className="rounded-lg bg-[#0E1013] border border-[#222731] px-4 py-3 overflow-x-auto"
                    style={{
                      fontFamily: fontCssValue(settings.fontFamily || "JetBrains Mono"),
                      fontSize: `${settings.fontSize}px`,
                      lineHeight: String(settings.lineHeight),
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    <div>
                      <span className="text-[#4B5263] select-none mr-4">1</span>
                      <span className="text-[#FFB95F]">#include</span>{" "}
                      <span className="text-[#4AE176]">&lt;print&gt;</span>
                    </div>
                    <div>
                      <span className="text-[#4B5263] select-none mr-4">2</span>
                      <span className="text-[#67E8F9]">int</span>{" "}
                      <span className="text-[#ECEFF4]">main() &#123;</span>
                    </div>
                    <div>
                      <span className="text-[#4B5263] select-none mr-4">3</span>
                      <span className="text-[#ECEFF4]">
                        {" ".repeat(settings.tabSize)}std::println(
                      </span>
                      <span className="text-[#4AE176]">&quot;PolyForge ready&quot;</span>
                      <span className="text-[#ECEFF4]">);</span>
                    </div>
                    <div>
                      <span className="text-[#4B5263] select-none mr-4">4</span>
                      <span className="text-[#ECEFF4]">&#125;</span>
                    </div>
                  </div>
                </div>
              </SettingGroup>

              <SettingGroup title="Indentation & Editing">
                <SettingRow
                  title="Tab size"
                  description="Number of spaces equivalent to one indentation level."
                  highlight={isMatch("tab")}
                >
                  <SegmentedControl
                    ariaLabel="Tab size"
                    value={settings.tabSize}
                    onChange={(v) => triggerUpdate({ tabSize: Number(v) })}
                    options={[
                      { value: 2, label: "2 spaces" },
                      { value: 4, label: "4 spaces" },
                    ]}
                  />
                </SettingRow>
                <SettingRow
                  title="Insert spaces"
                  description="Insert space characters when pressing Tab."
                  highlight={isMatch("spaces")}
                >
                  <ToggleSwitch
                    label="Insert spaces"
                    checked={settings.insertSpaces ?? true}
                    onChange={(v) => triggerUpdate({ insertSpaces: v })}
                  />
                </SettingRow>
                <SettingRow
                  title="Auto-close brackets"
                  description="Automatically insert matching quotes, braces, and parentheses."
                  highlight={isMatch("brackets")}
                >
                  <ToggleSwitch
                    label="Auto-close brackets"
                    checked={settings.autoCloseBrackets ?? true}
                    onChange={(v) => triggerUpdate({ autoCloseBrackets: v })}
                  />
                </SettingRow>
                <SettingRow
                  title="Word wrap"
                  description="Wrap long lines cleanly inside the editor viewport."
                  highlight={isMatch("wrap")}
                >
                  <ToggleSwitch
                    label="Word wrap"
                    checked={settings.wordWrap}
                    onChange={(v) => triggerUpdate({ wordWrap: v })}
                  />
                </SettingRow>
              </SettingGroup>
            </div>
          )}

          {/* 3. LANGUAGES & TOOLCHAINS */}
          {cat === "toolchains" && (
            <div className="flex flex-col gap-3">
              {vaultError && (
                <div className="px-4 py-3 rounded-xl bg-[#3B1211] border border-[#FF5449]/40 text-[12px] text-[#FFB4AD]">
                  Vault install failed: {vaultError}
                </div>
              )}

              {/* C/C++ IntelliSense (clangd) Vault-Only Installer Card */}
              <div className="rounded-xl bg-[#13161C] border border-[#222731] overflow-hidden">
                <div className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-[26px] h-[22px] rounded-lg flex items-center justify-center bg-[#1C2028] border border-[#242933] text-[#ECEFF4] shrink-0">
                      <Braces size={13} strokeWidth={1.5} />
                    </span>
                    <span className="text-[13.5px] font-semibold text-[#ECEFF4] truncate">
                      C/C++ IntelliSense (clangd)
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 h-[22px] px-2 rounded-full text-[11px] font-mono-tabular border ${
                        clangdStatus?.available
                          ? "bg-[#003915]/80 border-[#22C55E]/30 text-[#6BFF8F]"
                          : "bg-[#472A00]/80 border-[#F59E0B]/30 text-[#FFDDB8]"
                      }`}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: clangdStatus?.available ? "#22C55E" : "#F59E0B" }}
                      />
                      {clangdChecking
                        ? "Checking…"
                        : clangdStatus?.available
                        ? `Ready${clangdStatus.version ? ` · v${clangdStatus.version}` : ""}${
                            clangdStatus.serverPath?.toLowerCase().includes("\\polyforge\\toolchains\\")
                              ? " · Vault"
                              : " · PATH"
                          }`
                        : "Not Installed"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={clangdChecking}
                      onClick={recheckClangd}
                      title="Re-scan clangd"
                      aria-label="Re-scan clangd"
                      className="keycap-btn h-[28px] w-[28px] rounded-lg flex items-center justify-center text-[#8E97A8] hover:text-[#ECEFF4] cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw size={12.5} strokeWidth={1.5} className={clangdChecking ? "animate-spin" : ""} />
                    </button>
                    <button
                      type="button"
                      disabled={
                        clangdProg?.status === "downloading" ||
                        clangdProg?.status === "extracting"
                      }
                      onClick={handleInstallClangd}
                      className={`h-[28px] px-3 rounded-lg text-[11.5px] flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 ${
                        clangdStatus?.available
                          ? "keycap-btn text-[#ECEFF4]"
                          : "keycap-emerald font-semibold"
                      }`}
                    >
                      <Download size={12} strokeWidth={1.5} />
                      {clangdStatus?.available ? "Reinstall clangd" : "Install clangd"}
                    </button>
                  </div>
                </div>
                <div className="px-5 pb-3 flex items-center gap-2">
                  <div
                    title={clangdStatus?.serverPath || ""}
                    className="flex-1 min-w-0 h-[30px] px-3 rounded-lg bg-[#0D0F12] border border-[#1E232D] flex items-center text-[11.5px] font-mono-tabular text-[#8E97A8]"
                  >
                    <span className="truncate">
                      {clangdStatus?.serverPath ||
                        "Vault-only install: %LOCALAPPDATA%\\PolyForge\\toolchains\\clangd\\ (system PATH unchanged)"}
                    </span>
                  </div>
                </div>
                {clangdErr && (
                  <div className="px-5 pb-3 flex items-center justify-between gap-3 text-[11.5px] text-[#FFB4AD]">
                    <span className="truncate">{clangdErr}</span>
                    <button
                      type="button"
                      onClick={handleInstallClangd}
                      className="keycap-btn h-[24px] px-2 rounded-md text-[11px] text-[#ECEFF4] shrink-0 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}
                {clangdProg &&
                  ["downloading", "extracting"].includes(clangdProg.status) && (
                    <div className="px-5 pb-3 flex flex-col gap-1.5">
                      <div className="flex justify-between text-[11px] font-mono-tabular text-[#8E97A8]">
                        <span>{clangdProg.message}</span>
                        <span>
                          {clangdProg.total > 0
                            ? `${Math.round((clangdProg.downloaded / clangdProg.total) * 100)}%`
                            : formatBytes(clangdProg.downloaded)}
                        </span>
                      </div>
                      <div className="h-[4px] rounded-full bg-[#0D0F12] overflow-hidden">
                        <div
                          className="h-full bg-[#22C55E] transition-all duration-150"
                          style={{
                            width: `${Math.max(
                              5,
                              clangdProg.total > 0
                                ? Math.round((clangdProg.downloaded / clangdProg.total) * 100)
                                : 10
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
              </div>

              {toolchains.map((tc) => {
                const meta = LANGUAGE_META[tc.id as keyof typeof LANGUAGE_META];
                const prog = vaultProgress[tc.id];
                const isDownloading =
                  prog?.status === "downloading" ||
                  prog?.status === "verifying" ||
                  prog?.status === "extracting";
                const pct =
                  prog && prog.total > 0 ? Math.round((prog.downloaded / prog.total) * 100) : 0;
                const fullPath = settings.customPaths[tc.id] || tc.path || "";
                const opts = getLangOpts(tc.id);
                const sourceLabel =
                  tc.source === "vault" ? "Vault" : tc.source === "venv" ? ".venv" : "PATH";

                return (
                  <div
                    key={tc.id}
                    className="rounded-xl bg-[#13161C] border border-[#222731] overflow-hidden"
                  >
                    {/* Header Row */}
                    <div className="px-5 py-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-[26px] h-[22px] rounded-lg flex items-center justify-center text-[10px] font-mono-tabular font-bold text-[#0D0F12] shrink-0"
                          style={{ backgroundColor: meta?.color || "#7A8294" }}
                        >
                          {meta?.badgeText || tc.label.slice(0, 2)}
                        </span>
                        <span className="text-[13.5px] font-semibold text-[#ECEFF4]">
                          {tc.label}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 h-[22px] px-2 rounded-full text-[11px] font-mono-tabular border ${
                            tc.available
                              ? "bg-[#003915]/80 border-[#22C55E]/30 text-[#6BFF8F]"
                              : "bg-[#472A00]/80 border-[#F59E0B]/30 text-[#FFDDB8]"
                          }`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: tc.available ? "#22C55E" : "#F59E0B" }}
                          />
                          <span className="truncate">
                            {tc.available
                              ? `Ready · ${tc.compiler} ${tc.version || ""} · ${sourceLabel}`
                              : "Missing"}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <CustomSelect
                          ariaLabel={`${tc.label} standard`}
                          size="sm"
                          value={getStandard(tc.id)}
                          onChange={(v) => setStandard(tc.id, String(v))}
                          options={STANDARD_OPTIONS[tc.id] || []}
                        />

                        {isDownloading ? (
                          <button
                            type="button"
                            onClick={() => cancelVault(tc.id)}
                            className="keycap-btn h-[28px] px-2.5 rounded-lg text-[11.5px] text-[#FF5449] cursor-pointer"
                          >
                            Cancel
                          </button>
                        ) : tc.available ? (
                          <button
                            type="button"
                            onClick={onRescanToolchains}
                            title="Re-scan toolchain"
                            aria-label={`Re-scan ${tc.label}`}
                            className="keycap-btn h-[28px] w-[28px] rounded-lg flex items-center justify-center text-[#7A8294] hover:text-[#ECEFF4] cursor-pointer"
                          >
                            <RefreshCw size={12.5} strokeWidth={1.5} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => installFromVault(tc.id)}
                            className="keycap-emerald h-[28px] px-3 rounded-lg text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Download size={12} strokeWidth={1.75} />
                            Install (1-Click)
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Path Row (Zero Overflow) */}
                    <div className="px-5 pb-3 flex items-center gap-2">
                      <div
                        title={fullPath || "No executable detected"}
                        className="flex-1 min-w-0 h-[30px] px-3 rounded-lg bg-[#0D0F12] border border-[#1E232D] flex items-center text-[11.5px] font-mono-tabular text-[#7A8294]"
                      >
                        <span className="truncate">
                          {fullPath || "Not detected — click Install (1-Click) or Browse"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const p = await onPickPath();
                          if (p) {
                            triggerUpdate({
                              customPaths: { ...settings.customPaths, [tc.id]: p },
                            });
                          }
                        }}
                        title="Browse executable"
                        aria-label={`Browse ${tc.label} executable`}
                        className="keycap-btn h-[30px] px-2.5 rounded-lg text-[11.5px] text-[#ECEFF4] flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <FolderOpen size={12.5} strokeWidth={1.5} />
                        Browse
                      </button>
                      <button
                        type="button"
                        disabled={!fullPath}
                        onClick={() => {
                          navigator.clipboard.writeText(fullPath).catch(() => {});
                          setCopiedId(tc.id);
                          setTimeout(() => setCopiedId((c) => (c === tc.id ? null : c)), 1400);
                        }}
                        title="Copy path"
                        aria-label={`Copy ${tc.label} path`}
                        className="keycap-btn h-[30px] w-[30px] rounded-lg flex items-center justify-center text-[#7A8294] hover:text-[#ECEFF4] disabled:opacity-35 shrink-0 cursor-pointer"
                      >
                        {copiedId === tc.id ? (
                          <Check size={12.5} strokeWidth={1.75} className="text-[#22C55E]" />
                        ) : (
                          <Copy size={12.5} strokeWidth={1.5} />
                        )}
                      </button>
                    </div>

                    {/* Inline Progress Bar (when downloading from Vault) */}
                    {isDownloading && prog && (
                      <div className="px-5 pb-3 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#7A8294]">
                          <span>{prog.message}</span>
                          <span>
                            {prog.total > 0
                              ? `${pct}% · ${formatBytes(prog.downloaded)} / ${formatBytes(prog.total)}`
                              : formatBytes(prog.downloaded)}
                          </span>
                        </div>
                        <div className="h-[4px] rounded-full bg-[#0D0F12] overflow-hidden">
                          <div
                            className="h-full bg-[#22C55E] transition-all duration-150"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Options Row */}
                    <div className="px-5 py-2.5 bg-[#0D0F12]/45 border-t border-[#1E232D] flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-[#A0A8B8]">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <ToggleSwitch
                          label={`${tc.label} Format on Save`}
                          checked={opts.formatOnSave}
                          onChange={(v) => updateLangOpt(tc.id, "formatOnSave", v)}
                        />
                        <span>Format on Save</span>
                      </label>
                      {/* Per-language Lazy LSP toggle hidden until Part 2 real LSP integration */}
                      {(tc.id === "c" || tc.id === "cpp") && (
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <ToggleSwitch
                            label={`${tc.label} Extra Warnings`}
                            checked={opts.extraWarnings}
                            onChange={(v) => updateLangOpt(tc.id, "extraWarnings", v)}
                          />
                          <span>Extra Warnings</span>
                        </label>
                      )}
                      {tc.id === "python" && (
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <ToggleSwitch
                            label="Python Auto .venv"
                            checked={opts.autoVenv}
                            onChange={(v) => updateLangOpt(tc.id, "autoVenv", v)}
                          />
                          <span>Auto .venv</span>
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 4. TERMINAL & RUNNER */}
          {cat === "terminal" && (
            <div className="flex flex-col gap-6">
              <SettingGroup title="Interactive Terminal">
                <SettingRow
                  title="Default shell"
                  description="Shell profile spawned inside the embedded Windows ConPTY terminal."
                  highlight={isMatch("shell") || isMatch("powershell") || isMatch("cmd")}
                >
                  <SegmentedControl
                    ariaLabel="Default shell"
                    value={settings.defaultShell}
                    onChange={(v) => triggerUpdate({ defaultShell: String(v) })}
                    options={[
                      { value: "powershell", label: "PowerShell" },
                      { value: "cmd", label: "CMD" },
                      { value: "gitbash", label: "Git Bash" },
                    ]}
                  />
                </SettingRow>
                <SettingRow
                  title="Run in interactive terminal"
                  description="Send program execution to the live ConPTY shell for interactive stdin."
                  highlight={isMatch("interactive")}
                >
                  <ToggleSwitch
                    label="Run in interactive terminal"
                    checked={settings.runInInteractiveTerminal ?? false}
                    onChange={(v) => triggerUpdate({ runInInteractiveTerminal: v })}
                  />
                </SettingRow>
                <SettingRow
                  title="Clear terminal before run"
                  description="Wipe previous output automatically when launching a new run."
                  highlight={isMatch("clear")}
                >
                  <ToggleSwitch
                    label="Clear terminal before run"
                    checked={settings.clearTerminalBeforeRun ?? false}
                    onChange={(v) => triggerUpdate({ clearTerminalBeforeRun: v })}
                  />
                </SettingRow>
              </SettingGroup>

              <SettingGroup title="Execution Safety">
                <SettingRow
                  title="Execution timeout"
                  description="Terminate runaway processes inside the Win32 Job Object after this limit."
                  highlight={isMatch("timeout")}
                >
                  <CustomSelect
                    ariaLabel="Execution timeout"
                    size="sm"
                    value={settings.executionTimeoutSec ?? 15}
                    onChange={(v) => triggerUpdate({ executionTimeoutSec: Number(v) })}
                    options={[
                      { value: 5, label: "5 sec", mono: true },
                      { value: 15, label: "15 sec", mono: true },
                      { value: 30, label: "30 sec", mono: true },
                      { value: 60, label: "60 sec", mono: true },
                    ]}
                  />
                </SettingRow>
              </SettingGroup>
            </div>
          )}

          {/* 5. DIAGNOSTICS & AI */}
          {cat === "diagnostics" && (
            <div className="flex flex-col gap-6">
              <SettingGroup title="Inline Compiler Hints">
                <SettingRow
                  title="Inline plain-English hints"
                  description="Display 1-line fix hints at the end of offending lines in CodeMirror."
                  highlight={isMatch("hints") || isMatch("plain")}
                >
                  <span className="h-[22px] px-2 rounded-full bg-[#1C2028] border border-[#242933] text-[10.5px] font-mono-tabular text-[#6BFF8F] flex items-center mr-2">
                    63 rules
                  </span>
                  <ToggleSwitch
                    label="Inline plain-English hints"
                    checked={settings.inlineErrorHints}
                    onChange={(v) => triggerUpdate({ inlineErrorHints: v })}
                  />
                </SettingRow>
                <SettingRow
                  title="Floating AI Hint on Terminal Errors"
                  description="Show a compact Hint pill in the terminal dock whenever a compile or runtime error occurs."
                  highlight={isMatch("floating") || isMatch("terminal")}
                >
                  <ToggleSwitch
                    label="Floating AI Hint on Terminal Errors"
                    checked={settings.terminalAiHintEnabled ?? true}
                    onChange={(v) => triggerUpdate({ terminalAiHintEnabled: v })}
                  />
                </SettingRow>
              </SettingGroup>

              <SettingGroup title="AI Provider & Model Discovery">
                <SettingRow
                  title="Provider"
                  description="Selecting a preset auto-fills its OpenAI-compatible or Anthropic base URL."
                >
                  <CustomSelect
                    ariaLabel="AI Provider"
                    value={currentProvider}
                    onChange={(v) => {
                      const preset = PROVIDER_PRESETS.find((p) => p.id === v);
                      triggerUpdate({
                        aiProvider: String(v),
                        aiEndpoint: preset?.baseUrl || currentBaseUrl,
                        aiModel: preset?.defaultModel || "",
                      });
                      setAiModels([]);
                      setModelsStatus(null);
                      setKeyInput("");
                      setKeySaveErr(null);
                    }}
                    options={PROVIDER_PRESETS.map((p) => ({
                      value: p.id,
                      label: p.label,
                    }))}
                  />
                </SettingRow>

                <SettingRow
                  title="Base URL"
                  description="Auto-filled from preset; editable for custom endpoints."
                >
                  <input
                    value={currentBaseUrl}
                    onChange={(e) => triggerUpdate({ aiEndpoint: e.target.value })}
                    className="w-[290px] h-[30px] px-3 rounded-lg bg-[#0D0F12] border border-[#242933] text-[11.5px] font-mono-tabular text-[#ECEFF4] focus:outline-none focus:border-[#22C55E]"
                  />
                </SettingRow>

                <SettingRow
                  title="API Key"
                  description={
                    hasStoredKey
                      ? "Stored securely in OS keyring or environment variable."
                      : "Stored securely in your OS keyring (never logged or committed)."
                  }
                >
                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex items-center">
                        <input
                          type={showApiKey ? "text" : "password"}
                          value={keyInput}
                          onChange={(e) => setKeyInput(e.target.value)}
                          onBlur={() => {
                            if (keyInput.trim()) {
                              invoke("save_ai_api_key", {
                                providerId: currentProvider,
                                apiKey: keyInput.trim(),
                              })
                                .then(() => {
                                  setKeySaveErr(null);
                                  setHasStoredKey(true);
                                  refreshModels(currentProvider, currentBaseUrl, keyInput.trim());
                                })
                                .catch((err) => {
                                  setKeySaveErr(`Failed to save API key: ${String(err)}`);
                                });
                            }
                          }}
                          placeholder={hasStoredKey ? "•••••••• (saved in keyring)" : "Paste API key…"}
                          className="w-[235px] h-[30px] pl-3 pr-8 rounded-lg bg-[#0D0F12] border border-[#242933] text-[12px] font-mono-tabular text-[#ECEFF4] focus:outline-none focus:border-[#22C55E]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowApiKey((v) => !v)}
                          className="absolute right-2 text-[#7A8294] hover:text-[#ECEFF4] cursor-pointer"
                          aria-label={showApiKey ? "Hide API key" : "Show API key"}
                        >
                          {showApiKey ? <EyeOff size={13} /> : <Eye size={13} />}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={modelsLoading}
                        onClick={() => refreshModels()}
                        title="Refresh live text-only models"
                        aria-label="Refresh Models"
                        className="keycap-btn h-[30px] w-[30px] rounded-lg flex items-center justify-center text-[#7A8294] hover:text-[#ECEFF4] cursor-pointer disabled:opacity-50"
                      >
                        {modelsLoading ? (
                          <Loader2 size={13} className="animate-spin text-[#22C55E]" />
                        ) : (
                          <RefreshCw size={13} strokeWidth={1.5} />
                        )}
                      </button>
                    </div>
                    {keySaveErr && (
                      <span className="text-[11px] font-mono-tabular px-2 py-0.5 rounded-full bg-[#3B1211] text-[#FFB4AD]">
                        {keySaveErr}
                      </span>
                    )}
                    {modelsStatus && (
                      <span
                        className={`text-[11px] font-mono-tabular px-2 py-0.5 rounded-full ${
                          modelsStatus.ok
                            ? "bg-[#003915]/80 text-[#6BFF8F]"
                            : "bg-[#3B1211] text-[#FFB4AD]"
                        }`}
                      >
                        {modelsStatus.text}
                      </span>
                    )}
                  </div>
                </SettingRow>

                <div className="px-5 py-4 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-[#ECEFF4]">Hint Model</div>
                      <div className="text-[12px] text-[#7A8294] mt-0.5">
                        Strictly filtered to text/chat models. Fast mini/flash models are tagged Recommended.
                      </div>
                    </div>
                    <span className="text-[11px] font-mono-tabular text-[#6BFF8F] bg-[#003915]/70 border border-[#22C55E]/25 px-2 py-0.5 rounded-full truncate max-w-[260px]">
                      {settings.aiModel || "Select a model"}
                    </span>
                  </div>

                  {aiModels.length > 0 && (
                    <div className="flex flex-col gap-2">
                      <div className="relative">
                        <Search
                          size={12}
                          strokeWidth={1.5}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7A8294]"
                        />
                        <input
                          value={modelSearch}
                          onChange={(e) => setModelSearch(e.target.value)}
                          placeholder="Filter text-only models…"
                          className="w-full h-[28px] pl-7 pr-2.5 rounded-lg bg-[#0D0F12] border border-[#222731] text-[11.5px] text-[#ECEFF4] placeholder-[#7A8294] focus:outline-none focus:border-[#22C55E]"
                        />
                      </div>
                      <div className="max-h-[190px] overflow-y-auto rounded-lg bg-[#0D0F12] border border-[#222731] divide-y divide-[#1A1E26]">
                        {filteredModels.slice(0, 60).map((m) => {
                          const active = m.id === settings.aiModel;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => triggerUpdate({ aiModel: m.id })}
                              className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[11.5px] cursor-pointer transition-colors ${
                                active
                                  ? "bg-[#1C2028] text-[#ECEFF4]"
                                  : "text-[#A0A8B8] hover:bg-[#15181E] hover:text-[#ECEFF4]"
                              }`}
                            >
                              <span className="font-mono-tabular truncate">{m.id}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {m.recommended && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-[#003915] border border-[#22C55E]/35 text-[9.5px] font-medium text-[#6BFF8F]">
                                    Recommended
                                  </span>
                                )}
                                {active && <Check size={12.5} className="text-[#22C55E]" />}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <SettingRow
                  title="Diagnostic explanation cache"
                  description="Clear cached AI hints so fresh explanations are requested."
                >
                  <button
                    type="button"
                    onClick={() => {
                      invoke("clear_ai_hint_cache").catch(() => {});
                      setCacheCleared(true);
                      setTimeout(() => setCacheCleared(false), 1600);
                    }}
                    className="h-[28px] px-2.5 rounded-lg text-[11.5px] text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028] transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    {cacheCleared ? (
                      <>
                        <Check size={12.5} className="text-[#22C55E]" />
                        <span className="text-[#6BFF8F]">Cleared</span>
                      </>
                    ) : (
                      <>
                        <Trash2 size={12.5} strokeWidth={1.5} />
                        Clear Cache
                      </>
                    )}
                  </button>
                </SettingRow>
              </SettingGroup>
            </div>
          )}

          {/* 6. KEYBINDINGS */}
          {cat === "keybindings" && (
            <div className="flex flex-col gap-4">
              <div className="relative">
                <Search
                  size={13}
                  strokeWidth={1.5}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7A8294]"
                />
                <input
                  value={keyFilter}
                  onChange={(e) => setKeyFilter(e.target.value)}
                  placeholder="Filter shortcuts by action or key…"
                  className="w-full h-[34px] pl-9 pr-3 rounded-lg bg-[#13161C] border border-[#222731] text-[12.5px] text-[#ECEFF4] placeholder-[#7A8294] focus:outline-none focus:border-[#22C55E]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {filteredKeybindings.map((kb) => (
                  <div
                    key={kb.action}
                    className="px-4 py-3 rounded-xl bg-[#13161C] border border-[#222731] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-[#ECEFF4] truncate">
                        {kb.action}
                      </div>
                      <div className="text-[10.5px] text-[#7A8294] mt-0.5">{kb.group}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {kb.keys.map((k, i) => (
                        <span key={i} className="keycap-badge text-[10.5px] px-1.5 py-[3px]">
                          {k}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
