import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  ExtensionAPI,
  Theme,
  ToolRenderers,
} from "@earendil-works/pi-coding-agent";
import { parseColor, Text, visibleWidth } from "@earendil-works/pi-tui";
import type { DrumrollRenderContext } from "../src/box.ts";
import { registerDrumroll } from "../src/extension.ts";

interface CommandSpec {
  description: string;
  handler: (
    args: string,
    ctx: { ui: { notify: (msg: string, level: string) => void } },
  ) => Promise<void>;
}

function createHarness(settings: Record<string, unknown> = {}) {
  const capabilities: Array<Record<string, unknown>> = [];
  const handlers = new Map<
    string,
    Array<(event: unknown, ctx: unknown) => void>
  >();
  const commands = new Map<string, CommandSpec>();
  const resolvers: Array<
    (
      toolName: string,
      next: () => ToolRenderers | undefined,
    ) => ToolRenderers | undefined
  > = [];

  const pi = {
    registerCapabilities(caps: Record<string, unknown>) {
      capabilities.push(caps);
    },
    getSettings() {
      return settings;
    },
    on(event: string, fn: (event: unknown, ctx: unknown) => void) {
      const list = handlers.get(event) ?? [];
      list.push(fn);
      handlers.set(event, list);
    },
    registerCommand(name: string, spec: CommandSpec) {
      commands.set(name, spec);
    },
    registerToolRenderer(
      resolver: (
        toolName: string,
        next: () => ToolRenderers | undefined,
      ) => ToolRenderers | undefined,
    ) {
      resolvers.push(resolver);
    },
  } as unknown as ExtensionAPI;

  const emit = (event: string, ctx: unknown = {}) => {
    for (const fn of handlers.get(event) ?? []) {
      fn({}, ctx);
    }
  };

  return { pi, capabilities, handlers, commands, resolvers, emit };
}

function createMockTheme(
  colorMode: "truecolor" | "256color" = "truecolor",
): Theme {
  return {
    appearance: "dark",
    colors: {
      toolPendingBg: parseColor("#1C1B1A"),
      accent: parseColor("#3AA99F"),
    },
    getColorMode: () => colorMode,
    fg: (_token: string, text: string) => text,
    bold: (text: string) => text,
    bg: (token: string, text: string) => `[${token}]${text}[/${token}]`,
  } as unknown as Theme;
}

function createRenderContext(
  overrides: Partial<DrumrollRenderContext> = {},
): DrumrollRenderContext {
  return {
    args: {},
    toolCallId: "call-1",
    invalidate: () => {},
    lastComponent: undefined,
    state: {},
    cwd: "/tmp",
    executionStarted: true,
    argsComplete: true,
    isPartial: true,
    expanded: false,
    showImages: false,
    isError: false,
    outputPad: 1,
    durationMs: 0,
    keyText: () => "",
    keyHint: () => "",
    ...overrides,
  };
}

describe("registerDrumroll", () => {
  it("declares messagesReadOnly and skips subagent sessions", () => {
    const sub = createHarness();
    registerDrumroll(sub.pi, { env: { PI_SUBAGENT_DEPTH: "1" } });
    assert.deepEqual(sub.capabilities, [{ messagesReadOnly: true }]);
    assert.equal(sub.commands.size, 0);
    assert.equal(sub.resolvers.length, 0);
  });

  it("leaves self-shell tool renderers untouched", () => {
    const h = createHarness();
    registerDrumroll(h.pi, { env: {} });
    const selfRenderer: ToolRenderers = {
      renderShell: "self",
      renderCall: () => new Text("custom", 0, 0),
    };
    const resolved = h.resolvers[0]?.("custom_tool", () => selfRenderer);
    assert.equal(resolved, selfRenderer);
  });

  it("animates pending boxes in TUI truecolor mode and settles to static backgrounds", () => {
    let clock = 1000;
    const h = createHarness();
    registerDrumroll(h.pi, {
      env: {},
      nowMs: () => clock,
      frameIntervalMs: 60_000,
    });
    h.emit("session_start", { mode: "tui" });

    let callRenderCount = 0;
    const base: ToolRenderers = {
      renderCall: () => {
        callRenderCount++;
        return new Text("bash: echo hi", 0, 0);
      },
      renderResult: () => new Text("hi", 0, 0),
    };
    const wrapped = h.resolvers[0]?.("bash", () => base);
    assert.ok(wrapped);
    assert.equal(wrapped.renderShell, "self");

    const theme = createMockTheme("truecolor");
    const state: Record<string, unknown> = {};
    let invalidated = 0;
    const ctx = createRenderContext({
      state,
      isPartial: true,
      invalidate: () => {
        invalidated++;
        wrapped.renderCall?.({}, theme, ctx);
      },
    });

    const box = wrapped.renderCall?.({}, theme, ctx);
    assert.ok(box);
    assert.equal(callRenderCount, 1);

    clock = 1900; // mid-pulse away from base
    const pendingLines = box.render(24);
    assert.equal(pendingLines.length, 3); // top pad + 1 line + bottom pad
    assert.equal(visibleWidth(pendingLines[1] ?? ""), 24);
    assert.ok((pendingLines[1] ?? "").startsWith("\x1b[48;2;"));

    // Tick fast-path must not re-invoke base.renderCall.
    (box as unknown as { tick(): void }).tick();
    assert.equal(invalidated, 1);
    assert.equal(callRenderCount, 1);

    // Settled tool switches to static toolSuccessBg and cleans up timers.
    const doneCtx = createRenderContext({
      state,
      isPartial: false,
      isError: false,
    });
    wrapped.renderCall?.({}, theme, doneCtx);
    wrapped.renderResult?.(
      { content: [{ type: "text", text: "hi" }], details: undefined },
      { expanded: false, isPartial: false },
      theme,
      doneCtx,
    );
    const settledLines = box.render(24);
    assert.equal(settledLines.length, 4); // top pad + call + result + bottom pad
    assert.ok(settledLines[1]?.startsWith("[toolSuccessBg]"));

    h.emit("session_shutdown");
  });

  it("renders static backgrounds outside TUI mode or without truecolor", () => {
    const h = createHarness();
    registerDrumroll(h.pi, { env: {}, frameIntervalMs: 60_000 });
    h.emit("session_start", { mode: "print" });

    const wrapped = h.resolvers[0]?.("read", () => ({
      renderCall: () => new Text("read README.md", 0, 0),
    }));
    const ctx = createRenderContext({ isPartial: true });
    const box = wrapped?.renderCall?.({}, createMockTheme("truecolor"), ctx);
    const lines = box?.render(24) ?? [];
    assert.ok(lines[1]?.startsWith("[toolPendingBg]"));

    // Even in TUI mode, 256color terminals stay static.
    h.emit("session_start", { mode: "tui" });
    const box256 = wrapped?.renderCall?.(
      {},
      createMockTheme("256color"),
      createRenderContext({ isPartial: true }),
    );
    assert.ok(box256?.render(24)[1]?.startsWith("[toolPendingBg]"));
  });

  it("supports /drumroll toggles, explicit styles, errors, and settings.json", async () => {
    const h = createHarness({ drumroll: { style: "sheen", tint: 0.12 } });
    registerDrumroll(h.pi, { env: {}, frameIntervalMs: 60_000 });
    h.emit("session_start", { mode: "tui" });

    const cmd = h.commands.get("drumroll");
    assert.ok(cmd);

    const notices: Array<{ msg: string; level: string }> = [];
    const uiCtx = {
      ui: {
        notify: (msg: string, level: string) => notices.push({ msg, level }),
      },
    };

    await cmd.handler("bogus", uiCtx);
    assert.equal(notices.at(-1)?.level, "error");

    await cmd.handler("", uiCtx); // sheen -> off
    assert.match(notices.at(-1)?.msg ?? "", /off$/);

    await cmd.handler("", uiCtx); // off -> pulse (default)
    assert.match(notices.at(-1)?.msg ?? "", /pulse$/);

    await cmd.handler("sheen", uiCtx);
    assert.match(notices.at(-1)?.msg ?? "", /sheen$/);
  });
});
