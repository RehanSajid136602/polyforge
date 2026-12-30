import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { RotateCcw } from "lucide-react";
import type { ShellProfile } from "../lib/types";

export interface TerminalPaneHandle {
  sendCommand: (cmd: string) => void;
  waitUntilReadyAndRun: (cmd: string, clearFirst?: boolean) => Promise<void>;
  sendInterrupt: () => void;
  clear: () => void;
  focus: () => void;
}

interface TerminalPaneProps {
  cwd: string | null;
  defaultShell: string;
  sessionKey?: string;
  themeMode?: "obsidian" | "cartoon-3d";
}

export const TerminalPane = forwardRef<TerminalPaneHandle, TerminalPaneProps>(function TerminalPane(
  { cwd, defaultShell, sessionKey = "main-term", themeMode = "obsidian" },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const [shells, setShells] = useState<ShellProfile[]>([]);
  const [activeShell, setActiveShell] = useState(defaultShell || "powershell");
  const [restartTick, setRestartTick] = useState(0);
  const ptyReadyRef = useRef(false);
  const readyWaitersRef = useRef<Array<() => void>>([]);
  const activeShellRef = useRef(activeShell);
  activeShellRef.current = activeShell;

  // Keep active shell synced when Settings -> Default shell changes
  useEffect(() => {
    if (defaultShell && defaultShell !== activeShellRef.current) {
      setActiveShell(defaultShell);
    }
  }, [defaultShell]);

  const markPtyReady = () => {
    ptyReadyRef.current = true;
    const waiters = readyWaitersRef.current.splice(0);
    for (const resolve of waiters) resolve();
  };

  useImperativeHandle(
    ref,
    () => ({
      sendCommand: (cmd: string) => {
        invoke("pty_write", { sessionId: sessionKey, data: `${cmd}\r` }).catch(() => {});
        termRef.current?.focus();
      },
      waitUntilReadyAndRun: async (cmd: string, clearFirst = false) => {
        if (!ptyReadyRef.current) {
          await new Promise<void>((resolve) => {
            const timer = window.setTimeout(() => {
              readyWaitersRef.current = readyWaitersRef.current.filter((w) => w !== done);
              resolve();
            }, 3000);
            const done = () => {
              window.clearTimeout(timer);
              resolve();
            };
            readyWaitersRef.current.push(done);
          });
        }
        try {
          fitRef.current?.fit();
        } catch {
          // ignore
        }
        if (clearFirst) {
          termRef.current?.clear();
          const clearCmd = activeShellRef.current === "cmd" ? "cls" : "clear";
          await invoke("pty_write", { sessionId: sessionKey, data: `${clearCmd}\r` }).catch(() => {});
        }
        await invoke("pty_write", { sessionId: sessionKey, data: `${cmd}\r` }).catch(() => {});
        requestAnimationFrame(() => termRef.current?.focus());
        termRef.current?.focus();
      },
      sendInterrupt: () => {
        invoke("pty_write", { sessionId: sessionKey, data: "\x03" }).catch(() => {});
        termRef.current?.focus();
      },
      clear: () => {
        termRef.current?.clear();
      },
      focus: () => {
        try {
          fitRef.current?.fit();
        } catch {
          // ignore
        }
        termRef.current?.focus();
      },
    }),
    [sessionKey]
  );

  useEffect(() => {
    invoke<ShellProfile[]>("list_available_shells")
      .then((list) => setShells(list))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;

    const term = new Terminal({
      fontFamily: '"JetBrains Mono", ui-monospace, monospace',
      fontSize: 12.5,
      lineHeight: 1.45,
      cursorBlink: true,
      cursorStyle: "block",
      convertEol: false,
      theme: {
        background: "#0D0F12",
        foreground: "#ECEFF4",
        cursor: "#22C55E",
        selectionBackground: "rgba(34, 197, 94, 0.25)",
        black: "#13161C",
        red: "#FF5449",
        green: "#22C55E",
        yellow: "#EAB308",
        blue: "#3B82F6",
        magenta: "#9B72F2",
        cyan: "#67E8F9",
        white: "#ECEFF4",
        brightBlack: "#7A8294",
        brightRed: "#FF7B72",
        brightGreen: "#4AE176",
        brightYellow: "#FFB95F",
        brightBlue: "#60A5FA",
        brightMagenta: "#C4B5FD",
        brightCyan: "#A5F3FC",
        brightWhite: "#FFFFFF",
      },
    });

    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    term.open(containerRef.current);
    fit.fit();
    termRef.current = term;
    fitRef.current = fit;

    const channel = new Channel<{ sessionId: string; data: string; exited: boolean }>();
    channel.onmessage = (msg) => {
      if (msg.data) {
        term.write(msg.data);
      }
      if (msg.exited) {
        term.writeln("\r\n\x1b[90m[Shell exited]\x1b[0m");
      }
    };

    ptyReadyRef.current = false;
    invoke("pty_spawn", {
      sessionId: sessionKey,
      shellId: activeShell,
      cwd: cwd || undefined,
      cols: term.cols || 80,
      rows: term.rows || 24,
      onOutput: channel,
    })
      .then(() => {
        // Yield a tick so ConPTY finishes emitting its initial setup before queued run commands
        window.setTimeout(markPtyReady, 40);
      })
      .catch((e) => {
        term.writeln(`\x1b[31mFailed to start ConPTY terminal: ${String(e)}\x1b[0m`);
        markPtyReady();
      });

    const inputDisp = term.onData((data) => {
      invoke("pty_write", { sessionId: sessionKey, data }).catch(() => {});
    });

    // Smart Ctrl+C: copy when text is selected, otherwise forward SIGINT to ConPTY
    term.attachCustomKeyEventHandler((e) => {
      if (e.type === "keydown" && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
        const sel = term.getSelection();
        if (sel) {
          navigator.clipboard.writeText(sel).catch(() => {});
          return false;
        }
      }
      return true;
    });

    const resizeObs = new ResizeObserver(() => {
      try {
        fit.fit();
        invoke("pty_resize", {
          sessionId: sessionKey,
          cols: term.cols || 80,
          rows: term.rows || 24,
        }).catch(() => {});
      } catch {
        // ignore hidden layout
      }
    });
    resizeObs.observe(containerRef.current);

    return () => {
      ptyReadyRef.current = false;
      inputDisp.dispose();
      resizeObs.disconnect();
      invoke("pty_kill", { sessionId: sessionKey }).catch(() => {});
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, [activeShell, cwd, sessionKey, restartTick]);

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    term.options.theme =
      themeMode === "cartoon-3d"
        ? {
            background: "#16152B",
            foreground: "#F8FAFC",
            cursor: "#34D399",
            selectionBackground: "rgba(56, 189, 248, 0.28)",
            black: "#121122",
            red: "#FB7185",
            green: "#34D399",
            yellow: "#FBBF24",
            blue: "#38BDF8",
            magenta: "#C084FC",
            cyan: "#22D3EE",
            white: "#F8FAFC",
          }
        : {
            background: "#0D0F12",
            foreground: "#ECEFF4",
            cursor: "#22C55E",
            selectionBackground: "rgba(34, 197, 94, 0.25)",
            black: "#13161C",
            red: "#FF5449",
            green: "#22C55E",
            yellow: "#EAB308",
            blue: "#3B82F6",
            magenta: "#9B72F2",
            cyan: "#67E8F9",
            white: "#ECEFF4",
          };
  }, [themeMode]);

  return (
    <div className="h-full w-full flex flex-col bg-[#0D0F12]">
      <div className="h-[24px] px-2.5 flex items-center justify-between border-b border-[#1A1E26] bg-[#13161C]/60">
        <div className="flex items-center gap-1.5">
          {shells.map((sh) => (
            <button
              key={sh.id}
              onClick={() => setActiveShell(sh.id)}
              className={`px-2 py-0.5 rounded-[4px] text-[10.5px] font-medium transition-colors cursor-pointer ${
                activeShell === sh.id
                  ? "bg-[#242933] text-[#ECEFF4]"
                  : "text-[#7A8294] hover:text-[#ECEFF4]"
              }`}
            >
              {sh.name}
            </button>
          ))}
        </div>
        <button
          onClick={() => setRestartTick((t) => t + 1)}
          className="p-0.5 rounded text-[#7A8294] hover:text-[#ECEFF4] hover:bg-[#1C2028] cursor-pointer"
          title="Restart Shell"
        >
          <RotateCcw size={11.5} strokeWidth={1.5} />
        </button>
      </div>
      <div ref={containerRef} className="flex-1 min-h-0 px-2 py-1 overflow-hidden" />
    </div>
  );
});
