# Crab army

A screen that shows every running Claude Code session and subagent as one pixel Clawd crab. Prototype on the branch `crab-army`. Command: `VS claude: Crab army` (`vsClaude.openCrabArmy`).

![preview](media/crab-army-preview.png)

## What a crab shows

| Field | Source | Note |
| --- | --- | --- |
| Doing now | last assistant `tool_use` in the transcript tail | tool name plus a short target (file, command, pattern, URL) |
| Status | derived, see below | working, waiting (for permission), done, failed |
| Run time | first record timestamp to now (running) or to the last record (finished) | the page counts up locally between polls |
| Tokens and context | `message.usage` of the last assistant record | input + cache read + cache write = context in use, shown as "~118k ctx" with a bar |
| Group | the parent session id | subagents sit beside their main crab |

Context is an estimate: the window is assumed to be 200k, or 1M once usage passes 200k. The transcript does not say which window a session runs in.

## Data model

`armyFromHome({ home, now })` in `extensions/vs-claude-cockpit/src/data/crabArmy.js` returns:

```
{ at, summary: { crabs, sessions, working, waiting, done, failed },
  formations: [ { id, projectDir, project, main: Crab | null, subs: Crab[] } ] }
Crab = { id, kind: 'main' | 'sub', status, reason, name, role, tool: { name, target } | null,
         cwd, model, runMs, idleMs, tokens, context: { used, window, pct } | null, toolCalls, spawned }
```

`src/crabs/handler.js` adds a session title per formation (the existing `scanSession`) and strips file paths. The page sends ids only. A click sends `openSession {id}` and the host runs the same `vsClaude.openSession` command the Sessions tree and the Radar use; a subagent click opens its parent session.

## Live versus finished

There is no process to ask, so the transcript file is the evidence. `idle` is now minus the file's mtime. First match wins:

1. Last assistant record is an API error: **failed**.
2. User interrupted ("[Request interrupted"): **done**.
3. A `tool_use` has no `tool_result` yet:
   - Task/Agent with live subagents: **working** (waiting for its subagents);
   - idle 5 min or more: **failed** (went silent mid-call);
   - a normally quick tool (not Bash, Task, Monitor, WebFetch, WebSearch) idle 8 s or more: **waiting** (probably a permission prompt);
   - otherwise **working**.
4. Last assistant record has `stop_reason: end_turn`: **done**.
5. Last tool result was an error and idle 90 s or more: **failed**.
6. Idle under 5 min: **working**.
7. Otherwise **done** (quiet).

A subagent whose `agent-*.meta.json` says `finished: true` is done. Files untouched for 30 minutes are never opened.

"Waiting for permission" is a heuristic: a slow Edit and a permission prompt look the same in the file.

## Grouping

Main transcript: `projects/<project>/<session>.jsonl`. Its subagents: `projects/<project>/<session>/subagents/agent-*.jsonl` with `agent-*.meta.json` (description, agentType). One formation per session: main crab left, subagents in a grid right, every second one set slightly lower. Order: a crab that needs you first, then working, failed, done; ties by most recent. At most 60 crabs.

## Performance

- Only files modified in the last 30 minutes are opened.
- Each is read as the last 48 KB (first partial line dropped) plus the first 4 KB for the start time. A 5 MB transcript costs the same as a small one (tested).
- The page polls every 2 s, only while visible. The handler shares one answer between polls closer than 0.7 s.
- Crabs are updated in place, keyed by id, so animations do not restart on a poll.
- Read only. Nothing is written under `~/.claude`.

## Look

Sprites are 16 by 12 pixel rects in SVG, Claude orange (`--accent`) on the theme background. Working: bobbing, claws snip, legs scuttle. Waiting: one claw raised and an amber "?" bubble. Done: slow breathing and blinking, dimmed formation. Failed: greyed with a small shake. `vsClaude.motion` off and reduced-motion turn animation off.

Preview: `node extensions/vs-claude-cockpit/scripts/preview-crabs.js out.html --theme=dark` (demo data only).

## Missing before it could merge

- A run against live sessions (so far only fixtures and the demo preview).
- A permission signal that is not a guess (a `PermissionRequest` hook writing a marker).
- Entry points: a Home card, a status bar item with a count.
- Per-crab actions such as stop (the Radar has stop for processes).
- Sessions of other tools or machines are not seen.
- Not tested in the real app window, only as a page in Chromium.
