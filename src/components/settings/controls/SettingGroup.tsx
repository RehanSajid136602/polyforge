import type { ReactNode } from "react";

interface SettingGroupProps {
  title?: string;
  description?: string;
  children: ReactNode;
}

export function SettingGroup({ title, description, children }: SettingGroupProps) {
  return (
    <section className="flex flex-col gap-2">
      {(title || description) && (
        <div className="px-0.5">
          {title && (
            <h3 className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#7A8294]">
              {title}
            </h3>
          )}
          {description && (
            <p className="text-[12px] text-[#7A8294] mt-0.5">{description}</p>
          )}
        </div>
      )}
      <div className="rounded-xl bg-[#13161C] border border-[#222731] divide-y divide-[#1E232D]">
        {children}
      </div>
    </section>
  );
}

interface SettingRowProps {
  title: string;
  description?: string;
  highlight?: boolean;
  children: ReactNode;
}

export function SettingRow({ title, description, highlight = false, children }: SettingRowProps) {
  return (
    <div
      className={`px-5 py-4 flex items-center justify-between gap-6 transition-colors duration-120 ${
        highlight ? "bg-[#22C55E]/[0.05]" : ""
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-[#ECEFF4] leading-[18px]">{title}</div>
        {description && (
          <div className="text-[12px] text-[#7A8294] mt-0.5 leading-[17px]">{description}</div>
        )}
      </div>
      <div className="shrink-0 flex items-center gap-2">{children}</div>
    </div>
  );
}
