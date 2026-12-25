import { useState } from "react";
import { GitCommitHorizontal, Minus, Plus, RefreshCw } from "lucide-react";
import type { GitRepoStatus } from "../lib/types";

interface GitPaneProps {
  root: string | null;
  status: GitRepoStatus | null;
  onRefresh: () => void;
  onStage: (relPath: string) => void;
  onUnstage: (relPath: string) => void;
  onCommit: (message: string) => Promise<void>;
  onInit: () => void;
  onOpenDiff: (relPath: string) => void;
}

const STATUS_COLORS: Record<string, string> = {
  M: "#F59E0B",
  A: "#22C55E",
  D: "#FF5449",
  U: "#7A8294",
  R: "#67E8F9",
};

export function GitPane({
  root,
  status,
  onRefresh,
  onStage,
  onUnstage,
  onCommit,
  onInit,
  onOpenDiff,
}: GitPaneProps) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  if (!root) {
    return (
      <div className="p-4 text-[12px] text-[#7A8294]">Open a workspace folder to use Git.</div>
    );
  }

  if (!status?.isRepo) {
    return (
      <div className="h-full flex flex-col">
        <div className="h-[34px] px-3 flex items-center border-b border-[#222731]">
          <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#7A8294]">
            Source Control
          </span>
        </div>
        <div className="p-4 flex flex-col gap-3">
          <p className="text-[12px] text-[#7A8294]">This folder is not a Git repository.</p>
          <button
            onClick={onInit}
            className="keycap-btn h-[30px] px-3 rounded-lg text-[12px] text-[#ECEFF4] cursor-pointer"
          >
            Initialize Repository
          </button>
        </div>
      </div>
    );
  }

  const staged = status.files.filter((f) => f.staged);
  const unstaged = status.files.filter((f) => !f.staged);

  const handleCommit = async () => {
    if (!message.trim() || staged.length === 0) return;
    setBusy(true);
    try {
      await onCommit(message.trim());
      setMessage("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full flex flex-col">
      <div className="h-[34px] px-3 flex items-center justify-between border-b border-[#222731]">
        <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#7A8294]">
          Source Control
        </span>
        <button
          onClick={onRefresh}
          className="p-1 rounded text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028] cursor-pointer"
          title="Refresh Git Status"
        >
          <RefreshCw size={12.5} strokeWidth={1.5} />
        </button>
      </div>

      <div className="p-2.5 flex flex-col gap-2 border-b border-[#222731]">
        <textarea
          rows={2}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") handleCommit();
          }}
          placeholder="Commit message (Ctrl+Enter)"
          className="w-full p-2 rounded-lg bg-[#0D0F12] border border-[#242933] text-[12px] text-[#ECEFF4] placeholder-[#7A8294] resize-none focus:outline-none focus:border-[#22C55E]"
        />
        <button
          disabled={busy || !message.trim() || staged.length === 0}
          onClick={handleCommit}
          className="keycap-emerald h-[28px] rounded-lg text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <GitCommitHorizontal size={13} strokeWidth={1.8} />
          Commit ({staged.length})
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        {staged.length > 0 && (
          <div className="mb-2">
            <div className="px-3 py-1 text-[10.5px] font-semibold tracking-[0.06em] uppercase text-[#7A8294]">
              Staged ({staged.length})
            </div>
            {staged.map((f) => (
              <div
                key={`s:${f.path}`}
                onClick={() => onOpenDiff(f.path)}
                className="group h-[26px] px-3 flex items-center justify-between gap-2 hover:bg-[#1C2028] cursor-pointer"
              >
                <span className="text-[12px] text-[#ECEFF4] truncate">{f.path}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onUnstage(f.path);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[#242933] text-[#7A8294] hover:text-[#ECEFF4] cursor-pointer"
                    title="Unstage"
                  >
                    <Minus size={12} />
                  </button>
                  <span
                    className="text-[10.5px] font-mono-tabular font-semibold"
                    style={{ color: STATUS_COLORS[f.status] || "#7A8294" }}
                  >
                    {f.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div>
          <div className="px-3 py-1 text-[10.5px] font-semibold tracking-[0.06em] uppercase text-[#7A8294]">
            Changes ({unstaged.length})
          </div>
          {unstaged.length === 0 ? (
            <div className="px-3 py-2 text-[11.5px] text-[#7A8294]">Working tree clean.</div>
          ) : (
            unstaged.map((f) => (
              <div
                key={`u:${f.path}`}
                onClick={() => onOpenDiff(f.path)}
                className="group h-[26px] px-3 flex items-center justify-between gap-2 hover:bg-[#1C2028] cursor-pointer"
              >
                <span className="text-[12px] text-[#C5CBD6] truncate">{f.path}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onStage(f.path);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[#242933] text-[#7A8294] hover:text-[#22C55E] cursor-pointer"
                    title="Stage"
                  >
                    <Plus size={12} />
                  </button>
                  <span
                    className="text-[10.5px] font-mono-tabular font-semibold"
                    style={{ color: STATUS_COLORS[f.status] || "#7A8294" }}
                  >
                    {f.status}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
