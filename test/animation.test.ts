import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { parseColor } from "@earendil-works/pi-tui";
import {
  DEFAULT_DARK_TINT,
  DEFAULT_LIGHT_TINT,
  MAX_TINT,
  PULSE_PERIOD_SECONDS,
  parseDrumrollConfig,
  pulseFactor,
  resolveDrumrollPalette,
  sheenFactor,
} from "../src/animation.ts";

function fakeTheme(
  appearance: "dark" | "light",
  pendingHex: string,
  accentHex: string,
): Theme {
  return {
    appearance,
    colors: {
      toolPendingBg: parseColor(pendingHex),
      accent: parseColor(accentHex),
    },
  } as unknown as Theme;
}

describe("parseDrumrollConfig", () => {
  it("parses string styles and rejects unknown strings", () => {
    assert.deepEqual(parseDrumrollConfig("pulse"), { style: "pulse" });
    assert.deepEqual(parseDrumrollConfig("sheen"), { style: "sheen" });
    assert.deepEqual(parseDrumrollConfig("off"), { style: "off" });
    assert.deepEqual(parseDrumrollConfig("unknown"), {});
  });

  it("parses object configuration and clamps tint", () => {
    assert.deepEqual(parseDrumrollConfig({ style: "sheen", tint: 0.12 }), {
      style: "sheen",
      tint: 0.12,
    });
    assert.deepEqual(parseDrumrollConfig({ style: "pulse", tint: 2 }), {
      style: "pulse",
      tint: MAX_TINT,
    });
    assert.deepEqual(parseDrumrollConfig({ tint: -0.5 }), { tint: 0 });
  });
});

describe("resolveDrumrollPalette", () => {
  it("uses 10% accent lift on dark themes and 8% on light themes by default", () => {
    const dark = resolveDrumrollPalette(
      fakeTheme("dark", "#1C1B1A", "#3AA99F"),
    );
    assert.deepEqual(dark.base, { r: 0x1c, g: 0x1b, b: 0x1a });
    assert.deepEqual(dark.peak, {
      r: Math.round(0x1c + (0x3a - 0x1c) * DEFAULT_DARK_TINT),
      g: Math.round(0x1b + (0xa9 - 0x1b) * DEFAULT_DARK_TINT),
      b: Math.round(0x1a + (0x9f - 0x1a) * DEFAULT_DARK_TINT),
    });

    const light = resolveDrumrollPalette(
      fakeTheme("light", "#F2F0E5", "#24837B"),
    );
    assert.deepEqual(light.base, { r: 0xf2, g: 0xf0, b: 0xe5 });
    assert.deepEqual(light.peak, {
      r: Math.round(0xf2 + (0x24 - 0xf2) * DEFAULT_LIGHT_TINT),
      g: Math.round(0xf0 + (0x83 - 0xf0) * DEFAULT_LIGHT_TINT),
      b: Math.round(0xe5 + (0x7b - 0xe5) * DEFAULT_LIGHT_TINT),
    });
  });

  it("honors a custom tint override", () => {
    const custom = resolveDrumrollPalette(
      fakeTheme("dark", "#101010", "#606060"),
      0.5,
    );
    assert.deepEqual(custom.peak, { r: 0x38, g: 0x38, b: 0x38 });
  });
});

describe("animation curves", () => {
  it("completes one full pulseFactor cycle over PULSE_PERIOD_SECONDS", () => {
    assert.equal(pulseFactor(0), 0);
    assert.ok(Math.abs(pulseFactor(PULSE_PERIOD_SECONDS / 2) - 1) < 1e-12);
    assert.ok(Math.abs(pulseFactor(PULSE_PERIOD_SECONDS)) < 1e-12);
    for (let t = 0; t < 5; t += 0.1) {
      const f = pulseFactor(t);
      assert.ok(f >= 0 && f <= 1);
    }
  });

  it("moves sheenFactor peak horizontally across columns over time", () => {
    const earlyLeft = sheenFactor(0.4, 2, 1, 40);
    const earlyRight = sheenFactor(0.4, 38, 1, 40);
    const lateLeft = sheenFactor(1.4, 2, 1, 40);
    const lateRight = sheenFactor(1.4, 38, 1, 40);
    assert.ok(earlyLeft > earlyRight);
    assert.ok(lateRight > lateLeft);
  });
});
