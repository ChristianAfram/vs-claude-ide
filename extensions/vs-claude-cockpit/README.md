# VS Claude cockpit

The built-in extension of VS Claude: screens that show what Claude knows (skills, knowledge, memory and soul), your plans and tasks, your Claude sessions and usage, live file typing, focus, PC memory, a brain search and the Away runner. Plain JavaScript, no dependencies, no build step; the extension also runs in any VS Code based editor (`engines.vscode ^1.94.0`).

- Architecture and rules: `../../docs/ARCHITECTURE.md`
- First-run setup, templates and how the screens read your Claude folder: `claude-setup/README.md`
- Tests: `node scripts/run-tests.js`
- Settings: `vsClaude.claudeDir`, `vsClaude.vaultPath` (notes folder), `vsClaude.userName`, `vsClaude.away.enabled` (default off), `vsClaude.sounds`, `vsClaude.live.*`, `vsClaude.motion`, `vsClaude.glass.*`
- Command line: `bin/vsc-task.js` (Claude logs its tasks into your notes folder; the notes folder is, first that is set: the `VSC_VAULT` environment variable, then the `vsClaude.vaultPath` setting from the app's `settings.json`, then `~/Notes`), `bin/vsc-statusline.js` (Claude Code status line, feeds Usage), `bin/vsc-live-hook.js` (Claude Code hook, feeds Live). All three run on Linux, macOS and Windows with plain Node.

The cockpit crab is the crab of crab-buddy (MIT, Copyright (c) 2026 pvjbuilds), ported to plain JS in `src/ui/clawd/`; see `THIRD_PARTY_NOTICES`.
