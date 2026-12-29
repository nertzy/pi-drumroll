# pi-drumroll

Animated running-state backgrounds for pending tool calls in [Pi](https://github.com/badlogic/pi-mono).

While a tool call is still executing, `pi-drumroll` gently animates its `toolPendingBg` box using truecolor ANSI backgrounds derived from your active Pi theme (`toolPendingBg` mixed toward `accent`). Once the tool settles, the animation stops and the box renders statically with `toolSuccessBg` or `toolErrorBg`.

## Preview

### `pulse` (default)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="preview/pulse-dark.gif">
  <source media="(prefers-color-scheme: light)" srcset="preview/pulse-light.gif">
  <img alt="Animated pulse background on a pending Pi tool call above a settled tool call" src="preview/pulse-dark.gif" width="540">
</picture>

### `sheen`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="preview/sheen-dark.gif">
  <source media="(prefers-color-scheme: light)" srcset="preview/sheen-light.gif">
  <img alt="Animated diagonal sheen background sweeping across a pending Pi tool call" src="preview/sheen-dark.gif" width="540">
</picture>

## Install

`pi-drumroll` is not published to npm yet. Install from GitHub at a pinned commit or load a local checkout directly:

```sh
pi install https://github.com/nertzy/pi-drumroll
```

Or try it in a single session from a local clone:

```sh
pi -e /path/to/pi-drumroll/extension.ts
```

## Styles and configuration

`pi-drumroll` defaults to `pulse` and supports three modes:

- `pulse` — whole-box breathing pulse between `toolPendingBg` and a subtle accent lift (10% on dark themes, 8% on light themes).
- `sheen` — diagonal per-cell highlight band sweeping across the tool box.
- `off` — stock static `toolPendingBg`.

Switch modes at runtime with `/drumroll`:

```text
/drumroll            # toggle pulse <-> off
/drumroll pulse      # breathing pulse
/drumroll sheen      # diagonal sheen sweep
/drumroll off        # disable animation
```

Set a persistent default in Pi's `settings.json` under `"drumroll"`:

```json
{
  "drumroll": "pulse"
}
```

Or pass an object to customize the accent tint strength (between 0 and 0.5):

```json
{
  "drumroll": {
    "style": "pulse",
    "tint": 0.1
  }
}
```

## Scope and limitations

- Requires a truecolor terminal; non-truecolor terminals and HTML exports render static backgrounds with no animation timers.
- Wraps default-shell tool renderers via `pi.registerToolRenderer` (`renderShell: "self"`). Tools that already define `renderShell: "self"` are left untouched.
- Disabled automatically in nested subagent sessions (`PI_SUBAGENT_DEPTH > 0`).
- Preserves inner foreground styles, explicit inner backgrounds (such as diff highlights), wide characters, and OSC 8 hyperlinks.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
