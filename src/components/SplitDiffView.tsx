import { useEffect, useRef } from "react";
import { MergeView } from "@codemirror/merge";
import { EditorView, lineNumbers } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { cpp } from "@codemirror/lang-cpp";
import { python } from "@codemirror/lang-python";
import { java } from "@codemirror/lang-java";
import { StreamLanguage } from "@codemirror/language";
import { csharp } from "@codemirror/legacy-modes/mode/clike";
import { detectLanguageFromPath } from "../lib/languages";

interface SplitDiffViewProps {
  filePath: string;
  original: string;
  modified: string;
}

export function SplitDiffView({ filePath, original, modified }: SplitDiffViewProps) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    hostRef.current.innerHTML = "";
    const lang = detectLanguageFromPath(filePath);
    const langExt =
      lang === "c" || lang === "cpp"
        ? cpp()
        : lang === "python"
          ? python()
          : lang === "java"
            ? java()
            : lang === "csharp"
              ? StreamLanguage.define(csharp)
              : [];

    const baseTheme = EditorView.theme(
      {
        "&": { backgroundColor: "#0E1013", color: "#ECEFF4", fontSize: "13px", height: "100%" },
        ".cm-content": { fontFamily: '"JetBrains Mono", monospace', lineHeight: "1.6" },
        ".cm-gutters": { backgroundColor: "#0E1013", borderRight: "1px solid #1A1E26", color: "#4B5263" },
        ".cm-changedLine": { backgroundColor: "rgba(34, 197, 94, 0.08)" },
        ".cm-deletedChunk": { backgroundColor: "rgba(255, 84, 73, 0.10)" },
      },
      { dark: true }
    );

    const view = new MergeView({
      parent: hostRef.current,
      a: {
        doc: original,
        extensions: [lineNumbers(), langExt, baseTheme, EditorState.readOnly.of(true)],
      },
      b: {
        doc: modified,
        extensions: [lineNumbers(), langExt, baseTheme, EditorState.readOnly.of(true)],
      },
      gutter: true,
    });

    return () => {
      view.destroy();
    };
  }, [filePath, original, modified]);

  return (
    <div className="h-full w-full flex flex-col bg-[#0E1013]">
      <div className="h-[26px] px-3 grid grid-cols-2 border-b border-[#222731] bg-[#15181E] text-[11px] font-mono-tabular text-[#7A8294] items-center">
        <span>HEAD (Original)</span>
        <span className="pl-3 border-l border-[#222731]">Working Tree (Modified)</span>
      </div>
      <div ref={hostRef} className="flex-1 min-h-0 overflow-auto" />
    </div>
  );
}
