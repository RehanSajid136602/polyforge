export interface SegmentOption<T extends string | number> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string | number> {
  value: T;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
}

export function SegmentedControl<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0D0F12] border border-[#222731]"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={`h-[26px] px-2.5 rounded-lg text-[12px] whitespace-nowrap transition-all duration-120 ease-out cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#22C55E] ${
              active
                ? "bg-[#1C2028] text-[#ECEFF4] font-medium border border-[#2D3442]"
                : "text-[#7A8294] hover:text-[#ECEFF4] border border-transparent"
            }`}
            style={
              active
                ? { boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.08)" }
                : undefined
            }
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
