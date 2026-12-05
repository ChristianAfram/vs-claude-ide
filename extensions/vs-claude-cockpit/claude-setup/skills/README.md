# skills/

A skill is a way of doing something that will be needed again, learned through real work: a checklist, a method, the commands that were tested. One folder per skill. This README is guidance for Claude: do not copy it into the owner's folder. The skeleton ships one skill, `system-review`.

```
skills/<skill-name>/SKILL.md
skills/<skill-name>/...        optional helper files the skill refers to
```

## Format of SKILL.md

```markdown
---
name: skill-name
description: What the skill does, and in which situations to use it. Write it so Claude can decide from this text alone whether to load the skill.
---

# Skill title

Steps, rules and examples. Keep it general: no names of clients or other private details.
```

- `name` equals the folder name, lowercase with dashes.
- The `description` decides when the skill gets loaded: say what it does and when to use it.
- When a skill already exists for a job, improve it instead of writing a second one. Improve a skill each time it is used and a gap shows.
- Add a row for every skill to the table in `CLAUDE.md`.

The Skills screen lists each skill with its description and how often sessions used it.
