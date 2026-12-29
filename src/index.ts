export {
  DEFAULT_DARK_TINT,
  DEFAULT_LIGHT_TINT,
  DEFAULT_STYLE,
  type DrumrollConfig,
  type DrumrollPalette,
  type DrumrollStyle,
  FRAME_INTERVAL_MS,
  MAX_TINT,
  parseDrumrollConfig,
  parseDrumrollStyle,
  parseDrumrollTint,
  pulseFactor,
  resolveDrumrollPalette,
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
