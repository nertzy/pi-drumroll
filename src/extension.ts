import {
  type ExtensionAPI,
  keyHint,
  type Theme,
  type ToolRenderers,
} from "@earendil-works/pi-coding-agent";
import { type Component, Text } from "@earendil-works/pi-tui";
import {
  DEFAULT_STYLE,
  type DrumrollStyle,
  FRAME_INTERVAL_MS,
  parseDrumrollConfig,
  parseDrumrollStyle,
} from "./animation.ts";
import {
  DrumrollBox,
  type DrumrollController,
  type DrumrollRenderContext,
} from "./box.ts";

const FALLBACK_PREVIEW_LINES = 10;
const WRAPPER_KEY = "__pi_drumroll_state__";

const EMPTY_COMPONENT: Component = {
  render(): string[] {
    return [];
  },
  invalidate(): void {},
};

interface WrapperState {
  box: DrumrollBox;
  innerState: Record<string, unknown>;
  innerCallComponent?: Component;
  innerResultComponent?: Component;
}

export interface RegisterDrumrollOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly nowMs?: () => number;
  readonly frameIntervalMs?: number;
}

function isSubagentSession(env: NodeJS.ProcessEnv): boolean {
  const depth = Number(env.PI_SUBAGENT_DEPTH ?? "0");
  return Number.isFinite(depth) && depth > 0;
}

function formatFallbackArgs(args: unknown, expanded: boolean): string {
  if (args === undefined || args === null) return "";
  if (typeof args === "string") return args;
  try {
    const json = JSON.stringify(args, null, expanded ? 2 : 0);
    if (!expanded && json.length > 120) return `${json.slice(0, 117)}...`;
    return json;
  } catch {
    return String(args);
  }
}

function createFallbackCall(
  toolName: string,
  args: unknown,
  theme: Theme,
  expanded: boolean,
): Component {
  const title = theme.fg("toolTitle", theme.bold(toolName));
  const formattedArgs = formatFallbackArgs(args, expanded);
  const text = formattedArgs
    ? `${title} ${theme.fg("muted", formattedArgs)}`
    : title;
  return new Text(text, 0, 0);
}

function extractResultText(result: {
  content: Array<{ type: string; text?: string }>;
}): string {
  return result.content
    .filter(
      (item): item is { type: "text"; text: string } =>
        item.type === "text" && typeof item.text === "string",
    )
    .map((item) => item.text)
    .join("\n");
}

function createFallbackResult(
  result: { content: Array<{ type: string; text?: string }> },
  expanded: boolean,
  theme: Theme,
  context: DrumrollRenderContext,
): Component | undefined {
  const text = extractResultText(result);
  if (!text) return undefined;
  const lines = text.split("\n");
  const color = context.isError ? "error" : "toolOutput";
  if (expanded || lines.length <= FALLBACK_PREVIEW_LINES) {
    return new Text(
      lines.map((line) => theme.fg(color, line)).join("\n"),
      0,
      0,
    );
  }
  const preview = lines
    .slice(0, FALLBACK_PREVIEW_LINES)
    .map((line) => theme.fg(color, line));
  const remaining = lines.length - FALLBACK_PREVIEW_LINES;
  preview.push(
    theme.fg(
      "muted",
      `... (${remaining} more lines, ${keyHint("app.tools.expand", "to expand")})`,
    ),
  );
  return new Text(preview.join("\n"), 0, 0);
}

export function registerDrumroll(
  pi: ExtensionAPI,
  options: RegisterDrumrollOptions = {},
): void {
  const env = options.env ?? process.env;
  const nowMs = options.nowMs ?? (() => Date.now());
  const frameIntervalMs = options.frameIntervalMs ?? FRAME_INTERVAL_MS;

  const piWithCapabilities = pi as ExtensionAPI & {
    registerCapabilities?: (capabilities: {
      messagesReadOnly: boolean;
    }) => void;
  };
  piWithCapabilities.registerCapabilities?.({ messagesReadOnly: true });
  if (isSubagentSession(env)) return;

  let style: DrumrollStyle = DEFAULT_STYLE;
  let tint: number | undefined;
  let styleOverridden = false;
  let isTui = false;
  const activeBoxes = new Set<DrumrollBox>();
  let timer: ReturnType<typeof setInterval> | undefined;
  const startMs = nowMs();

  const stopTimer = () => {
    if (timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
  };

  const ensureTimer = () => {
    if (timer !== undefined || activeBoxes.size === 0) return;
    timer = setInterval(() => {
      if (activeBoxes.size === 0 || style === "off") {
        stopTimer();
        return;
      }
      for (const box of activeBoxes) {
        box.tick();
      }
    }, frameIntervalMs);
    timer.unref?.();
  };

  const clearActive = () => {
    activeBoxes.clear();
    stopTimer();
  };

  const controller: DrumrollController = {
    get isTui() {
      return isTui;
    },
    get style() {
      return style;
    },
    get tint() {
      return tint;
    },
    startMs,
    nowMs,
    register(box: DrumrollBox) {
      activeBoxes.add(box);
      ensureTimer();
    },
    unregister(box: DrumrollBox) {
      activeBoxes.delete(box);
      if (activeBoxes.size === 0) stopTimer();
    },
  };

  pi.on("session_start", (_event, ctx) => {
    isTui = ctx.mode === "tui";
    const settings = pi.getSettings?.() as Record<string, unknown> | undefined;
    const configured = parseDrumrollConfig(settings?.drumroll);
    if (!styleOverridden && configured.style) {
      style = configured.style;
    }
    tint = configured.tint;
  });
  pi.on("agent_end", clearActive);
  pi.on("session_before_switch", clearActive);
  pi.on("session_shutdown", clearActive);

  pi.registerCommand("drumroll", {
    description: "Set pending tool background animation (pulse | sheen | off)",
    handler: async (args, ctx) => {
      const arg = args.trim().toLowerCase();
      if (arg === "") {
        style = style === "off" ? DEFAULT_STYLE : "off";
      } else {
        const parsed = parseDrumrollStyle(arg);
        if (!parsed) {
          ctx.ui.notify("Usage: /drumroll [pulse | sheen | off]", "error");
          return;
        }
        style = parsed;
      }
      styleOverridden = true;

      if (style === "off") {
        for (const box of activeBoxes) box.tick();
        clearActive();
      }
      ctx.ui.notify(`Drumroll pending tool animation: ${style}`, "info");
    },
  });

  pi.registerToolRenderer((toolName, next) => {
    const base: ToolRenderers | undefined = next();
    if (base?.renderShell === "self") return base;

    const getWrapperState = (context: DrumrollRenderContext): WrapperState => {
      const existing = context.state[WRAPPER_KEY] as WrapperState | undefined;
      if (existing) return existing;
      const created: WrapperState = {
        box: new DrumrollBox(controller),
        innerState: {},
      };
      context.state[WRAPPER_KEY] = created;
      return created;
    };

    return {
      renderShell: "self",

      renderCall(args, theme, context) {
        const ws = getWrapperState(context);
        if (ws.box.isTicking && ws.innerCallComponent) {
          ws.box.updateMeta(theme, context);
          return ws.box;
        }
        const innerCtx: DrumrollRenderContext = {
          ...context,
          state: ws.innerState,
          lastComponent: ws.innerCallComponent,
        };

        let callChild: Component;
        if (base?.renderCall) {
          try {
            callChild = base.renderCall(args, theme, innerCtx);
            ws.innerCallComponent = callChild;
          } catch {
            ws.innerCallComponent = undefined;
            callChild = createFallbackCall(
              toolName,
              args,
              theme,
              context.expanded,
            );
          }
        } else {
          callChild = createFallbackCall(
            toolName,
            args,
            theme,
            context.expanded,
          );
          ws.innerCallComponent = callChild;
        }

        ws.box.setCallChild(callChild);
        ws.box.setResultChild(undefined);
        ws.box.updateMeta(theme, context);
        return ws.box;
      },

      renderResult(result, renderOptions, theme, context) {
        const ws = getWrapperState(context);
        if (ws.box.isTicking && ws.innerResultComponent) {
          ws.box.updateMeta(theme, context);
          return EMPTY_COMPONENT;
        }
        const innerCtx: DrumrollRenderContext = {
          ...context,
          state: ws.innerState,
          lastComponent: ws.innerResultComponent,
        };

        let resultChild: Component | undefined;
        if (base?.renderResult) {
          try {
            resultChild = base.renderResult(
              result,
              renderOptions,
              theme,
              innerCtx,
            );
            ws.innerResultComponent = resultChild;
          } catch {
            ws.innerResultComponent = undefined;
            resultChild = createFallbackResult(
              result,
              renderOptions.expanded,
              theme,
              context,
            );
          }
        } else {
          resultChild = createFallbackResult(
            result,
            renderOptions.expanded,
            theme,
            context,
          );
          ws.innerResultComponent = resultChild;
        }

        ws.box.setResultChild(resultChild);
        ws.box.updateMeta(theme, context);
        return EMPTY_COMPONENT;
      },
    };
  });
}
