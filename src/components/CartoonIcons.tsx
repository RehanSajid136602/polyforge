import type { LanguageId } from "../lib/types";

export function CartoonFolderIcon({ open = false }: { open?: boolean }) {
  if (open) {
    // Distinct glossy 3D open folder: back tab, dark inner pocket, subtle glowing paper peek, open front flap
    return (
      <svg width="17" height="16" viewBox="0 0 22 19" fill="none" className="shrink-0">
        {/* Back folder wall */}
        <path
          d="M2.2 5.2C2.2 3.7 3.4 2.5 4.9 2.5H8.4L10.2 4.6H16.8C18.3 4.6 19.5 5.8 19.5 7.3V14.5H2.2V5.2Z"
          fill="#B45309"
          stroke="#07060F"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Subtle glowing paper sheet peeking inside */}
        <path
          d="M5.5 6.8C5.5 6.2 6 5.7 6.6 5.7H15.8C16.4 5.7 16.9 6.2 16.9 6.8V10.5H5.5V6.8Z"
          fill="#F8FAFC"
          stroke="#07060F"
          strokeWidth="1.1"
        />
        {/* Open angled front flap */}
        <path
          d="M1.4 9.2C1.2 8.2 2 7.3 3 7.3H19C20 7.3 20.7 8.3 20.4 9.3L18.5 15.2C18.2 16 17.5 16.6 16.6 16.6H4.1C3.2 16.6 2.5 16 2.3 15.1L1.4 9.2Z"
          fill="#FBBF24"
          stroke="#07060F"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Glossy top highlight on front flap */}
        <path
          d="M3.4 8.9H18.4"
          stroke="rgba(255,255,255,0.58)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // Glossy 3D closed folder
  return (
    <svg width="17" height="16" viewBox="0 0 22 19" fill="none" className="shrink-0">
      <path
        d="M2.2 5.4C2.2 3.85 3.45 2.6 5 2.6H8.4L10.3 4.8H16.8C18.35 4.8 19.6 6.05 19.6 7.6V13.8C19.6 15.35 18.35 16.6 16.8 16.6H5C3.45 16.6 2.2 15.35 2.2 13.8V5.4Z"
        fill="#F59E0B"
        stroke="#07060F"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {/* Darker bottom lip for 3D depth */}
      <path
        d="M3.6 15.2H18.2"
        stroke="#B45309"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {/* Glossy top rim */}
      <path
        d="M4.2 6.5H17.6"
        stroke="rgba(255,255,255,0.48)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

const BADGE_STYLE: Record<string, { bg: string; lip: string; text: string }> = {
  c: { bg: "#64748B", lip: "#334155", text: "C" },
  cpp: { bg: "#3B82F6", lip: "#1D4ED8", text: "C+" },
  csharp: { bg: "#A855F7", lip: "#6B21A8", text: "C#" },
  python: { bg: "#FACC15", lip: "#A16207", text: "Py" },
  java: { bg: "#FB923C", lip: "#C2410C", text: "Jv" },
};

export function CartoonFileBadge({ lang }: { lang: LanguageId }) {
  const st = BADGE_STYLE[lang];
  if (!st) {
    return (
      <span className="w-3.5 h-3.5 rounded-[4px] bg-[#333252] border border-[#07060F] shrink-0" />
    );
  }
  return (
    <span
      className="inline-flex items-center justify-center w-[18px] h-[16px] rounded-[5px] border border-[#07060F] text-[8px] font-bold font-mono-tabular text-[#07060F] shrink-0"
      style={{
        backgroundColor: st.bg,
        boxShadow: `0 1.5px 0 ${st.lip}, inset 0 1px 0 rgba(255,255,255,0.45)`,
      }}
    >
      {st.text}
    </span>
  );
}
