import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { Sparkles, X } from "lucide-react";

interface FloatingHintButtonProps {
  visible: boolean;
  providerId: string;
  baseUrl: string;
  model: string;
  language: string;
  errorOutput: string;
  sourceCode: string;
}

function renderInlineCode(text: string) {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-[#1C2028] font-mono text-[11px] text-[#ECEFF4]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function FloatingHintButton({
  visible,
  providerId,
  baseUrl,
  model,
  language,
  errorOutput,
  sourceCode,
}: FloatingHintButtonProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [metaLabel, setMetaLabel] = useState<string>("");
  const [anchor, setAnchor] = useState<{ bottom: number; right: number }>({
    bottom: 220,
    right: 16,
  });

  const btnRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const updatePosition = () => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setAnchor({
      bottom: Math.max(16, window.innerHeight - rect.top + 8),
      right: Math.max(16, window.innerWidth - rect.right),
    });
  };

  useEffect(() => {
    if (!visible) setOpen(false);
  }, [visible]);

  // Clear stale hint/error whenever error output, model, or provider changes
  useEffect(() => {
    setHint(null);
    setErr(null);
    setMetaLabel("");
  }, [errorOutput, model, providerId]);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        btnRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  if (!visible) return null;

  const requestHint = async () => {
    updatePosition();
    setOpen(true);
    setLoading(true);
    setErr(null);
    try {
      const res = await invoke<{
        hint: string;
        provider: string;
        model: string;
        cached: boolean;
      }>("generate_terminal_hint", {
        providerId,
        baseUrl,
        model,
        language,
        errorOutput,
        sourceCode,
      });
      setHint(res.hint);
      setMetaLabel(`${res.provider} · ${res.model}${res.cached ? " · cached" : ""}`);
    } catch (e) {
      setErr(String(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="absolute top-2.5 right-3 z-30 pointer-events-none">
      <button
        ref={btnRef}
        type="button"
        onClick={() => (open ? setOpen(false) : requestHint())}
        className="pf-ai-hint-btn pointer-events-auto h-[26px] px-2.5 rounded-full bg-[#1C2028] border border-[#22C55E]/40 hover:border-[#22C55E]/75 text-[#ECEFF4] text-[11.5px] font-medium flex items-center gap-1.5 transition-all duration-140 ease-out cursor-pointer"
        style={{
          boxShadow: "0 6px 18px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255,255,255,0.08)",
        }}
        title="Get a concise non-spoiler AI hint for this error"
      >
        <Sparkles size={12} strokeWidth={1.75} className="text-[#22C55E]" />
        <span>Hint</span>
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              bottom: `${anchor.bottom}px`,
              right: `${anchor.right}px`,
              boxShadow: "0 14px 36px rgba(0, 0, 0, 0.62)",
            }}
            className="pf-ai-hint-popover fixed z-50 w-[360px] max-w-[min(380px,calc(100vw-32px))] max-h-[260px] overflow-y-auto rounded-xl bg-[#13161C] border border-[#222731] p-3.5 flex flex-col gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6BFF8F]">
                <Sparkles size={12} strokeWidth={1.75} className="text-[#22C55E]" />
                AI Hint
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-0.5 rounded-lg hover:bg-[#1C2028] text-[#8E97A8] hover:text-[#ECEFF4] cursor-pointer"
                aria-label="Dismiss hint"
              >
                <X size={13} strokeWidth={1.5} />
              </button>
            </div>

            {loading ? (
              <div className="flex flex-col gap-2 py-1">
                <div className="h-[14px] w-full rounded skeleton-shimmer" />
                <div className="h-[14px] w-3/4 rounded skeleton-shimmer" />
              </div>
            ) : err ? (
              <div className="text-[12px] text-[#FFB4AD] leading-[18px]">{err}</div>
            ) : (
              <>
                <p className="text-[12.5px] text-[#ECEFF4] leading-[19px]">
                  {hint ? renderInlineCode(hint) : null}
                </p>
                {metaLabel && (
                  <div className="text-[10.5px] font-mono-tabular text-[#8E97A8] truncate pt-1.5 border-t border-[#1E232D]">
                    {metaLabel}
                  </div>
                )}
              </>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
