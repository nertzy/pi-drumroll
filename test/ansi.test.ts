import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { visibleWidth } from "@earendil-works/pi-tui";
import { lerpRgb, paintPerCellBg, type Rgb } from "../src/ansi.ts";

describe("lerpRgb", () => {
  it("interpolates and clamps endpoints", () => {
    const a: Rgb = { r: 10, g: 20, b: 30 };
    const b: Rgb = { r: 110, g: 120, b: 130 };
    assert.deepEqual(lerpRgb(a, b, 0), a);
    assert.deepEqual(lerpRgb(a, b, 1), b);
    assert.deepEqual(lerpRgb(a, b, 0.5), { r: 60, g: 70, b: 80 });
    assert.deepEqual(lerpRgb(a, b, -2), a);
    assert.deepEqual(lerpRgb(a, b, 5), b);
  });
});

describe("paintPerCellBg", () => {
  const flat = (): Rgb => ({ r: 28, g: 27, b: 26 });
  const ramp = (col: number): Rgb => ({ r: col, g: 20, b: 30 });

  it("pads lines to target width and closes with background reset", () => {
    const painted = paintPerCellBg("hello", 12, flat);
    assert.equal(visibleWidth(painted), 12);
    assert.ok(painted.startsWith("\x1b[48;2;28;27;26mh"));
    assert.ok(painted.endsWith("\x1b[49m"));
  });

  it("re-applies painted background after full SGR resets", () => {
    const input = "\x1b[38;2;58;169;159mread\x1b[0m foo";
    const painted = paintPerCellBg(input, 12, ramp);
    assert.equal(visibleWidth(painted), 12);
    assert.ok(painted.includes("\x1b[0m\x1b[48;2;4;20;30m "));
  });

  it("preserves explicit inner backgrounds until reset", () => {
    const input = "ab\x1b[48;2;200;0;0mcd\x1b[49mef";
    const painted = paintPerCellBg(input, 8, ramp);
    assert.equal(visibleWidth(painted), 8);
    assert.ok(painted.includes("\x1b[48;2;200;0;0mcd\x1b[49m"));
    assert.ok(painted.includes("\x1b[49m\x1b[48;2;4;20;30me"));
  });

  it("tracks wide graphemes and passes OSC 8 hyperlinks through intact", () => {
    const link = "\x1b]8;;https://example.com\x07🚀ok\x1b]8;;\x07";
    const painted = paintPerCellBg(link, 8, ramp);
    assert.equal(visibleWidth(painted), 8);
    assert.ok(painted.includes("\x1b]8;;https://example.com\x07"));
    assert.ok(painted.includes("\x1b]8;;\x07"));
    // 🚀 occupies columns 0..1, so 'o' starts at column 2.
    assert.ok(painted.includes("\x1b[48;2;2;20;30mo"));
  });
});
