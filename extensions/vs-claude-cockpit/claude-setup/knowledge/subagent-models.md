# Subagent models: which model and effort for which job

<!-- GUIDANCE (delete when writing): adjust the tiers to the plan and models the owner really has; ask in the interview. Date the file. Keep the facts below only if they were checked against the current Claude Code docs; otherwise mark them "to verify". -->

Written {{date}}. The tier choices are policy, not a doc recommendation.

## The rule in one line

Cheapest model that does the job right the first time; one failure moves the job one tier up, never a second try on the same tier.

## Tiers

| Tier | Model and effort | Use it for | Never for |
| --- | --- | --- | --- |
| Lookup | `haiku`, default effort | Finding files, grep sweeps, fetching a page and pulling out named facts, format conversion | Code that ships, judging quality |
| Work (default) | `sonnet`, `medium` | Building a scoped part against a contract with tests, sourced research, internal docs | Final review of risky code |
| Hard work | `sonnet`, `high` | The same when the logic is tricky: concurrency, parsing untrusted input, migrations over live data | |
| Judgement | `opus`, `high` | Review before shipping, architecture and contracts for multi-part builds, a bug a lower tier failed on once | Bulk reading or searching |

{{extra rows or limits from the interview, for example articles written only by the strongest model}}

## How it is set

- Each file in `agents/` carries `model:` and `effort:` in its frontmatter. Current: `builder` sonnet/medium, `researcher` sonnet/medium, `reviewer` opus/high.
- Per call, the Agent tool's `model` and `effort` override the file. Built-in agents inherit the main session's model, which is the expensive one, so always pass a model.
- Up: a wrong or shallow result means rerun one tier up with what the lower tier found. Down: when the same kind of brief has gone right three times on a tier, try the next one down once.
- Stakes beat size: a ten-line change to code that handles money, secrets or untrusted input still gets a Judgement-tier review.

## Budget

- Subagents share the usage limit of the main session. Three or four at a time is plenty. Effort is the main cost lever.
- Context load: past roughly 300k tokens, or when the next job is a different phase (writing, then building), start a fresh agent with a handover file instead of resuming.
