import { useEffect, useMemo, useState } from "react";
import { Command, FileCode2, Languages, Search, Sparkles } from "lucide-react";
import { baseName, detectLanguageFromPath, LANGUAGE_META } from "../lib/languages";

export interface PaletteCommand {
  id: string;
  label: string;
  shortcut?: string;
  action: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  initialTab?: "files" | "commands" | "symbols" | "languages";
  files: string[];
  activeCode: string;
  commands: PaletteCommand[];
  onClose: () => void;
  onSelectFile: (path: string) => void;
  onJumpLine: (line: number) => void;
}

export function CommandPalette({
  open,
  initialTab = "files",
  files,
  activeCode,
  commands,
  onClose,
  onSelectFile,
  onJumpLine,
}: CommandPaletteProps) {
  const [tab, setTab] = useState<"files" | "commands" | "symbols" | "languages">(initialTab);
  const [query, setQuery] = useState("");
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setQuery("");
      setIdx(0);
    }
  }, [open, initialTab]);

  const symbols = useMemo(() => {
    const out: { name: string; line: number }[] = [];
    const lines = activeCode.split("\n");
    const re = /^\s*(?:public|private|static|async|virtual|inline|constexpr|\w+\s+)*\b(def|class|struct|function|void|int|double|bool|string|auto)\s+([A-Za-z_]\w*)\s*[\(:{]/;
    lines.forEach((l, i) => {
      const m = re.exec(l);
      if (m) out.push({ name: `${m[1]} ${m[2]}`, line: i + 1 });
    });
    return out;
  }, [activeCode]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (tab === "files") {
      return files
        .filter((f) => !q || f.toLowerCase().includes(q))
        .slice(0, 25)
        .map((f) => ({
          key: f,
          title: baseName(f),
          subtitle: f,
          badge: LANGUAGE_META[detectLanguageFromPath(f)].shortLabel,
          color: LANGUAGE_META[detectLanguageFromPath(f)].color,
          run: () => onSelectFile(f),
        }));
    }
    if (tab === "commands") {
      return commands
        .filter((c) => !q || c.label.toLowerCase().includes(q))
        .map((c) => ({
          key: c.id,
          title: c.label,
          subtitle: "",
          badge: c.shortcut || "",
          color: "#22C55E",
          run: c.action,
        }));
    }
    if (tab === "symbols") {
      return symbols
        .filter((s) => !q || s.name.toLowerCase().includes(q))
        .map((s) => ({
          key: `${s.line}:${s.name}`,
          title: s.name,
          subtitle: `Line ${s.line}`,
          badge: `:${s.line}`,
          color: "#67E8F9",
          run: () => onJumpLine(s.line),
        }));
    }
    return (["c", "cpp", "csharp", "python", "java"] as const)
      .filter((l) => !q || LANGUAGE_META[l].label.toLowerCase().includes(q))
      .map((l) => ({
        key: l,
        title: LANGUAGE_META[l].label,
        subtitle: `Auto-detected by extension (${LANGUAGE_META[l].defaultCompiler})`,
        badge: LANGUAGE_META[l].badgeText,
        color: LANGUAGE_META[l].color,
        run: () => {},
      }));
  }, [tab, query, files, commands, symbols, onSelectFile, onJumpLine]);

  if (!open) return null;

  const tabs: { id: typeof tab; label: string; icon: typeof FileCode2 }[] = [
    { id: "files", label: "Files", icon: FileCode2 },
    { id: "commands", label: "Commands", icon: Command },
    { id: "symbols", label: "Symbols", icon: Sparkles },
    { id: "languages", label: "Languages", icon: Languages },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0D0F12]/72 flex items-start justify-center pt-[14vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[620px] rounded-[12px] bg-[#1C2028] border border-[#242933] overflow-hidden flex flex-col max-h-[460px]"
        style={{ boxShadow: "0 12px 36px rgba(0,0,0,0.58)" }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setIdx((i) => Math.min(items.length - 1, i + 1));
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setIdx((i) => Math.max(0, i - 1));
          }
          if (e.key === "Enter" && items[idx]) {
            e.preventDefault();
            items[idx].run();
            onClose();
          }
          if (e.key === "Tab") {
            e.preventDefault();
            const order: (typeof tab)[] = ["files", "commands", "symbols", "languages"];
            const next = order[(order.indexOf(tab) + (e.shiftKey ? 3 : 1)) % 4];
            setTab(next);
            setIdx(0);
          }
        }}
      >
        <div className="h-[44px] px-3.5 flex items-center gap-2.5 border-b border-[#222731]">
          <Search size={15} strokeWidth={1.5} className="text-[#7A8294] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIdx(0);
            }}
            placeholder={
              tab === "files"
                ? "Jump to file…"
                : tab === "commands"
                  ? "Run command…"
                  : tab === "symbols"
                    ? "Jump to symbol…"
                    : "Inspect supported languages…"
            }
            className="flex-1 bg-transparent text-[13px] text-[#ECEFF4] placeholder-[#7A8294] focus:outline-none"
          />
        </div>

        <div className="h-[32px] px-2.5 flex items-center gap-1 border-b border-[#222731] bg-[#15181E]">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setTab(t.id);
                  setIdx(0);
                }}
                className={`h-[22px] px-2.5 rounded-lg text-[11.5px] flex items-center gap-1.5 transition-colors cursor-pointer ${
                  tab === t.id
                    ? "bg-[#242933] text-[#ECEFF4]"
                    : "text-[#7A8294] hover:text-[#ECEFF4]"
                }`}
              >
                <Icon size={12} strokeWidth={1.5} />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto py-1">
          {items.length === 0 ? (
            <div className="px-4 py-8 text-center text-[12px] text-[#7A8294]">
              No matching results.
            </div>
          ) : (
            items.map((item, i) => (
              <button
                key={item.key}
                onMouseEnter={() => setIdx(i)}
                onClick={() => {
                  item.run();
                  onClose();
                }}
                className={`w-full h-[36px] px-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                  i === idx
                    ? "bg-[#242933] border-l-2 border-[#22C55E]"
                    : "border-l-2 border-transparent hover:bg-[#242933]/60"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-[12.5px] text-[#ECEFF4] truncate">{item.title}</span>
                  {item.subtitle && (
                    <span className="text-[11px] font-mono-tabular text-[#7A8294] truncate">
                      {item.subtitle}
                    </span>
                  )}
                </div>
                {item.badge && <span className="keycap-badge shrink-0">{item.badge}</span>}
              </button>
            ))
          )}
        </div>

        <div className="h-[28px] px-3.5 bg-[#15181E] border-t border-[#222731] flex items-center gap-4 text-[10.5px] text-[#7A8294] font-mono-tabular">
          <span>↑↓ Navigate</span>
          <span>↵ Select</span>
          <span>Tab Mode</span>
          <span>Esc Close</span>
        </div>
      </div>
    </div>
  );
}
