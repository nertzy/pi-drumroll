import type { Theme } from "@earendil-works/pi-coding-agent";
import { colorToRgb, parseColor } from "@earendil-works/pi-tui";
import { lerpRgb, type Rgb } from "./ansi.ts";

export type DrumrollStyle = "pulse" | "sheen" | "off";

export interface DrumrollConfig {
  readonly style: DrumrollStyle;
  readonly tint?: number;
}

export interface DrumrollPalette {
  readonly base: Rgb;
  readonly peak: Rgb;
}

export const DEFAULT_STYLE: DrumrollStyle = "pulse";
export const DEFAULT_DARK_TINT = 0.1;
export const DEFAULT_LIGHT_TINT = 0.08;
export const MAX_TINT = 0.5;
export const FRAME_INTERVAL_MS = 40;
export const PULSE_ANGULAR_VELOCITY = 3.5;
export const PULSE_PERIOD_SECONDS = (2 * Math.PI) / PULSE_ANGULAR_VELOCITY;
export const SHEEN_PERIOD_SECONDS = 2.2;

export function parseDrumrollStyle(value: unknown): DrumrollStyle | undefined {
  if (value === "pulse" || value === "sheen" || value === "off") {
    return value;
  }
  return undefined;
}

export function parseDrumrollTint(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.max(0, Math.min(MAX_TINT, value));
}

export function parseDrumrollConfig(value: unknown): Partial<DrumrollConfig> {
  const directStyle = parseDrumrollStyle(value);
  if (directStyle) return { style: directStyle };

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const style = parseDrumrollStyle(record.style);
    const tint = parseDrumrollTint(record.tint);
    return {
      ...(style ? { style } : {}),
      ...(tint !== undefined ? { tint } : {}),
    };
  }

  return {};
}

function toRgb(value: unknown): Rgb | undefined {
  if (typeof value === "string") {
    const parsed = parseColor(value);
    return parsed ? colorToRgb(parsed) : undefined;
  }
  return colorToRgb(value as Parameters<typeof colorToRgb>[0]);
}

export function resolveDrumrollPalette(
  theme: Theme,
  customTint?: number,
): DrumrollPalette {
  const baseRgb = toRgb(theme.colors.toolPendingBg);
  const accentRgb = toRgb(theme.colors.accent);
  const fallbackBase: Rgb =
    theme.appearance === "light"
      ? { r: 0xf2, g: 0xf0, b: 0xe5 }
      : { r: 0x1c, g: 0x1b, b: 0x1a };
  const base = baseRgb ?? fallbackBase;
  const lift =
    customTint ??
    (theme.appearance === "light" ? DEFAULT_LIGHT_TINT : DEFAULT_DARK_TINT);

  if (!accentRgb) {
    const delta = Math.round(lift * 120);
    const shift = theme.appearance === "light" ? -delta : delta;
    return {
      base,
      peak: {
        r: Math.max(0, Math.min(255, base.r + shift)),
        g: Math.max(0, Math.min(255, base.g + shift)),
        b: Math.max(0, Math.min(255, base.b + shift)),
      },
    };
  }

  return { base, peak: lerpRgb(base, accentRgb, lift) };
}

/**
 * Smooth breathing curve in [0, 1] with a ~1.8s cycle.
 */
export function pulseFactor(elapsedSeconds: number): number {
  return 0.5 - 0.5 * Math.cos(elapsedSeconds * PULSE_ANGULAR_VELOCITY);
}

/**
 * Diagonal highlight sweep in [0, 1] across a tool box of `width` columns.
 */
export function sheenFactor(
  elapsedSeconds: number,
  col: number,
  row: number,
  width: number,
): number {
  const sweep =
    ((elapsedSeconds % SHEEN_PERIOD_SECONDS) / SHEEN_PERIOD_SECONDS) * 1.9 -
    0.45;
  const u = col / Math.max(1, width) - row * 0.06;
  const dist = (u - sweep) / 0.14;
  return Math.exp(-(dist * dist));
}
