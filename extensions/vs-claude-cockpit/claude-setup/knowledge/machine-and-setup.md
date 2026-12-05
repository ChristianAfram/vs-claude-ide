# This computer and the Claude Code setup

<!-- GUIDANCE (delete when writing): fill only what was verified or told; leave a line out rather than guessing. No passwords, tokens or account ids. Date every line. -->

Written {{date}}.

## Computer

- Operating system and shell: {{os, shell}} ({{verified or said, date}})
- Main tools and versions: {{node, python, git, docker, ...}}
- Limits worth knowing (memory, disk, a slow network, a work machine with rules): {{limits}}

## Claude Code setup

- Claude folder: `{{claudeDir}}`. Local git history, no remote.
- Hooks in `hooks/`: `guard.js` (PreToolUse on Bash: asks before deletion commands, denies an unanchored `pkill -f`; opt-in) and `lesson-reminder.js` (hourly "save your lessons" reminder and a note before compaction). Wired in `settings.json` ({{wired yes or no, date}}).
- Settings that were changed on purpose, and why: {{list or none}}

## Safety

- Commands that need care here: {{for example anything that deletes, force-pushes, or touches a production system}}
- Things Claude must ask about first: see the hard rules in `SOUL.md`.
