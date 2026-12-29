export {
  DEFAULT_DARK_TINT,
  DEFAULT_LIGHT_TINT,
  DEFAULT_STYLE,
  type DrumrollConfig,
  type DrumrollPalette,
  type DrumrollStyle,
  FRAME_INTERVAL_MS,
  MAX_TINT,
  PULSE_PERIOD_SECONDS,
  parseDrumrollConfig,
  parseDrumrollStyle,
  parseDrumrollTint,
  pulseFactor,
  resolveDrumrollPalette,
  SHEEN_PERIOD_SECONDS,
  sheenFactor,
} from "./animation.ts";
export { lerpRgb, paintPerCellBg, type Rgb, rgbBgAnsi } from "./ansi.ts";
export {
  DrumrollBox,
  type DrumrollController,
  type DrumrollRenderContext,
} from "./box.ts";
export {
  type RegisterDrumrollOptions,
  registerDrumroll,
} from "./extension.ts";
