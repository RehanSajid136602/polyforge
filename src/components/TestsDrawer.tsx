import { useState } from "react";
import { Play, Plus, Trash2, XCircle } from "lucide-react";
import { formatBytes, formatDuration } from "../lib/languages";
import type { TestCase, TestCaseResult } from "../lib/types";
import { CheckmarkDraw, NumberOdometer } from "./ui/MotionPrimitives";

interface TestsDrawerProps {
  cases: TestCase[];
  results: TestCaseResult[];
  running: boolean;
  onSaveCases: (cases: TestCase[]) => void;
  onRunAll: () => void;
}

export function TestsDrawer({
  cases,
  results,
  running,
  onSaveCases,
  onRunAll,
}: TestsDrawerProps) {
  const [name, setName] = useState("");
  const [stdin, setStdin] = useState("");
  const [expected, setExpected] = useState("");
  const [collapsingIds, setCollapsingIds] = useState<Set<string>>(new Set());

  const addCase = () => {
    const next: TestCase = {
      id: `${Date.now()}`,
      name: name.trim() || `Case ${cases.length + 1}`,
      stdin,
      expectedStdout: expected,
    };
    onSaveCases([...cases, next]);
    setName("");
    setStdin("");
    setExpected("");
  };

  const removeCase = (id: string) => {
    setCollapsingIds((prev) => new Set([...prev, id]));
    window.setTimeout(() => {
      onSaveCases(cases.filter((c) => c.id !== id));
      setCollapsingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, 210);
  };

  const passedCount = results.filter((r) => r.passed).length;

  return (
    <div className="h-full flex flex-col bg-[#0D0F12] overflow-hidden">
      <div className="px-3 py-1.5 border-b border-[#1A1E26] flex items-center justify-between gap-2 bg-[#13161C]/60">
        <div className="flex items-center gap-2 text-[11.5px]">
          <span className="font-medium text-[#ECEFF4]">Batch Test Cases</span>
          <span className="text-[#8E97A8] font-mono-tabular">(.polyforge/tests.json)</span>
          {results.length > 0 && (
            <span
              className={`px-2 py-0.5 rounded-full text-[10.5px] font-mono-tabular inline-flex items-center gap-1 ${
                passedCount === results.length
                  ? "bg-[#003915] text-[#6BFF8F]"
                  : "bg-[#3B1211] text-[#FFB4AD]"
              }`}
            >
              <NumberOdometer value={`${passedCount}/${results.length}`} /> passed
            </span>
          )}
        </div>
        <button
          disabled={running || cases.length === 0}
          onClick={onRunAll}
          className="keycap-emerald h-[24px] px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40"
        >
          <Play size={11} fill="currentColor" />
          {running ? "Running…" : "Run All"}
        </button>
      </div>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left: Test Case List with Delete Collapse */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#1A1E26]">
          {cases.length === 0 ? (
            <div className="px-4 py-6 text-[12px] text-[#8E97A8]">
              No test cases yet. Add one on the right to compile once and test concurrently.
            </div>
          ) : (
            cases.map((tc) => {
              const res = results.find((r) => r.id === tc.id);
              const isCollapsing = collapsingIds.has(tc.id);
              return (
                <div
                  key={tc.id}
                  data-collapsed={isCollapsing}
                  className="collapse-shell"
                >
                  <div className="collapse-inner">
                    <div className="px-3 py-2 flex items-start justify-between gap-3 text-[11.5px]">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {res ? (
                            res.passed ? (
                              <CheckmarkDraw size={13} color="#22C55E" />
                            ) : (
                              <XCircle size={13} strokeWidth={1.5} className="text-[#FF5449] shrink-0" />
                            )
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-[#545D6E] shrink-0" />
                          )}
                          <span className="font-medium text-[#ECEFF4]">{tc.name}</span>
                          {res && (
                            <span className="font-mono-tabular text-[10.5px] text-[#8E97A8] inline-flex items-center gap-1">
                              <NumberOdometer value={formatDuration(res.runMs)} /> ·{" "}
                              <NumberOdometer value={formatBytes(res.peakMemoryBytes)} />
                            </span>
                          )}
                        </div>
                        <div className="mt-1 pl-5 flex gap-4 font-mono-tabular text-[10.5px] text-[#8E97A8]">
                          <span>
                            in: <code className="text-[#C5CBD6]">{JSON.stringify(tc.stdin)}</code>
                          </span>
                          <span>
                            exp: <code className="text-[#6BFF8F]">{JSON.stringify(tc.expectedStdout)}</code>
                          </span>
                          {res && !res.passed && (
                            <span>
                              got: <code className="text-[#FF5449]">{JSON.stringify(res.actualStdout.trim())}</code>
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => removeCase(tc.id)}
                        className="p-1 rounded-lg text-[#8E97A8] hover:text-[#FF5449] hover:bg-[#3B1211]/50 transition-colors cursor-pointer"
                        title="Delete case"
                        aria-label={`Delete ${tc.name}`}
                      >
                        <Trash2 size={12} strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right: Quick Add Form */}
        <div className="w-[260px] shrink-0 border-l border-[#222731] p-2.5 flex flex-col gap-1.5 bg-[#13161C]/40">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Test name (e.g., Basic)"
            className="h-[26px] px-2.5 rounded-lg bg-[#0D0F12] border border-[#242933] text-[11px] text-[#ECEFF4] focus:outline-none focus:border-[#22C55E]"
          />
          <textarea
            rows={2}
            value={stdin}
            onChange={(e) => setStdin(e.target.value)}
            placeholder="Stdin"
            className="px-2.5 py-1.5 rounded-lg bg-[#0D0F12] border border-[#242933] text-[11px] font-mono-tabular text-[#ECEFF4] resize-none focus:outline-none focus:border-[#22C55E]"
          />
          <textarea
            rows={2}
            value={expected}
            onChange={(e) => setExpected(e.target.value)}
            placeholder="Expected stdout"
            className="px-2.5 py-1.5 rounded-lg bg-[#0D0F12] border border-[#242933] text-[11px] font-mono-tabular text-[#ECEFF4] resize-none focus:outline-none focus:border-[#22C55E]"
          />
          <button
            onClick={addCase}
            className="keycap-btn h-[26px] rounded-lg text-[11px] text-[#ECEFF4] flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus size={12} strokeWidth={1.5} /> Add Case
          </button>
        </div>
      </div>
    </div>
  );
}
