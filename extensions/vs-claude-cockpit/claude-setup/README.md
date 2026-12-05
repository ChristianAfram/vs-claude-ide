# claude-setup: templates for your own Claude brain

Templates only. They hold no personal content. The "Set up my Claude brain" step of the VS Claude welcome screen (command **Set up VS Claude**) puts a prompt into the Claude Code chat. It works in one of two modes, chosen by what it finds: a fresh folder is interviewed and built whole; an existing setup is audited, shown as a gap list, and extended file by file. Nothing is ever overwritten or deleted, and the history stays local.

## Layout

```
~/.claude/                          (Windows: %USERPROFILE%\.claude)
  CLAUDE.md          index: imports SOUL.md and MEMORY.md, plus a table of every other file and when to read it
  SOUL.md            who Claude is for you: roles, quality bar, how it communicates, hard rules, operating rules (changes rarely)
  MEMORY.md          short dated facts about you and your decisions, each with a source
  knowledge/         delegation-log.md, subagent-models.md, machine-and-setup.md, plus one file per topic
  skills/<name>/SKILL.md     a way of doing something that will be needed again; system-review audits the whole setup
  agents/<name>.md           builder, reviewer, researcher (model and effort in the frontmatter)
  commands/wrapup.md         the /wrapup slash command: runs your "session is done" wrap-up (memory, knowledge, skills, check, local commit, short report)
  hooks/lesson-reminder.js   hourly reminder to save lessons, and a note before compaction (Node, any OS)
  .gitignore         allow-list: only the files above enter the local git history
```

The files here are starting points with `{{placeholders}}` and `GUIDANCE` comments that Claude removes when it writes your copy. `README.md` files and `hooks/settings-snippet.json` (the block that wires the lesson hook into `settings.json`) are notes for Claude, not part of your folder. `SETUP-PROMPT.md` is the same prompt as the welcome screen, to paste into Claude Code without VS Claude; regenerate it with `node scripts/build-setup-prompt.js`.

## How the VS Claude screens read it

| Screen | Reads | What it needs |
| --- | --- | --- |
| Memory & Soul | `SOUL.md`, `MEMORY.md` (and each project's `memory/MEMORY.md` under `projects/`) | `##` headings are sections; a bullet is one fact; a trailing `(I said, 2026-01-31)` tag is shown as its source and date. Tags starting with I, my, you, he, his, verified or seen are understood; "correction" marks a correction. |
| Skills | `skills/<name>/SKILL.md` | Frontmatter with `name` and `description`; the description is what the screen lists. |
| Knowledge | `knowledge/**/*.md` | Any Markdown file; the first heading or line is its title. Files with secret-like names (`secret`, `token`, `credential`) are never indexed. |
| Tasks | your notes folder (setting `vsClaude.vaultPath`) | Every Markdown checkbox line `- [ ] text` is a task; `- [x]` is done. A file whose name starts with "Plan" is shown as a plan. |
| Brain (search) | all of the above plus session logs | Read-only full-text search. |

Everything is read-only except ticking a task box in your notes and the `vsc-task` command line tool (it appends to `VS claude/Claude.md` and `VS claude/Tasks.md` in your notes folder, and only when that folder exists).
