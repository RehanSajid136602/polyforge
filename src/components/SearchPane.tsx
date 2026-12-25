import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Search } from "lucide-react";
import type { SearchMatch } from "../lib/types";

interface SearchPaneProps {
  root: string | null;
  onJumpToMatch: (path: string, line: number) => void;
}

export function SearchPane({ root, onJumpToMatch }: SearchPaneProps) {
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [results, setResults] = useState<SearchMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!root || !query.trim()) {
      setResults([]);
      setError(null);
      return;
    }
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      invoke<SearchMatch[]>("search_workspace", {
        root,
        query,
        caseSensitive,
        wholeWord,
        useRegex,
      })
        .then((res) => setResults(res))
        .catch((e) => setError(String(e)))
        .finally(() => setLoading(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [root, query, caseSensitive, wholeWord, useRegex]);

  const grouped = useMemo(() => {
    const map = new Map<string, SearchMatch[]>();
    for (const r of results) {
      const list = map.get(r.relPath) || [];
      list.push(r);
      map.set(r.relPath, list);
    }
    return Array.from(map.entries());
  }, [results]);

  return (
    <div className="h-full flex flex-col">
      <div className="h-[34px] px-3 flex items-center justify-between border-b border-[#222731]">
        <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#7A8294]">
          Search
        </span>
        {results.length > 0 && (
          <span className="text-[10.5px] font-mono-tabular text-[#7A8294]">
            {results.length} hits
          </span>
        )}
      </div>

      <div className="p-2.5 flex flex-col gap-2 border-b border-[#222731]">
        <div className="relative">
          <Search
            size={12.5}
            strokeWidth={1.5}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7A8294]"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search workspace…"
            className="w-full h-[28px] pl-7 pr-2 rounded-lg bg-[#0D0F12] border border-[#242933] text-[12px] text-[#ECEFF4] placeholder-[#7A8294] focus:outline-none focus:border-[#22C55E]"
          />
        </div>
        <div className="flex items-center gap-1">
          {[
            { label: "Aa", title: "Match Case", active: caseSensitive, toggle: () => setCaseSensitive((v) => !v) },
            { label: "ab", title: "Whole Word", active: wholeWord, toggle: () => setWholeWord((v) => !v) },
            { label: ".*", title: "Use Regex", active: useRegex, toggle: () => setUseRegex((v) => !v) },
          ].map((btn) => (
            <button
              key={btn.label}
              onClick={btn.toggle}
              title={btn.title}
              className={`h-[22px] px-2 rounded-[4px] text-[11px] font-mono-tabular border transition-colors cursor-pointer ${
                btn.active
                  ? "bg-[#003915] border-[#22C55E]/60 text-[#6BFF8F]"
                  : "bg-[#1C2028] border-[#242933] text-[#7A8294] hover:text-[#ECEFF4]"
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        {loading && (
          <div className="px-3 py-3 text-[11.5px] text-[#7A8294]">Searching…</div>
        )}
        {error && (
          <div className="px-3 py-3 text-[11.5px] text-[#FF5449]">{error}</div>
        )}
        {!loading && !error && query.trim() && results.length === 0 && (
          <div className="px-3 py-4 text-[12px] text-[#7A8294]">No matches found.</div>
        )}
        {grouped.map(([relPath, matches]) => (
          <div key={relPath} className="mb-1.5">
            <div className="px-3 py-1 flex items-center justify-between text-[11px] font-medium text-[#ECEFF4] bg-[#13161C]/50">
              <span className="truncate">{relPath}</span>
              <span className="text-[#7A8294] font-mono-tabular ml-2 shrink-0">
                {matches.length}
              </span>
            </div>
            {matches.map((m, i) => {
              const before = m.preview.slice(0, m.matchStart);
              const hit = m.preview.slice(m.matchStart, m.matchEnd);
              const after = m.preview.slice(m.matchEnd);
              return (
                <button
                  key={`${m.path}:${m.line}:${i}`}
                  onClick={() => onJumpToMatch(m.path, m.line)}
                  className="w-full px-3 py-1 text-left hover:bg-[#1C2028] transition-colors flex items-start gap-2 cursor-pointer"
                >
                  <span className="text-[10.5px] font-mono-tabular text-[#7A8294] shrink-0 pt-0.5">
                    {m.line}
                  </span>
                  <span className="text-[11.5px] font-mono-tabular text-[#C5CBD6] truncate">
                    {before}
                    <mark className="bg-[#22C55E]/25 text-[#6BFF8F] rounded-[2px] px-0.5">
                      {hit}
                    </mark>
                    {after}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
