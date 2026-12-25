import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { LANGUAGE_META, detectLanguageFromPath, joinPath } from "../lib/languages";
import type { FileEntry } from "../lib/types";

interface ExplorerPaneProps {
  root: string | null;
  entries: FileEntry[];
  activePath: string | null;
  onOpenFile: (path: string) => void;
  onRefresh: () => void;
  onCreate: (path: string, isDir: boolean) => Promise<void>;
  onRename: (oldPath: string, newPath: string) => Promise<void>;
  onMove: (sourcePath: string, targetDir: string) => Promise<void>;
  onDelete: (path: string) => Promise<void>;
  onReveal: (path: string) => Promise<void>;
  onOpenFolder: () => void;
}

export function ExplorerPane({
  root,
  entries,
  activePath,
  onOpenFile,
  onRefresh,
  onCreate,
  onRename,
  onMove,
  onDelete,
  onReveal,
  onOpenFolder,
}: ExplorerPaneProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [dragPath, setDragPath] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [creating, setCreating] = useState<{ parentDir: string; isDir: boolean } | null>(null);
  const [createName, setCreateName] = useState("");
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [menu, setMenu] = useState<{ x: number; y: number; entry: FileEntry } | null>(null);

  // Auto-expand src/ folder when workspace loads
  useEffect(() => {
    const next = new Set<string>();
    for (const e of entries) {
      if (e.isDir && e.name.toLowerCase() === "src") {
        next.add(e.path);
      }
    }
    if (next.size > 0) setExpanded((prev) => new Set([...prev, ...next]));
  }, [root, entries.length]);

  useEffect(() => {
    const close = () => setMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  const toggleDir = (p: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const submitCreate = async () => {
    if (!creating || !createName.trim()) {
      setCreating(null);
      return;
    }
    await onCreate(joinPath(creating.parentDir, createName.trim()), creating.isDir);
    setCreating(null);
    setCreateName("");
    onRefresh();
  };

  const submitRename = async (entry: FileEntry) => {
    const trimmed = renameVal.trim();
    if (!trimmed || trimmed === entry.name) {
      setRenamingPath(null);
      return;
    }
    const parent = entry.path.slice(0, Math.max(entry.path.lastIndexOf("\\"), entry.path.lastIndexOf("/")));
    await onRename(entry.path, joinPath(parent, trimmed));
    setRenamingPath(null);
    onRefresh();
  };

  const renderNode = (entry: FileEntry, depth: number) => {
    const isExp = expanded.has(entry.path);
    const isActive = activePath === entry.path;
    const isDrop = dropTarget === entry.path;
    const lang = !entry.isDir ? detectLanguageFromPath(entry.path) : "text";
    const meta = LANGUAGE_META[lang];

    return (
      <div key={entry.path}>
        <div
          draggable
          onDragStart={(e) => {
            setDragPath(entry.path);
            e.dataTransfer.setData("text/plain", entry.path);
            e.dataTransfer.effectAllowed = "move";
          }}
          onDragEnd={() => {
            setDragPath(null);
            setDropTarget(null);
          }}
          onDragOver={(e) => {
            if (!entry.isDir || !dragPath || dragPath === entry.path) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setDropTarget(entry.path);
          }}
          onDragLeave={() => {
            if (dropTarget === entry.path) setDropTarget(null);
          }}
          onDrop={async (e) => {
            e.preventDefault();
            e.stopPropagation();
            const src = e.dataTransfer.getData("text/plain") || dragPath;
            setDropTarget(null);
            setDragPath(null);
            if (src && entry.isDir && src !== entry.path) {
              await onMove(src, entry.path);
              setExpanded((prev) => new Set([...prev, entry.path]));
              onRefresh();
            }
          }}
          onClick={() => (entry.isDir ? toggleDir(entry.path) : onOpenFile(entry.path))}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu({ x: e.clientX, y: e.clientY, entry });
          }}
          style={{ paddingLeft: `${8 + depth * 12}px` }}
          className={`h-[26px] pr-2 flex items-center gap-1.5 text-[12px] cursor-pointer transition-all duration-150 ease-out rounded-lg mx-1 ${
            dragPath === entry.path
              ? "explorer-dragging text-[#ECEFF4]"
              : isDrop
                ? "ring-1 ring-[#22C55E] bg-[#003915]/60 text-[#ECEFF4]"
                : isActive
                  ? "bg-[#1C2028] text-[#ECEFF4]"
                  : "text-[#C5CBD6] hover:bg-[#1C2028]/60"
          }`}
        >
          {entry.isDir ? (
            isExp ? (
              <ChevronDown size={13} strokeWidth={1.5} className="text-[#7A8294] shrink-0" />
            ) : (
              <ChevronRight size={13} strokeWidth={1.5} className="text-[#7A8294] shrink-0" />
            )
          ) : (
            <span
              className="w-2 h-2 rounded-full shrink-0 ml-1 mr-0.5"
              style={{ backgroundColor: lang === "text" ? "#4B5263" : meta.color }}
            />
          )}

          {renamingPath === entry.path ? (
            <input
              autoFocus
              value={renameVal}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setRenameVal(e.target.value)}
              onBlur={() => submitRename(entry)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submitRename(entry);
                if (e.key === "Escape") setRenamingPath(null);
              }}
              className="flex-1 h-[20px] px-1.5 rounded bg-[#0D0F12] border border-[#22C55E] text-[12px] text-[#ECEFF4] focus:outline-none"
            />
          ) : (
            <span className="truncate flex-1" title={entry.name}>
              {entry.name}
            </span>
          )}
        </div>

        {entry.isDir && isExp && (
          <div>
            {creating && creating.parentDir === entry.path && (
              <div style={{ paddingLeft: `${20 + depth * 12}px` }} className="pr-2 py-0.5">
                <input
                  autoFocus
                  value={createName}
                  placeholder={creating.isDir ? "folder name" : "file name"}
                  onChange={(e) => setCreateName(e.target.value)}
                  onBlur={submitCreate}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") submitCreate();
                    if (e.key === "Escape") setCreating(null);
                  }}
                  className="w-full h-[22px] px-2 rounded bg-[#0D0F12] border border-[#22C55E] text-[12px] text-[#ECEFF4] focus:outline-none"
                />
              </div>
            )}
            {(entry.children || []).map((c) => renderNode(c, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  if (!root) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-4 gap-3 text-center">
        <p className="text-[12px] text-[#7A8294]">No workspace folder open.</p>
        <button
          onClick={onOpenFolder}
          className="keycap-btn h-[30px] px-3 rounded-lg text-[12px] text-[#ECEFF4] flex items-center gap-1.5 cursor-pointer"
        >
          <FolderOpen size={13} strokeWidth={1.5} />
          Open Folder
        </button>
      </div>
    );
  }

  return (
    <div
      className="h-full min-h-0 flex flex-col select-none overflow-hidden"
      onDragOver={(e) => {
        if (dragPath) {
          e.preventDefault();
          setDropTarget(root);
        }
      }}
      onDrop={async (e) => {
        e.preventDefault();
        const src = e.dataTransfer.getData("text/plain") || dragPath;
        setDropTarget(null);
        setDragPath(null);
        if (src && root) {
          await onMove(src, root);
          onRefresh();
        }
      }}
    >
      {/* Header */}
      <div className="h-[34px] shrink-0 px-3 flex items-center justify-between border-b border-[#222731]">
        <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#7A8294]">
          Explorer
        </span>
        <div className="flex items-center gap-0.5">
          <button
            onClick={() => {
              setCreateName("");
              setCreating({ parentDir: root, isDir: false });
            }}
            className="p-1 rounded text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028] cursor-pointer"
            title="New File"
          >
            <FilePlus2 size={13.5} strokeWidth={1.5} />
          </button>
          <button
            onClick={() => {
              setCreateName("");
              setCreating({ parentDir: root, isDir: true });
            }}
            className="p-1 rounded text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028] cursor-pointer"
            title="New Folder"
          >
            <FolderPlus size={13.5} strokeWidth={1.5} />
          </button>
          <button
            onClick={onRefresh}
            className="p-1 rounded text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028] cursor-pointer"
            title="Refresh"
          >
            <RefreshCw size={12.5} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Tree */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden py-1.5 ${
          dropTarget === root ? "ring-1 ring-inset ring-[#22C55E]" : ""
        }`}
      >
        {creating && creating.parentDir === root && (
          <div className="px-2 py-0.5">
            <input
              autoFocus
              value={createName}
              placeholder={creating.isDir ? "folder name" : "file name"}
              onChange={(e) => setCreateName(e.target.value)}
              onBlur={submitCreate}
              onKeyDown={(e) => {
                if (e.key === "Enter") submitCreate();
                if (e.key === "Escape") setCreating(null);
              }}
              className="w-full h-[22px] px-2 rounded bg-[#0D0F12] border border-[#22C55E] text-[12px] text-[#ECEFF4] focus:outline-none"
            />
          </div>
        )}
        {entries.map((entry) => renderNode(entry, 0))}
      </div>

      {/* Context Menu */}
      {menu && (
        <div
          style={{ left: menu.x, top: menu.y, boxShadow: "0 8px 24px rgba(0,0,0,0.55)" }}
          className="fixed z-50 w-[180px] rounded-[8px] bg-[#1C2028] border border-[#242933] py-1 text-[12px]"
          onClick={(e) => e.stopPropagation()}
        >
          {menu.entry.isDir && (
            <>
              <button
                onClick={() => {
                  setExpanded((prev) => new Set([...prev, menu.entry.path]));
                  setCreateName("");
                  setCreating({ parentDir: menu.entry.path, isDir: false });
                  setMenu(null);
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 text-[#ECEFF4] hover:bg-[#242933] cursor-pointer"
              >
                <FilePlus2 size={13} strokeWidth={1.5} /> New File
              </button>
              <button
                onClick={() => {
                  setExpanded((prev) => new Set([...prev, menu.entry.path]));
                  setCreateName("");
                  setCreating({ parentDir: menu.entry.path, isDir: true });
                  setMenu(null);
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 text-[#ECEFF4] hover:bg-[#242933] cursor-pointer"
              >
                <FolderPlus size={13} strokeWidth={1.5} /> New Folder
              </button>
              <div className="my-1 border-t border-[#222731]" />
            </>
          )}
          <button
            onClick={() => {
              setRenameVal(menu.entry.name);
              setRenamingPath(menu.entry.path);
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-[#ECEFF4] hover:bg-[#242933] cursor-pointer"
          >
            <Pencil size={13} strokeWidth={1.5} /> Rename <span className="ml-auto text-[10px] text-[#7A8294]">F2</span>
          </button>
          <button
            onClick={() => {
              navigator.clipboard.writeText(menu.entry.path).catch(() => {});
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-[#ECEFF4] hover:bg-[#242933] cursor-pointer"
          >
            <Copy size={13} strokeWidth={1.5} /> Copy Path
          </button>
          <button
            onClick={() => {
              onReveal(menu.entry.path);
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-[#ECEFF4] hover:bg-[#242933] cursor-pointer"
          >
            <FolderOpen size={13} strokeWidth={1.5} /> Reveal in Explorer
          </button>
          <div className="my-1 border-t border-[#222731]" />
          <button
            onClick={async () => {
              const target = menu.entry.path;
              setMenu(null);
              await onDelete(target);
              onRefresh();
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-[#FF5449] hover:bg-[#3B1211] cursor-pointer"
          >
            <Trash2 size={13} strokeWidth={1.5} /> Delete
          </button>
        </div>
      )}
    </div>
  );
}
