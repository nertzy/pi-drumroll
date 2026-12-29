import type { Theme, ToolRenderers } from "@earendil-works/pi-coding-agent";
import {
  type Component,
  type TuiMouseEvent,
  type TuiMouseEventResult,
  visibleWidth,
} from "@earendil-works/pi-tui";
import {
  type DrumrollStyle,
  pulseFactor,
  resolveDrumrollPalette,
  sheenFactor,
} from "./animation.ts";
import { lerpRgb, paintPerCellBg } from "./ansi.ts";

export type DrumrollRenderContext = Parameters<
  NonNullable<ToolRenderers["renderCall"]>
>[2];

export interface DrumrollController {
  readonly isTui: boolean;
  readonly style: DrumrollStyle;
  readonly tint: number | undefined;
  readonly startMs: number;
  nowMs(): number;
  register(box: DrumrollBox): void;
  unregister(box: DrumrollBox): void;
}

export class DrumrollBox implements Component {
  private callChild?: Component;
  private resultChild?: Component;
  private paddingX = 1;
  private readonly paddingY = 1;
  private theme?: Theme;
  private isPartial = true;
  private isError = false;
  private invalidateRow?: () => void;
  private ticking = false;
  private readonly controller: DrumrollController;
  private staticCache?: {
    width: number;
    bgSample: string;
    childLines: string[];
    lines: string[];
  };

  constructor(controller: DrumrollController) {
    this.controller = controller;
  }

  get isTicking(): boolean {
    return this.ticking;
  }

  setCallChild(child: Component | undefined): void {
    if (this.callChild !== child) {
      this.callChild = child;
      this.staticCache = undefined;
    }
  }

  setResultChild(child: Component | undefined): void {
    if (this.resultChild !== child) {
      this.resultChild = child;
      this.staticCache = undefined;
    }
  }

  updateMeta(theme: Theme, context: DrumrollRenderContext): void {
    this.theme = theme;
    this.paddingX = context.outputPad;
    this.isPartial = context.isPartial;
    this.isError = context.isError;
    this.invalidateRow = context.invalidate;

    if (this.shouldAnimate()) {
      this.controller.register(this);
    } else {
      this.controller.unregister(this);
    }
  }

  shouldAnimate(): boolean {
    return (
      this.controller.isTui &&
      this.controller.style !== "off" &&
      this.isPartial &&
      this.theme?.getColorMode() === "truecolor"
    );
  }

  tick(): void {
    this.staticCache = undefined;
    if (!this.invalidateRow) return;
    this.ticking = true;
    try {
      this.invalidateRow();
    } finally {
      this.ticking = false;
    }
  }

  invalidate(): void {
    this.staticCache = undefined;
    if (this.ticking) return;
    this.callChild?.invalidate();
    this.resultChild?.invalidate();
  }

  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    const contentWidth = Math.max(1, event.width - this.paddingX * 2);
    const localX = event.x - this.paddingX;
    let yOffset = this.paddingY;

    for (const child of [this.callChild, this.resultChild]) {
      if (!child) continue;
      const lines = child.render(contentWidth);
      const localY = event.y - yOffset;
      if (
        localX >= 0 &&
        localX < contentWidth &&
        localY >= 0 &&
        localY < lines.length
      ) {
        const result = child.handleMouse?.({
          ...event,
          x: localX,
          y: localY,
          width: contentWidth,
        });
        if (result) return result;
      }
      yOffset += lines.length;
    }
    return undefined;
  }

  render(width: number): string[] {
    const children: Component[] = [];
    if (this.callChild) children.push(this.callChild);
    if (this.resultChild) children.push(this.resultChild);
    if (children.length === 0) return [];

    const contentWidth = Math.max(1, width - this.paddingX * 2);
    const leftPad = " ".repeat(this.paddingX);

    const childLines: string[] = [];
    for (const child of children) {
      for (const line of child.render(contentWidth)) {
        childLines.push(line);
      }
    }
    if (childLines.length === 0) return [];

    if (this.shouldAnimate() && this.theme) {
      return this.renderAnimated(width, leftPad, childLines, this.theme);
    }

    return this.renderStatic(width, leftPad, childLines);
  }

  private renderAnimated(
    width: number,
    leftPad: string,
    childLines: string[],
    theme: Theme,
  ): string[] {
    const elapsed = (this.controller.nowMs() - this.controller.startMs) / 1000;
    const { base, peak } = resolveDrumrollPalette(theme, this.controller.tint);
    const style = this.controller.style;

    const totalRows = childLines.length + this.paddingY * 2;
    const result: string[] = [];

    if (style === "pulse") {
      const rgb = lerpRgb(base, peak, pulseFactor(elapsed));
      const colorAt = () => rgb;
      for (let r = 0; r < this.paddingY; r++) {
        result.push(paintPerCellBg("", width, colorAt));
      }
      for (const line of childLines) {
        result.push(paintPerCellBg(`${leftPad}${line}`, width, colorAt));
      }
      for (let r = 0; r < this.paddingY; r++) {
        result.push(paintPerCellBg("", width, colorAt));
      }
      return result;
    }

    // style === "sheen"
    for (let row = 0; row < totalRows; row++) {
      const contentIdx = row - this.paddingY;
      const rawLine =
        contentIdx >= 0 && contentIdx < childLines.length
          ? `${leftPad}${childLines[contentIdx]}`
          : "";
      result.push(
        paintPerCellBg(rawLine, width, (col) =>
          lerpRgb(base, peak, sheenFactor(elapsed, col, row, width)),
        ),
      );
    }

    return result;
  }

  private renderStatic(
    width: number,
    leftPad: string,
    childLines: string[],
  ): string[] {
    const bgToken = this.isPartial
      ? "toolPendingBg"
      : this.isError
        ? "toolErrorBg"
        : "toolSuccessBg";
    const bgFn = this.theme
      ? (text: string) => this.theme?.bg(bgToken, text) ?? text
      : (text: string) => text;
    const bgSample = bgFn(" ");

    if (
      this.staticCache &&
      this.staticCache.width === width &&
      this.staticCache.bgSample === bgSample &&
      this.staticCache.childLines.length === childLines.length &&
      this.staticCache.childLines.every((line, idx) => line === childLines[idx])
    ) {
      return this.staticCache.lines;
    }

    const applyBg = (line: string): string => {
      const visLen = visibleWidth(line);
      const pad = Math.max(0, width - visLen);
      return bgFn(`${line}${" ".repeat(pad)}`);
    };

    const result: string[] = [];
    for (let i = 0; i < this.paddingY; i++) {
      result.push(applyBg(""));
    }
    for (const line of childLines) {
      result.push(applyBg(`${leftPad}${line}`));
    }
    for (let i = 0; i < this.paddingY; i++) {
      result.push(applyBg(""));
    }

    this.staticCache = { width, bgSample, childLines, lines: result };
    return result;
  }
}
