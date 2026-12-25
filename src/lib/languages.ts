import type { LanguageId } from "./types";

export interface LanguageMeta {
  id: LanguageId;
  label: string;
  shortLabel: string;
  color: string;
  defaultCompiler: string;
  badgeText: string;
}

export const LANGUAGE_META: Record<LanguageId, LanguageMeta> = {
  c: {
    id: "c",
    label: "C",
    shortLabel: "C",
    color: "#64748B",
    defaultCompiler: "GCC",
    badgeText: "C",
  },
  cpp: {
    id: "cpp",
    label: "C++",
    shortLabel: "C++",
    color: "#3B82F6",
    defaultCompiler: "G++",
    badgeText: "C++",
  },
  csharp: {
    id: "csharp",
    label: "C#",
    shortLabel: "C#",
    color: "#9B72F2",
    defaultCompiler: ".NET",
    badgeText: "C#",
  },
  python: {
    id: "python",
    label: "Python",
    shortLabel: "Py",
    color: "#EAB308",
    defaultCompiler: "Python",
    badgeText: "PY",
  },
  java: {
    id: "java",
    label: "Java",
    shortLabel: "Java",
    color: "#F97316",
    defaultCompiler: "JDK",
    badgeText: "JV",
  },
  json: {
    id: "json",
    label: "JSON",
    shortLabel: "JSON",
    color: "#7A8294",
    defaultCompiler: "Data",
    badgeText: "{}",
  },
  text: {
    id: "text",
    label: "Plain Text",
    shortLabel: "Text",
    color: "#7A8294",
    defaultCompiler: "None",
    badgeText: "TXT",
  },
};

export function detectLanguageFromPath(filePath: string): LanguageId {
  const lower = filePath.toLowerCase();
  const dot = lower.lastIndexOf(".");
  if (dot === -1) return "text";
  const ext = lower.slice(dot + 1);
  switch (ext) {
    case "c":
    case "h":
      return "c";
    case "cpp":
    case "cc":
    case "cxx":
    case "hpp":
    case "hxx":
      return "cpp";
    case "cs":
    case "csproj":
    case "sln":
    case "slnx":
      return "csharp";
    case "py":
    case "pyi":
      return "python";
    case "java":
      return "java";
    case "json":
      return "json";
    default:
      return "text";
  }
}

export function isRunnableLanguage(lang: LanguageId): boolean {
  return lang === "c" || lang === "cpp" || lang === "csharp" || lang === "python" || lang === "java";
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 KB";
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export function baseName(p: string): string {
  const parts = p.split(/[\\/]/);
  return parts[parts.length - 1] || p;
}

export function dirName(p: string): string {
  const idx = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/"));
  return idx >= 0 ? p.slice(0, idx) : p;
}

export function joinPath(dir: string, name: string): string {
  const sep = dir.includes("\\") ? "\\" : "/";
  return dir.endsWith("\\") || dir.endsWith("/") ? `${dir}${name}` : `${dir}${sep}${name}`;
}
