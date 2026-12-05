# Contributing to VS Claude

Thanks for helping. Bug reports, ideas, code and design are all welcome. Design pull requests are judged on what they look like, not on who sent them.

## Where things live

| Part | Folder |
| --- | --- |
| Cockpit screens (Home, Usage, Brain, Tasks and the rest) | `extensions/vs-claude-cockpit/` |
| Core editors and status bar | `src/vs/workbench/contrib/vsClaude/` |
| Glass look, theme and icons | `src/vs/workbench/contrib/vsClaudeGlass/`, `extensions/graphite-glass/` |
| Brain templates and setup prompt | `extensions/vs-claude-cockpit/claude-setup/` |

How the parts fit: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Build it

Node `24.22.3` and pnpm `12.16.0`, on Linux, Windows or macOS:

```
pnpm install --frozen-lockfile
export VS_CLAUDE_SEQUENTIAL_BUNDLE=1      # bundle one entry point at a time (memory)
pnpm run gulp vscode-linux-x64-min        # or vscode-win32-x64-min, vscode-darwin-arm64-min, vscode-darwin-x64-min
```

For day-to-day work, `./scripts/code.sh` (Linux and macOS) or `scripts\code.bat` runs from source after `pnpm run compile`.

System packages, packaging tasks (`.deb`, `.rpm`, Windows setup, macOS zip) and memory tips: [`docs/BUILDING.md`](docs/BUILDING.md).

## Run the tests

The cockpit tests run in plain Node, no editor needed:

```
cd extensions/vs-claude-cockpit
node scripts/run-tests.js
```

CI runs the same tests on Linux, Windows and macOS for every pull request. Tests that need Linux (Radar, Away's sandbox) skip themselves elsewhere and say why.

## Code style

- **Tabs**, not spaces (`.editorconfig` sets it; YAML and `package.json` use two spaces).
- **The cockpit is plain JavaScript**: CommonJS, no framework, no bundler, no npm dependencies. Keep it that way.
- A new screen follows the pattern in `docs/ARCHITECTURE.md`: a pure data module with tests (no `vscode` import), a page that renders its model, and a handler that accepts only ids it sent.
- The cockpit reads; it writes only where `docs/ARCHITECTURE.md` lists ("Allowed writes"). `test/manifest.test.js` fails on any other write.
- Core changes: keep upstream edits small and list them in [`docs/BRANDING.md`](docs/BRANDING.md).
- Strings in `src/` follow the upstream Code - OSS rules: user-facing text through `vs/nls`, Microsoft copyright header on upstream files.

## Issues

- **Bug**: use the bug form. Your OS, the release you downloaded (for example v0.1.0) and the steps that show the bug are what make it fixable.
- **Idea**: use the feature form. Say what you want to do, not only the button you want.
- **Security problem**: do not open an issue. Report it privately, see [`SECURITY.md`](SECURITY.md).
- Problems in Claude Code itself belong to Anthropic's [claude-code repository](https://github.com/anthropics/claude-code/issues).

## Pull requests

1. Fork, branch from `main`, keep one change per pull request.
2. Run the cockpit tests and say in the PR what you ran.
3. For anything visible, add a before and after screenshot.

## Never commit

Personal data, anything from your own `~/.claude`, screenshots of your own screen, or the Claude Code `.vsix`.

By contributing you agree that your work is released under the [MIT licence](LICENSE.txt).
