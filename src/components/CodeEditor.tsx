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
  indentLess,
  indentMore,
  toggleComment,
} from "@codemirror/commands";
import { search, searchKeymap } from "@codemirror/search";
import {
  HighlightStyle,
  bracketMatching,
  foldGutter,
  indentOnInput,
  syntaxHighlighting,
  StreamLanguage,
} from "@codemirror/language";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  startCompletion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { cpp } from "@codemirror/lang-cpp";
import { python } from "@codemirror/lang-python";
import { java } from "@codemirror/lang-java";
import { json } from "@codemirror/lang-json";
import { csharp } from "@codemirror/legacy-modes/mode/clike";
import { tags as t } from "@lezer/highlight";
import type { CompilerDiagnostic, LanguageId } from "../lib/types";
import {
  createOfflineCompletionSource,
  type WorkspaceSymbol,
} from "../editor/intellisense/engine";
import {
  getActiveLspSession,
  getLastLspError,
  getOrStartLspSession,
} from "../editor/lspClient";

interface CodeEditorProps {
  docKey?: string;
  value: string;
  language: LanguageId;
  themeMode?: "obsidian" | "cartoon-3d";
  readOnly?: boolean;
  fontSize?: number;
  lineHeight?: number;
  tabSize?: number;
  wordWrap?: boolean;
  diagnostics?: CompilerDiagnostic[];
  inlineHintsEnabled?: boolean;
  workspaceSymbols?: WorkspaceSymbol[];
  workspaceRoot?: string;
  standard?: string;
  jumpToLine?: { line: number; seq: number } | null;
  onChange: (val: string) => void;
  onCursorChange?: (line: number, col: number) => void;
  onSave?: () => void;
  onBreakpointsChange?: (lines: number[]) => void;
  onLspStatusChange?: (connected: boolean, serverName: string, error?: string) => void;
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

const cartoonHighlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.modifier, t.meta], color: "#FDBA74" },
  { tag: [t.string, t.special(t.string), t.character], color: "#6EE7B7" },
  { tag: [t.typeName, t.className, t.namespace, t.standard(t.variableName)], color: "#7DD3FC" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "#D8B4FE" },
  { tag: [t.comment, t.lineComment, t.blockComment], color: "#8B8AA8", fontStyle: "italic" },
  { tag: [t.variableName, t.propertyName, t.function(t.variableName)], color: "#F8FAFC" },
  { tag: [t.operator, t.punctuation], color: "#C4B5FD" },
  { tag: t.invalid, color: "#FB7185" },
]);

function makeTheme(fontSize: number, lineHeight: number, cartoon = false) {
  return EditorView.theme(
    {
      "&": {
        backgroundColor: cartoon ? "#16152B" : "#0E1013",
        color: cartoon ? "#F8FAFC" : "#ECEFF4",
        fontSize: `${fontSize}px`,
        height: "100%",
      },
      ".cm-content": {
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        lineHeight: String(lineHeight),
        padding: "10px 0 40px 0",
        caretColor: cartoon ? "#34D399" : "#22C55E",
      },
      ".cm-line": {
        paddingLeft: "10px",
        paddingRight: "20px",
      },
      ".cm-gutters": {
        backgroundColor: cartoon ? "#16152B" : "#0E1013",
        color: cartoon ? "#6D6C8A" : "#4B5263",
        borderRight: cartoon ? "1.5px solid #28264A" : "1px solid #1A1E26",
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: `${Math.max(11, fontSize - 2)}px`,
        paddingLeft: "4px",
      },
      ".cm-activeLine": {
        backgroundColor: cartoon ? "#222042" : "rgba(255, 255, 255, 0.025)",
      },
      ".cm-activeLineGutter": {
        backgroundColor: cartoon ? "#222042" : "rgba(255, 255, 255, 0.025)",
        color: cartoon ? "#F8FAFC" : "#ECEFF4",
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
  docKey,
  value,
  language,
  themeMode = "obsidian",
  readOnly = false,
  fontSize = 14,
  lineHeight = 1.65,
  tabSize = 4,
  wordWrap = false,
  diagnostics = [],
  inlineHintsEnabled = true,
  workspaceSymbols = [],
  workspaceRoot,
  standard,
  jumpToLine,
  onChange,
  onCursorChange,
  onSave,
  onBreakpointsChange,
  onLspStatusChange,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const statesRef = useRef<Map<string, EditorState>>(new Map());
  const activeKeyRef = useRef<string>(docKey || "__default__");
  const langComp = useRef(new Compartment());
  const themeComp = useRef(new Compartment());
  const syntaxComp = useRef(new Compartment());
  const wrapComp = useRef(new Compartment());
  const autoComp = useRef(new Compartment());
  const readOnlyComp = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onCursorRef = useRef(onCursorChange);
  const onSaveRef = useRef(onSave);
  const onBpRef = useRef(onBreakpointsChange);
  const onLspStatusRef = useRef(onLspStatusChange);
  const symbolsRef = useRef<WorkspaceSymbol[]>(workspaceSymbols);
  const docKeyRef = useRef<string | undefined>(docKey);
  const workspaceRootRef = useRef<string | undefined>(workspaceRoot);
  const languageRef = useRef<LanguageId>(language);
  const standardRef = useRef<string | undefined>(standard);
  const externalUpdateRef = useRef(false);

  onChangeRef.current = onChange;
  onCursorRef.current = onCursorChange;
  onSaveRef.current = onSave;
  onBpRef.current = onBreakpointsChange;
  onLspStatusRef.current = onLspStatusChange;
  symbolsRef.current = workspaceSymbols;
  docKeyRef.current = docKey;
  workspaceRootRef.current = workspaceRoot;
  languageRef.current = language;
  standardRef.current = standard;

  const makeLspCompletionSource = () => async (ctx: CompletionContext): Promise<CompletionResult | null> => {
    const lang = languageRef.current;
    const ws = workspaceRootRef.current;
    const key = docKeyRef.current;
    if (!ws || !key || (lang !== "c" && lang !== "cpp")) return null;
    const session = getActiveLspSession(lang, ws);
    if (!session || !session.ready) return null;
    const word = ctx.matchBefore(/[A-Za-z_]\w*/);
    const triggerDot = ctx.matchBefore(/(\.|->|::)$/);
    if (!word && !triggerDot && !ctx.explicit) return null;

    const pos = ctx.pos;
    const lineObj = ctx.state.doc.lineAt(pos);
    const line0 = lineObj.number - 1;
    const char0 = pos - lineObj.from;
    session.syncDocument(key, lang === "c" ? "c" : "cpp", ctx.state.doc.toString());
    const items = await session.complete(key, line0, char0);
    if (!items.length) return null;
    return {
      from: word ? word.from : pos,
      options: items,
      validFor: /^[A-Za-z_]\w*$/,
    };
  };

  const buildExtensions = (bpGutter: ReturnType<typeof gutter>) => [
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
    readOnlyComp.current.of(EditorState.readOnly.of(readOnly)),
    syntaxComp.current.of(
      syntaxHighlighting(themeMode === "cartoon-3d" ? cartoonHighlight : obsidianHighlight)
    ),
    search({ top: true }),
    diagnosticHintField,
    langComp.current.of(langExtension(language)),
    themeComp.current.of(makeTheme(fontSize, lineHeight, themeMode === "cartoon-3d")),
    wrapComp.current.of(wordWrap ? EditorView.lineWrapping : []),
    autoComp.current.of(
      autocompletion({
        activateOnTyping: true,
        activateOnTypingDelay: 0,
        interactionDelay: 0,
        defaultKeymap: true,
        maxRenderedOptions: 40,
        icons: false,
        override: [
          createOfflineCompletionSource(language, () => symbolsRef.current),
          makeLspCompletionSource(),
        ],
      })
    ),
    keymap.of([
      {
        key: "Ctrl-Space",
        run: startCompletion,
      },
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
      {
        key: "Tab",
        run: (view) => {
          const sel = view.state.selection.main;
          if (!sel.empty) {
            return indentMore(view);
          }
          const spaces = " ".repeat(tabSize);
          view.dispatch(view.state.replaceSelection(spaces));
          return true;
        },
        shift: indentLess,
      },
    ]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged && !externalUpdateRef.current) {
        const text = update.state.doc.toString();
        onChangeRef.current(text);
        const lang = languageRef.current;
        const ws = workspaceRootRef.current;
        const key = docKeyRef.current;
        if (ws && key && (lang === "c" || lang === "cpp")) {
          const session = getActiveLspSession(lang, ws);
          session?.scheduleSync(key, lang === "c" ? "c" : "cpp", text, 120);
        }
      }
      if (update.selectionSet && onCursorRef.current) {
        const head = update.state.selection.main.head;
        const line = update.state.doc.lineAt(head);
        onCursorRef.current(line.number, head - line.from + 1);
      }
    }),
  ];

  const bpGutterRef = useRef<ReturnType<typeof gutter> | null>(null);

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
    bpGutterRef.current = bpGutter;

    const key = docKey || "__default__";
    activeKeyRef.current = key;
    const state = EditorState.create({
      doc: value,
      extensions: buildExtensions(bpGutter),
    });
    statesRef.current.set(key, state);

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;

    return () => {
      statesRef.current.clear();
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // Swap isolated per-tab EditorState on docKey change (keeps undo/redo history separate per file!)
  useEffect(() => {
    const view = viewRef.current;
    const bpGutter = bpGutterRef.current;
    if (!view || !bpGutter) return;
    const nextKey = docKey || "__default__";
    if (nextKey === activeKeyRef.current) {
      // Same tab: sync only genuine external edits
      const current = view.state.doc.toString();
      if (current !== value) {
        externalUpdateRef.current = true;
        view.dispatch({
          changes: { from: 0, to: current.length, insert: value },
        });
        externalUpdateRef.current = false;
      }
      return;
    }

    // Save outgoing tab's full EditorState (doc + selection + undo history)
    statesRef.current.set(activeKeyRef.current, view.state);
    activeKeyRef.current = nextKey;

    const existing = statesRef.current.get(nextKey);
    if (existing) {
      view.setState(existing);
      if (existing.doc.toString() !== value) {
        externalUpdateRef.current = true;
        view.dispatch({
          changes: { from: 0, to: existing.doc.length, insert: value },
        });
        externalUpdateRef.current = false;
      }
    } else {
      const fresh = EditorState.create({
        doc: value,
        extensions: buildExtensions(bpGutter),
      });
      statesRef.current.set(nextKey, fresh);
      view.setState(fresh);
    }

    // Re-apply active compartments on swapped state
    const isCartoon = themeMode === "cartoon-3d";
    view.dispatch({
      effects: [
        langComp.current.reconfigure(langExtension(language)),
        themeComp.current.reconfigure(makeTheme(fontSize, lineHeight, isCartoon)),
        syntaxComp.current.reconfigure(
          syntaxHighlighting(isCartoon ? cartoonHighlight : obsidianHighlight)
        ),
        readOnlyComp.current.reconfigure(EditorState.readOnly.of(readOnly)),
        wrapComp.current.reconfigure(wordWrap ? EditorView.lineWrapping : []),
      ],
    });
  }, [docKey, value]);

  // Reconfigure language & autocomplete dynamically
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        langComp.current.reconfigure(langExtension(language)),
        autoComp.current.reconfigure(
          autocompletion({
            activateOnTyping: true,
            activateOnTypingDelay: 0,
            interactionDelay: 0,
            defaultKeymap: true,
            maxRenderedOptions: 40,
            icons: false,
            override: [
              createOfflineCompletionSource(language, () => symbolsRef.current),
              makeLspCompletionSource(),
            ],
          })
        ),
      ],
    });
  }, [language]);

  // Connect live clangd LSP when C/C++ file opens inside a workspace
  useEffect(() => {
    if (!workspaceRoot || !docKey || (language !== "c" && language !== "cpp")) {
      onLspStatusRef.current?.(false, "");
      return;
    }
    let cancelled = false;
    let unsub: (() => void) | undefined;
    const std = standard || (language === "c" ? "c17" : "c++23");
    getOrStartLspSession(language, workspaceRoot, docKey, std).then((session) => {
      if (cancelled) return;
      if (!session) {
        onLspStatusRef.current?.(false, "", getLastLspError());
        return;
      }
      unsub = session.onStatus((connected, name, err) => {
        onLspStatusRef.current?.(connected, name, err);
      });
      session.syncDocument(docKey, language === "c" ? "c" : "cpp", value);
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [language, workspaceRoot, docKey, standard]);

  // Reconfigure font / wrap / theme dynamically
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const isCartoon = themeMode === "cartoon-3d";
    view.dispatch({
      effects: [
        themeComp.current.reconfigure(makeTheme(fontSize, lineHeight, isCartoon)),
        syntaxComp.current.reconfigure(
          syntaxHighlighting(isCartoon ? cartoonHighlight : obsidianHighlight)
        ),
        wrapComp.current.reconfigure(wordWrap ? EditorView.lineWrapping : []),
      ],
    });
  }, [fontSize, lineHeight, wordWrap, themeMode]);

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
