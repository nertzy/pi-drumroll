# Contributing

Thanks for helping improve pi-drumroll.

## Development

Requires Node.js 24 or newer (enforced by `engines.node` in `package.json`), npm 11.15.0 or newer (`devEngines.packageManager`), and [arbitre](https://github.com/jdx/arbitre) on `PATH` for workflow linting.

```sh
npm install
npm run check
npm pack --dry-run
```

Run `npm run lint:fix` to auto-fix Biome formatting and markdownlint issues.

Add or update tests for behavior changes. Pull requests should explain the problem, the chosen behavior, and any user-visible documentation changes.

## Reporting bugs and proposing changes

Use [GitHub issues](https://github.com/nertzy/pi-drumroll/issues) for reproducible bugs and focused proposals. For vulnerabilities, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.
