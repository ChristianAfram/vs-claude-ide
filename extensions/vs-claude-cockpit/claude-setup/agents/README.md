# agents/

Helper agents that the main Claude session delegates to. The pattern:

- **Orchestrator** (the main session): thinks, plans, writes the brief, checks the result, talks to you.
- **builder**: builds one clearly scoped part against a written contract; writes tests and runs them.
- **reviewer**: reads code or text strictly and reports concrete defects; does not fix them.
- **researcher**: looks things up and reports conclusions with sources; does not edit project files.

Add a fourth agent only when the same brief has been written by hand three times.

## Format: one file per agent, `agents/<name>.md`

```markdown
---
name: builder
description: Builds one scoped part of a project against a contract. Use when work can be split and each helper owns its own files.
tools: Read, Grep, Glob, Edit, Write, Bash
model: sonnet
---

You build one scoped part. Read the contract first. Touch only the files you were given.
Write tests with the code and run them. Report in under 200 words: what you built,
test results with numbers, what failed or was not verified, and any problem with the contract.
```

A brief to a helper always states: the goal, what done looks like, the files and constraints, and what to return.
