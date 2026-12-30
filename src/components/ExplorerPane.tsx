import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronRight,
  Copy,
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { LANGUAGE_META, detectLanguageFromPath, joinPath } from "../lib/languages";
import type { FileEntry } from "../lib/types";
import { CartoonFileBadge, CartoonFolderIcon } from "./CartoonIcons";

const WINDOWS_RESERVED = new Set([
  "CON", "PRN", "AUX", "NUL",
  "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
  "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
]);

function findChildren(entries: FileEntry[], root: string | null, dirPath: string): FileEntry[] {
  if (root && dirPath.toLowerCase() === root.toLowerCase()) return entries;
  const walk = (list: FileEntry[]): FileEntry[] | null => {
    for (const e of list) {
      if (e.isDir && e.path.toLowerCase() === dirPath.toLowerCase()) return e.children || [];
      if (e.isDir && e.children) {
        const hit = walk(e.children);
        if (hit) return hit;
      }
    }
    return null;
  };
  return walk(entries) || [];
}

function validateEntryName(
  rawName: string,
  siblings: FileEntry[],
  currentName?: string
): string | null {
  const name = rawName.trim();
  if (!name) return null;
  if (rawName.endsWith(" ") || name.endsWith(".")) {
    return "A file or folder name cannot end with a space or period.";
  }
  const badMatch = name.match(/[<>:"/\\|?*]/);
  if (badMatch) {
    return `The name cannot contain "${badMatch[0]}".`;
  }
  const stem = name.split(".")[0].toUpperCase();
  if (WINDOWS_RESERVED.has(stem)) {
    return `"${stem}" is a reserved Windows device name.`;
  }
  const lower = name.toLowerCase();
  // Allow case-only rename of the same entry
  const isSelfCaseOnly = currentName && currentName.toLowerCase() === lower;
  if (!isSelfCaseOnly) {
    const clash = siblings.find((s) => s.name.toLowerCase() === lower);
    if (clash) {
      return `A file or folder "${clash.name}" already exists at this location. Choose a different name.`;
    }
  }
  return null;
}

interface ExplorerPaneProps {
  root: string | null;
  entries: FileEntry[];
  activePath: string | null;
  themeMode?: "obsidian" | "cartoon-3d";
  onOpenFile: (path: string, focusEditor?: boolean) => void;
  onRefresh: () => void;
  onCreate: (path: string, isDir: boolean) => Promise<string>;
  onRename: (oldPath: string, newPath: string) => Promise<void>;
  onMove: (sourcePath: string, targetDir: string) => Promise<void>;
  onDelete: (path: string) => Promise<void>;
  onReveal: (path: string) => Promise<void>;
  onOpenFolder: () => void;
  onError: (msg: string) => void;
}

export function ExplorerPane({
  root,
  entries,
  activePath,
  themeMode = "obsidian",
  onOpenFile,
  onRefresh,
  onCreate,
  onRename,
  onMove,
  onDelete,
  onReveal,
  onOpenFolder,
  onError,
}: ExplorerPaneProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [dragPath, setDragPath] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [creating, setCreating] = useState<{ parentDir: string; isDir: boolean } | null>(null);
  const [createName, setCreateName] = useState("");
  const [createServerErr, setCreateServerErr] = useState<string | null>(null);
  const [createShake, setCreateShake] = useState(0);

  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [renameServerErr, setRenameServerErr] = useState<string | null>(null);
  const [renameShake, setRenameShake] = useState(0);

  const [menu, setMenu] = useState<{ x: number; y: number; entry: FileEntry } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<FileEntry | null>(null);
  const createInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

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

  const createValidationErr = useMemo(() => {
    if (!creating) return null;
    if (createServerErr) return createServerErr;
    return validateEntryName(createName, findChildren(entries, root, creating.parentDir));
  }, [creating, createName, createServerErr, entries, root]);

  const toggleDir = (p: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const triggerCreateShake = () => {
    setCreateShake((s) => s + 1);
    createInputRef.current?.focus();
  };

  const submitCreate = async (fromBlur = false) => {
    if (!creating) return;
    const trimmed = createName.trim();
    if (!trimmed) {
      setCreating(null);
      setCreateServerErr(null);
      return;
    }
    const localErr = validateEntryName(trimmed, findChildren(entries, root, creating.parentDir));
    if (localErr) {
      if (!fromBlur) triggerCreateShake();
      return;
    }
    const fullTarget = joinPath(creating.parentDir, trimmed);
    const isDir = creating.isDir;
    const parentDir = creating.parentDir;
    try {
      const createdPath = await onCreate(fullTarget, isDir);
      setCreating(null);
      setCreateName("");
      setCreateServerErr(null);
      setExpanded((prev) => new Set([...prev, parentDir]));
      setSelectedPath(createdPath);
      onRefresh();
      if (!isDir) {
        onOpenFile(createdPath, true);
      }
    } catch (err) {
      setCreateServerErr(String(err));
      triggerCreateShake();
    }
  };

  const submitRename = async (entry: FileEntry, fromBlur = false) => {
    const trimmed = renameVal.trim();
    if (!trimmed || trimmed === entry.name) {
      setRenamingPath(null);
      setRenameServerErr(null);
      return;
    }
    const parent = entry.path.slice(0, Math.max(entry.path.lastIndexOf("\\"), entry.path.lastIndexOf("/")));
    const localErr = validateEntryName(renameVal, findChildren(entries, root, parent), entry.name);
    if (localErr) {
      if (!fromBlur) {
        setRenameShake((s) => s + 1);
        renameInputRef.current?.focus();
      }
      return;
    }
    try {
      await onRename(entry.path, joinPath(parent, trimmed));
      setRenamingPath(null);
      setRenameServerErr(null);
      onRefresh();
    } catch (err) {
      setRenameServerErr(String(err));
      setRenameShake((s) => s + 1);
      renameInputRef.current?.focus();
    }
  };

  const renderInlineCreate = (indentPx: number) => {
    const hasErr = Boolean(createValidationErr);
    return (
      <div style={{ paddingLeft: `${indentPx}px` }} className="pr-2 py-0.5 flex flex-col gap-0.5">
        <input
          key={`c-${createShake}`}
          ref={createInputRef}
          autoFocus
          value={createName}
          placeholder={creating?.isDir ? "folder name" : "file name"}
          onChange={(e) => {
            setCreateName(e.target.value);
            if (createServerErr) setCreateServerErr(null);
          }}
          onBlur={() => submitCreate(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submitCreate(false);
            }
            if (e.key === "Escape") {
              setCreating(null);
              setCreateName("");
              setCreateServerErr(null);
            }
          }}
          className={`w-full h-[22px] px-2 rounded bg-[#0D0F12] text-[12px] text-[#ECEFF4] focus:outline-none border ${
            hasErr ? "border-[#FF5449] explorer-shake" : "border-[#22C55E]"
          }`}
        />
        {hasErr && (
          <div className="px-2 py-1 rounded bg-[#3B1211] border border-[#FF5449]/65 text-[11px] leading-[15px] text-[#FFB4AD] break-words whitespace-normal">
            {createValidationErr}
          </div>
        )}
      </div>
    );
  };

  const renderNode = (entry: FileEntry, depth: number) => {
    const isExp = expanded.has(entry.path);
    const isActive = activePath === entry.path || selectedPath === entry.path;
    const isDrop = dropTarget === entry.path;
    const lang = !entry.isDir ? detectLanguageFromPath(entry.path) : "text";
    const meta = LANGUAGE_META[lang];
    const isRenaming = renamingPath === entry.path;
    const parentDir = entry.path.slice(0, Math.max(entry.path.lastIndexOf("\\"), entry.path.lastIndexOf("/")));
    const renameErr = isRenaming
      ? renameServerErr || validateEntryName(renameVal, findChildren(entries, root, parentDir), entry.name)
      : null;

    return (
      <div key={entry.path}>
        <div
          draggable={!isRenaming}
          aria-expanded={entry.isDir ? isExp : undefined}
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
              try {
                await onMove(src, entry.path);
                setExpanded((prev) => new Set([...prev, entry.path]));
                onRefresh();
              } catch (err) {
                onError(String(err));
              }
            }
          }}
          onClick={() => {
            setSelectedPath(entry.path);
            if (entry.isDir) toggleDir(entry.path);
            else onOpenFile(entry.path);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu({ x: e.clientX, y: e.clientY, entry });
          }}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          className={`h-[26px] pr-2 flex items-center gap-1.5 text-[12px] cursor-pointer transition-all duration-150 ease-out rounded-lg mx-1 ${
            dragPath === entry.path
              ? "explorer-dragging text-[#ECEFF4]"
              : isDrop
                ? "ring-1 ring-[#22C55E] bg-[#003915]/60 text-[#ECEFF4]"
                : isActive
                  ? "pf-explorer-active bg-[#1C2028] text-[#ECEFF4]"
                  : "text-[#C5CBD6] hover:bg-[#1C2028]/60"
          }`}
        >
          {entry.isDir ? (
            <>
              <ChevronRight
                size={12.5}
                strokeWidth={1.75}
                data-open={isExp}
                className="explorer-chevron text-[#8E97A8] shrink-0"
              />
              {themeMode === "cartoon-3d" ? (
                <CartoonFolderIcon open={isExp} />
              ) : isExp ? (
                <FolderOpen size={13.5} strokeWidth={1.5} className="text-[#ECEFF4] shrink-0" />
              ) : (
                <Folder size={13.5} strokeWidth={1.5} className="text-[#8E97A8] shrink-0" />
              )}
            </>
          ) : (
            <>
              <span className="w-[12.5px] shrink-0" />
              {themeMode === "cartoon-3d" ? (
                <CartoonFileBadge lang={lang} />
              ) : (
                <span
                  className="w-2 h-2 rounded-full shrink-0 ml-0.5 mr-0.5"
                  style={{ backgroundColor: lang === "text" ? "#545D6E" : meta.color }}
                />
              )}
            </>
          )}

          {isRenaming ? (
            <input
              key={`r-${renameShake}`}
              ref={renameInputRef}
              autoFocus
              value={renameVal}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                setRenameVal(e.target.value);
                if (renameServerErr) setRenameServerErr(null);
              }}
              onBlur={() => submitRename(entry, true)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  submitRename(entry, false);
                }
                if (e.key === "Escape") {
                  setRenamingPath(null);
                  setRenameServerErr(null);
                }
              }}
              className={`flex-1 min-w-0 h-[20px] px-1.5 rounded bg-[#0D0F12] text-[12px] text-[#ECEFF4] focus:outline-none border ${
                renameErr ? "border-[#FF5449] explorer-shake" : "border-[#22C55E]"
              }`}
            />
          ) : (
            <span className="truncate flex-1" title={entry.name}>
              {entry.name}
            </span>
          )}
        </div>

        {isRenaming && renameErr && (
          <div style={{ paddingLeft: `${26 + depth * 14}px` }} className="pr-2 py-0.5">
            <div className="px-2 py-1 rounded bg-[#3B1211] border border-[#FF5449]/65 text-[11px] leading-[15px] text-[#FFB4AD] break-words whitespace-normal">
              {renameErr}
            </div>
          </div>
        )}

        {entry.isDir && isExp && (
          <div
            style={{ marginLeft: `${15 + depth * 14}px` }}
            className="explorer-indent-guide"
          >
            {creating && creating.parentDir === entry.path && renderInlineCreate(8)}
            {(entry.children || []).map((c) => renderNode(c, 0))}
          </div>
        )}
      </div>
    );
  };

  if (!root) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-4 gap-3 text-center">
        <p className="text-[12px] text-[#8E97A8]">No workspace folder open.</p>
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
          try {
            await onMove(src, root);
            onRefresh();
          } catch (err) {
            onError(String(err));
          }
        }
      }}
    >
      {/* Header */}
      <div className="h-[34px] shrink-0 px-3 flex items-center justify-between border-b border-[#222731]">
        <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#8E97A8]">
          Explorer
        </span>
        <div className="flex items-center gap-0.5">
          <button
            onClick={() => {
              setCreateName("");
              setCreateServerErr(null);
              setCreating({ parentDir: root, isDir: false });
            }}
            className="p-1 rounded text-[#8E97A8] hover:text-[#ECEFF4] hover:bg-[#1C2028] cursor-pointer"
            title="New File"
            aria-label="New File"
          >
            <FilePlus size={14} strokeWidth={1.5} />
          </button>
          <button
            onClick={() => {
              setCreateName("");
              setCreateServerErr(null);
              setCreating({ parentDir: root, isDir: true });
            }}
            className="p-1 rounded text-[#8E97A8] hover:text-[#ECEFF4] hover:bg-[#1C2028] cursor-pointer"
            title="New Folder"
            aria-label="New Folder"
          >
            <FolderPlus size={14} strokeWidth={1.5} />
          </button>
          <button
            onClick={onRefresh}
            className="p-1 rounded text-[#8E97A8] hover:text-[#ECEFF4] hover:bg-[#1C2028] cursor-pointer"
            title="Refresh"
            aria-label="Refresh Explorer"
          >
            <RefreshCw size={13} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Tree */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden py-1.5 ${
          dropTarget === root ? "ring-1 ring-inset ring-[#22C55E]" : ""
        }`}
      >
        {creating && creating.parentDir === root && renderInlineCreate(8)}
        {entries.map((entry) => renderNode(entry, 0))}
      </div>

      {/* Context Menu */}
      {menu && (
        <div
          style={{ left: menu.x, top: menu.y, boxShadow: "0 8px 24px rgba(0,0,0,0.55)" }}
          className="fixed z-50 w-[180px] rounded-lg bg-[#1C2028] border border-[#242933] py-1 text-[12px]"
          onClick={(e) => e.stopPropagation()}
        >
          {menu.entry.isDir && (
            <>
              <button
                onClick={() => {
                  setExpanded((prev) => new Set([...prev, menu.entry.path]));
                  setCreateName("");
                  setCreateServerErr(null);
                  setCreating({ parentDir: menu.entry.path, isDir: false });
                  setMenu(null);
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 text-[#ECEFF4] hover:bg-[#242933] cursor-pointer"
              >
                <FilePlus size={13.5} strokeWidth={1.5} /> New File
              </button>
              <button
                onClick={() => {
                  setExpanded((prev) => new Set([...prev, menu.entry.path]));
                  setCreateName("");
                  setCreateServerErr(null);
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
              setRenameServerErr(null);
              setRenamingPath(menu.entry.path);
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-[#ECEFF4] hover:bg-[#242933] cursor-pointer"
          >
            <Pencil size={13} strokeWidth={1.5} /> Rename <span className="ml-auto text-[10px] text-[#8E97A8]">F2</span>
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
              onReveal(menu.entry.path).catch((err) => onError(String(err)));
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-[#ECEFF4] hover:bg-[#242933] cursor-pointer"
          >
            <FolderOpen size={13} strokeWidth={1.5} /> Reveal in Explorer
          </button>
          <div className="my-1 border-t border-[#222731]" />
          <button
            onClick={() => {
              const target = menu.entry;
              setMenu(null);
              setConfirmDelete(target);
            }}
            className="w-full px-3 py-1.5 flex items-center gap-2 text-[#FF5449] hover:bg-[#3B1211] cursor-pointer"
          >
            <Trash2 size={13} strokeWidth={1.5} /> Move to Recycle Bin
          </button>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-[#0D0F12]/75 flex items-center justify-center p-4"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            className="w-full max-w-[380px] rounded-xl bg-[#1C2028] border border-[#242933] p-5 flex flex-col gap-4"
            style={{ boxShadow: "0 14px 36px rgba(0,0,0,0.58)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-[14px] font-semibold text-[#ECEFF4]">
                Move {confirmDelete.isDir ? "folder" : "file"} to Recycle Bin?
              </h3>
              <p className="text-[12px] text-[#8E97A8] mt-1 break-words">
                <span className="font-mono-tabular text-[#ECEFF4]">{confirmDelete.name}</span>{" "}
                can be restored from the Windows Recycle Bin.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="keycap-btn h-[30px] px-3 rounded-lg text-[12px] text-[#ECEFF4] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDelete.path;
                  setConfirmDelete(null);
                  try {
                    await onDelete(target);
                    onRefresh();
                  } catch (err) {
                    onError(String(err));
                  }
                }}
                className="h-[30px] px-3.5 rounded-lg text-[12px] font-medium bg-[#3B1211] border border-[#FF5449]/55 text-[#FFB4AD] hover:bg-[#4e1817] transition-colors cursor-pointer"
              >
                Move to Recycle Bin
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
