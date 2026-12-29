# AGENTS.md

Guidance for coding agents working in this repository. Read [CONTRIBUTING.md](CONTRIBUTING.md) too.

## Layout

- `extension.ts`: Pi extension entry point.
- `src/`: Core implementation (`ansi.ts`, `animation.ts`, `box.ts`, `extension.ts`, `index.ts`).
- `test/`: Unit tests run with `node --test`.
- `scripts/`: Package verification helpers (`check-package-contents.mjs`).

## Commands

```sh
npm install
npm run check
npm run lint:fix
```

## Rules

- Write the failing test first for a behavior change.
- Import only public exports from `@earendil-works/pi-coding-agent` and `@earendil-works/pi-tui`; never import internal package paths.
- Keep `extension.ts` and `src/` free of active timers when no pending tool is running or outside interactive TUI mode.
- Do not publish packages, push tags, or merge pull requests.
