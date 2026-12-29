import { visibleWidth } from "@earendil-works/pi-tui";

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

const graphemeSegmenter = new Intl.Segmenter(undefined, {
  granularity: "grapheme",
});

export function lerpRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const clamped = Math.max(0, Math.min(1, t));
  return {
    r: Math.round(a.r + (b.r - a.r) * clamped),
    g: Math.round(a.g + (b.g - a.g) * clamped),
    b: Math.round(a.b + (b.b - a.b) * clamped),
  };
}

export function rgbBgAnsi(c: Rgb): string {
  return `\x1b[48;2;${c.r};${c.g};${c.b}m`;
}

/**
 * Match a single ANSI escape sequence at `index`, returning its length or 0.
 * Handles CSI (`\x1b[...<final>`), OSC (`\x1b]...(\x07|\x1b\\)`), and 2-byte ESC.
 */
function matchAnsiSequence(text: string, index: number): number {
  if (text.charCodeAt(index) !== 0x1b) return 0;
  const next = text.charCodeAt(index + 1);
  if (Number.isNaN(next)) return 1;

  // CSI: ESC [ <params/intermediates 0x20..0x3f>* <final 0x40..0x7e>
  if (next === 0x5b) {
    let i = index + 2;
    while (i < text.length) {
      const code = text.charCodeAt(i);
      if (code >= 0x40 && code <= 0x7e) return i - index + 1;
      i++;
    }
    return text.length - index;
  }

  // OSC: ESC ] ... (BEL | ST)
  if (next === 0x5d) {
    let i = index + 2;
    while (i < text.length) {
      const code = text.charCodeAt(i);
      if (code === 0x07) return i - index + 1;
      if (code === 0x1b && text.charCodeAt(i + 1) === 0x5c) {
        return i - index + 2;
      }
      i++;
    }
    return text.length - index;
  }

  // DCS / APC / PM / SOS terminated by ST
  if (next === 0x50 || next === 0x5f || next === 0x5e || next === 0x58) {
    let i = index + 2;
    while (i < text.length) {
      if (text.charCodeAt(i) === 0x1b && text.charCodeAt(i + 1) === 0x5c) {
        return i - index + 2;
      }
      i++;
    }
    return text.length - index;
  }

  return 2;
}

/**
 * Inspect SGR parameters to track whether an inner explicit background is active
 * and whether our painted background was cleared by a reset.
 */
function updateBgStateFromSgr(
  paramsStr: string,
  innerBgActive: boolean,
): { innerBgActive: boolean; bgTouched: boolean } {
  if (paramsStr === "") {
    return { innerBgActive: false, bgTouched: true };
  }
  const parts = paramsStr.split(";");
  let active = innerBgActive;
  let touched = false;

  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i] ?? "";
    const sub = raw.includes(":") ? (raw.split(":")[0] ?? "") : raw;
    const code = sub === "" ? 0 : Number.parseInt(sub, 10);
    if (Number.isNaN(code)) continue;

    if (code === 0) {
      active = false;
      touched = true;
    } else if (code === 49) {
      active = false;
      touched = true;
    } else if ((code >= 40 && code <= 47) || (code >= 100 && code <= 107)) {
      active = true;
      touched = true;
    } else if (code === 48) {
      active = true;
      touched = true;
      if (!raw.includes(":")) {
        const mode = Number.parseInt(parts[i + 1] ?? "", 10);
        if (mode === 5) i += 2;
        else if (mode === 2) i += 4;
      }
    } else if (code === 38 && !raw.includes(":")) {
      const mode = Number.parseInt(parts[i + 1] ?? "", 10);
      if (mode === 5) i += 2;
      else if (mode === 2) i += 4;
    }
  }

  return { innerBgActive: active, bgTouched: touched };
}

/**
 * Paint a per-cell truecolor background across a single rendered line up to `width`,
 * preserving inner foreground styles, explicit inner backgrounds, wide graphemes,
 * and OSC sequences (including OSC 8 hyperlinks).
 */
export function paintPerCellBg(
  line: string,
  width: number,
  colorAt: (col: number) => Rgb,
): string {
  let out = "";
  let col = 0;
  let innerBgActive = false;
  let lastKey = "";

  const emitBgForCol = (c: number) => {
    const rgb = colorAt(c);
    const key = `${rgb.r},${rgb.g},${rgb.b}`;
    if (key !== lastKey) {
      out += rgbBgAnsi(rgb);
      lastKey = key;
    }
  };

  let i = 0;
  while (i < line.length) {
    const escLen = matchAnsiSequence(line, i);
    if (escLen > 0) {
      const seq = line.slice(i, i + escLen);
      out += seq;
      if (
        seq.charCodeAt(1) === 0x5b &&
        seq.charCodeAt(seq.length - 1) === 0x6d
      ) {
        const params = seq.slice(2, -1);
        const updated = updateBgStateFromSgr(params, innerBgActive);
        innerBgActive = updated.innerBgActive;
        if (updated.bgTouched) {
          lastKey = "";
        }
      }
      i += escLen;
      continue;
    }

    let j = i;
    while (j < line.length && line.charCodeAt(j) !== 0x1b) j++;
    const chunk = line.slice(i, j);
    for (const { segment } of graphemeSegmenter.segment(chunk)) {
      const w = visibleWidth(segment);
      if (w > 0 && !innerBgActive) {
        emitBgForCol(col);
      }
      out += segment;
      col += w;
    }
    i = j;
  }

  while (col < width) {
    emitBgForCol(col);
    out += " ";
    col++;
  }

  return `${out}\x1b[49m`;
}
