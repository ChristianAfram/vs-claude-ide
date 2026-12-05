---
description: Wrap up the session: save what was learned into memory, knowledge and skills, run the system-review check, commit the brain locally, and report in a few lines.
---

Run the "session is done" wrap-up now, without asking. Work in the Claude folder (`~/.claude`; on Windows `%USERPROFILE%\.claude`). Read SOUL.md first, because it holds my own rules for this and they win over this list.

1. **Memory and knowledge.** Add what changed or was learned this session to MEMORY.md (a fact about me or a decision), to the matching file in `knowledge/` (reference on a topic), or to the project's own memory. Date every entry and give its source tag. Replace an outdated fact instead of keeping both. Never store secrets, and ask before storing health, money or details about other people.
2. **Skills.** Look for a way of working that will be needed again. Update an existing skill before creating a new one, and name every skill created or updated.
3. **Check.** Run `node skills/system-review/scripts/check.js .` from the Claude folder. Fix the findings that are plainly yours (a file missing from the index, an undated entry) and list the rest for me.
4. **Commit.** Run `git add -A` and `git commit -m "<what changed>"` in the Claude folder. The history stays local: never add a remote, never push, never delete anything.
5. **Report.** Reply in a few lines: what you saved and where, which skills changed, what the check found, what needs me.
