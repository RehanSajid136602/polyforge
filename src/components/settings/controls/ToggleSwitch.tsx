interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
}

export function ToggleSwitch({ checked, onChange, disabled = false, label }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full p-[3px] transition-colors duration-120 ease-out focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#22C55E] focus-visible:outline-offset-2 ${
        checked ? "bg-[#22C55E]" : "bg-[#252A34]"
      } ${disabled ? "opacity-45 cursor-not-allowed" : "cursor-pointer"}`}
      style={{
        boxShadow: checked
          ? "inset 0 1px 2px rgba(0, 0, 0, 0.18)"
          : "inset 0 1px 2px rgba(0, 0, 0, 0.35), inset 0 0 0 1px rgba(255,255,255,0.04)",
      }}
    >
      <span
        className={`pointer-events-none block h-[14px] w-[14px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.45)] transition-transform duration-120 ease-out ${
          checked ? "translate-x-[16px]" : "translate-x-0"
        }`}
      />
    </button>
  );
}
