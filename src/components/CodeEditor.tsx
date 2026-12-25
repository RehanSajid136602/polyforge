import { useEffect, useRef } from "react";
import { Compartment, EditorState, RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  GutterMarker,
  WidgetType,
  drawSelection,
  gutter,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  toggleComment,
} from "@codemirror/commands";
import { search, searchKeymap } from "@codemirror/search";
import {
  HighlightStyle,
  bracketMatching,
  foldGutter,
  indentOnInput,
  syntaxHighlighting,
  syntaxTree,
  StreamLanguage,
} from "@codemirror/language";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  type CompletionContext,
} from "@codemirror/autocomplete";
import { cpp } from "@codemirror/lang-cpp";
import { python } from "@codemirror/lang-python";
import { java } from "@codemirror/lang-java";
import { json } from "@codemirror/lang-json";
import { csharp } from "@codemirror/legacy-modes/mode/clike";
import { tags as t } from "@lezer/highlight";
import type { CompilerDiagnostic, LanguageId } from "../lib/types";

interface CodeEditorProps {
  value: string;
  language: LanguageId;
  fontSize?: number;
  lineHeight?: number;
  tabSize?: number;
  wordWrap?: boolean;
  diagnostics?: CompilerDiagnostic[];
  inlineHintsEnabled?: boolean;
  jumpToLine?: { line: number; seq: number } | null;
  onChange: (val: string) => void;
  onCursorChange?: (line: number, col: number) => void;
  onSave?: () => void;
  onBreakpointsChange?: (lines: number[]) => void;
}

// Custom Obsidian Syntax Highlighting (matches DESIGN_SYSTEM.md)
const obsidianHighlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.modifier, t.meta], color: "#FFB95F" },
  { tag: [t.string, t.special(t.string), t.character], color: "#4AE176" },
  { tag: [t.typeName, t.className, t.namespace, t.standard(t.variableName)], color: "#67E8F9" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "#F59E0B" },
  { tag: [t.comment, t.lineComment, t.blockComment], color: "#7A8294", fontStyle: "italic" },
  { tag: [t.variableName, t.propertyName, t.function(t.variableName)], color: "#ECEFF4" },
  { tag: [t.operator, t.punctuation], color: "#A0A8B8" },
  { tag: t.invalid, color: "#FF5449" },
]);

function makeTheme(fontSize: number, lineHeight: number) {
  return EditorView.theme(
    {
      "&": {
        backgroundColor: "#0E1013",
        color: "#ECEFF4",
        fontSize: `${fontSize}px`,
        height: "100%",
      },
      ".cm-content": {
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        lineHeight: String(lineHeight),
        padding: "10px 0 40px 0",
        caretColor: "#22C55E",
      },
      ".cm-line": {
        paddingLeft: "10px",
        paddingRight: "20px",
      },
      ".cm-gutters": {
        backgroundColor: "#0E1013",
        color: "#4B5263",
        borderRight: "1px solid #1A1E26",
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: `${Math.max(11, fontSize - 2)}px`,
        paddingLeft: "4px",
      },
      ".cm-activeLine": {
        backgroundColor: "rgba(255, 255, 255, 0.025)",
      },
      ".cm-activeLineGutter": {
        backgroundColor: "rgba(255, 255, 255, 0.025)",
        color: "#ECEFF4",
      },
      ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
        backgroundColor: "rgba(34, 197, 94, 0.18) !important",
      },
      ".cm-cursor": {
        borderLeftColor: "#22C55E",
        borderLeftWidth: "1.5px",
      },
      ".cm-foldGutter .cm-gutterElement": {
        padding: "0 3px",
        cursor: "pointer",
        color: "#4B5263",
      },
      ".cm-foldGutter .cm-gutterElement:hover": {
        color: "#ECEFF4",
      },
      ".cm-matchingBracket": {
        backgroundColor: "rgba(103, 232, 249, 0.15)",
        outline: "1px solid rgba(103, 232, 249, 0.35)",
      },
      ".cm-tooltip": {
        backgroundColor: "#1C2028",
        border: "1px solid #242933",
        borderRadius: "8px",
        color: "#ECEFF4",
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: "12px",
      },
      ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
        backgroundColor: "#242933",
        color: "#22C55E",
      },
    },
    { dark: true }
  );
}

// Breakpoint gutter
const toggleBpEffect = StateEffect.define<{ pos: number; on: boolean }>();
class BreakpointMarker extends GutterMarker {
  toDOM() {
    const el = document.createElement("span");
    el.style.display = "inline-block";
    el.style.width = "8px";
    el.style.height = "8px";
    el.style.borderRadius = "9999px";
    el.style.backgroundColor = "#FF5449";
    el.style.marginLeft = "3px";
    return el;
  }
}
const bpMarker = new BreakpointMarker();

const breakpointField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(set, tr) {
    set = set.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(toggleBpEffect)) {
        // Store via simple line-pos marker set
      }
    }
    return set;
  },
});

const bpSetField = StateField.define<Set<number>>({
  create: () => new Set<number>(),
  update(prev, tr) {
    let next = prev;
    for (const e of tr.effects) {
      if (e.is(toggleBpEffect)) {
        next = new Set(prev);
        const line = tr.state.doc.lineAt(e.value.pos).number;
        if (next.has(line)) next.delete(line);
        else next.add(line);
      }
    }
    return next;
  },
});

// Inline Plain-English Error Ghost Pill
class InlineHintWidget extends WidgetType {
  constructor(readonly text: string, readonly severity: string) {
    super();
  }
  toDOM() {
    const span = document.createElement("span");
    span.className =
      this.severity === "warning"
        ? "cm-inline-hint cm-inline-hint-warn"
        : "cm-inline-hint";
    const prefix = document.createTextNode("↳ ");
    span.appendChild(prefix);
    const parts = this.text.split(/(`[^`]+`)/g);
    for (const part of parts) {
      if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
        const code = document.createElement("code");
        code.textContent = part.slice(1, -1);
        code.style.padding = "1px 4px";
        code.style.borderRadius = "4px";
        code.style.background = "#1C2028";
        code.style.color = "#ECEFF4";
        code.style.fontFamily = '"JetBrains Mono", monospace';
        code.style.fontSize = "11px";
        span.appendChild(code);
      } else if (part) {
        span.appendChild(document.createTextNode(part));
      }
    }
    return span;
  }
  ignoreEvent() {
    return true;
  }
}

const setDiagnosticsEffect = StateEffect.define<CompilerDiagnostic[]>();
const diagnosticHintField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, tr) {
    decorations = decorations.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setDiagnosticsEffect)) {
        const builder = new RangeSetBuilder<Decoration>();
        const seenLines = new Set<number>();
        const sorted = [...e.value].sort((a, b) => a.line - b.line);
        for (const d of sorted) {
          if (d.line < 1 || d.line > tr.state.doc.lines || seenLines.has(d.line)) {
            continue;
          }
          seenLines.add(d.line);
          const line = tr.state.doc.line(d.line);
          builder.add(
            line.to,
            line.to,
            Decoration.widget({
              widget: new InlineHintWidget(d.plainHint || d.message, d.severity),
              side: 1,
            })
          );
        }
        return builder.finish();
      }
    }
    return decorations;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// Lightweight Keyword/Snippet Autocomplete (strictly suppressed in strings & comments)
const KEYWORDS: Record<LanguageId, string[]> = {
  c: ["int", "void", "char", "float", "double", "struct", "return", "if", "else", "for", "while", "printf", "scanf", "sizeof", "const", "static"],
  cpp: ["int", "auto", "void", "std::cout", "std::cin", "std::vector", "std::string", "std::print", "std::println", "class", "struct", "return", "if", "else", "for", "while", "const", "constexpr", "nullptr", "namespace", "template", "include"],
  csharp: ["Console.WriteLine", "Console.ReadLine", "class", "record", "public", "private", "static", "void", "async", "await", "Task", "var", "string", "int", "bool", "return", "foreach", "using", "namespace"],
  python: ["def", "class", "return", "import", "from", "if", "elif", "else", "for", "while", "with", "try", "except", "print", "input", "len", "range", "enumerate", "True", "False", "None", "lambda"],
  java: ["public", "private", "class", "static", "void", "main", "System.out.println", "Scanner", "String", "int", "boolean", "double", "return", "if", "else", "for", "while", "new", "import"],
  json: [],
  text: [],
};

function makeLangCompletion(lang: LanguageId) {
  const words = KEYWORDS[lang] || [];
  return (context: CompletionContext) => {
    const node = syntaxTree(context.state).resolveInner(context.pos, -1);
    const nName = node.name.toLowerCase();
    // Strictly suppress autocomplete inside strings and comments
    if (nName.includes("string") || nName.includes("comment") || nName.includes("char")) {
      return null;
    }
    const word = context.matchBefore(/[\w.:]+/);
    if (!word || (word.from === word.to && !context.explicit)) return null;
    const options = words
      .filter((w) => w.toLowerCase().startsWith(word.text.toLowerCase()) && w !== word.text)
      .map((w) => ({ label: w, type: "keyword" }));
    if (options.length === 0) return null;
    return { from: word.from, options };
  };
}

function langExtension(lang: LanguageId) {
  switch (lang) {
    case "c":
    case "cpp":
      return cpp();
    case "python":
      return python();
    case "java":
      return java();
    case "csharp":
      return StreamLanguage.define(csharp);
    case "json":
      return json();
    default:
      return [];
  }
}

export function CodeEditor({
  value,
  language,
  fontSize = 14,
  lineHeight = 1.65,
  tabSize = 4,
  wordWrap = false,
  diagnostics = [],
  inlineHintsEnabled = true,
  jumpToLine,
  onChange,
  onCursorChange,
  onSave,
  onBreakpointsChange,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langComp = useRef(new Compartment());
  const themeComp = useRef(new Compartment());
  const wrapComp = useRef(new Compartment());
  const autoComp = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onCursorRef = useRef(onCursorChange);
  const onSaveRef = useRef(onSave);
  const onBpRef = useRef(onBreakpointsChange);
  const externalUpdateRef = useRef(false);

  onChangeRef.current = onChange;
  onCursorRef.current = onCursorChange;
  onSaveRef.current = onSave;
  onBpRef.current = onBreakpointsChange;

  useEffect(() => {
    if (!hostRef.current) return;

    const bpGutter = gutter({
      class: "cm-bp-gutter",
      lineMarker: (view, line) => {
        const bps = view.state.field(bpSetField);
        return bps.has(view.state.doc.lineAt(line.from).number) ? bpMarker : null;
      },
      domEventHandlers: {
        mousedown(view, line) {
          const bps = view.state.field(bpSetField);
          const lineNo = view.state.doc.lineAt(line.from).number;
          view.dispatch({
            effects: toggleBpEffect.of({ pos: line.from, on: !bps.has(lineNo) }),
          });
          const updated = Array.from(view.state.field(bpSetField));
          onBpRef.current?.(updated);
          return true;
        },
      },
      initialSpacer: () => bpMarker,
    });

    const state = EditorState.create({
      doc: value,
      extensions: [
        bpSetField,
        breakpointField,
        bpGutter,
        lineNumbers(),
        highlightActiveLineGutter(),
        foldGutter({ openText: "⌄", closedText: "›" }),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        highlightActiveLine(),
        EditorState.tabSize.of(tabSize),
        syntaxHighlighting(obsidianHighlight),
        search({ top: true }),
        diagnosticHintField,
        langComp.current.of(langExtension(language)),
        themeComp.current.of(makeTheme(fontSize, lineHeight)),
        wrapComp.current.of(wordWrap ? EditorView.lineWrapping : []),
        autoComp.current.of(
          autocompletion({ override: [makeLangCompletion(language)], icons: false })
        ),
        keymap.of([
          {
            key: "Mod-s",
            run: () => {
              onSaveRef.current?.();
              return true;
            },
          },
          {
            key: "Mod-/",
            run: toggleComment,
          },
          ...searchKeymap,
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !externalUpdateRef.current) {
            onChangeRef.current(update.state.doc.toString());
          }
          if (update.selectionSet && onCursorRef.current) {
            const head = update.state.selection.main.head;
            const line = update.state.doc.lineAt(head);
            onCursorRef.current(line.number, head - line.from + 1);
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // Sync external content changes (tab switches)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      externalUpdateRef.current = true;
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
      externalUpdateRef.current = false;
    }
  }, [value]);

  // Reconfigure language & autocomplete dynamically
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        langComp.current.reconfigure(langExtension(language)),
        autoComp.current.reconfigure(
          autocompletion({ override: [makeLangCompletion(language)], icons: false })
        ),
      ],
    });
  }, [language]);

  // Reconfigure font / wrap dynamically
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        themeComp.current.reconfigure(makeTheme(fontSize, lineHeight)),
        wrapComp.current.reconfigure(wordWrap ? EditorView.lineWrapping : []),
      ],
    });
  }, [fontSize, lineHeight, wordWrap]);

  // Update inline plain-English error ghost pills
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: setDiagnosticsEffect.of(inlineHintsEnabled ? diagnostics : []),
    });
  }, [diagnostics, inlineHintsEnabled]);

  // Jump to line on search click / problem click
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !jumpToLine) return;
    const target = Math.max(1, Math.min(jumpToLine.line, view.state.doc.lines));
    const line = view.state.doc.line(target);
    view.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: "center" }),
    });
    view.focus();
  }, [jumpToLine]);

  return <div ref={hostRef} className="w-full h-full overflow-hidden bg-[#0E1013]" />;
}
