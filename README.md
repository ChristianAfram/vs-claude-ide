<p align="center"><img src="docs/logo-256.png" alt="VS Claude" width="128" height="128"></p>

# VS Claude

VS Claude is [Code - OSS](https://github.com/microsoft/vscode) (the open-source build of VS Code) with **Claude Code installed for you on first run** and a set of **cockpit screens** that show what Claude knows and does, in one window.

> VS Claude is an independent project. It is not affiliated with, endorsed by or sponsored by Anthropic or Microsoft. "Claude" and "Claude Code" are trademarks of Anthropic; "Visual Studio Code" and "VS Code" are trademarks of Microsoft. Claude Code is Anthropic's proprietary extension: it is **not** part of this repository and **not** bundled in any VS Claude package. The welcome screen installs it from Open VSX on the first run, and you need your own Claude account to use it.

**Version v0.1.0** (VS Claude release number; the Code - OSS base version used by the build stays 1.149.0 in `package.json`).

## What is in it

- Claude Code in the right-hand side bar, the built-in Copilot chat switched off, extensions from Open VSX.
- A **welcome** on the first launch (front and centre, Home opens after it) (and under **Set up VS Claude** any time): Clawd the crab installs Claude Code from Open VSX for you (progress bar, with a Try again button and a link to the Extensions view if the download fails), installs the Claude themes and lets you pick one (swatches), helps you sign in, asks for your name and notes folder, and puts a ready prompt into the Claude Code chat in the side panel. Claude then interviews you briefly and builds your own `~/.claude` skeleton (CLAUDE.md index, SOUL.md, MEMORY.md, knowledge, skills with a system-review audit, agents, a lesson-reminder hook) from the templates in `claude-setup/`. A fresh folder is built whole; an existing setup is audited and extended file by file. Nothing is overwritten or deleted, and the history stays local.
- **Screens**

| Screen | What it shows |
| --- | --- |
| Home | Greeting, today's plan and tasks, usage, recent sessions, quick cards |
| Sessions | Every Claude session by project, searchable, with a summary and a resume command |
| Tasks | Markdown checkbox tasks from your notes folder, plus the tasks Claude logs for itself |
| Usage | The 5-hour and weekly Claude limits, history chart (polled by the app every 5 minutes on all three OSes; the status line hook also feeds it) |
| Skills | Your skills, with what each does and how often sessions used it |
| Memory & Soul | `SOUL.md` and `MEMORY.md` as readable cards with source and date |
| Knowledge | Your knowledge files by topic |
| Live | Opens the file Claude writes and types it out as it happens (needs the hook) |
| Focus | One task at a time |
| Radar | PC memory and the processes Claude runs (Linux only: reads /proc) |
| Brain | One search over memory, knowledge, skills, agents, notes and sessions |
| Away runner | Background jobs Claude runs while you are away, in a sandbox. **Locked by default**; Linux with bubblewrap only |

- A calm "Graphite Glass" theme with matching icons, and an optional translucent window.

## Already using Claude Code?

You do not need VS Claude to get the setup. Copy the prompt in [`claude-setup/SETUP-PROMPT.md`](claude-setup/SETUP-PROMPT.md) into Claude Code. It looks at your `~/.claude` folder (Windows: `%USERPROFILE%\.claude`): an empty one is interviewed and built whole, an existing one is audited, shown as a gap list and extended file by file, with a `<name>.new` beside anything that would conflict. The templates are in [`claude-setup/`](claude-setup/).

## Platforms

Linux, Windows and macOS. Everything except the Away runner runs on all three; Away needs Linux with `bubblewrap` and shows "Away needs Linux with bubblewrap" elsewhere, and never runs a job unsandboxed. Only Linux has been run by the author; the Windows and macOS builds and code paths are written but unverified (see Status).

## Install

Download a package from the GitHub releases page: `.deb`, `.rpm` or `.tar.gz` (Linux x64), a user installer or zip (Windows x64), a zip (macOS arm64 or x64). **The builds are not signed**:

- macOS: the first start says the developer cannot be verified. Right-click `VS Claude.app` and choose **Open** once (or run `xattr -dr com.apple.quarantine "VS Claude.app"`).
- Windows: SmartScreen shows "Windows protected your PC". Choose **More info**, then **Run anyway**.

## Build

Details and package commands: [`docs/BUILDING.md`](docs/BUILDING.md). In short, on any OS with Node `24.22.3` and pnpm `12.16.0`:

```
pnpm install --frozen-lockfile
export VS_CLAUDE_SEQUENTIAL_BUNDLE=1                      # bundle one entry point at a time: the minified bundle runs out of memory otherwise
pnpm run gulp vscode-linux-x64-min                        # vscode-win32-x64-min, vscode-darwin-arm64-min, ...
```

Linux packages: `pnpm run gulp vscode-linux-x64-prepare-rpm vscode-linux-x64-build-rpm` (RPM, needs `rpm-build`; the spec template and the dependency check are already adjusted for rpm 6 and a newer glibc), and the `-deb` pair for a .deb. On a computer with 16 GB or less, run the build in a memory-capped scope and one heavy step at a time.

Claude Code is not part of the build: nothing is downloaded at build time and no `.vsix` is bundled. The welcome screen runs the workbench command `workbench.extensions.installExtension` for `anthropic.claude-code` against the Open VSX gallery configured in `product.json` (`https://open-vsx.org/extension/Anthropic/claude-code`) the first time the app starts. Without an internet connection, install it later from the Extensions view or from the welcome screen's button.

The welcome screen also installs the Claude theme pack `h1dr0n.claude-theme` (MIT, Open VSX) and lets you pick one of its themes; Claude Classic Dark is the default.

### Security: extension signatures and trusted publishers

- Extension signature verification is **off by default** (`extensions.verifySignature` is `false`). Microsoft's signature tool (`@vscode/vsce-sign`) is not part of this build, so with the upstream default every Open VSX install would fail with "Signature verification was not executed". VSCodium-style forks do the same. Extensions from Open VSX are therefore checked only by the download itself (HTTPS), not by a signature. Set `extensions.verifySignature` to `true` if you ship the tool yourself.
- `product.json` lists two publishers as trusted (`trustedExtensionPublishers`: `anthropic` and `h1dr0n`), so the first-run installs of Claude Code and the Claude themes do not ask for a publisher-trust confirmation. Every other publisher still asks.

Releases are built by `.github/workflows/release.yml` when a `v*` tag is pushed; `.github/workflows/test.yml` runs the cockpit tests on Ubuntu, Windows and macOS.

## Repository map

| Path | What |
| --- | --- |
| `extensions/vs-claude-cockpit/` | The cockpit screens (plain JavaScript, tested with `node:test`) |
| `claude-setup/` | Templates for your own Claude folder (link to `extensions/vs-claude-cockpit/claude-setup/`) |
| `src/vs/platform/vsClaude/`, `src/vs/workbench/contrib/vsClaude/` | Core integration: shared-process service, editor panes, commands |
| `src/vs/workbench/contrib/vsClaudeGlass/`, `extensions/graphite-glass/`, `extensions/glass-icons/` | Glass look, theme, icons |
| `product.json`, `resources/`, `build/` | Branding and build changes ([`docs/BRANDING.md`](docs/BRANDING.md)) |
| `docs/` | Architecture, look, branding, building |

Upstream base: Code - OSS 1.149.0, upstream commit `fd90a6deb021003d28f232fd2199a70348aa3d28`. Everything else in the tree is upstream.

## Status

This tree is a snapshot of a private working repository (last commit `ebf9b744`). What has been run **here, in this tree**: the cockpit tests and syntax checks on Linux. What has **not** been run here: a typecheck or the core TypeScript tests, a build of any platform, the welcome screen inside the app, the release workflow, anything on Windows or macOS. The author built and ran the earlier fork on Linux (Fedora), but the changes since then (welcome, Node hooks, platform gate, workflows) are untested in a running app.

- The CI test matrix runs on Windows and macOS too. Linux-only tests (Away sandbox, Radar) and POSIX-only tests (file modes, symlinks, the bash hook) skip themselves there with a stated reason; the Windows and macOS runs themselves have not been seen yet.
- How the welcome puts text into the Claude Code chat depends on Claude Code's own command (`claude-vscode.editor.open` with a prompt, read from its minified code, not run); if the chat does not take it, the prompt is on your clipboard and the welcome says "press Ctrl+V".

## License

The upstream project is MIT licensed, see [`LICENSE.txt`](LICENSE.txt) and [`ThirdPartyNotices.txt`](ThirdPartyNotices.txt). The VS Claude additions are released under the same MIT license, copyright the VS Claude authors; see [`NOTICE.md`](NOTICE.md) for the attributions (including crab-buddy, MIT, Copyright (c) 2026 pvjbuilds, used for the cockpit crab).
