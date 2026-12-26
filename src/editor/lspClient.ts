import { Channel, invoke } from "@tauri-apps/api/core";

export interface LspEvent {
  key: string;
  kind: "message" | "exit" | "error";
  payload: string;
}

export interface LspConnection {
  language: string;
  workspaceRoot: string;
  sendNotification: (method: string, params: unknown) => Promise<void>;
  sendRequest: (id: number, method: string, params: unknown) => Promise<void>;
  stop: () => Promise<void>;
}

/** Convert a Windows or POSIX file path to a standard `file:///` URI for LSP servers. */
export function pathToFileUri(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  if (normalized.startsWith("/")) {
    return `file://${encodeURI(normalized)}`;
  }
  return `file:///${encodeURI(normalized)}`;
}

/**
 * Per-workspace, per-language Tauri IPC client wrapping PolyForge's Rust stdio
 * JSON-RPC LSP bridge (`lsp_start` / `lsp_send` / `lsp_stop`).
 * Compatible with per-tab CodeMirror 6 `EditorState` isolation (#1).
 */
export async function startLspConnection(
  language: string,
  workspaceRoot: string,
  command: string,
  args: string[],
  onMessage: (ev: LspEvent) => void
): Promise<LspConnection> {
  const channel = new Channel<LspEvent>();
  channel.onmessage = onMessage;

  await invoke<string>("lsp_start", {
    language,
    workspaceRoot,
    command,
    args,
    onEvent: channel,
  });

  const sendRaw = (obj: unknown) =>
    invoke<void>("lsp_send", {
      language,
      workspaceRoot,
      json: JSON.stringify(obj),
    });

  return {
    language,
    workspaceRoot,
    sendNotification: (method, params) =>
      sendRaw({ jsonrpc: "2.0", method, params }),
    sendRequest: (id, method, params) =>
      sendRaw({ jsonrpc: "2.0", id, method, params }),
    stop: () => invoke<void>("lsp_stop", { language, workspaceRoot }),
  };
}
