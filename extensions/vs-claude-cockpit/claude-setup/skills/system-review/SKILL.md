---
name: system-review
description: Audit this Claude configuration (CLAUDE.md index, SOUL.md, MEMORY.md, knowledge, skills, agents, hooks, git history) and report what is out of order. Use when the user asks to review, audit, clean up or check "the system", "your memory" or "your config"; after adding several knowledge files, skills or agents; when MEMORY.md or a knowledge file has grown long or repetitive; and whenever the files look messy.
---

# system-review

Audits the system described in `SOUL.md` (Operating rules). It reports; it changes nothing until the user approves each fix. Removing anything always needs a yes that names the thing.

## 1. Run the mechanical check

```
node "<this skill's folder>/scripts/check.js" "<the Claude folder>"
```

Read-only, plain Node, any operating system. With no argument it checks the folder two levels above the script. It exits 1 when there are findings. It checks:

- `CLAUDE.md` imports SOUL.md and MEMORY.md, and every path in its index table exists.
- Every knowledge file, skill, agent and hook is named in the index.
- Every bullet in MEMORY.md carries a date; every knowledge file carries at least one.
- No `{{placeholder}}` is left in any file, and no secret-shaped string (keys, tokens, private keys).
- Every skill has `name` (equal to its folder) and `description`; every agent has `name`, `description` and `model`.
- History: a git repository, no remote, nothing uncommitted.

## 2. Do the checks a script cannot

Read SOUL.md and MEMORY.md in full and skim the knowledge files. Look for:

- **Contradictions**: two entries that cannot both be true, or a file that disagrees with what the user said this session (the session wins).
- **Wrong place**: a fact about the user in SOUL.md or a skill; a rule in MEMORY.md; project-only knowledge at the global level.
- **Guesses saved as facts**: an entry with no source tag.
- **Stale entries**: versions, prices and dates that have probably moved. Flag them, do not rewrite silently.
- **Overlap**: two skills whose descriptions would trigger on the same request.
- **Sensitive content**: health, money or private details about others that nobody agreed to store.
- **Delegation log**: any brief at three or more with no agent yet.

## 3. Report

Group findings as: must fix, should fix, notes. One line each with the file. Then ask which fixes to make, one question with the options, and make only those. Commit after the fixes.
