import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption<T extends string | number> {
  value: T;
  label: string;
  mono?: boolean;
  hint?: string;
}

interface CustomSelectProps<T extends string | number> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
  size?: "sm" | "md";
}

export function CustomSelect<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
  className = "",
  size = "md",
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!open) return;
    const idx = Math.max(0, options.findIndex((o) => o.value === value));
    setActiveIdx(idx);
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onDocClick);
    return () => window.removeEventListener("mousedown", onDocClick);
  }, [open, options, value]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + options.length) % options.length);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const opt = options[activeIdx];
      if (opt) {
        onChange(opt.value);
        setOpen(false);
      }
    }
  };

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`} onKeyDown={handleKeyDown}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center justify-between gap-2 rounded-lg bg-[#15181E] border border-[#242933] hover:border-[#323A49] text-[#ECEFF4] transition-colors duration-110 ease-out cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#22C55E] ${
          size === "sm" ? "h-[28px] px-2.5 text-[11.5px] min-w-[96px]" : "h-[32px] px-3 text-[12.5px] min-w-[144px]"
        }`}
        style={{ boxShadow: "inset 0 1px 0 rgba(255,255,255,0.05)" }}
      >
        <span className={`truncate ${selected?.mono ? "font-mono-tabular" : ""}`}>
          {selected?.label}
        </span>
        <ChevronDown
          size={13}
          strokeWidth={1.5}
          className={`text-[#7A8294] shrink-0 transition-transform duration-120 ease-out ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          className="absolute right-0 mt-1.5 min-w-full w-max max-w-[260px] z-50 rounded-lg bg-[#15181E] border border-[#242933] p-1 flex flex-col gap-0.5"
          style={{ boxShadow: "0 12px 28px rgba(0, 0, 0, 0.58)" }}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isActive = idx === activeIdx;
            return (
              <li
                key={String(opt.value)}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-[12px] cursor-pointer transition-colors duration-100 ${
                  isActive ? "bg-[#1C2028] text-[#ECEFF4]" : "text-[#C5CBD6]"
                }`}
              >
                <span className={`truncate ${opt.mono ? "font-mono-tabular" : ""}`}>
                  {opt.label}
                  {opt.hint && (
                    <span className="ml-2 text-[10.5px] text-[#7A8294]">{opt.hint}</span>
                  )}
                </span>
                {isSelected && (
                  <Check size={13} strokeWidth={1.75} className="text-[#22C55E] shrink-0" />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
