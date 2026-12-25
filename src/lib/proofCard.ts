import type { ExecutionMetrics, LanguageId } from "./types";
import { LANGUAGE_META, formatBytes, formatDuration } from "./languages";

export interface ProofCardOptions {
  fileName: string;
  language: LanguageId;
  code: string;
  metrics?: ExecutionMetrics | null;
}

export async function renderProofCardPng(opts: ProofCardOptions): Promise<string> {
  await document.fonts.ready;
  const allLines = opts.code.replace(/\r\n/g, "\n").split("\n");
  const lines = allLines.slice(0, 22);
  const extraLines = Math.max(0, allLines.length - 22);
  const outLines = (opts.metrics?.stdout || "").trim().split("\n").slice(0, 6);
  const width = 920;
  const lineH = 22;
  const codeH = Math.max(120, lines.length * lineH + 34 + (extraLines > 0 ? 22 : 0));
  const outH = outLines.length > 0 && outLines[0] ? outLines.length * 20 + 44 : 0;
  const height = 112 + codeH + (outH ? outH + 16 : 0) + 56;

  const canvas = document.createElement("canvas");
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(2, 2);

  // Obsidian backdrop
  ctx.fillStyle = "#0D0F12";
  ctx.fillRect(0, 0, width, height);

  // Outer frame
  roundRect(ctx, 20, 20, width - 40, height - 40, 12);
  ctx.fillStyle = "#13161C";
  ctx.fill();
  ctx.strokeStyle = "#242933";
  ctx.lineWidth = 1;
  ctx.stroke();

  const meta = LANGUAGE_META[opts.language];

  // Header
  ctx.fillStyle = meta.color;
  roundRect(ctx, 44, 42, 34, 22, 5);
  ctx.fill();
  ctx.fillStyle = "#0D0F12";
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textBaseline = "middle";
  ctx.fillText(meta.badgeText, 51, 53);

  ctx.fillStyle = "#ECEFF4";
  ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(opts.fileName, 90, 53);

  if (opts.metrics) {
    const compLabel = `${opts.metrics.compiler} ${opts.metrics.version}`.trim();
    ctx.fillStyle = "#7A8294";
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.textAlign = "right";
    ctx.fillText(`${compLabel}  ${opts.metrics.flags}`, width - 44, 53);
    ctx.textAlign = "left";
  }

  // Code box
  roundRect(ctx, 44, 80, width - 88, codeH, 8);
  ctx.fillStyle = "#0E1013";
  ctx.fill();
  ctx.strokeStyle = "#222731";
  ctx.stroke();

  ctx.font = '400 12.5px "JetBrains Mono", monospace';
  lines.forEach((line, i) => {
    const y = 104 + i * lineH;
    ctx.fillStyle = "#4B5263";
    ctx.textAlign = "right";
    ctx.fillText(String(i + 1), 76, y);
    ctx.textAlign = "left";
    ctx.fillStyle = "#ECEFF4";
    const clipped = line.length > 86 ? `${line.slice(0, 83)}…` : line;
    ctx.fillText(clipped, 92, y);
  });
  if (extraLines > 0) {
    ctx.fillStyle = "#8E97A8";
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText(`+${extraLines} more lines`, 92, 104 + lines.length * lineH);
  }

  // Output box
  let cursorY = 80 + codeH + 16;
  if (outH > 0) {
    roundRect(ctx, 44, cursorY, width - 88, outH, 8);
    ctx.fillStyle = "#0D0F12";
    ctx.fill();
    ctx.strokeStyle = "#222731";
    ctx.stroke();

    ctx.fillStyle = "#7A8294";
    ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
    ctx.fillText("STDOUT", 60, cursorY + 18);

    ctx.fillStyle = "#6BFF8F";
    ctx.font = '400 12px "JetBrains Mono", monospace';
    outLines.forEach((line, i) => {
      const clipped = line.length > 90 ? `${line.slice(0, 87)}…` : line;
      ctx.fillText(clipped, 60, cursorY + 38 + i * 20);
    });
    cursorY += outH + 16;
  }

  // Telemetry Footer
  const exitOk = !opts.metrics || opts.metrics.exitCode === 0;
  ctx.fillStyle = exitOk ? "#22C55E" : "#FF5449";
  ctx.beginPath();
  ctx.arc(52, cursorY + 12, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ECEFF4";
  ctx.font = '500 11.5px "JetBrains Mono", monospace';
  const telemetry = opts.metrics
    ? `Compile ${formatDuration(opts.metrics.compileMs)}  ·  Run ${formatDuration(opts.metrics.runMs)}  ·  Peak ${formatBytes(opts.metrics.peakMemoryBytes)}  ·  Exit ${opts.metrics.exitCode}`
    : "PolyForge Proof Card";
  ctx.fillText(telemetry, 66, cursorY + 12);

  ctx.fillStyle = "#7A8294";
  ctx.textAlign = "right";
  ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
  ctx.fillText("PolyForge IDE", width - 44, cursorY + 12);

  return canvas.toDataURL("image/png");
}

export function buildMarkdownRepro(opts: ProofCardOptions): string {
  const m = opts.metrics;
  const stats = m
    ? `- **Toolchain:** ${m.compiler} ${m.version} \`${m.flags}\`\n- **Compile:** ${formatDuration(m.compileMs)} · **Run:** ${formatDuration(m.runMs)} · **Peak RAM:** ${formatBytes(m.peakMemoryBytes)} · **Exit:** ${m.exitCode}\n`
    : "";
  const out = m?.stdout ? `\n### Output\n\`\`\`text\n${m.stdout.trim()}\n\`\`\`\n` : "";
  return `# ${opts.fileName}\n\n${stats}\n### Source\n\`\`\`${opts.language}\n${opts.code.trim()}\n\`\`\`\n${out}`;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
