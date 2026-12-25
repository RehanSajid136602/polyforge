import { useMemo, useState } from "react";
import {
  FilePlus2,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { RecentWorkspace, ToolchainInfo } from "../lib/types";
import { LANGUAGE_META } from "../lib/languages";

interface WelcomeLaunchpadProps {
  recents: RecentWorkspace[];
  toolchains: ToolchainInfo[];
  onNewFile: () => void;
  onOpenFolder: () => void;
  onCreateProject: (name: string, parentDir: string) => Promise<void>;
  onPickFolder: () => Promise<string | null>;
  onCloneRepo: (url: string, destDir: string) => Promise<void>;
  onOpenRecent: (path: string) => void;
  onRemoveRecent: (path: string) => void;
  onOpenToolchainSettings: () => void;
  onOpenScratch: (lang: string) => void;
}

export function WelcomeLaunchpad({
  recents,
  toolchains,
  onNewFile,
  onOpenFolder,
  onCreateProject,
  onPickFolder,
  onCloneRepo,
  onOpenRecent,
  onRemoveRecent,
  onOpenToolchainSettings,
  onOpenScratch,
}: WelcomeLaunchpadProps) {
  const [filter, setFilter] = useState("");
  const [modal, setModal] = useState<"project" | "clone" | null>(null);
  const [projName, setProjName] = useState("");
  const [projParent, setProjParent] = useState("");
  const [cloneUrl, setCloneUrl] = useState("");
  const [cloneDest, setCloneDest] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const filteredRecents = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return recents.filter(
      (r) =>
        !q || r.name.toLowerCase().includes(q) || r.path.toLowerCase().includes(q)
    );
  }, [recents, filter]);

  // Deduplicated toolchain readiness pills: C/C++ · GCC, .NET, Python, Java
  const pills = useMemo(() => {
    const cpp = toolchains.find((t) => t.id === "cpp") || toolchains.find((t) => t.id === "c");
    const cs = toolchains.find((t) => t.id === "csharp");
    const py = toolchains.find((t) => t.id === "python");
    const jv = toolchains.find((t) => t.id === "java");
    return [
      { id: "cpp", label: "C/C++ · GCC", info: cpp },
      { id: "csharp", label: ".NET", info: cs },
      { id: "python", label: "Python", info: py },
      { id: "java", label: "Java", info: jv },
    ];
  }, [toolchains]);

  const handleCreateProject = async () => {
    if (!projName.trim() || !projParent.trim()) {
      setErr("Enter a project name and choose a folder.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await onCreateProject(projName.trim(), projParent.trim());
      setModal(null);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleClone = async () => {
    if (!cloneUrl.trim() || !cloneDest.trim()) {
      setErr("Enter a repository URL and destination folder.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await onCloneRepo(cloneUrl.trim(), cloneDest.trim());
      setModal(null);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#0D0F12] overflow-y-auto">
      <div className="flex-1 w-full max-w-[920px] mx-auto px-8 py-12 flex flex-col gap-9">
        {/* Brand Header */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-3">
            <span className="w-8 h-8 rounded-[8px] bg-[#13161C] border border-[#242933] flex items-center justify-center">
              <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
                <path
                  d="M4 3.5L9.5 8L4 12.5"
                  stroke="#22C55E"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M9.5 12.5H12.5"
                  stroke="#ECEFF4"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#ECEFF4]">
              PolyForge
            </h1>
          </div>
          <p className="text-[13px] text-[#7A8294] pl-[44px]">
            Zero-config polyglot desktop IDE for C, C++, C#, Python, and Java.
          </p>
        </div>

        {/* Primary Action Row */}
        <div className="grid grid-cols-4 gap-3">
          <button
            onClick={onNewFile}
            className="keycap-btn rounded-xl p-4 flex flex-col items-start gap-3 text-left cursor-pointer"
          >
            <div className="w-full flex items-center justify-between">
              <FilePlus2 size={17} strokeWidth={1.5} className="text-[#ECEFF4]" />
              <span className="keycap-badge">Ctrl+N</span>
            </div>
            <div>
              <div className="text-[13px] font-semibold text-[#ECEFF4]">New File</div>
              <div className="text-[11.5px] text-[#7A8294] mt-0.5">Start coding right away</div>
            </div>
          </button>

          <button
            onClick={onOpenFolder}
            className="keycap-btn rounded-xl p-4 flex flex-col items-start gap-3 text-left cursor-pointer hover:border-[#22C55E]/50"
          >
            <div className="w-full flex items-center justify-between">
              <FolderOpen size={17} strokeWidth={1.5} className="text-[#22C55E]" />
              <span className="keycap-badge">Ctrl+O</span>
            </div>
            <div>
              <div className="text-[13px] font-semibold text-[#ECEFF4]">Open Folder</div>
              <div className="text-[11.5px] text-[#7A8294] mt-0.5">Auto-detect languages</div>
            </div>
          </button>

          <button
            onClick={() => {
              setErr(null);
              setModal("project");
            }}
            className="keycap-btn rounded-xl p-4 flex flex-col items-start gap-3 text-left cursor-pointer"
          >
            <div className="w-full flex items-center justify-between">
              <FolderPlus size={17} strokeWidth={1.5} className="text-[#ECEFF4]" />
              <span className="keycap-badge">Ctrl+Shift+N</span>
            </div>
            <div>
              <div className="text-[13px] font-semibold text-[#ECEFF4]">New Project</div>
              <div className="text-[11.5px] text-[#7A8294] mt-0.5">Name &amp; folder only</div>
            </div>
          </button>

          <button
            onClick={() => {
              setErr(null);
              setModal("clone");
            }}
            className="keycap-btn rounded-xl p-4 flex flex-col items-start gap-3 text-left cursor-pointer"
          >
            <div className="w-full flex items-center justify-between">
              <GitBranch size={17} strokeWidth={1.5} className="text-[#ECEFF4]" />
              <span className="keycap-badge">Ctrl+Shift+G</span>
            </div>
            <div>
              <div className="text-[13px] font-semibold text-[#ECEFF4]">Clone Repo</div>
              <div className="text-[11.5px] text-[#7A8294] mt-0.5">Pull from Git URL</div>
            </div>
          </button>
        </div>

        {/* Instant Scratchpads */}
        <div className="flex flex-col gap-2.5">
          <div className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#7A8294]">
            Instant Scratchpads
          </div>
          <div className="grid grid-cols-5 gap-2.5">
            {(["c", "cpp", "csharp", "python", "java"] as const).map((lang) => {
              const meta = LANGUAGE_META[lang];
              return (
                <button
                  key={lang}
                  onClick={() => onOpenScratch(lang)}
                  className="keycap-btn rounded-[8px] px-3 py-2.5 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="text-[12.5px] font-medium text-[#ECEFF4]">
                      {meta.label}
                    </span>
                  </span>
                  <span className="text-[10.5px] font-mono-tabular text-[#7A8294]">
                    {meta.defaultCompiler}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Recent Workspaces */}
        <div className="flex flex-col gap-2.5 flex-1">
          <div className="flex items-center justify-between">
            <div className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#7A8294]">
              Recent Workspaces
            </div>
            <div className="relative">
              <Search
                size={12}
                strokeWidth={1.5}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7A8294]"
              />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter recent…"
                className="h-[26px] w-[190px] pl-7 pr-2 rounded-lg bg-[#13161C] border border-[#222731] text-[12px] text-[#ECEFF4] placeholder-[#7A8294] focus:outline-none focus:border-[#22C55E]"
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#13161C] border border-[#222731] overflow-hidden divide-y divide-[#222731]">
            {filteredRecents.length === 0 ? (
              <div className="px-4 py-8 text-center text-[12.5px] text-[#7A8294]">
                No recent workspaces yet. Open a folder or launch a scratchpad above.
              </div>
            ) : (
              filteredRecents.map((ws) => (
                <div
                  key={ws.path}
                  onClick={() => onOpenRecent(ws.path)}
                  className="group px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#1C2028] transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex items-center gap-3">
                    <FolderOpen size={14} strokeWidth={1.5} className="text-[#7A8294] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#ECEFF4] truncate">
                        {ws.name}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-[#7A8294] truncate">
                        {ws.path}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="flex items-center gap-1">
                      {ws.languages.map((l) => (
                        <span
                          key={l}
                          className="w-2 h-2 rounded-full"
                          style={{
                            backgroundColor:
                              LANGUAGE_META[l as keyof typeof LANGUAGE_META]?.color || "#7A8294",
                          }}
                          title={l}
                        />
                      ))}
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveRecent(ws.path);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[#242933] text-[#7A8294] hover:text-[#FF5449] transition-all cursor-pointer"
                      title="Remove from recent"
                    >
                      <Trash2 size={13} strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Bottom Deduplicated Toolchain Readiness Bar */}
      <div className="border-t border-[#222731] bg-[#13161C]/70 px-6 py-2.5 flex items-center justify-center gap-2.5 flex-wrap">
        {pills.map((p) => {
          const ok = p.info?.available ?? false;
          return (
            <button
              key={p.id}
              onClick={onOpenToolchainSettings}
              className="flex items-center gap-2 h-[26px] px-3 rounded-full bg-[#1C2028] border border-[#242933] hover:border-[#2f3644] text-[11.5px] font-mono-tabular transition-colors cursor-pointer"
              title={
                ok
                  ? `${p.label} ready (${p.info?.path || ""})`
                  : `${p.label} not found — click to install via Portable Vault`
              }
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: ok ? "#22C55E" : "#F59E0B" }}
              />
              <span className="text-[#ECEFF4]">{p.label}</span>
              <span className="text-[#7A8294]">
                {ok ? p.info?.version || "Ready" : "Install"}
              </span>
            </button>
          );
        })}
      </div>

      {/* New Project / Clone Modals */}
      {modal && (
        <div
          className="fixed inset-0 z-50 bg-[#0D0F12]/75 flex items-center justify-center p-4"
          onClick={() => setModal(null)}
        >
          <div
            className="w-full max-w-[440px] rounded-[12px] bg-[#1C2028] border border-[#242933] p-5 flex flex-col gap-4"
            style={{ boxShadow: "0 12px 32px rgba(0,0,0,0.5)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[#ECEFF4]">
                {modal === "project" ? "New Project" : "Clone Git Repository"}
              </h2>
              <button
                onClick={() => setModal(null)}
                className="p-1 rounded hover:bg-[#242933] text-[#7A8294] cursor-pointer"
              >
                <X size={15} strokeWidth={1.5} />
              </button>
            </div>

            {modal === "project" ? (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12px] text-[#7A8294]">Project Name</label>
                  <input
                    autoFocus
                    value={projName}
                    onChange={(e) => setProjName(e.target.value)}
                    placeholder="my-project"
                    className="h-[34px] px-3 rounded-lg bg-[#0D0F12] border border-[#242933] text-[13px] text-[#ECEFF4] focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12px] text-[#7A8294]">Parent Folder</label>
                  <div className="flex gap-2">
                    <input
                      value={projParent}
                      onChange={(e) => setProjParent(e.target.value)}
                      placeholder="Choose location…"
                      className="flex-1 h-[34px] px-3 rounded-lg bg-[#0D0F12] border border-[#242933] text-[12px] font-mono-tabular text-[#ECEFF4] focus:outline-none focus:border-[#22C55E]"
                    />
                    <button
                      onClick={async () => {
                        const p = await onPickFolder();
                        if (p) setProjParent(p);
                      }}
                      className="keycap-btn h-[34px] px-3 rounded-lg text-[12px] text-[#ECEFF4] cursor-pointer"
                    >
                      Browse
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12px] text-[#7A8294]">Repository URL</label>
                  <input
                    autoFocus
                    value={cloneUrl}
                    onChange={(e) => setCloneUrl(e.target.value)}
                    placeholder="https://github.com/user/repo.git"
                    className="h-[34px] px-3 rounded-lg bg-[#0D0F12] border border-[#242933] text-[12.5px] font-mono-tabular text-[#ECEFF4] focus:outline-none focus:border-[#22C55E]"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12px] text-[#7A8294]">Destination Folder</label>
                  <div className="flex gap-2">
                    <input
                      value={cloneDest}
                      onChange={(e) => setCloneDest(e.target.value)}
                      placeholder="Choose location…"
                      className="flex-1 h-[34px] px-3 rounded-lg bg-[#0D0F12] border border-[#242933] text-[12px] font-mono-tabular text-[#ECEFF4] focus:outline-none focus:border-[#22C55E]"
                    />
                    <button
                      onClick={async () => {
                        const p = await onPickFolder();
                        if (p) setCloneDest(p);
                      }}
                      className="keycap-btn h-[34px] px-3 rounded-lg text-[12px] text-[#ECEFF4] cursor-pointer"
                    >
                      Browse
                    </button>
                  </div>
                </div>
              </>
            )}

            {err && <div className="text-[12px] text-[#FF5449]">{err}</div>}

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => setModal(null)}
                className="keycap-btn h-[32px] px-3 rounded-lg text-[12px] text-[#ECEFF4] cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={busy}
                onClick={modal === "project" ? handleCreateProject : handleClone}
                className="keycap-emerald h-[32px] px-4 rounded-lg text-[12px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? "Working…" : modal === "project" ? "Create Project" : "Clone"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
