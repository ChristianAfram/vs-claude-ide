# claude-setup: templates for your own Claude brain

Templates only. They hold no personal content. The "Set up my Claude brain" step of the VS Claude welcome screen (command **Set up VS Claude**) puts a prompt into the Claude Code chat. Claude interviews you in a few multiple-choice questions and then builds your own copy of this layout in your Claude folder (default `~/.claude`), without overwriting anything that exists, and keeps it in a local git history.

## Layout

```
~/.claude/
  CLAUDE.md        index: imports SOUL.md and MEMORY.md, plus a table of every other file and when to read it
  SOUL.md          who Claude is for you: roles, quality bar, how it communicates, operating rules (changes rarely)
  MEMORY.md        short dated facts about you and your decisions
  knowledge/       reference files on topics (one topic per file)
  skills/<name>/SKILL.md    a way of doing something that will be needed again
  agents/<name>.md          helper agents: builder, reviewer, researcher, ...
```

The files here are starting points with `{{placeholders}}`. `gitignore.template` becomes `~/.claude/.gitignore`: it ignores everything except the brain files, so credentials, settings and session logs never enter the history.

## How the VS Claude screens read it

| Screen | Reads | What it needs |
| --- | --- | --- |
| Memory & Soul | `SOUL.md`, `MEMORY.md` (and each project's `memory/MEMORY.md` under `projects/`) | `##` headings are sections; a bullet is one fact; a trailing `(I said, 2026-01-31)` tag is shown as its source and date. Tags starting with I, my, you, he, his, verified or seen are understood; "correction" marks a correction. |
| Skills | `skills/<name>/SKILL.md` | Frontmatter with `name` and `description`; the description is what the screen lists. |
| Knowledge | `knowledge/**/*.md` | Any Markdown file; the first heading or line is its title. Files with secret-like names (`secret`, `token`, `credential`) are never indexed. |
| Tasks | your notes folder (setting `vsClaude.vaultPath`) | Every Markdown checkbox line `- [ ] text` is a task; `- [x]` is done. A file whose name starts with "Plan" is shown as a plan. |
| Brain (search) | all of the above plus session logs | Read-only full-text search. |

Everything is read-only except ticking a task box in your notes and the `vsc-task` command line tool (it appends to `VS claude/Claude.md` and `VS claude/Tasks.md` in your notes folder, and only when that folder exists).
