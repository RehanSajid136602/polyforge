import { snippetCompletion, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { syntaxTree } from "@codemirror/language";
import type { LanguageId } from "../../lib/types";
import {
  C_HEADERS,
  CPP_HEADERS,
  KEYWORDS,
  NAMESPACE_MEMBERS,
  SNIPPETS,
  TYPE_MEMBERS,
  type IntelItem,
} from "./data";

export interface WorkspaceSymbol {
  name: string;
  kind: string;
  detail: string;
  file: string;
}

const KIND_BADGE: Record<IntelItem["kind"], { glyph: string; color: string }> = {
  function: { glyph: "ƒ", color: "#67E8F9" },
  method: { glyph: "M", color: "#3B82F6" },
  variable: { glyph: "v", color: "#A0A8B8" },
  class: { glyph: "C", color: "#FFB95F" },
  keyword: { glyph: "K", color: "#F59E0B" },
  snippet: { glyph: "S", color: "#22C55E" },
  header: { glyph: "H", color: "#9B72F2" },
};

function toCompletion(item: IntelItem): Completion {
  const badge = KIND_BADGE[item.kind] || KIND_BADGE.variable;
  const base: Completion = {
    label: item.label,
    detail: item.detail,
    info: item.info,
    type: badge.glyph,
    boost: item.boost ?? (item.kind === "snippet" ? 2 : item.kind === "method" ? 3 : 0),
  };
  if (item.snippet) {
    return snippetCompletion(item.snippet, base);
  }
  return base;
}

/**
 * Fast CamelCase & fuzzy match score. Returns -1 if no match.
 * E.g. "dr" -> "digitalRoot", "digit" -> "digitalRoot", "co" -> "cout".
 */
function matchScore(candidate: string, query: string): number {
  if (!query) return 0;
  const cl = candidate.toLowerCase();
  const ql = query.toLowerCase();
  if (cl === ql) return 100;
  if (cl.startsWith(ql)) return 90 - Math.min(20, candidate.length - query.length);

  // CamelCase initials check (e.g., "dr" -> "digitalRoot")
  let initials = "";
  for (let i = 0; i < candidate.length; i++) {
    const ch = candidate[i];
    if (i === 0 || (ch >= "A" && ch <= "Z") || candidate[i - 1] === "_") {
      initials += ch.toLowerCase();
    }
  }
  if (initials.startsWith(ql)) return 75;

  // Subsequence fuzzy check
  let qi = 0;
  for (let ci = 0; ci < cl.length && qi < ql.length; ci++) {
    if (cl[ci] === ql[qi]) qi++;
  }
  if (qi === ql.length) return 45;
  return -1;
}

/**
 * Strip strings and comments before scanning local identifiers so noise never leaks in.
 */
function stripStringsAndComments(text: string, lang: LanguageId): string {
  let out = text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => " ".repeat(m.length))
    .replace(/"(?:\\.|[^"\\])*"/g, (m) => " ".repeat(m.length))
    .replace(/'(?:\\.|[^'\\])*'/g, (m) => " ".repeat(m.length));
  if (lang === "python") {
    out = out.replace(/#[^\n]*/g, (m) => " ".repeat(m.length));
  } else {
    out = out.replace(/\/\/[^\n]*/g, (m) => " ".repeat(m.length));
  }
  return out;
}

/**
 * Lightweight local variable type inference from the active buffer.
 */
function inferLocalVarTypes(docText: string, lang: LanguageId): Map<string, string> {
  const map = new Map<string, string>();
  if (lang === "cpp" || lang === "c") {
    const re = /\b(?:std::)?(vector|string|map|unordered_map|set|unordered_set|queue|stack)\s*(?:<[^>]+>)?\s*[*&]?\s*([A-Za-z_]\w*)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(docText)) !== null) {
      map.set(m[2], m[1].replace("unordered_", ""));
    }
  } else if (lang === "csharp") {
    const re = /\b(List|string|Dictionary)\s*(?:<[^>]+>)?\s+([A-Za-z_]\w*)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(docText)) !== null) {
      map.set(m[2], m[1]);
    }
  } else if (lang === "java") {
    const re = /\b(Scanner|ArrayList|String)\s*(?:<[^>]+>)?\s+([A-Za-z_]\w*)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(docText)) !== null) {
      map.set(m[2], m[1]);
    }
  } else if (lang === "python") {
    const assignRe = /^\s*([A-Za-z_]\w*)\s*=\s*(\{|\[|"|'|dict\(|list\(|str\()/gm;
    let m: RegExpExecArray | null;
    while ((m = assignRe.exec(docText)) !== null) {
      const v = m[2];
      if (v === "{" || v === "dict(") map.set(m[1], "py_dict");
      else if (v === "[" || v === "list(") map.set(m[1], "py_list");
      else map.set(m[1], "py_str");
    }
  }
  return map;
}

/**
 * Synchronous in-memory extraction of local variables, parameters, functions, classes,
 * macros, and unique identifier tokens with cursor-proximity boost.
 */
export function extractBufferSymbols(
  docText: string,
  lang: LanguageId,
  cursorPos: number,
  activeFrom: number,
  activeTo: number
): IntelItem[] {
  const clean = stripStringsAndComments(docText, lang);
  const kwSet = new Set(KEYWORDS[lang] || []);
  const best = new Map<string, IntelItem>();

  const proximityBoost = (matchIdx: number): number => {
    const dist = Math.abs(cursorPos - matchIdx);
    if (dist < 120) return 28;
    if (dist < 400) return 20;
    if (dist < 1200) return 12;
    return 6;
  };

  const upsert = (
    label: string,
    kind: IntelItem["kind"],
    detail: string,
    idx: number,
    extraBoost = 0,
    allowSingleChar = false
  ) => {
    if (!label || (!allowSingleChar && label.length < 2)) return;
    if (idx <= activeFrom && idx + label.length >= activeTo && activeFrom !== activeTo) return;
    const boost = proximityBoost(idx) + extraBoost;
    const prev = best.get(label);
    if (!prev || (prev.boost ?? 0) < boost) {
      best.set(label, { label, kind, detail, boost });
    }
  };

  if (lang === "python") {
    for (const m of clean.matchAll(/^\s*def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/gm)) {
      upsert(m[1], "function", `(${m[2].trim()})`, m.index ?? 0, 8);
      for (const rawParam of m[2].split(",")) {
        const pName = rawParam.split(/[=:]/)[0].replace(/^\*+/, "").trim();
        if (/^[A-Za-z_]\w*$/.test(pName) && !kwSet.has(pName)) {
          upsert(pName, "variable", "param", m.index ?? 0, 16, true);
        }
      }
    }
    for (const m of clean.matchAll(/^\s*class\s+([A-Za-z_]\w*)/gm)) {
      upsert(m[1], "class", "class", m.index ?? 0, 8);
    }
    for (const m of clean.matchAll(/\b([A-Za-z_]\w*)\s*=/g)) {
      if (!kwSet.has(m[1])) {
        upsert(m[1], "variable", "local", m.index ?? 0, 14, true);
      }
    }
  } else {
    // Classes / structs / enums
    for (const m of clean.matchAll(/\b(class|struct|enum|interface|record)\s+([A-Za-z_]\w*)/g)) {
      upsert(m[2], "class", m[1], m.index ?? 0, 8);
    }
    // Functions + parameter lists (e.g., `void divide(int a, int b)`)
    for (const m of clean.matchAll(/\b([A-Za-z_]\w*)\s+([A-Za-z_]\w*)\s*\(([^;{)]*)\)\s*\{/g)) {
      if (!["if", "for", "while", "switch", "catch"].includes(m[2])) {
        upsert(m[2], "function", `${m[1]} (${m[3].trim()})`, m.index ?? 0, 8);
        for (const rawParam of m[3].split(",")) {
          const cleaned = rawParam.split("=")[0].trim();
          const pMatch = cleaned.match(/([A-Za-z_]\w*)\s*(?:\[\s*\])?$/);
          const pName = pMatch?.[1];
          if (pName && !kwSet.has(pName) && pName !== "void") {
            upsert(pName, "variable", "param", m.index ?? 0, 16, true);
          }
        }
      }
    }
    // Local variable declarations (e.g. `int a;`, `int digitalRoot = 1;`, `auto sum = 0;`, `long long n;`)
    const varDeclRe = /\b(?:const\s+|static\s+|unsigned\s+|signed\s+|long\s+|var\s+|auto\s+|int\s+|double\s+|float\s+|char\s+|bool\s+|boolean\s+|string\s+|String\s+|size_t\s+|int64_t\s+|uint32_t\s+)+[*&\s]*([A-Za-z_]\w*)\s*(?:=|;|,|\)|:)/g;
    for (const m of clean.matchAll(varDeclRe)) {
      const name = m[1];
      if (!kwSet.has(name)) {
        upsert(name, "variable", "local var", m.index ?? 0, 18, true);
      }
    }
    // Macros
    for (const m of clean.matchAll(/^\s*#\s*define\s+([A-Za-z_]\w*)/gm)) {
      upsert(m[1], "variable", "#define", m.index ?? 0, 6);
    }
  }

  // Fallback unique identifier tokens (skipping the exact occurrence at cursor)
  for (const m of clean.matchAll(/\b([A-Za-z_]\w{2,})\b/g)) {
    const tok = m[1];
    const start = m.index ?? 0;
    if (start === activeFrom) continue;
    if (kwSet.has(tok) || best.has(tok)) continue;
    upsert(tok, "variable", "identifier", start, 0);
  }

  return Array.from(best.values());
}

export function createOfflineCompletionSource(
  lang: LanguageId,
  getWorkspaceSymbols: () => WorkspaceSymbol[]
) {
  return (context: CompletionContext): CompletionResult | null => {
    const docText = context.state.doc.toString();
    const line = context.state.doc.lineAt(context.pos);
    const beforeCursor = line.text.slice(0, context.pos - line.from);

    // 1. #include <...> or #include "..." header completions
    if (lang === "c" || lang === "cpp") {
      const incMatch = beforeCursor.match(/#\s*include\s*([<"])([^>"]*)$/);
      if (incMatch) {
        const delim = incMatch[1];
        const partial = incMatch[2].toLowerCase();
        const from = context.pos - incMatch[2].length;
        const localHeaders = getWorkspaceSymbols()
          .filter((s) => s.kind === "header")
          .map((s) => ({
            label: s.name,
            kind: "header" as const,
            detail: "local header",
          }));
        const stdHeaders = (delim === "<" ? (lang === "c" ? C_HEADERS : CPP_HEADERS) : []).map(
          (h) => ({ label: h, kind: "header" as const, detail: "std header" })
        );
        const options = [...localHeaders, ...stdHeaders]
          .filter((h) => h.label.toLowerCase().startsWith(partial))
          .map(toCompletion);
        return options.length ? { from, options, validFor: /^[^>"]*$/ } : null;
      }
    }

    // 2. Strictly suppress inside normal string literals and comments
    const node = syntaxTree(context.state).resolveInner(context.pos, -1);
    const nName = node.name.toLowerCase();
    if (nName.includes("string") || nName.includes("comment") || nName.includes("char")) {
      return null;
    }

    // 3. Namespace / static member trigger (std::, Console., System.out., os., etc.)
    for (const [prefix, members] of Object.entries(NAMESPACE_MEMBERS)) {
      const idx = beforeCursor.lastIndexOf(prefix);
      if (idx !== -1 && idx + prefix.length <= beforeCursor.length) {
        const tail = beforeCursor.slice(idx + prefix.length);
        if (/^[A-Za-z_]*$/.test(tail)) {
          const options = members
            .filter((m) => matchScore(m.label, tail) >= 0)
            .map(toCompletion);
          if (options.length) {
            return { from: context.pos - tail.length, options, validFor: /^[A-Za-z_]\w*$/ };
          }
        }
      }
    }

    // 4. Type-aware member completions on `.` or `->`
    const memberMatch = beforeCursor.match(/([A-Za-z_]\w*)(?:\.|->)([A-Za-z_]*)$/);
    if (memberMatch) {
      const varName = memberMatch[1];
      const partial = memberMatch[2];
      const varTypes = inferLocalVarTypes(docText, lang);
      const tName = varTypes.get(varName);
      if (tName && TYPE_MEMBERS[tName]) {
        const options = TYPE_MEMBERS[tName]
          .filter((m) => matchScore(m.label, partial) >= 0)
          .map(toCompletion);
        if (options.length) {
          return { from: context.pos - partial.length, options, validFor: /^[A-Za-z_]\w*$/ };
        }
      }
    }

    // 5. Operator-aware identifier trigger (never requires leading whitespace: `<<digit`, `(val`, `=num`)
    const word = context.matchBefore(/[A-Za-z_]\w*/);
    if (!word && !context.explicit) return null;
    const prefix = word?.text || "";
    const from = word ? word.from : context.pos;
    const to = word ? word.to : context.pos;

    const scored: { score: number; comp: Completion }[] = [];
    const dedupe = new Set<string>();
    const bufferSymbols = extractBufferSymbols(docText, lang, context.pos, from, to);
    const localLabels = new Set(
      bufferSymbols
        .filter((s) => s.detail === "local var" || s.detail === "param" || s.detail === "local")
        .map((s) => s.label)
    );
    const push = (item: IntelItem) => {
      if (dedupe.has(item.label)) return;
      // Keep exact match available on Ctrl+Space or for 1-char declared locals (so `a` beats `auto`),
      // while avoiding sticky popups after a complete multi-char identifier during normal typing.
      if (
        item.label === prefix &&
        item.kind !== "snippet" &&
        !context.explicit &&
        !(prefix.length === 1 && localLabels.has(item.label))
      ) {
        return;
      }
      const ms = matchScore(item.label, prefix);
      if (ms < 0) return;
      dedupe.add(item.label);
      const boost = (item.boost ?? 0) + ms;
      scored.push({
        score: boost,
        comp: toCompletion({ ...item, boost }),
      });
    };

    // Prioritize local buffer symbols (variables/params declared right above cursor!)
    bufferSymbols.forEach(push);
    (SNIPPETS[lang] || []).forEach(push);
    for (const ws of getWorkspaceSymbols()) {
      if (ws.kind === "header") continue;
      push({
        label: ws.name,
        kind: (ws.kind === "class" || ws.kind === "function" ? ws.kind : "variable") as IntelItem["kind"],
        detail: ws.detail || ws.file,
        boost: 4,
      });
    }
    (KEYWORDS[lang] || []).forEach((kw) =>
      push({ label: kw, kind: "keyword", detail: lang, boost: 1 })
    );

    if (scored.length === 0) return null;
    scored.sort((a, b) => b.score - a.score);
    return {
      from,
      options: scored.slice(0, 60).map((s) => s.comp),
      filter: false,
      validFor: /^[A-Za-z_]\w*$/,
    };
  };
}
