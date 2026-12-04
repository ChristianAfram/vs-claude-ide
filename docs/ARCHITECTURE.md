# VS Claude: architecture

VS Claude is Code - OSS (the open-source build of VS Code) with Claude Code built in and a set of cockpit screens that show what Claude knows and does. The work lives in four places:

| Part | Where | Role |
| --- | --- | --- |
| Cockpit extension | `extensions/vs-claude-cockpit/` | Plain CommonJS JavaScript, no dependencies, no build step, `engines.vscode ^1.94.0`. Pure data modules in `src/data/` (no `vscode` import, tested with `node --test`), page renderers in `src/<screen>/`, thin vscode glue in `src/extension.js` and `src/<screen>/register.js`. |
| Shared-process service | `src/vs/platform/vsClaude/` | Loads the extension's data modules unchanged (through `createRequire`) so core editors can use them. |
| Core screens | `src/vs/workbench/contrib/vsClaude/` | Editor panes that host the extension's HTML in a webview (Home and the other screens), commands, status bar item. The extension's own webview tabs stay as the fallback (`vsClaude.useCoreViews`). |
| Glass look | `src/vs/workbench/contrib/vsClaudeGlass/`, `extensions/graphite-glass/` | Theme, icons and the optional translucent window. See `docs/LOOK.md`. |

## Screens

Home, Sessions, Tasks, Usage, Skills, Memory & Soul, Knowledge, Live, Focus, Radar, Brain (search) and the Away runner. A screen is a pure data module that builds a model, a page that renders it, and a handler that resolves ids to paths. The page never sends a path: it sends ids from the last model, and the host accepts only those.

What each reads (all under the Claude folder, setting `vsClaude.claudeDir`, default `~/.claude`, unless noted):

- Skills: `skills/*/SKILL.md`. Knowledge: `knowledge/**/*.md`. Memory & Soul: `SOUL.md`, `MEMORY.md`, `projects/*/memory/`. See `claude-setup/README.md`.
- Sessions, Brain, Usage history: `projects/**/*.jsonl` session logs. Usage: `usage/latest.json` and `usage/log.csv`, written by `bin/vsc-statusline.js` and by the built-in poller `src/data/usagePoll.js` (every 5 minutes while the app is open, on Linux, macOS and Windows; setting `vsClaude.usage.poll`). Live: `live/events.jsonl`, written by `bin/vsc-live-hook.js`.
- Tasks, Focus, Home: Markdown checkbox lines in the notes folder (`vsClaude.vaultPath`, default `~/Notes`). Radar: reads `/proc` and cgroups, so it is Linux-only and shows empty data on Windows and macOS (not ported; the `vsc-task` CLI finds the notes folder from `VSC_VAULT`, else from the `vsClaude.vaultPath` setting in the app's user `settings.json`, else `~/Notes`).

## Allowed writes

Everything is read-only except:

1. `vsc-task add` appends task lines to `<notes>/VS claude/Claude.md` and `Tasks.md`, only when the notes folder exists.
2. Ticking a task box on its own line (Tasks, Home, Focus): one byte is changed in place, only if the line still matches what the board read.
3. The Away store under `~/.claude/away/` and git worktrees and `away/<id>` branches of the job's project (Keep merges only after a click).
4. `bin/vsc-statusline.js` and `bin/vsc-live-hook.js` write `usage/` and `live/` in the Claude folder (they run as Claude Code hooks).
5. `src/data/usagePoll.js` writes the same `usage/` files (and `poll-status.txt`) from inside the app. It reads the Claude sign-in token read-only (`~/.claude/.credentials.json`, or the macOS Keychain entry `Claude Code-credentials` when that file is missing), sends it only to `https://api.anthropic.com/api/oauth/usage`, never refreshes, writes or logs it.
6. The welcome screen stores a flag in the editor's global state and the two settings `vsClaude.userName` and `vsClaude.vaultPath`.

`test/manifest.test.js` fails if any other source file writes.

## Away runner and its gate

Away queues background jobs that Claude runs while you are away. Jobs run only inside a bubblewrap sandbox (Linux namespaces) with a private home, no network unless the template needs web (then through an egress proxy and with no personal files), memory and size limits, and a usage gate. It is **locked by default** (`vsClaude.away.enabled` is false, and the runner starts nothing unless the record `~/.claude/away/enabled` exists, which the editor writes only while the setting is on).

`src/data/awaySupport.js` is the one place that decides whether Away may run: Linux and a working `bwrap`. On Windows, macOS and Linux without bubblewrap the screen shows "Away needs Linux with bubblewrap", every action is refused, the enabled record is never written and `runJob` throws before any sandbox call. A job is never run unsandboxed. The systemd units in `extensions/vs-claude-cockpit/systemd/` (timer, lock watcher) are Linux only.

Draft jobs run as two stages so web material and your notes never meet in one sandbox: stage 1 fetches with the web and no personal files, the runner sanitises what it left, stage 2 writes with your files and no network. Everything a job leaves is neutralised (no remote images or raw HTML) before it is shown, and Keep needs a confirmation for changed files that embed remote media. Details sit in the header comments of `src/data/awayRun.js` and `src/data/away.js`.

## Tests

```
cd extensions/vs-claude-cockpit
node scripts/run-tests.js          # node:test over test/*.test.js; the Away sandbox suites run on Linux only
node --check src/extension.js      # every .js is also syntax-checked by test/syntax.test.js
```

Core (TypeScript) tests live next to the code under `src/vs/platform/vsClaude/test/` and `src/vs/workbench/contrib/vsClaude/test/` and run with the repository's normal unit test runner.
