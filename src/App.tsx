import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as dialogOpen, save as dialogSave } from "@tauri-apps/plugin-dialog";
import {
  Camera,
  Check,
  ChevronRight,
  Copy,
  FileCode2,
  Files,
  FolderGit2,
  Play,
  Search,
  Settings,
  X,
  Zap,
} from "lucide-react";
import { TitleBar } from "./components/TitleBar";
import { WelcomeLaunchpad } from "./components/WelcomeLaunchpad";
import { CodeEditor } from "./components/CodeEditor";
import { ExplorerPane } from "./components/ExplorerPane";
import { SearchPane } from "./components/SearchPane";
import { GitPane } from "./components/GitPane";
import { SplitDiffView } from "./components/SplitDiffView";
import { TerminalPane, type TerminalPaneHandle } from "./components/TerminalPane";
import { CommandPalette, type PaletteCommand } from "./components/CommandPalette";
import { SettingsView } from "./components/SettingsView";
import { TestsDrawer } from "./components/TestsDrawer";
import { DebugPane } from "./components/DebugPane";
import { FloatingHintButton } from "./components/FloatingHintButton";
import { CustomSelect } from "./components/settings/controls";
import type { WorkspaceSymbol } from "./editor/intellisense/engine";
import { applyThemeWithWipe } from "./lib/themeTransition";
import {
  CheckmarkDraw,
  NumberOdometer,
  ToastStack,
  type ToastItem,
} from "./components/ui/MotionPrimitives";
import {
  baseName,
  detectLanguageFromPath,
  dirName,
  formatBytes,
  formatDuration,
  isRunnableLanguage,
  LANGUAGE_META,
} from "./lib/languages";
import { buildMarkdownRepro, renderProofCardPng } from "./lib/proofCard";
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type CompilerDiagnostic,
  type DockTab,
  type ExecutionMetrics,
  type FileEntry,
  type GitRepoStatus,
  type LanguageId,
  type OpenTab,
  type RailView,
  type RecentWorkspace,
  type RunBothResult,
  type RunStreamEvent,
  type TestCase,
  type TestCaseResult,
  type ToolchainInfo,
} from "./lib/types";

export default function App() {
  const [workspaceRoot, setWorkspaceRoot] = useState<string | null>(null);
  const [mode, setMode] = useState<"welcome" | "workspace" | "settings">("welcome");
  const [railView, setRailView] = useState<RailView>("explorer");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(228);
  const [dockOpen, setDockOpen] = useState(true);
  const [dockHeight, setDockHeight] = useState(210);
  const [dockTab, setDockTab] = useState<DockTab>("terminal");

  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [allFiles, setAllFiles] = useState<string[]>([]);
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string | null>(null);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [jumpToLine, setJumpToLine] = useState<{ line: number; seq: number } | null>(null);

  const [recents, setRecents] = useState<RecentWorkspace[]>([]);
  const [toolchains, setToolchains] = useState<ToolchainInfo[]>([]);
  const [workspaceSymbols, setWorkspaceSymbols] = useState<WorkspaceSymbol[]>([]);
  const terminalRef = useRef<TerminalPaneHandle>(null);
  const [tabDragPath, setTabDragPath] = useState<string | null>(null);
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; path: string } | null>(null);
  const [lspLabel, setLspLabel] = useState<string>("IntelliSense · Local");
  const [lspTitle, setLspTitle] = useState<string>("");
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [gitStatus, setGitStatus] = useState<GitRepoStatus | null>(null);

  // Palette & Debug
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteTab, setPaletteTab] = useState<"files" | "commands">("files");
  const [_debugActive, setDebugActive] = useState(false);

  // Execution X-Ray
  const [isRunning, setIsRunning] = useState(false);
  const [interactiveRunning, setInteractiveRunning] = useState(false);
  const [outputLog, setOutputLog] = useState("");
  const [lastMetrics, setLastMetrics] = useState<ExecutionMetrics | null>(null);
  const [diagnostics, setDiagnostics] = useState<CompilerDiagnostic[]>([]);
  const outputRef = useRef<HTMLDivElement>(null);
  const stickyBottomRef = useRef(true);

  // Batch Tests
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [testResults, setTestResults] = useState<TestCaseResult[]>([]);
  const [testsRunning, setTestsRunning] = useState(false);

  // Split Side-by-Side ("Run Both")
  const [splitOpen, setSplitOpen] = useState(false);
  const [rightTabPath, setRightTabPath] = useState<string | null>(null);
  const [compareStdin, setCompareStdin] = useState("");
  const [bothResult, setBothResult] = useState<RunBothResult | null>(null);
  const [bothRunning, setBothRunning] = useState(false);

  // Proof Card Modal & Depth-Stacked Toast Deck
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingClose, setPendingClose] = useState<
    | { kind: "tab"; path: string; name: string }
    | { kind: "window"; count: number }
    | null
  >(null);
  const tabsRef = useRef<OpenTab[]>(tabs);
  tabsRef.current = tabs;

  const resizeRef = useRef<{ kind: "sidebar" | "dock"; start: number; orig: number } | null>(null);

  const showToast = useCallback((msg: string, variant: "success" | "error" = "success") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, message: msg, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, variant === "error" ? 4200 : 2800);
  }, []);

  const activeTab = useMemo(
    () => tabs.find((t) => t.path === activeTabPath) || null,
    [tabs, activeTabPath]
  );
  const rightTab = useMemo(
    () => tabs.find((t) => t.path === rightTabPath) || activeTab,
    [tabs, rightTabPath, activeTab]
  );

  const activeLanguage: LanguageId = activeTab ? activeTab.language : "text";
  const activeToolchain = useMemo(
    () => toolchains.find((t) => t.id === activeLanguage),
    [toolchains, activeLanguage]
  );

  const refreshToolchains = useCallback(
    (ws?: string | null) => {
      invoke<ToolchainInfo[]>("detect_toolchains", {
        workspaceRoot: ws ?? workspaceRoot ?? undefined,
        customPaths: settings.customPaths || undefined,
      })
        .then(setToolchains)
        .catch(() => {});
    },
    [workspaceRoot, settings.customPaths]
  );

  const getLangStandard = useCallback(
    (lang: string): string | undefined => {
      if (lang === "c") return settings.cStandard || "c17";
      if (lang === "cpp") return settings.cppStandard || "c++23";
      return undefined;
    },
    [settings.cStandard, settings.cppStandard]
  );

  const refreshExplorer = useCallback(async (root: string) => {
    const [tree, flat] = await Promise.all([
      invoke<FileEntry[]>("list_dir_tree", { root, maxDepth: 5 }),
      invoke<string[]>("list_workspace_files", { root }),
    ]);
    setEntries(tree);
    setAllFiles(flat);
  }, []);

  const refreshGit = useCallback(async (root: string) => {
    const st = await invoke<GitRepoStatus>("git_status", { cwd: root }).catch(() => null);
    setGitStatus(st);
  }, []);

  // Boot: load state & detect toolchains
  useEffect(() => {
    invoke<{ recentWorkspaces: RecentWorkspace[]; settings: Partial<AppSettings> }>("load_app_state")
      .then((data) => {
        setRecents(data.recentWorkspaces || []);
        if (data.settings && typeof data.settings === "object") {
          const merged = { ...DEFAULT_SETTINGS, ...data.settings };
          setSettings(merged);
          document.documentElement.dataset.theme = merged.themeMode || "obsidian";
        }
      })
      .catch(() => {});
    refreshToolchains(null);
  }, []);

  // Resizable splitter drag listeners
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!resizeRef.current) return;
      if (resizeRef.current.kind === "sidebar") {
        const next = Math.max(160, Math.min(420, resizeRef.current.orig + (e.clientX - resizeRef.current.start)));
        setSidebarWidth(next);
      } else {
        const next = Math.max(110, Math.min(480, resizeRef.current.orig - (e.clientY - resizeRef.current.start)));
        setDockHeight(next);
      }
    };
    const onUp = () => {
      resizeRef.current = null;
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  const openWorkspace = useCallback(
    async (root: string) => {
      setWorkspaceRoot(root);
      setMode("workspace");
      await refreshExplorer(root);
      refreshGit(root);
      refreshToolchains(root);
      invoke<RecentWorkspace[]>("record_recent_workspace", { path: root })
        .then(setRecents)
        .catch(() => {});
      invoke<TestCase[]>("load_test_cases", { workspaceRoot: root })
        .then(setTestCases)
        .catch(() => {});
      invoke<WorkspaceSymbol[]>("index_workspace_symbols", { root })
        .then(setWorkspaceSymbols)
        .catch(() => {});
    },
    [refreshExplorer, refreshGit, refreshToolchains]
  );

  // Honest status bar LSP label: only switches to server name once CodeEditor's live LSP session initializes
  useEffect(() => {
    if (activeLanguage !== "c" && activeLanguage !== "cpp") {
      setLspLabel("IntelliSense · Local");
    }
  }, [activeLanguage]);

  const openFile = useCallback(
    async (filePath: string, jumpLine?: number, focusEditor?: boolean) => {
      const existing = tabs.find((t) => t.path === filePath && !t.isDiff);
      if (existing) {
        setActiveTabPath(filePath);
        setMode("workspace");
        if (jumpLine) setJumpToLine({ line: jumpLine, seq: Date.now() });
        else if (focusEditor) setJumpToLine({ line: 1, seq: Date.now() });
        return;
      }
      const data = await invoke<{
        path: string;
        content: string;
        eol: string;
        isBinary?: boolean;
        hasBom?: boolean;
        isReadOnly?: boolean;
      }>("read_file_content", { path: filePath });
      const tab: OpenTab = {
        path: data.path,
        name: baseName(data.path),
        content: data.content,
        savedContent: data.content,
        eol: data.eol,
        hasBom: data.hasBom,
        isReadOnly: data.isReadOnly,
        language: detectLanguageFromPath(data.path),
        isBinary: data.isBinary,
      };
      setTabs((prev) => [...prev, tab]);
      setActiveTabPath(data.path);
      if (!rightTabPath) setRightTabPath(data.path);
      setMode("workspace");
      if (jumpLine) setJumpToLine({ line: jumpLine, seq: Date.now() });
      else if (focusEditor) setJumpToLine({ line: 1, seq: Date.now() });
    },
    [tabs, rightTabPath]
  );

  const saveTab = useCallback(
    async (tab: OpenTab | null) => {
      if (!tab || tab.isDiff || tab.isBinary || tab.isReadOnly) return;
      let content = tab.content;
      if (settings.formatOnSave) {
        content = content
          .split("\n")
          .map((l) => l.trimEnd())
          .join("\n");
      }
      await invoke("write_file_content", {
        path: tab.path,
        content,
        eol: tab.eol,
        hasBom: Boolean(tab.hasBom),
      });
      // Keep any keystrokes typed while the async save was in flight!
      setTabs((prev) =>
        prev.map((t) =>
          t.path === tab.path ? { ...t, savedContent: content } : t
        )
      );
      if (workspaceRoot) refreshGit(workspaceRoot);
    },
    [settings.formatOnSave, workspaceRoot, refreshGit]
  );

  const pickFolder = useCallback(async (): Promise<string | null> => {
    const sel = await dialogOpen({ directory: true, multiple: false });
    return typeof sel === "string" ? sel : null;
  }, []);

  const pickFile = useCallback(async (): Promise<string | null> => {
    const sel = await dialogOpen({ directory: false, multiple: false });
    return typeof sel === "string" ? sel : null;
  }, []);

  const handleOpenFolder = useCallback(async () => {
    const folder = await pickFolder();
    if (folder) await openWorkspace(folder);
  }, [pickFolder, openWorkspace]);

  const handleOpenScratch = useCallback(
    async (lang: string) => {
      const filePath = await invoke<string>("create_scratch_file", { language: lang });
      const dir = dirName(filePath);
      setWorkspaceRoot(dir);
      await refreshExplorer(dir);
      await openFile(filePath);
      refreshToolchains(dir);
    },
    [refreshExplorer, openFile, refreshToolchains]
  );

  const activeDiagnostics = useMemo(() => {
    if (!activeTab) return [];
    const norm = (p: string) => p.replace(/\\/g, "/").toLowerCase();
    const tabNorm = norm(activeTab.path);
    const tabBase = norm(activeTab.name);
    return diagnostics.filter((d) => {
      if (!d.file) return true;
      const df = norm(d.file);
      return df === tabNorm || tabNorm.endsWith(`/${df}`) || df.endsWith(`/${tabBase}`) || df === tabBase;
    });
  }, [diagnostics, activeTab]);

  const handleDiagnosticClick = useCallback(
    async (d: CompilerDiagnostic) => {
      if (d.file) {
        const isAbs = /^[a-zA-Z]:[\\/]/.test(d.file) || d.file.startsWith("/");
        const target = isAbs
          ? d.file
          : workspaceRoot
          ? `${workspaceRoot.replace(/[\\/]+$/, "")}\\${d.file.replace(/\//g, "\\")}`
          : d.file;
        await openFile(target);
      }
      setJumpToLine({ line: d.line, seq: Date.now() });
    },
    [workspaceRoot, openFile]
  );

  const handleRun = useCallback(async () => {
    if (!activeTab || !isRunnableLanguage(activeTab.language)) {
      showToast("Open a C, C++, C#, Python, or Java file to run.");
      return;
    }
    if (settings.autoSaveOnRun && activeTab.content !== activeTab.savedContent) {
      await saveTab(activeTab);
    }
    const ws = workspaceRoot || dirName(activeTab.path);
    const timeoutSecs = settings.executionTimeoutSec || 15;
    const useInteractive = Boolean(settings.runInInteractiveTerminal);

    setIsRunning(true);
    setInteractiveRunning(false);
    setDockOpen(true);
    setDiagnostics([]);

    if (!useInteractive) {
      // Non-interactive Win32 Job Object execution -> streams into Output tab
      setDockTab("output");
      setOutputLog(settings.clearTerminalBeforeRun ? "" : `Running ${activeTab.name}…\n`);
      const channel = new Channel<RunStreamEvent>();
      channel.onmessage = (ev) => {
        if (ev.stream === "stdout" || ev.stream === "stderr" || ev.stream === "system") {
          if (ev.text) setOutputLog((prev) => prev + ev.text);
        }
        if (ev.diagnostics) {
          setDiagnostics(ev.diagnostics);
        }
        if (ev.metrics) {
          setLastMetrics(ev.metrics);
        }
      };
      try {
        const metrics = await invoke<ExecutionMetrics>("run_code", {
          filePath: activeTab.path,
          language: activeTab.language,
          workspaceRoot: ws,
          customPath: settings.customPaths?.[activeTab.language] || undefined,
          standard: getLangStandard(activeTab.language),
          timeoutSecs,
          onEvent: channel,
        });
        setLastMetrics(metrics);
        setDiagnostics(metrics.diagnostics || []);
        if (metrics.timedOut) {
          setOutputLog((prev) => prev + `\n[Timed out after ${timeoutSecs}s]\n`);
        }
        if (
          metrics.exitCode !== 0 &&
          metrics.diagnostics?.some((d) => d.severity.toLowerCase() !== "warning")
        ) {
          setDockTab("problems");
        }
      } catch (e) {
        setOutputLog((prev) => prev + `\n[Error] ${String(e)}\n`);
      } finally {
        setIsRunning(false);
      }
      return;
    }

    // Interactive ConPTY Terminal execution
    setDockTab("output");
    setOutputLog(`Building ${activeTab.name}…\n`);

    try {
      const metrics = await invoke<ExecutionMetrics>("build_code", {
        filePath: activeTab.path,
        language: activeTab.language,
        workspaceRoot: ws,
        customPath: settings.customPaths?.[activeTab.language] || undefined,
        standard: getLangStandard(activeTab.language),
      });
      setLastMetrics(metrics);
      setDiagnostics(metrics.diagnostics || []);
      if (metrics.exitCode !== 0) {
        setOutputLog((prev) => prev + metrics.stderr);
        if (metrics.diagnostics?.some((d) => d.severity.toLowerCase() !== "warning")) {
          setDockTab("problems");
        }
        return;
      }

      // Build succeeded — execute directly inside the real interactive UTF-8 ConPTY Terminal
      const shell = settings.defaultShell || "powershell";
      const isCmd = shell === "cmd";
      const isBash = shell === "gitbash";
      const quotePs = (p: string) => `'${p.replace(/'/g, "''")}'`;
      const quoteCmd = (p: string) => `"${p}"`;
      const quoteBash = (p: string) => `'${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`;
      const q = (p: string) => (isCmd ? quoteCmd(p) : isBash ? quoteBash(p) : quotePs(p));
      const resolvedExe =
        settings.customPaths?.[activeTab.language] ||
        (activeToolchain?.available && activeToolchain.path ? activeToolchain.path : "");

      let runCmd = "";
      if (activeTab.language === "c" || activeTab.language === "cpp") {
        const stem = activeTab.name.replace(/\.[^.]+$/, "");
        const binPath = `${ws.replace(/[\\/]+$/, "")}\\.polyforge\\build\\${activeTab.language}\\${stem}.exe`;
        runCmd = isCmd || isBash ? q(binPath) : `& ${q(binPath)}`;
      } else if (activeTab.language === "python") {
        const py = resolvedExe || "python";
        runCmd = isCmd || isBash ? `${q(py)} -u ${q(activeTab.path)}` : `& ${q(py)} -u ${q(activeTab.path)}`;
      } else if (activeTab.language === "csharp") {
        const dn = resolvedExe || "dotnet";
        runCmd =
          isCmd || isBash
            ? `${q(dn)} run --nologo ${q(activeTab.path)}`
            : `& ${q(dn)} run --nologo ${q(activeTab.path)}`;
      } else if (activeTab.language === "java") {
        const jv = resolvedExe || "java";
        runCmd = isCmd || isBash ? `${q(jv)} ${q(activeTab.path)}` : `& ${q(jv)} ${q(activeTab.path)}`;
      }

      setOutputLog((prev) => prev + (metrics.stderr || "") + "Build succeeded. Running in Terminal…\n");
      setDockTab("terminal");
      setInteractiveRunning(true);
      await terminalRef.current?.waitUntilReadyAndRun(runCmd, Boolean(settings.clearTerminalBeforeRun));
    } catch (e) {
      setOutputLog((prev) => prev + `\n[Error] ${String(e)}\n`);
    } finally {
      setIsRunning(false);
    }
  }, [
    activeTab,
    activeToolchain,
    settings.autoSaveOnRun,
    settings.clearTerminalBeforeRun,
    settings.customPaths,
    settings.defaultShell,
    settings.executionTimeoutSec,
    settings.runInInteractiveTerminal,
    getLangStandard,
    saveTab,
    workspaceRoot,
    showToast,
  ]);

  const handleBuild = useCallback(async () => {
    if (!activeTab || !isRunnableLanguage(activeTab.language)) return;
    if (activeTab.content !== activeTab.savedContent) await saveTab(activeTab);
    setIsRunning(true);
    setDockOpen(true);
    setDockTab("output");
    setOutputLog(`Building ${activeTab.name}…\n`);
    try {
      const metrics = await invoke<ExecutionMetrics>("build_code", {
        filePath: activeTab.path,
        language: activeTab.language,
        workspaceRoot: workspaceRoot || dirName(activeTab.path),
        customPath: settings.customPaths?.[activeTab.language] || undefined,
        standard: getLangStandard(activeTab.language),
      });
      setLastMetrics(metrics);
      setDiagnostics(metrics.diagnostics || []);
      setOutputLog((prev) => prev + metrics.stdout + metrics.stderr);
    } finally {
      setIsRunning(false);
    }
  }, [activeTab, saveTab, workspaceRoot, settings.customPaths, getLangStandard]);

  const handleStop = useCallback(() => {
    if (interactiveRunning) {
      terminalRef.current?.sendInterrupt();
      setInteractiveRunning(false);
    }
    invoke("stop_execution").catch(() => {});
    setIsRunning(false);
    setDebugActive(false);
  }, [interactiveRunning]);

  const handleEject = useCallback(async () => {
    if (!activeTab || !workspaceRoot) return;
    try {
      const msg = await invoke<string>("eject_project", {
        filePath: activeTab.path,
        language: activeTab.language,
        workspaceRoot,
        overwrite: false,
      });
      showToast(`Ejected: ${baseName(msg)}`);
      refreshExplorer(workspaceRoot);
    } catch (e) {
      const errStr = String(e);
      if (errStr.startsWith("EXISTS:")) {
        const fname = errStr.slice("EXISTS:".length);
        const ok = window.confirm(`${fname} already exists. Overwrite it?`);
        if (ok) {
          const msg = await invoke<string>("eject_project", {
            filePath: activeTab.path,
            language: activeTab.language,
            workspaceRoot,
            overwrite: true,
          });
          showToast(`Overwrote: ${baseName(msg)}`);
          refreshExplorer(workspaceRoot);
        }
      } else {
        showToast(errStr, "error");
      }
    }
  }, [activeTab, workspaceRoot, refreshExplorer, showToast]);

  const handleRunTests = useCallback(async () => {
    if (!activeTab || !workspaceRoot) return;
    if (activeTab.content !== activeTab.savedContent) await saveTab(activeTab);
    setTestsRunning(true);
    try {
      const res = await invoke<TestCaseResult[]>("run_batch_tests", {
        filePath: activeTab.path,
        language: activeTab.language,
        workspaceRoot,
        cases: testCases,
        customPath: settings.customPaths?.[activeTab.language] || undefined,
        standard: getLangStandard(activeTab.language),
      });
      setTestResults(res);
    } catch (e) {
      showToast(`Test run failed: ${String(e)}`);
    } finally {
      setTestsRunning(false);
    }
  }, [activeTab, workspaceRoot, testCases, saveTab, showToast, settings.customPaths, getLangStandard]);

  const handleRunBoth = useCallback(async () => {
    if (!activeTab || !rightTab || !workspaceRoot) return;
    setBothRunning(true);
    try {
      const res = await invoke<RunBothResult>("run_both_compare", {
        leftPath: activeTab.path,
        leftLang: activeTab.language,
        rightPath: rightTab.path,
        rightLang: rightTab.language,
        workspaceRoot,
        stdinData: compareStdin,
        customPaths: settings.customPaths || undefined,
        standards: {
          c: settings.cStandard || "c17",
          cpp: settings.cppStandard || "c++23",
        },
      });
      setBothResult(res);
    } finally {
      setBothRunning(false);
    }
  }, [activeTab, rightTab, workspaceRoot, compareStdin, settings.customPaths, settings.cStandard, settings.cppStandard]);

  const handleExportProofCard = useCallback(async () => {
    if (!activeTab) return;
    const url = await renderProofCardPng({
      fileName: activeTab.name,
      language: activeTab.language,
      code: activeTab.content,
      metrics: lastMetrics,
    });
    setProofPreviewUrl(url);
  }, [activeTab, lastMetrics]);

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        if (patch.themeMode && patch.themeMode !== prev.themeMode) {
          applyThemeWithWipe(patch.themeMode);
        }
        // Never persist raw API keys into state.json (OS keyring only)
        const safe = { ...next, aiApiKey: "" };
        invoke("save_app_settings", { settings: safe }).catch(() => {});
        return next;
      });
    },
    []
  );

  // Refresh Git branch & status on window focus
  useEffect(() => {
    const onFocus = () => {
      if (workspaceRoot) refreshGit(workspaceRoot);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [workspaceRoot, refreshGit]);

  // Smart auto-scroll Output dock unless user manually scrolled up
  useEffect(() => {
    const el = outputRef.current;
    if (el && stickyBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [outputLog, isRunning]);

  const forceRemoveTab = useCallback((path: string) => {
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.path === path);
      const rest = prev.filter((t) => t.path !== path);
      setActiveTabPath((curr) => {
        if (curr !== path) return curr;
        if (rest.length === 0) return null;
        return rest[Math.min(idx, rest.length - 1)].path;
      });
      return rest;
    });
  }, []);

  const requestCloseTab = useCallback(
    (path: string) => {
      const target = tabsRef.current.find((t) => t.path === path);
      if (target && !target.isDiff && !target.isBinary && !target.isReadOnly && target.content !== target.savedContent) {
        setPendingClose({ kind: "tab", path: target.path, name: target.name });
        return;
      }
      forceRemoveTab(path);
    },
    [forceRemoveTab]
  );

  // Intercept window close when there are unsaved changes
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    try {
      const win = getCurrentWindow();
      win
        .onCloseRequested((event) => {
          const dirtyCount = tabsRef.current.filter(
            (t) => !t.isDiff && !t.isBinary && !t.isReadOnly && t.content !== t.savedContent
          ).length;
          if (dirtyCount > 0) {
            event.preventDefault();
            setPendingClose({ kind: "window", count: dirtyCount });
          }
        })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});
    } catch {
      // browser preview fallback
    }
    return () => {
      unlisten?.();
    };
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteTab("files");
        setPaletteOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        setPaletteTab("commands");
        setPaletteOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        handleOpenFolder();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n" && !e.shiftKey) {
        e.preventDefault();
        handleOpenScratch("cpp");
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && !e.shiftKey) {
        e.preventDefault();
        saveTab(activeTab);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "w" && activeTabPath) {
        e.preventDefault();
        requestCloseTab(activeTabPath);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b" && !e.shiftKey) {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key === "`") {
        e.preventDefault();
        setDockOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        setMode("settings");
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        updateSettings({ fontSize: Math.min(28, settings.fontSize + 1) });
      } else if ((e.ctrlKey || e.metaKey) && e.key === "-") {
        e.preventDefault();
        updateSettings({ fontSize: Math.max(10, settings.fontSize - 1) });
      } else if ((e.ctrlKey || e.metaKey) && e.key === "0") {
        e.preventDefault();
        updateSettings({ fontSize: 14 });
      } else if ((e.ctrlKey || e.metaKey) && e.key === "F5") {
        e.preventDefault();
        handleRun();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        handleBuild();
      } else if (e.shiftKey && e.key === "F5") {
        e.preventDefault();
        handleStop();
      }
    };
    window.addEventListener("keydown", onKey);
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      if (e.deltaY < 0) {
        updateSettings({ fontSize: Math.min(28, settings.fontSize + 1) });
      } else if (e.deltaY > 0) {
        updateSettings({ fontSize: Math.max(10, settings.fontSize - 1) });
      }
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", onWheel);
    };
  }, [handleOpenFolder, handleOpenScratch, handleRun, handleBuild, handleStop, settings.fontSize, updateSettings]);

  const commands: PaletteCommand[] = useMemo(
    () => [
      { id: "run", label: "Run Active File", shortcut: "Ctrl+F5", action: handleRun },
      { id: "build", label: "Build Active File", shortcut: "Ctrl+Shift+B", action: handleBuild },
      { id: "open-folder", label: "Open Folder", shortcut: "Ctrl+O", action: handleOpenFolder },
      { id: "split", label: "Toggle Side-by-Side (Run Both)", action: () => setSplitOpen((v) => !v) },
      { id: "eject", label: "Eject Project (CMakeLists / .csproj / pom.xml)", action: handleEject },
      { id: "proof", label: "Export Proof Card (PNG / Markdown)", action: handleExportProofCard },
      {
        id: "theme-3d",
        label: "Toggle 3D Cartoon Theme",
        action: () =>
          updateSettings({
            themeMode: settings.themeMode === "cartoon-3d" ? "obsidian" : "cartoon-3d",
          }),
      },
      { id: "settings", label: "Open Settings", shortcut: "Ctrl+,", action: () => setMode("settings") },
      { id: "welcome", label: "Go to Welcome Launchpad", action: () => setMode("welcome") },
    ],
    [handleRun, handleBuild, handleOpenFolder, handleEject, handleExportProofCard]
  );

  // Extract breadcrumb segments
  const breadcrumbs = useMemo(() => {
    if (!activeTab) return [];
    const rel =
      workspaceRoot && activeTab.path.startsWith(workspaceRoot)
        ? activeTab.path.slice(workspaceRoot.length).replace(/^[\\/]/, "")
        : activeTab.name;
    return rel.split(/[\\/]/);
  }, [activeTab, workspaceRoot]);

  const ejectLabel =
    activeLanguage === "c" || activeLanguage === "cpp"
      ? "CMakeLists.txt"
      : activeLanguage === "csharp"
        ? ".csproj"
        : activeLanguage === "java"
          ? "pom.xml"
          : null;

  return (
    <div className="pf-app-shell h-screen w-screen flex flex-col bg-[#0D0F12] text-[#ECEFF4] overflow-hidden">
      {/* 42px Frameless Windows 11 Title Bar */}
      <TitleBar
        workspaceName={workspaceRoot ? baseName(workspaceRoot) : null}
        branch={gitStatus?.isRepo ? gitStatus.branch || null : null}
        dirty={Boolean(gitStatus?.dirty)}
        activeLanguage={activeLanguage}
        activeToolchain={activeToolchain}
        isRunning={isRunning || interactiveRunning}
        showWorkspaceControls={mode === "workspace"}
        sidebarOpen={sidebarOpen}
        dockOpen={dockOpen}
        splitOpen={splitOpen}
        onOpenFolder={handleOpenFolder}
        onGoWelcome={() => setMode("welcome")}
        onOpenPalette={() => {
          setPaletteTab("files");
          setPaletteOpen(true);
        }}
        onRun={handleRun}
        onDebug={() => {}}
        onBuild={handleBuild}
        onStop={handleStop}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onToggleDock={() => setDockOpen((v) => !v)}
        onToggleSplit={() => setSplitOpen((v) => !v)}
        onOpenSettings={() => setMode((m) => (m === "settings" ? "workspace" : "settings"))}
        onExportProofCard={handleExportProofCard}
      />

      {/* Debug Floating Control Pill hidden until Part 2 real DAP adapter */}

      {/* Main Content Area */}
      {mode === "welcome" ? (
        <WelcomeLaunchpad
          recents={recents}
          toolchains={toolchains}
          onNewFile={() => handleOpenScratch("cpp")}
          onOpenFolder={handleOpenFolder}
          onCreateProject={async (name, parent) => {
            const projPath = await invoke<string>("create_new_project", { name, parentDir: parent });
            await openWorkspace(projPath);
          }}
          onPickFolder={pickFolder}
          onCloneRepo={async (url, dest) => {
            const cloned = await invoke<string>("git_clone", { url, destDir: dest });
            await openWorkspace(cloned);
          }}
          onOpenRecent={openWorkspace}
          onRemoveRecent={async (p) => {
            const updated = await invoke<RecentWorkspace[]>("remove_recent_workspace", { path: p });
            setRecents(updated);
          }}
          onOpenToolchainSettings={() => setMode("settings")}
          onOpenScratch={handleOpenScratch}
        />
      ) : mode === "settings" ? (
        <SettingsView
          settings={settings}
          toolchains={toolchains}
          onUpdateSettings={updateSettings}
          onRescanToolchains={() => refreshToolchains(workspaceRoot)}
          onPickPath={pickFile}
          onClose={() => setMode(workspaceRoot ? "workspace" : "welcome")}
        />
      ) : (
        <div className="pf-workspace-body flex-1 flex min-h-0 overflow-hidden">
          {/* Slim 44px Left Icon Rail */}
          <nav className="pf-rail w-[44px] shrink-0 bg-[#13161C] border-r border-[#222731] flex flex-col items-center justify-between py-2">
            <div className="flex flex-col items-center gap-1">
              {[
                { id: "explorer" as RailView, icon: Files, label: "Explorer" },
                { id: "search" as RailView, icon: Search, label: "Search" },
                { id: "git" as RailView, icon: FolderGit2, label: "Source Control" },
              ].map((item) => {
                const Icon = item.icon;
                const active = sidebarOpen && railView === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (active) setSidebarOpen(false);
                      else {
                        setRailView(item.id);
                        setSidebarOpen(true);
                      }
                    }}
                    title={item.label}
                    aria-label={item.label}
                    className={`relative w-[32px] h-[32px] rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                      active
                        ? "bg-[#1C2028] text-[#ECEFF4]"
                        : "text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028]/60"
                    }`}
                  >
                    {active && (
                      <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r bg-[#22C55E]" />
                    )}
                    <Icon size={16} strokeWidth={1.5} />
                    {item.id === "git" && gitStatus?.files.length ? (
                      <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#F59E0B]" />
                    ) : null}
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => setMode("settings")}
              title="Settings (Ctrl+,)"
              aria-label="Settings"
              className="w-[32px] h-[32px] rounded-lg flex items-center justify-center text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028]/60 transition-colors cursor-pointer"
            >
              <Settings size={16} strokeWidth={1.5} />
            </button>
          </nav>

          {/* Collapsible Left Drawer */}
          {sidebarOpen && (
            <>
              <aside
                style={{ width: sidebarWidth }}
                className="pf-sidebar shrink-0 min-h-0 flex flex-col bg-[#15181E] border-r border-[#222731] overflow-hidden"
              >
                {railView === "explorer" && (
                  <ExplorerPane
                    root={workspaceRoot}
                    entries={entries}
                    activePath={activeTabPath}
                    themeMode={settings.themeMode || "obsidian"}
                    onOpenFile={(p, focusEditor) => openFile(p, undefined, focusEditor)}
                    onRefresh={() => workspaceRoot && refreshExplorer(workspaceRoot)}
                    onCreate={(path, isDir) => invoke<string>("create_entry", { path, isDir })}
                    onRename={async (oldPath, newPath) => {
                      await invoke<string>("rename_entry", { oldPath, newPath });
                      const oldLower = oldPath.toLowerCase();
                      const remap = (p: string): string => {
                        const pl = p.toLowerCase();
                        if (pl === oldLower) return newPath;
                        if (pl.startsWith(`${oldLower}\\`) || pl.startsWith(`${oldLower}/`)) {
                          return `${newPath}${p.slice(oldPath.length)}`;
                        }
                        return p;
                      };
                      setTabs((prev) =>
                        prev.map((t) => {
                          const np = remap(t.path);
                          return np !== t.path
                            ? {
                                ...t,
                                path: np,
                                name: baseName(np),
                                language: detectLanguageFromPath(np),
                              }
                            : t;
                        })
                      );
                      setActiveTabPath((curr) => (curr ? remap(curr) : curr));
                      setRightTabPath((curr) => (curr ? remap(curr) : curr));
                    }}
                    onMove={async (sourcePath, targetDir) => {
                      const moved = await invoke<string>("move_entry", { sourcePath, targetDir });
                      const oldLower = sourcePath.toLowerCase();
                      const remap = (p: string): string => {
                        const pl = p.toLowerCase();
                        if (pl === oldLower) return moved;
                        if (pl.startsWith(`${oldLower}\\`) || pl.startsWith(`${oldLower}/`)) {
                          return `${moved}${p.slice(sourcePath.length)}`;
                        }
                        return p;
                      };
                      setTabs((prev) =>
                        prev.map((t) => {
                          const np = remap(t.path);
                          return np !== t.path ? { ...t, path: np, name: baseName(np) } : t;
                        })
                      );
                      setActiveTabPath((curr) => (curr ? remap(curr) : curr));
                      setRightTabPath((curr) => (curr ? remap(curr) : curr));
                    }}
                    onDelete={async (p) => {
                      await invoke("delete_entry", { path: p });
                      const pLower = p.toLowerCase();
                      const isUnder = (tp: string) => {
                        const tl = tp.toLowerCase();
                        return tl === pLower || tl.startsWith(`${pLower}\\`) || tl.startsWith(`${pLower}/`);
                      };
                      setTabs((prev) => prev.filter((t) => !isUnder(t.path)));
                      setActiveTabPath((curr) => (curr && isUnder(curr) ? null : curr));
                      setRightTabPath((curr) => (curr && isUnder(curr) ? null : curr));
                    }}
                    onReveal={(p) => invoke("reveal_in_explorer", { path: p })}
                    onOpenFolder={handleOpenFolder}
                    onError={(msg) => showToast(msg, "error")}
                  />
                )}
                {railView === "search" && (
                  <SearchPane
                    root={workspaceRoot}
                    onJumpToMatch={(p, line) => openFile(p, line)}
                  />
                )}
                {railView === "git" && (
                  <GitPane
                    root={workspaceRoot}
                    status={gitStatus}
                    onRefresh={() => workspaceRoot && refreshGit(workspaceRoot)}
                    onStage={async (rel) => {
                      if (!workspaceRoot) return;
                      await invoke("git_stage", { cwd: workspaceRoot, path: rel });
                      refreshGit(workspaceRoot);
                    }}
                    onUnstage={async (rel) => {
                      if (!workspaceRoot) return;
                      await invoke("git_unstage", { cwd: workspaceRoot, path: rel });
                      refreshGit(workspaceRoot);
                    }}
                    onCommit={async (msg) => {
                      if (!workspaceRoot) return;
                      await invoke("git_commit", { cwd: workspaceRoot, message: msg });
                      showToast("Committed changes");
                      refreshGit(workspaceRoot);
                    }}
                    onInit={async () => {
                      if (!workspaceRoot) return;
                      await invoke("git_init", { cwd: workspaceRoot });
                      refreshGit(workspaceRoot);
                    }}
                    onOpenDiff={async (rel) => {
                      if (!workspaceRoot) return;
                      const pair = await invoke<{ original: string; modified: string; path: string }>(
                        "git_diff_content",
                        { cwd: workspaceRoot, relPath: rel }
                      );
                      const diffKey = `diff:${pair.path}`;
                      setTabs((prev) => [
                        ...prev.filter((t) => t.path !== diffKey),
                        {
                          path: diffKey,
                          name: `${baseName(pair.path)} (Diff)`,
                          content: pair.modified,
                          savedContent: pair.modified,
                          eol: "LF",
                          language: detectLanguageFromPath(pair.path),
                          isDiff: true,
                          diffOriginal: pair.original,
                        },
                      ]);
                      setActiveTabPath(diffKey);
                    }}
                  />
                )}
                {railView === "debug" && (
                  <DebugPane active={_debugActive} onStart={() => setDebugActive(true)} />
                )}
              </aside>
              <div
                onMouseDown={(e) => {
                  resizeRef.current = { kind: "sidebar", start: e.clientX, orig: sidebarWidth };
                }}
                className="w-[3px] -ml-[1px] z-10 cursor-col-resize hover:bg-[#22C55E]/60 transition-colors"
              />
            </>
          )}

          {/* Center Editor + Bottom Dock */}
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
            {/* 34px Tab Bar (smooth horizontal mouse-wheel scroll) */}
            <div
              onWheel={(e) => {
                if (e.deltaY !== 0) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}
              className="h-[34px] shrink-0 bg-[#15181E] border-b border-[#222731] flex items-center overflow-x-auto overflow-y-hidden"
            >
              {tabs.map((tab) => {
                const isActive = tab.path === activeTabPath;
                const isDirty = !tab.isDiff && tab.content !== tab.savedContent;
                const meta = LANGUAGE_META[tab.language];
                return (
                  <div
                    key={tab.path}
                    draggable
                    onDragStart={(e) => {
                      setTabDragPath(tab.path);
                      e.dataTransfer.setData("text/polyforge-tab", tab.path);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => setTabDragPath(null)}
                    onDragOver={(e) => {
                      if (!tabDragPath || tabDragPath === tab.path) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const src = e.dataTransfer.getData("text/polyforge-tab") || tabDragPath;
                      setTabDragPath(null);
                      if (!src || src === tab.path) return;
                      setTabs((prev) => {
                        const fromIdx = prev.findIndex((t) => t.path === src);
                        const toIdx = prev.findIndex((t) => t.path === tab.path);
                        if (fromIdx < 0 || toIdx < 0) return prev;
                        const next = [...prev];
                        const [moved] = next.splice(fromIdx, 1);
                        next.splice(toIdx, 0, moved);
                        return next;
                      });
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setTabMenu({ x: e.clientX, y: e.clientY, path: tab.path });
                    }}
                    onClick={() => setActiveTabPath(tab.path)}
                    onAuxClick={(e) => {
                      if (e.button === 1) {
                        e.preventDefault();
                        requestCloseTab(tab.path);
                      }
                    }}
                    className={`group h-full px-3 flex items-center gap-2 border-r border-[#222731] text-[12px] cursor-pointer shrink-0 transition-colors ${
                      isActive
                        ? "pf-tab-active bg-[#0E1013] text-[#ECEFF4] border-t-2"
                        : "bg-[#15181E] text-[#7A8294] hover:text-[#ECEFF4] border-t-2 border-t-transparent"
                    }`}
                    style={isActive ? { borderTopColor: meta.color } : undefined}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span>{tab.name}</span>
                    {isDirty ? (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] group-hover:hidden" />
                    ) : null}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        requestCloseTab(tab.path);
                      }}
                      className={`p-0.5 rounded hover:bg-[#242933] text-[#7A8294] hover:text-[#ECEFF4] cursor-pointer ${
                        isDirty ? "hidden group-hover:flex" : "flex"
                      }`}
                    >
                      <X size={11} />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* 24px Breadcrumbs + Eject Action */}
            {activeTab && (
              <div className="h-[24px] shrink-0 px-3 bg-[#0E1013] border-b border-[#1A1E26] flex items-center justify-between text-[11px] font-mono-tabular text-[#7A8294]">
                <div className="flex items-center gap-1 min-w-0 truncate">
                  {breadcrumbs.map((seg, i) => (
                    <span key={i} className="flex items-center gap-1">
                      {i > 0 && <ChevronRight size={11} className="text-[#4B5263]" />}
                      <span className={i === breadcrumbs.length - 1 ? "text-[#ECEFF4]" : ""}>
                        {seg}
                      </span>
                    </span>
                  ))}
                </div>
                {ejectLabel && (
                  <button
                    onClick={handleEject}
                    className="text-[10.5px] text-[#7A8294] hover:text-[#22C55E] transition-colors cursor-pointer"
                    title={`Eject project to ${ejectLabel}`}
                  >
                    Eject → {ejectLabel}
                  </button>
                )}
              </div>
            )}

            {/* Split Side-by-Side "Run Both" Banner */}
            {splitOpen && (
              <div className="px-3 py-1.5 bg-[#13161C] border-b border-[#222731] flex items-center justify-between gap-3 text-[11.5px]">
                <div className="flex items-center gap-2">
                  <Zap size={13} className="text-[#22C55E]" />
                  <span className="font-medium text-[#ECEFF4]">Polyglot Compare</span>
                  <input
                    value={compareStdin}
                    onChange={(e) => setCompareStdin(e.target.value)}
                    placeholder="Shared stdin…"
                    className="h-[22px] w-[160px] px-2 rounded bg-[#0D0F12] border border-[#242933] text-[11px] font-mono-tabular text-[#ECEFF4] focus:outline-none focus:border-[#22C55E]"
                  />
                  <CustomSelect
                    ariaLabel="Compare right pane file"
                    size="sm"
                    value={rightTabPath || ""}
                    onChange={(v) => setRightTabPath(String(v))}
                    options={tabs
                      .filter((t) => !t.isDiff)
                      .map((t) => ({ value: t.path, label: `Right: ${t.name}` }))}
                  />
                </div>
                <div className="flex items-center gap-2">
                  {bothResult && (
                    <>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-mono-tabular ${
                          bothResult.outputsMatch
                            ? "bg-[#003915] text-[#6BFF8F]"
                            : "bg-[#3B1211] text-[#FFB4AD]"
                        }`}
                      >
                        {bothResult.outputsMatch ? "Outputs Match ✓" : "Diff Detected"}
                      </span>
                      <span className="text-[11px] font-mono-tabular text-[#ECEFF4]">
                        {bothResult.summary}
                      </span>
                    </>
                  )}
                  <button
                    disabled={bothRunning}
                    onClick={handleRunBoth}
                    className="keycap-emerald h-[24px] px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Play size={10} fill="currentColor" />
                    {bothRunning ? "Running…" : "Run Both"}
                  </button>
                </div>
              </div>
            )}

            {/* Editor Canvas */}
            <div className="pf-editor-panel flex-1 min-h-0 flex overflow-hidden">
              {!activeTab ? (
                <div className="flex-1 bg-[#0E1013] flex flex-col items-center justify-center gap-4 text-center px-6">
                  <div className="text-[15px] font-semibold text-[#ECEFF4]">PolyForge</div>
                  <div className="flex flex-wrap items-center justify-center gap-3 text-[12px] text-[#7A8294]">
                    <span className="flex items-center gap-1.5"><span className="keycap-badge">Ctrl+K</span> Command Palette</span>
                    <span className="flex items-center gap-1.5"><span className="keycap-badge">Ctrl+O</span> Open Folder</span>
                    <span className="flex items-center gap-1.5"><span className="keycap-badge">Ctrl+N</span> New Scratch File</span>
                  </div>
                </div>
              ) : activeTab.isBinary ? (
                <div className="flex-1 bg-[#0E1013] flex flex-col items-center justify-center gap-2 text-center px-6">
                  <div className="text-[13.5px] font-medium text-[#ECEFF4]">Binary file — cannot display in editor</div>
                  <div className="text-[12px] font-mono-tabular text-[#8E97A8]">{activeTab.name}</div>
                </div>
              ) : activeTab.isDiff ? (
                <SplitDiffView
                  filePath={activeTab.path}
                  original={activeTab.diffOriginal || ""}
                  modified={activeTab.content}
                />
              ) : (
                <>
                  <div className="flex-1 min-w-0 h-full">
                    <CodeEditor
                      docKey={activeTab.path}
                      value={activeTab.content}
                      language={activeTab.language}
                      themeMode={settings.themeMode || "obsidian"}
                      readOnly={Boolean(activeTab.isReadOnly)}
                      fontSize={settings.fontSize}
                      lineHeight={settings.lineHeight}
                      tabSize={settings.tabSize}
                      wordWrap={settings.wordWrap}
                      diagnostics={activeDiagnostics}
                      inlineHintsEnabled={settings.inlineErrorHints}
                      workspaceSymbols={workspaceSymbols}
                      workspaceRoot={workspaceRoot || undefined}
                      standard={getLangStandard(activeTab.language)}
                      jumpToLine={jumpToLine}
                      onLspStatusChange={(connected, name, error) => {
                        setLspLabel(
                          connected && name
                            ? `IntelliSense · ${name}`
                            : error
                            ? "IntelliSense · Local (!)"
                            : "IntelliSense · Local"
                        );
                        setLspTitle(connected ? `${name} connected` : error || "Using local IntelliSense engine");
                      }}
                      onChange={(val) =>
                        setTabs((prev) =>
                          prev.map((t) => (t.path === activeTab.path ? { ...t, content: val } : t))
                        )
                      }
                      onCursorChange={(line, col) => setCursor({ line, col })}
                      onSave={() => saveTab(activeTab)}
                    />
                  </div>
                  {splitOpen && rightTab && !rightTab.isDiff && (
                    <div className="flex-1 min-w-0 h-full border-l border-[#222731]">
                      <CodeEditor
                        docKey={rightTab.path}
                        value={rightTab.content}
                        language={rightTab.language}
                        themeMode={settings.themeMode || "obsidian"}
                        readOnly={Boolean(rightTab.isReadOnly)}
                        fontSize={settings.fontSize}
                        lineHeight={settings.lineHeight}
                        tabSize={settings.tabSize}
                        wordWrap={settings.wordWrap}
                        onChange={(val) =>
                          setTabs((prev) =>
                            prev.map((t) => (t.path === rightTab.path ? { ...t, content: val } : t))
                          )
                        }
                        onSave={() => saveTab(rightTab)}
                      />
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Bottom Dock */}
            {/* Bottom Dock (kept mounted so ConPTY shell survives closing/switching tabs) */}
            <>
                {dockOpen && (
                <div
                  onMouseDown={(e) => {
                    resizeRef.current = { kind: "dock", start: e.clientY, orig: dockHeight };
                  }}
                  className="h-[3px] -mt-[1px] z-10 cursor-row-resize hover:bg-[#22C55E]/60 transition-colors"
                />
                )}
                <div
                  style={dockOpen ? { height: dockHeight } : undefined}
                  className={`pf-dock-panel shrink-0 bg-[#13161C] border-t border-[#222731] flex flex-col overflow-hidden ${
                    dockOpen ? "" : "hidden"
                  }`}
                >
                  <div className="h-[28px] pl-2.5 pr-3 border-b border-[#222731] flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-1 shrink-0">
                      {(
                        [
                          { id: "terminal", label: "Terminal" },
                          { id: "output", label: "Output" },
                          { id: "problems", label: `Problems${diagnostics.length ? ` (${diagnostics.length})` : ""}` },
                          { id: "tests", label: `Tests${testCases.length ? ` (${testCases.length})` : ""}` },
                        ] as { id: DockTab; label: string }[]
                      ).map((t) => (
                        <button
                          key={t.id}
                          onClick={() => setDockTab(t.id)}
                          className={`h-[22px] px-2 rounded-lg text-[11.5px] transition-colors cursor-pointer ${
                            dockTab === t.id
                              ? "bg-[#1C2028] text-[#ECEFF4] font-medium"
                              : "text-[#7A8294] hover:text-[#ECEFF4]"
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    {/* Live Execution X-Ray Telemetry Strip with Number Odometer & Checkmark Draw */}
                    {lastMetrics && (
                      <div className="flex items-center gap-2 pr-2 text-[11px] font-mono-tabular text-[#8E97A8] shrink-0 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          Compile <NumberOdometer value={formatDuration(lastMetrics.compileMs)} />
                        </span>
                        <span>·</span>
                        <span className="text-[#ECEFF4] inline-flex items-center gap-1">
                          Run <NumberOdometer value={formatDuration(lastMetrics.runMs)} />
                          {typeof lastMetrics.runDeltaPct === "number" && (
                            <span
                              className={
                                lastMetrics.runDeltaPct <= 0 ? "text-[#22C55E] ml-0.5" : "text-[#F59E0B] ml-0.5"
                              }
                            >
                              ({lastMetrics.runDeltaPct > 0 ? "+" : ""}
                              {lastMetrics.runDeltaPct.toFixed(0)}%)
                            </span>
                          )}
                        </span>
                        <span>·</span>
                        <NumberOdometer value={formatBytes(lastMetrics.peakMemoryBytes)} />
                        <span>·</span>
                        <span
                          className={`inline-flex items-center gap-1 ${
                            lastMetrics.exitCode === 0 ? "text-[#22C55E]" : "text-[#FF5449]"
                          }`}
                        >
                          {lastMetrics.exitCode === 0 && (
                            <CheckmarkDraw size={11} color="#22C55E" />
                          )}
                          Exit <NumberOdometer value={String(lastMetrics.exitCode)} />
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="relative flex-1 min-h-0 overflow-hidden">
                    <FloatingHintButton
                      visible={
                        Boolean(settings.terminalAiHintEnabled ?? true) &&
                        !isRunning &&
                        Boolean(lastMetrics && lastMetrics.exitCode !== 0)
                      }
                      providerId={settings.aiProvider || "nvidia"}
                      baseUrl={settings.aiEndpoint || "https://integrate.api.nvidia.com/v1"}
                      model={settings.aiModel || "nvidia/nemotron-mini-4b-instruct"}
                      language={activeLanguage}
                      errorOutput={lastMetrics?.stderr || outputLog}
                      sourceCode={activeTab?.content || ""}
                    />
                    <div className={dockTab === "terminal" ? "h-full w-full" : "hidden"}>
                      <TerminalPane
                        ref={terminalRef}
                        cwd={workspaceRoot}
                        defaultShell={settings.defaultShell}
                        themeMode={settings.themeMode || "obsidian"}
                      />
                    </div>
                    {dockTab === "output" && (
                      <div
                        ref={outputRef}
                        onScroll={(e) => {
                          const el = e.currentTarget;
                          stickyBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 36;
                        }}
                        className="h-full overflow-auto p-3 text-[12px] font-mono-tabular text-[#ECEFF4] bg-[#0D0F12] flex flex-col justify-between gap-2 cursor-text"
                      >
                        <div className="flex items-start justify-between gap-2 flex-1 min-h-0">
                          <pre className="whitespace-pre-wrap select-text leading-[1.55] flex-1">
                            {outputLog || "Press Play (Ctrl+F5) to compile and run interactively in the Terminal."}
                          </pre>
                          {(outputLog || lastMetrics) && !isRunning && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOutputLog("");
                                setLastMetrics(null);
                                setDiagnostics([]);
                              }}
                              className="keycap-btn h-[22px] px-2 rounded-lg text-[10.5px] font-ui text-[#8E97A8] hover:text-[#ECEFF4] shrink-0 cursor-pointer"
                              title="Clear output and dismiss stale error hint"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {dockTab === "problems" && (
                      <div className="h-full overflow-y-auto bg-[#0D0F12] divide-y divide-[#1A1E26]">
                        {diagnostics.length === 0 ? (
                          <div className="p-3 text-[12px] text-[#7A8294]">No compiler errors or warnings.</div>
                        ) : (
                          diagnostics.map((d, i) => (
                            <button
                              key={i}
                              onClick={() => handleDiagnosticClick(d)}
                              className="w-full px-3 py-2 text-left hover:bg-[#1C2028] flex flex-col gap-0.5 cursor-pointer"
                            >
                              <div className="flex items-center gap-2 text-[11.5px] font-mono-tabular">
                                <span
                                  className={d.severity === "warning" ? "text-[#F59E0B]" : "text-[#FF5449]"}
                                >
                                  {d.severity.toUpperCase()}
                                </span>
                                <span className="text-[#7A8294]">
                                  Ln {d.line}, Col {d.column}
                                </span>
                                <span className="text-[#ECEFF4] truncate">{d.message}</span>
                              </div>
                              <div className="text-[11.5px] text-[#6BFF8F]">↳ {d.plainHint}</div>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                    {dockTab === "tests" && (
                      <TestsDrawer
                        cases={testCases}
                        results={testResults}
                        running={testsRunning}
                        onSaveCases={(next) => {
                          setTestCases(next);
                          if (workspaceRoot) {
                            invoke("save_test_cases", { workspaceRoot, cases: next }).catch(() => {});
                          }
                        }}
                        onRunAll={handleRunTests}
                      />
                    )}
                    {dockTab === "debug" && (
                      <div className="h-full p-3 bg-[#0D0F12] text-[12px] font-mono-tabular text-[#7A8294]">
                        Debug console ready. Start a debug session (F5) to inspect output.
                      </div>
                    )}
                  </div>
                </div>
              </>
          </div>
        </div>
      )}

      {/* Honest 24px Status Bar */}
      <footer className="pf-statusbar h-[24px] shrink-0 bg-[#13161C] border-t border-[#222731] px-3 flex items-center justify-between text-[11px] font-mono-tabular text-[#7A8294]">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-[#ECEFF4]">
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: LANGUAGE_META[activeLanguage].color }}
            />
            {LANGUAGE_META[activeLanguage].label}
          </span>
          {activeTab && <span>{activeTab.eol}</span>}
          <span>UTF-8</span>
          {activeToolchain && (
            <span className={activeToolchain.available ? "text-[#22C55E]" : "text-[#F59E0B]"}>
              {activeToolchain.available
                ? `${activeToolchain.compiler} ${activeToolchain.version || ""}`
                : "Toolchain missing"}
            </span>
          )}
          <span className="text-[#8E97A8]" title={lspTitle}>
            {lspLabel}
          </span>
        </div>
        <div className="flex items-center gap-3">
          {diagnostics.length > 0 && (
            <span className="text-[#FF5449]">{diagnostics.length} problems</span>
          )}
          <span>
            Ln {cursor.line}, Col {cursor.col}
          </span>
        </div>
      </footer>

      {/* Command Palette */}
      <CommandPalette
        open={paletteOpen}
        initialTab={paletteTab}
        files={allFiles}
        activeCode={activeTab?.content || ""}
        commands={commands}
        onClose={() => setPaletteOpen(false)}
        onSelectFile={(p) => openFile(p)}
        onJumpLine={(line) => setJumpToLine({ line, seq: Date.now() })}
      />

      {/* Proof Card Export Modal */}
      {proofPreviewUrl && activeTab && (
        <div
          className="fixed inset-0 z-50 bg-[#0D0F12]/80 flex items-center justify-center p-6"
          onClick={() => setProofPreviewUrl(null)}
        >
          <div
            className="max-w-[780px] w-full rounded-[12px] bg-[#1C2028] border border-[#242933] p-4 flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#ECEFF4]">
                <Camera size={15} strokeWidth={1.5} className="text-[#22C55E]" />
                Runnable Proof Card
              </div>
              <button
                onClick={() => setProofPreviewUrl(null)}
                className="p-1 rounded hover:bg-[#242933] text-[#7A8294] cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <img
              src={proofPreviewUrl}
              alt="Proof Card preview"
              className="w-full rounded-[8px] border border-[#222731]"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  const md = buildMarkdownRepro({
                    fileName: activeTab.name,
                    language: activeTab.language,
                    code: activeTab.content,
                    metrics: lastMetrics,
                  });
                  navigator.clipboard.writeText(md).then(() => showToast("Copied Markdown repro"));
                }}
                className="keycap-btn h-[30px] px-3 rounded-lg text-[12px] text-[#ECEFF4] flex items-center gap-1.5 cursor-pointer"
              >
                <Copy size={12.5} /> Copy .md Repro
              </button>
              <button
                onClick={async () => {
                  const target = await dialogSave({
                    defaultPath: `${activeTab.name}-proof.png`,
                    filters: [{ name: "PNG Image", extensions: ["png"] }],
                  });
                  if (target) {
                    await invoke("save_base64_file", { path: target, base64Data: proofPreviewUrl });
                    showToast("Saved Proof Card PNG");
                  }
                }}
                className="keycap-emerald h-[30px] px-3.5 rounded-lg text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <FileCode2 size={12.5} /> Save PNG
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved Changes Confirmation Dialog (Save / Discard / Cancel) */}
      {pendingClose && (
        <div
          className="fixed inset-0 z-50 bg-[#0D0F12]/75 flex items-center justify-center p-4"
          onClick={() => setPendingClose(null)}
        >
          <div
            className="w-full max-w-[400px] rounded-xl bg-[#1C2028] border border-[#242933] p-5 flex flex-col gap-4"
            style={{ boxShadow: "0 14px 36px rgba(0,0,0,0.58)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h2 className="text-[14px] font-semibold text-[#ECEFF4]">
                {pendingClose.kind === "window"
                  ? `Save ${pendingClose.count} unsaved file${pendingClose.count > 1 ? "s" : ""}?`
                  : `Save changes to ${pendingClose.name}?`}
              </h2>
              <p className="text-[12px] text-[#8E97A8] mt-1">
                Your changes will be lost if you don&apos;t save them.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingClose(null)}
                className="keycap-btn h-[30px] px-3 rounded-lg text-[12px] text-[#ECEFF4] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = pendingClose;
                  setPendingClose(null);
                  if (p.kind === "tab") {
                    forceRemoveTab(p.path);
                  } else {
                    try {
                      getCurrentWindow().destroy();
                    } catch {
                      // noop
                    }
                  }
                }}
                className="h-[30px] px-3 rounded-lg text-[12px] font-medium bg-[#3B1211] border border-[#FF5449]/45 text-[#FFB4AD] hover:bg-[#4e1817] transition-colors cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={async () => {
                  const p = pendingClose;
                  setPendingClose(null);
                  if (p.kind === "tab") {
                    const target = tabsRef.current.find((t) => t.path === p.path) || null;
                    await saveTab(target);
                    forceRemoveTab(p.path);
                  } else {
                    const dirty = tabsRef.current.filter(
                      (t) => !t.isDiff && !t.isBinary && !t.isReadOnly && t.content !== t.savedContent
                    );
                    for (const t of dirty) {
                      await saveTab(t);
                    }
                    try {
                      getCurrentWindow().destroy();
                    } catch {
                      // noop
                    }
                  }
                }}
                className="keycap-emerald h-[30px] px-3.5 rounded-lg text-[12px] font-semibold cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab Right-Click Context Menu */}
      {tabMenu && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setTabMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setTabMenu(null);
          }}
        >
          <div
            className="fixed min-w-[180px] py-1 rounded-xl bg-[#15181E] border border-[#242933] shadow-2xl text-[12px] text-[#ECEFF4]"
            style={{
              left: Math.min(tabMenu.x, window.innerWidth - 200),
              top: Math.min(tabMenu.y, window.innerHeight - 200),
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {[
              {
                label: "Split Right",
                action: () => {
                  setRightTabPath(tabMenu.path);
                  setSplitOpen(true);
                },
              },
              {
                label: "Close",
                action: () => requestCloseTab(tabMenu.path),
              },
              {
                label: "Close Others",
                action: () => {
                  const keep = tabMenu.path;
                  setTabs((prev) => prev.filter((t) => t.path === keep));
                  setActiveTabPath(keep);
                },
              },
              {
                label: "Copy Path",
                action: () => {
                  navigator.clipboard.writeText(tabMenu.path).catch(() => {});
                  showToast("Path copied");
                },
              },
              {
                label: "Reveal in Explorer",
                action: () => {
                  invoke("reveal_in_explorer", { path: tabMenu.path }).catch(() => {});
                },
              },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setTabMenu(null);
                  item.action();
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#1C2028] transition-colors cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Depth-Stacked Toast Deck */}
      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
