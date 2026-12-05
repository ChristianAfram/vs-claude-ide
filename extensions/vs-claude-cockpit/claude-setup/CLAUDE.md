@~/.claude/SOUL.md
@~/.claude/MEMORY.md

<!-- GUIDANCE (delete this comment when writing the file): this file is an INDEX and nothing else: the two imports above plus one table. Facts go to MEMORY.md, reference knowledge to knowledge/, ways of working to skills/. One row per file; keep the table in sync whenever a file is added, renamed or removed. Rows for files that do not exist yet must not be written. -->

| Path | What is in it | When to read it |
| --- | --- | --- |
| `~/.claude/SOUL.md` | Who Claude is for {{name}}, quality bar, how to communicate, the never-rules, operating rules | Imported above; loaded in every session |
| `~/.claude/MEMORY.md` | Dated facts about {{name}}, preferences and decisions | Imported above; loaded in every session |
| `~/.claude/knowledge/delegation-log.md` | Tally of subagent briefs written by hand, and which became agents | Each time a brief is written by hand; before creating an agent |
| `~/.claude/knowledge/subagent-models.md` | Which model and effort each kind of subagent job gets | Before every subagent brief |
| `~/.claude/knowledge/machine-and-setup.md` | This computer, tools, limits and the Claude Code setup | Before system work, installs or heavy jobs |
| `~/.claude/skills/system-review/SKILL.md` | Audit of this whole system, with a check script | When files get messy, after restructuring, or when asked |
| `~/.claude/agents/builder.md` | Subagent: builds one scoped part against a contract, with tests | Implementation work |
| `~/.claude/agents/reviewer.md` | Subagent: strict read-only review | Before shipping risky or agent-written code |
| `~/.claude/agents/researcher.md` | Subagent: sourced research, no project edits | Lookups and reference writing |
| `~/.claude/hooks/guard.js` | Hook script: asks before deletion commands, denies an unanchored `pkill -f` | Only when changing it |
| `~/.claude/hooks/lesson-reminder.js` | Hook script: hourly reminder to save lessons, and a note before compaction | Only when changing it |
{{rows for the first knowledge file and anything else created}}
