#!/usr/bin/env node
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { parseColor, Text } from "@earendil-works/pi-tui";
import {
  DrumrollBox,
  type DrumrollController,
  type DrumrollRenderContext,
  type DrumrollStyle,
  PULSE_PERIOD_SECONDS,
  SHEEN_PERIOD_SECONDS,
} from "../src/index.ts";

const execFileAsync = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const previewDir = join(root, "preview");

const WIDTH = 58;
const FPS = 20;

const PALETTES = {
  dark: {
    appearance: "dark",
    bg: "#100F0F",
    fg: "#CECDC3",
    muted: "#878580",
    toolTitle: "#CECDC3",
    accent: "#3AA99F",
    success: "#879A39",
    toolPendingBg: "#1C1B1A",
    toolSuccessBg: "#1A1E0C",
    toolErrorBg: "#261312",
  },
  light: {
    appearance: "light",
    bg: "#FFFCF0",
    fg: "#100F0F",
    muted: "#6F6E69",
    toolTitle: "#100F0F",
    accent: "#24837B",
    success: "#66800B",
    toolPendingBg: "#F2F0E5",
    toolSuccessBg: "#EDEECF",
    toolErrorBg: "#FFE1D5",
  },
};

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0"))
      .join("")
  );
}

function fgAnsi(hex: string): string {
  const [r, g, b] = hexToRgbTuple(hex);
  return `\x1b[38;2;${r};${g};${b}m`;
}

function bgAnsi(hex: string): string {
  const [r, g, b] = hexToRgbTuple(hex);
  return `\x1b[48;2;${r};${g};${b}m`;
}

type Palette = (typeof PALETTES)[keyof typeof PALETTES];

function makeTheme(palette: Palette): Theme {
  const hexColors: Record<string, string> = {
    toolPendingBg: palette.toolPendingBg,
    toolSuccessBg: palette.toolSuccessBg,
    toolErrorBg: palette.toolErrorBg,
    accent: palette.accent,
  };
  const colors = Object.fromEntries(
    Object.entries(hexColors).map(([key, hex]) => [key, parseColor(hex)]),
  );
  return {
    appearance: palette.appearance,
    colors,
    getColorMode: () => "truecolor",
    bg: (name: string, text: string) =>
      `${bgAnsi(hexColors[name] ?? palette.bg)}${text}\x1b[49m`,
    fg: (name: string, text: string) =>
      `${fgAnsi(hexColors[name] ?? palette.fg)}${text}\x1b[39m`,
    bold: (text: string) => `\x1b[1m${text}\x1b[22m`,
  } as unknown as Theme;
}

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function ansiLinesToPango(
  lines: string[],
  defaultFg: string,
  defaultBg: string,
): string {
  return lines
    .map((line) => {
      let fg = defaultFg;
      let bg = defaultBg;
      let bold = false;
      let out = "";
      let i = 0;
      const emit = (chunk: string) => {
        if (!chunk) return;
        const attrs = [`foreground="${fg}"`, `background="${bg}"`];
        if (bold) attrs.push('weight="bold"');
        out += `<span ${attrs.join(" ")}>${escapeXml(chunk)}</span>`;
      };
      let buf = "";
      while (i < line.length) {
        if (line[i] === "\x1b" && line[i + 1] === "[") {
          emit(buf);
          buf = "";
          const m = line.indexOf("m", i + 2);
          if (m === -1) break;
          const params = line
            .slice(i + 2, m)
            .split(";")
            .map((p) => (p === "" ? 0 : Number.parseInt(p, 10)));
          for (let k = 0; k < params.length; k++) {
            const code = params[k];
            if (code === 0) {
              fg = defaultFg;
              bg = defaultBg;
              bold = false;
            } else if (code === 1) {
              bold = true;
            } else if (code === 22) {
              bold = false;
            } else if (code === 39) {
              fg = defaultFg;
            } else if (code === 49) {
              bg = defaultBg;
            } else if (code === 38 && params[k + 1] === 2) {
              fg = rgbHex(params[k + 2], params[k + 3], params[k + 4]);
              k += 4;
            } else if (code === 48 && params[k + 1] === 2) {
              bg = rgbHex(params[k + 2], params[k + 3], params[k + 4]);
              k += 4;
            }
          }
          i = m + 1;
          continue;
        }
        buf += line[i];
        i++;
      }
      emit(buf);
      return out;
    })
    .join("\n");
}

function buildPendingContent(palette: Palette): Text {
  const title = `\x1b[1m${fgAnsi(palette.toolTitle)}$ npm test\x1b[39m\x1b[22m`;
  const lines = [
    title,
    "",
    `${fgAnsi(palette.success)}✔\x1b[39m ${fgAnsi(palette.muted)}ansi (4 tests)\x1b[39m`,
    `${fgAnsi(palette.success)}✔\x1b[39m ${fgAnsi(palette.muted)}animation (5 tests)\x1b[39m`,
    `${fgAnsi(palette.accent)}▶\x1b[39m ${fgAnsi(palette.fg)}extension — running…\x1b[39m`,
  ];
  return new Text(lines.join("\n"), 0, 0);
}

function buildDoneContent(palette: Palette): Text {
  const title = `\x1b[1m${fgAnsi(palette.toolTitle)}$ npm run typecheck\x1b[39m\x1b[22m`;
  const lines = [
    title,
    "",
    `${fgAnsi(palette.success)}✔\x1b[39m ${fgAnsi(palette.muted)}0 errors (0.4s)\x1b[39m`,
  ];
  return new Text(lines.join("\n"), 0, 0);
}

function makeRenderContext(isPartial: boolean): DrumrollRenderContext {
  return {
    argsComplete: true,
    isPartial,
    expanded: false,
    showImages: false,
    isError: false,
    outputPad: 1,
    durationMs: 0,
    keyText: () => "",
    keyHint: () => "",
    state: {},
    invalidate: () => {},
  } as unknown as DrumrollRenderContext;
}

async function renderGif(
  style: DrumrollStyle,
  mode: keyof typeof PALETTES,
): Promise<string> {
  const palette = PALETTES[mode];
  const theme = makeTheme(palette);
  const periodSeconds =
    style === "pulse" ? PULSE_PERIOD_SECONDS : SHEEN_PERIOD_SECONDS;
  const frameCount = Math.round(periodSeconds * FPS);

  let currentTimeMs = 0;
  const controller: DrumrollController = {
    isTui: true,
    style,
    tint: undefined,
    startMs: 0,
    nowMs: () => currentTimeMs,
    register: () => {},
    unregister: () => {},
  };

  const pendingBox = new DrumrollBox(controller);
  pendingBox.setCallChild(buildPendingContent(palette));
  pendingBox.updateMeta(theme, makeRenderContext(true));

  const doneBox = new DrumrollBox(controller);
  doneBox.setCallChild(buildDoneContent(palette));
  doneBox.updateMeta(theme, makeRenderContext(false));
  const doneLines = doneBox.render(WIDTH);

  const work = mkdtempSync(join(tmpdir(), `pi-drumroll-${style}-${mode}-`));
  try {
    const header = `${fgAnsi(palette.muted)}/drumroll ${style}\x1b[39m`;
    const batchSize = 8;
    for (let start = 0; start < frameCount; start += batchSize) {
      const jobs = [];
      for (let i = start; i < Math.min(start + batchSize, frameCount); i++) {
        currentTimeMs = (i / frameCount) * periodSeconds * 1000;
        pendingBox.invalidate();
        const pendingLines = pendingBox.render(WIDTH);
        const frameLines = [header, "", ...pendingLines, "", ...doneLines];
        const markup = ansiLinesToPango(frameLines, palette.fg, palette.bg);
        const pangoPath = join(
          work,
          `frame-${String(i).padStart(3, "0")}.pango`,
        );
        const pngPath = join(work, `frame-${String(i).padStart(3, "0")}.png`);
        writeFileSync(pangoPath, markup);
        jobs.push(
          execFileAsync("pango-view", [
            "--no-display",
            "--pixels",
            "--spacing=-1",
            "--font=Lilex, monospace 15",
            "--margin=16",
            `--foreground=${palette.fg}`,
            `--background=${palette.bg}`,
            "--markup",
            "-o",
            pngPath,
            pangoPath,
          ]),
        );
      }
      await Promise.all(jobs);
    }

    mkdirSync(previewDir, { recursive: true });
    const palettePath = join(work, "palette.png");
    const outGif = join(previewDir, `${style}-${mode}.gif`);
    const inputPattern = join(work, "frame-%03d.png");

    await execFileAsync("ffmpeg", [
      "-y",
      "-framerate",
      String(FPS),
      "-i",
      inputPattern,
      "-vf",
      "palettegen=max_colors=256:stats_mode=diff",
      palettePath,
    ]);
    await execFileAsync("ffmpeg", [
      "-y",
      "-framerate",
      String(FPS),
      "-i",
      inputPattern,
      "-i",
      palettePath,
      "-lavfi",
      "paletteuse=dither=none:diff_mode=rectangle",
      "-loop",
      "0",
      outGif,
    ]);
    return outGif;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

for (const style of ["pulse", "sheen"] as const) {
  for (const mode of ["dark", "light"] as const) {
    const out = await renderGif(style, mode);
    console.log(`Rendered ${out}`);
  }
}
