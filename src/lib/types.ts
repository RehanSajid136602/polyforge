export type LanguageId = "c" | "cpp" | "csharp" | "python" | "java" | "json" | "text";

export interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  extension?: string | null;
  children?: FileEntry[] | null;
}

export interface OpenTab {
  path: string;
  name: string;
  content: string;
  savedContent: string;
  eol: string;
  hasBom?: boolean;
  isReadOnly?: boolean;
  language: LanguageId;
  isDiff?: boolean;
  diffOriginal?: string;
  isBinary?: boolean;
}

export interface SearchMatch {
  path: string;
  relPath: string;
  line: number;
  column: number;
  preview: string;
  matchStart: number;
  matchEnd: number;
}

export interface RecentWorkspace {
  name: string;
  path: string;
  lastOpened: string;
  languages: string[];
  pinned: boolean;
}

export interface ToolchainInfo {
  id: string;
  label: string;
  compiler: string;
  version?: string | null;
  path?: string | null;
  available: boolean;
  source: string;
}

export interface CompilerDiagnostic {
  file?: string | null;
  line: number;
  column: number;
  severity: string;
  code?: string | null;
  message: string;
  plainHint: string;
}

export interface ExecutionMetrics {
  language: string;
  compiler: string;
  version: string;
  flags: string;
  compileMs: number;
  runMs: number;
  runDeltaPct?: number | null;
  peakMemoryBytes: number;
  exitCode: number;
  stdout: string;
  stderr: string;
  diagnostics: CompilerDiagnostic[];
  timedOut: boolean;
}

export interface RunStreamEvent {
  stream: "stdout" | "stderr" | "system" | "metrics";
  text: string;
  metrics?: ExecutionMetrics | null;
  diagnostics?: CompilerDiagnostic[] | null;
}

export interface AutoGraphPlan {
  language: string;
  entryFile: string;
  sources: string[];
  includeDirs: string[];
  extraFlags: string[];
  usesStdPrint: boolean;
  ejectTarget?: string | null;
}

export interface TestCase {
  id: string;
  name: string;
  stdin: string;
  expectedStdout: string;
}

export interface TestCaseResult {
  id: string;
  name: string;
  passed: boolean;
  actualStdout: string;
  expectedStdout: string;
  stderr: string;
  runMs: number;
  peakMemoryBytes: number;
  exitCode: number;
  timedOut: boolean;
}

export interface RunBothResult {
  left: ExecutionMetrics;
  right: ExecutionMetrics;
  outputsMatch: boolean;
  summary: string;
}

export interface GitFileStatus {
  path: string;
  status: string;
  staged: boolean;
}

export interface GitRepoStatus {
  isRepo: boolean;
  branch?: string | null;
  files: GitFileStatus[];
  dirty: boolean;
}

export interface VaultEntry {
  id: string;
  version: string;
  installDir: string;
  binDir: string;
  sha256: string;
}

export interface VaultManifest {
  installed: Record<string, VaultEntry>;
}

export interface VaultProgress {
  id: string;
  status: string;
  downloaded: number;
  total: number;
  message: string;
}

export interface ShellProfile {
  id: string;
  name: string;
  path: string;
}

export interface LanguageOptions {
  formatOnSave: boolean;
  lazyLsp: boolean;
  extraWarnings: boolean;
  autoVenv: boolean;
}

export interface AppSettings {
  themeMode: "obsidian" | "cartoon-3d";
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  tabSize: number;
  insertSpaces: boolean;
  autoCloseBrackets: boolean;
  wordWrap: boolean;
  formatOnSave: boolean;
  autoSaveFiles: boolean;
  autoSaveOnRun: boolean;
  lazyLspStartup: boolean;
  restoreLastWorkspace: boolean;
  defaultShell: string;
  runInInteractiveTerminal: boolean;
  clearTerminalBeforeRun: boolean;
  executionTimeoutSec: number;
  inlineErrorHints: boolean;
  terminalAiHintEnabled: boolean;
  aiFallbackEnabled: boolean;
  aiProvider: string;
  aiEndpoint: string;
  aiModel: string;
  aiApiKey: string;
  cppStandard: string;
  cStandard: string;
  csharpTarget: string;
  javaVersion: string;
  pythonMode: string;
  languageOptions: Record<string, LanguageOptions>;
  customPaths: Record<string, string>;
}

export const DEFAULT_LANG_OPTIONS: LanguageOptions = {
  formatOnSave: false,
  lazyLsp: true,
  extraWarnings: true,
  autoVenv: true,
};

export const DEFAULT_SETTINGS: AppSettings = {
  themeMode: "obsidian",
  fontFamily: "JetBrains Mono",
  fontSize: 14,
  lineHeight: 1.65,
  tabSize: 4,
  insertSpaces: true,
  autoCloseBrackets: true,
  wordWrap: false,
  formatOnSave: false,
  autoSaveFiles: true,
  autoSaveOnRun: true,
  lazyLspStartup: true,
  restoreLastWorkspace: true,
  defaultShell: "powershell",
  runInInteractiveTerminal: false,
  clearTerminalBeforeRun: false,
  executionTimeoutSec: 15,
  inlineErrorHints: true,
  terminalAiHintEnabled: true,
  aiFallbackEnabled: false,
  aiProvider: "nvidia",
  aiEndpoint: "https://integrate.api.nvidia.com/v1",
  aiModel: "nvidia/nemotron-mini-4b-instruct",
  aiApiKey: "",
  cppStandard: "c++23",
  cStandard: "c17",
  csharpTarget: "net10.0",
  javaVersion: "25",
  pythonMode: "3.12",
  languageOptions: {
    c: { formatOnSave: false, lazyLsp: true, extraWarnings: true, autoVenv: false },
    cpp: { formatOnSave: false, lazyLsp: true, extraWarnings: true, autoVenv: false },
    csharp: { formatOnSave: false, lazyLsp: true, extraWarnings: false, autoVenv: false },
    python: { formatOnSave: false, lazyLsp: true, extraWarnings: false, autoVenv: true },
    java: { formatOnSave: false, lazyLsp: true, extraWarnings: false, autoVenv: false },
  },
  customPaths: {},
};

export type RailView = "explorer" | "search" | "git" | "debug" | "settings";
export type DockTab = "terminal" | "output" | "problems" | "tests" | "debug";
