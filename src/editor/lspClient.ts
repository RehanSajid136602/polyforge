import { Channel, invoke } from "@tauri-apps/api/core";
import type { Completion } from "@codemirror/autocomplete";

export interface LspEvent {
  key: string;
  kind: "message" | "exit" | "error";
  payload: string;
}

/** Convert a Windows or POSIX file path to a standard `file:///` URI for LSP servers. */
export function pathToFileUri(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const encodeSegs = (p: string) =>
    p
      .split("/")
      .map((seg, i) => (i === 0 && /^[A-Za-z]:$/.test(seg) ? seg : encodeURIComponent(seg)))
      .join("/");
  if (normalized.startsWith("/")) {
    return `file://${encodeSegs(normalized)}`;
  }
  return `file:///${encodeSegs(normalized)}`;
}

interface PendingReq {
  resolve: (result: unknown) => void;
  reject: (err: unknown) => void;
  timer: number;
}

interface LspCompletionItem {
  label: string;
  filterText?: string;
  insertText?: string;
  detail?: string;
  kind?: number;
  sortText?: string;
}

function mapLspKind(kind?: number): string {
  switch (kind) {
    case 2:
    case 3:
    case 4:
      return "function";
    case 5:
    case 6:
    case 13:
      return "variable";
    case 7:
    case 8:
    case 22:
      return "class";
    case 9:
      return "namespace";
    case 14:
      return "keyword";
    case 15:
      return "snippet";
    default:
      return "text";
  }
}

class LiveLspSession {
  readonly language: string;
  readonly workspaceRoot: string;
  private nextId = 1;
  private pending = new Map<number, PendingReq>();
  private openVersions = new Map<string, number>();
  ready = false;
  serverName = "";
  lastError = "";
  private listeners = new Set<(connected: boolean, name: string, error?: string) => void>();
  private syncTimers = new Map<string, number>();

  constructor(language: string, workspaceRoot: string) {
    this.language = language;
    this.workspaceRoot = workspaceRoot;
  }

  onStatus(fn: (connected: boolean, name: string, error?: string) => void): () => void {
    this.listeners.add(fn);
    fn(this.ready, this.serverName, this.lastError || undefined);
    return () => this.listeners.delete(fn);
  }

  private emitStatus() {
    for (const fn of this.listeners) fn(this.ready, this.serverName, this.lastError || undefined);
  }

  async connect(serverPath: string, serverName: string, args: string[]): Promise<boolean> {
    this.serverName = serverName;
    this.lastError = "";
    const channel = new Channel<LspEvent>();
    channel.onmessage = (ev) => {
      if (ev.kind === "message") {
        this.handleMessage(ev.payload);
      } else {
        this.ready = false;
        this.lastError = ev.payload || "LSP session closed";
        this.emitStatus();
        for (const [, p] of this.pending) {
          window.clearTimeout(p.timer);
          p.reject(new Error(ev.payload));
        }
        this.pending.clear();
      }
    };

    try {
      await invoke<string>("lsp_start", {
        language: this.language,
        workspaceRoot: this.workspaceRoot,
        command: serverPath,
        args,
        onEvent: channel,
      });
      await this.request("initialize", {
        processId: null,
        rootUri: pathToFileUri(this.workspaceRoot),
        capabilities: {
          textDocument: {
            completion: {
              completionItem: {
                snippetSupport: false,
                documentationFormat: ["plaintext"],
              },
            },
          },
        },
      });
      await this.notify("initialized", {});
      this.ready = true;
      this.lastError = "";
      this.emitStatus();
      return true;
    } catch (err) {
      this.ready = false;
      this.lastError = String(err);
      this.emitStatus();
      return false;
    }
  }

  private handleMessage(raw: string) {
    let msg: { id?: number; result?: unknown; error?: { message?: string } };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (typeof msg.id === "number") {
      const p = this.pending.get(msg.id);
      if (p) {
        this.pending.delete(msg.id);
        window.clearTimeout(p.timer);
        if (msg.error) p.reject(new Error(msg.error.message || "LSP error"));
        else p.resolve(msg.result);
      }
    }
  }

  private sendRaw(obj: unknown): Promise<void> {
    return invoke<void>("lsp_send", {
      language: this.language,
      workspaceRoot: this.workspaceRoot,
      json: JSON.stringify(obj),
    });
  }

  notify(method: string, params: unknown): Promise<void> {
    return this.sendRaw({ jsonrpc: "2.0", method, params }).catch(() => {});
  }

  request(method: string, params: unknown, timeoutMs = 4000): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`LSP timeout: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.sendRaw({ jsonrpc: "2.0", id, method, params }).catch((err) => {
        window.clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      });
    });
  }

  scheduleSync(filePath: string, languageId: string, text: string, delayMs = 120) {
    if (!this.ready) return;
    const uri = pathToFileUri(filePath);
    const prev = this.syncTimers.get(uri);
    if (prev !== undefined) window.clearTimeout(prev);
    const timer = window.setTimeout(() => {
      this.syncTimers.delete(uri);
      this.syncDocument(filePath, languageId, text);
    }, delayMs);
    this.syncTimers.set(uri, timer);
  }

  syncDocument(filePath: string, languageId: string, text: string) {
    if (!this.ready) return;
    const uri = pathToFileUri(filePath);
    const pendingTimer = this.syncTimers.get(uri);
    if (pendingTimer !== undefined) {
      window.clearTimeout(pendingTimer);
      this.syncTimers.delete(uri);
    }
    const prev = this.openVersions.get(uri);
    if (prev === undefined) {
      this.openVersions.set(uri, 1);
      this.notify("textDocument/didOpen", {
        textDocument: {
          uri,
          languageId,
          version: 1,
          text,
        },
      });
    } else {
      const next = prev + 1;
      this.openVersions.set(uri, next);
      this.notify("textDocument/didChange", {
        textDocument: { uri, version: next },
        contentChanges: [{ text }],
      });
    }
  }

  async complete(
    filePath: string,
    line0: number,
    character0: number
  ): Promise<Completion[]> {
    if (!this.ready) return [];
    const uri = pathToFileUri(filePath);
    const result = (await this.request(
      "textDocument/completion",
      {
        textDocument: { uri },
        position: { line: line0, character: character0 },
      },
      1800
    ).catch(() => null)) as
      | { items?: LspCompletionItem[] }
      | LspCompletionItem[]
      | null;
    if (!result) return [];
    const items = Array.isArray(result) ? result : result.items || [];
    return items.slice(0, 60).map((it) => {
      const cleanLabel = (it.filterText || it.label).replace(/^\s+/, "");
      const cleanApply = (it.insertText || it.filterText || it.label)
        .replace(/^\s+/, "")
        .replace(/\$\{\d+:?([^}]*)\}/g, "$1")
        .replace(/\$\d+/g, "");
      return {
        label: cleanLabel,
        apply: cleanApply,
        detail: it.detail || undefined,
        type: mapLspKind(it.kind),
        boost: 25,
      };
    });
  }
}

const sessions = new Map<string, LiveLspSession>();
const connecting = new Map<string, Promise<LiveLspSession | null>>();
let lastLspError = "";

export function getLastLspError(): string {
  return lastLspError;
}

export function getOrStartLspSession(
  language: string,
  workspaceRoot: string,
  filePath: string,
  standard: string
): Promise<LiveLspSession | null> {
  const lspLang = language === "c" ? "cpp" : language;
  if (lspLang !== "cpp") return Promise.resolve(null);
  const key = `${lspLang}::${workspaceRoot}`;
  const existing = sessions.get(key);
  if (existing?.ready) return Promise.resolve(existing);
  const inflight = connecting.get(key);
  if (inflight) return inflight;

  const p = (async () => {
    try {
      const status = await invoke<{
        available: boolean;
        serverName?: string | null;
        serverPath?: string | null;
      }>("detect_local_lsp", { language: lspLang });
      if (!status.available || !status.serverPath) {
        lastLspError = "clangd not installed (install in Settings → Languages & Toolchains).";
        return null;
      }

      await invoke("ensure_compile_commands", {
        workspaceRoot,
        filePath,
        standard,
      }).catch((e) => {
        lastLspError = `compile_commands.json warning: ${String(e)}`;
      });
      const launchArgs = await invoke<string[]>("get_clangd_launch_args").catch(() => [
        "--pch-storage=memory",
        "--background-index",
      ]);

      const session = new LiveLspSession(lspLang, workspaceRoot);
      const ok = await session.connect(
        status.serverPath,
        status.serverName || "clangd",
        launchArgs
      );
      if (ok) {
        lastLspError = "";
        sessions.set(key, session);
        return session;
      }
      lastLspError = session.lastError || "clangd failed to initialize.";
      return null;
    } catch (e) {
      lastLspError = String(e);
      return null;
    } finally {
      connecting.delete(key);
    }
  })();
  connecting.set(key, p);
  return p;
}

export function getActiveLspSession(
  language: string,
  workspaceRoot: string
): LiveLspSession | null {
  const lspLang = language === "c" ? "cpp" : language;
  return sessions.get(`${lspLang}::${workspaceRoot}`) || null;
}
