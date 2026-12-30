import { useState } from "react";
import { AlertCircle, X } from "lucide-react";

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * GPU-composited rolling digit odometer for Execution X-Ray telemetry.
 */
export function NumberOdometer({ value, className = "" }: { value: string; className?: string }) {
  return (
    <span className={`inline-flex items-center font-mono-tabular ${className}`} aria-label={value}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className="inline-flex items-center">
        {Array.from(value).map((ch, idx) => {
          const d = ch >= "0" && ch <= "9" ? Number(ch) : -1;
          if (d === -1) {
            return (
              <span key={`s-${idx}`} className="leading-none">
                {ch}
              </span>
            );
          }
          return (
            <span key={`d-${idx}`} className="odometer-slot">
              <span
                className="odometer-reel"
                style={{ transform: `translateY(-${d * 10}%)` }}
              >
                {DIGITS.map((n) => (
                  <span key={n}>{n}</span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

/**
 * Animated SVG Checkmark Draw (stroke-dasharray / stroke-dashoffset).
 */
export function CheckmarkDraw({
  size = 13,
  color = "#22C55E",
  className = "",
}: {
  size?: number;
  color?: string;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      className={`saved-check shrink-0 ${className}`}
      aria-hidden="true"
    >
      <path
        d="M3 8.5L6.5 12L13 4.5"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export interface ToastItem {
  id: number;
  message: string;
  variant?: "success" | "error";
}

/**
 * Sleek bottom-right depth-stacked Toast deck (front scale 1, rear 0.94 / 0.88).
 * Expands smoothly on hover or focus.
 */
export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (toasts.length === 0) return null;

  const visible = toasts.slice(-3).reverse(); // newest first

  return (
    <div
      className="fixed bottom-8 right-4 z-50 w-[290px] pointer-events-none"
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      onFocusCapture={() => setExpanded(true)}
      onBlurCapture={() => setExpanded(false)}
    >
      <div className="relative h-[40px]">
        {visible.map((t, index) => {
          const offsetY = expanded ? -(index * 44) : -(index * 8);
          const scale = expanded ? 1 : 1 - index * 0.06;
          const opacity = expanded ? 1 : 1 - index * 0.2;
          return (
            <div
              key={t.id}
              style={{
                transform: `translate3d(0, ${offsetY}px, 0) scale(${scale})`,
                opacity,
                zIndex: 30 - index,
                boxShadow: "0 10px 26px rgba(0, 0, 0, 0.5)",
              }}
              className={`pointer-events-auto absolute bottom-0 left-0 right-0 min-h-[36px] px-3 py-1.5 rounded-xl flex items-center justify-between gap-2 text-[12px] transition-all duration-220 ease-out origin-bottom border ${
                t.variant === "error"
                  ? "bg-[#3B1211] border-[#FF5449]/60 text-[#FFB4AD]"
                  : "bg-[#1C2028] border-[#242933] text-[#ECEFF4]"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {t.variant === "error" ? (
                  <AlertCircle size={13} strokeWidth={1.75} className="text-[#FF5449] shrink-0" />
                ) : (
                  <CheckmarkDraw size={13} color="#22C55E" />
                )}
                <span className="break-words">{t.message}</span>
              </div>
              <button
                type="button"
                onClick={() => onDismiss(t.id)}
                aria-label="Dismiss notification"
                className="p-0.5 rounded text-[#8E97A8] hover:text-[#ECEFF4] cursor-pointer"
              >
                <X size={12} strokeWidth={1.5} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
