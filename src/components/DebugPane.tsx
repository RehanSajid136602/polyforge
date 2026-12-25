import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CornerDownRight,
  Play,
  RotateCcw,
  Square,
} from "lucide-react";

interface DebugPaneProps {
  active: boolean;
  onStart: () => void;
}

export function DebugPane({ active, onStart }: DebugPaneProps) {
  return (
    <div className="h-full flex flex-col">
      <div className="h-[34px] px-3 flex items-center border-b border-[#222731]">
        <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#7A8294]">
          Debug
        </span>
      </div>
      {!active ? (
        <div className="p-4 flex flex-col gap-3">
          <p className="text-[12px] text-[#7A8294]">
            Click the editor gutter to set breakpoints, then press <span className="keycap-badge">F5</span> to inspect frames.
          </p>
          <button
            onClick={onStart}
            className="keycap-btn h-[30px] px-3 rounded-lg text-[12px] text-[#F59E0B] cursor-pointer"
          >
            Launch Debug Overlay
          </button>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto divide-y divide-[#222731] text-[12px]">
          <div className="p-3">
            <div className="text-[10.5px] font-semibold tracking-[0.06em] uppercase text-[#7A8294] mb-1.5">
              Variables
            </div>
            <div className="text-[11.5px] font-mono-tabular text-[#7A8294]">
              Attach DAP adapter to populate live locals.
            </div>
          </div>
          <div className="p-3">
            <div className="text-[10.5px] font-semibold tracking-[0.06em] uppercase text-[#7A8294] mb-1.5">
              Watch
            </div>
            <div className="text-[11.5px] font-mono-tabular text-[#7A8294]">No watch expressions.</div>
          </div>
          <div className="p-3">
            <div className="text-[10.5px] font-semibold tracking-[0.06em] uppercase text-[#7A8294] mb-1.5">
              Call Stack
            </div>
            <div className="text-[11.5px] font-mono-tabular text-[#7A8294]">Paused / waiting for target.</div>
          </div>
        </div>
      )}
    </div>
  );
}

export function DebugControlPill({
  onContinue,
  onStepOver,
  onStepInto,
  onStepOut,
  onRestart,
  onStop,
}: {
  onContinue: () => void;
  onStepOver: () => void;
  onStepInto: () => void;
  onStepOut: () => void;
  onRestart: () => void;
  onStop: () => void;
}) {
  return (
    <div
      className="fixed top-[50px] left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 px-1.5 py-1 rounded-[8px] bg-[#1C2028] border border-[#242933]"
      style={{ boxShadow: "0 8px 24px rgba(0,0,0,0.48)" }}
    >
      <button onClick={onContinue} title="Continue (F5)" aria-label="Continue" className="keycap-btn w-[26px] h-[26px] rounded-lg flex items-center justify-center text-[#22C55E] cursor-pointer">
        <Play size={12} fill="currentColor" />
      </button>
      <button onClick={onStepOver} title="Step Over (F10)" aria-label="Step Over" className="keycap-btn w-[26px] h-[26px] rounded-lg flex items-center justify-center text-[#ECEFF4] cursor-pointer">
        <CornerDownRight size={13} strokeWidth={1.5} />
      </button>
      <button onClick={onStepInto} title="Step Into (F11)" aria-label="Step Into" className="keycap-btn w-[26px] h-[26px] rounded-lg flex items-center justify-center text-[#ECEFF4] cursor-pointer">
        <ArrowDownToLine size={13} strokeWidth={1.5} />
      </button>
      <button onClick={onStepOut} title="Step Out (Shift+F11)" aria-label="Step Out" className="keycap-btn w-[26px] h-[26px] rounded-lg flex items-center justify-center text-[#ECEFF4] cursor-pointer">
        <ArrowUpFromLine size={13} strokeWidth={1.5} />
      </button>
      <button onClick={onRestart} title="Restart (Ctrl+Shift+F5)" aria-label="Restart" className="keycap-btn w-[26px] h-[26px] rounded-lg flex items-center justify-center text-[#F59E0B] cursor-pointer">
        <RotateCcw size={12} strokeWidth={1.5} />
      </button>
      <button onClick={onStop} title="Stop (Shift+F5)" aria-label="Stop" className="keycap-btn w-[26px] h-[26px] rounded-lg flex items-center justify-center text-[#FF5449] cursor-pointer">
        <Square size={11} fill="currentColor" />
      </button>
    </div>
  );
}
