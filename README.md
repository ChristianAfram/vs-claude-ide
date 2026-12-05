<p align="center"><img src="docs/media/banner-2400x1000.png" alt="VS Claude: the editor we all were waiting on" width="100%"></p>

<h3 align="center">The editor we all were waiting on.</h3>

<p align="center">
  <a href="LICENSE.txt"><img src="https://img.shields.io/badge/license-MIT-d97757?style=flat-square" alt="License: MIT"></a>
  <a href="https://github.com/ChristianAfram/vs-claude-ide/releases"><img src="https://img.shields.io/github/v/release/ChristianAfram/vs-claude-ide?style=flat-square&color=d97757" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/platforms-Linux%20%7C%20Windows%20%7C%20macOS-555?style=flat-square" alt="Platforms: Linux, Windows, macOS">
  <img src="https://img.shields.io/badge/telemetry-zero-2ea043?style=flat-square" alt="Telemetry: zero">
  <a href="https://github.com/ChristianAfram/vs-claude-ide/stargazers"><img src="https://img.shields.io/github/stars/ChristianAfram/vs-claude-ide?style=flat-square&color=555" alt="GitHub stars"></a>
</p>

Google has Antigravity. Copilot has VS Code. Claude users? Juggling tabs, terminals and apps to keep it all together.

Not anymore. **Meet VS Claude**: one editor with Claude Code built in, a brain that remembers how you work, and a screen for everything Claude knows and does.

<p align="center"><img src="docs/media/live-typing.gif" alt="Claude writes input validation into signup.ts live in the editor while the chat on the right explains the change" width="100%"></p>
<p align="center"><sub>Live typing: you ask in the chat, and the file opens and types itself out as Claude writes it.</sub></p>

### Why it's different

- **Token-light.** A fresh brain costs about 2,000 to 2,500 tokens per session: the index, the soul and the memory. Knowledge and skills load only when a job needs them, so they grow to megabytes without growing every session. The `system-review` check flags any file the index does not name, so nothing hides outside it.
- **Fast.** Clawd installs and sets up Claude Code on first launch. One search covers memory, knowledge, skills and every past session. Edits type themselves out live, your 5-hour and weekly limits sit on a chart before you hit them, and any past session is one copied command away from resuming. Builder, reviewer and researcher agents do the work in parallel while the main session plans and checks. Its context stays free of build noise, so sessions run far longer before compacting, and nothing important gets squeezed out.
- **Simple.** Plain Markdown in `~/.claude`, under local git. No database, no server of ours, no account beyond your Claude one, zero telemetry. The cockpit is plain JavaScript: no framework, no bundler, no npm dependencies.
- **New.** A brain that writes its own lessons down while you work and turns a brief written three times into a permanent agent. Away runs jobs while you are gone, each in a bubblewrap sandbox (Linux). And Clawd.

<p align="center">
  <a href="https://github.com/ChristianAfram/vs-claude-ide/releases/latest"><b>Download v0.1.0</b></a> ·
  <a href="#the-brain">The Brain</a> ·
  <a href="#screens">Screens</a> ·
  <a href="#install">Install</a> ·
  <a href="#faq">FAQ</a>
</p>

---

## The Brain

Claude Code forgets you when the session ends. VS Claude gives it a brain that does not.

The brain is a folder of plain Markdown files in `~/.claude` that Claude Code reads at the start of every session. It holds who you are, how you want to be spoken to, what Claude must never do without asking, and every lesson it has learned on your projects. You own it, you can read it, and it lives in a local git repository, so every change has a history.

**Clawd the crab sets it up on first launch.** Press *Set up my Claude brain*, answer a few multiple-choice questions, and Claude builds the whole skeleton for you.

```mermaid
flowchart TD
    you(["You"]) -->|"tasks, answers, corrections"| session["Claude Code session"]
    index["CLAUDE.md: the index"] -->|"loaded at every start"| session
    index --> soul["SOUL.md: roles, rules, how to talk to you"]
    index --> memory["MEMORY.md: dated facts about you"]
    index -.->|"read when the job needs it"| knowledge["knowledge/: one file per topic"]
    index -.->|"read when the job needs it"| skills["skills/: ways of working"]
    hooks["hooks: lesson reminder, safety guard, usage, live"] --> session
    session -->|"briefs and checks"| agents["agents: builder, reviewer, researcher"]
    session -->|"correction or lesson: saved at once"| memory
    session -->|"a method needed again"| skills
    session -->|"same brief written 3 times"| agents
    session -->|"you say: session is done"| wrap["wrap-up: memory, knowledge, skills updated"]
    wrap --> git[("local git history")]
    review["system-review skill"] -.->|"audits the whole brain"| index
```

| Part | What it does |
| --- | --- |
| `CLAUDE.md` | The index. Loads SOUL and MEMORY, plus a table of every other file and when to read it. Claude reads only what the job needs. |
| `SOUL.md` | Who Claude is for you: roles, quality bar, how it talks to you, hard rules such as "never delete without asking". |
| `MEMORY.md` | Short facts about you and your decisions, each with a date and a source ("I said", "verified"). |
| `knowledge/` | Reference files by topic, plus a log of subagent briefs and which model gets which job. |
| `skills/` | Ways of doing things that will be needed again. Ships with `system-review`, which audits the whole brain with a check script. |
| `agents/` | Three subagents: **builder** (builds one scoped part, with tests), **reviewer** (strict read-only review), **researcher** (sourced lookups). |
| `hooks/` | **Lesson reminder** (hourly nudge to save what was learned, and a note before compaction), **safety guard** (asks before `rm -rf`, `git reset --hard`, force pushes and other deletions; a best-effort reminder, not a sandbox), and the **usage** and **live** hooks that feed VS Claude's screens. |

**It learns while you work.** When you correct Claude, the correction is written down on the spot, not at the end of the session. A method that worked becomes a skill. A brief Claude writes for the third time becomes a permanent agent. Say **"session is done"** and Claude updates memory, knowledge and skills, commits the folder and tells you in a few lines what it saved.

**Light by design.** A fresh brain loads about 2,000 to 2,500 tokens per session. Knowledge and skills can grow to megabytes: Claude opens only the file the job needs.

**It never overwrites you.** A fresh folder is interviewed and built whole. An existing setup is audited, shown as a gap list and extended file by file; a conflicting file gets a `<name>.new` beside it, and you decide.

> **Already using Claude Code?** You can have the same brain without switching editors. Paste [`claude-setup/SETUP-PROMPT.md`](extensions/vs-claude-cockpit/claude-setup/SETUP-PROMPT.md) into Claude Code in any terminal or editor. The templates are in [`claude-setup/`](extensions/vs-claude-cockpit/claude-setup/).

---

## Screens

Every screen sits one click away in the activity bar, next to your code and the Claude chat.

<p align="center"><img src="docs/media/sidebar-tour.gif" alt="A tour through the activity bar: Home, Skills, Tasks, Sessions, Memory, Knowledge, Usage, Radar, Away, Focus and Brain" width="100%"></p>

### Home, with Clawd

Your day at a glance: greeting, live clock, today's plan and tasks, usage, recent sessions. Tick a task and Clawd cheers.

<p align="center"><img src="docs/media/hero-home.png" alt="Home screen with today's plan, focus card and the Claude chat on the right" width="49%"> <img src="docs/media/clawd-cheer.gif" alt="A task is ticked on Home and Clawd the crab cheers with hearts" width="49%"></p>

### Usage

Your 5-hour and weekly Claude limits, polled every 5 minutes, with a history chart and activity per day. You see the wall before you hit it.

<p align="center"><img src="docs/media/usage.png" alt="Usage screen with the line chart of the weekly limit and activity per day" width="100%"></p>

### Brain search

One search box over memory, knowledge, skills, agents, notes and every past session.

<p align="center"><img src="docs/media/brain-search.gif" alt="Typing rate limit into Ask my brain shows results from memory, knowledge and sessions" width="100%"></p>

<details>
<summary><b>Sessions, Tasks, Skills, Memory & Soul, Knowledge, Radar, Focus, Away</b></summary>

#### Sessions
Every Claude session, grouped by project, searchable, with a summary and the command to resume it.

<img src="docs/media/sessions.png" alt="Sessions browser" width="100%">

#### Tasks
Markdown checkbox tasks from your notes folder, plus the tasks Claude logs for itself. Tick them here and the file updates.

<img src="docs/media/tasks.png" alt="Tasks board" width="100%">

#### Skills
Every skill, what it does, and how often your sessions used it.

<img src="docs/media/skills.png" alt="Skills screen" width="100%">

#### Memory & Soul
`SOUL.md` and `MEMORY.md` as cards, each fact with its source and date, corrections marked.

<img src="docs/media/memory-soul.png" alt="Memory and Soul screen with fact cards" width="100%">

#### Knowledge
Your knowledge files by topic, ready to read.

<img src="docs/media/knowledge.png" alt="Knowledge library" width="100%">

#### Radar (Linux)
PC memory and the processes Claude runs, live.

<img src="docs/media/radar.png" alt="Agent radar" width="100%">

#### Focus
One task, one timer, nothing else.

<img src="docs/media/focus.png" alt="Focus screen" width="100%">

#### Away (Linux, off by default)
Background jobs Claude runs while you are away, each inside a bubblewrap sandbox with a private home, no network unless the job needs the web, and memory and usage limits. Off until you switch it on. On Windows and macOS it stays locked: a job never runs unsandboxed.

<img src="docs/media/away.png" alt="Away inbox, locked" width="100%">

</details>

---

## Install

Grab the package for your system from [**GitHub Releases**](https://github.com/ChristianAfram/vs-claude-ide/releases/latest).

| System | Package |
| --- | --- |
| **Windows** x64 | User installer (`.exe`) or portable `.zip` |
| **macOS** Apple Silicon / Intel | `vs-claude-darwin-arm64-….zip` / `vs-claude-darwin-x64-….zip` |
| **Linux** x64 | `.deb`, `.rpm` or `.tar.gz` |

<details>
<summary><b>First start on macOS and Windows (unsigned builds)</b></summary>

- **macOS**: unzip, then right-click `VS Claude.app` and choose **Open** the first time. After that it opens normally. (Or run `xattr -dr com.apple.quarantine "VS Claude.app"`.)
- **Windows**: if SmartScreen says "Windows protected your PC", choose **More info**, then **Run anyway**.

</details>

### First launch

Clawd walks you through it:

1. **Claude Code** installs from Open VSX, with a progress bar.
2. **Sign in** to Claude.
3. Tell Clawd your **name and notes folder**.
4. **Pick a theme**: the Claude theme pack installs from Open VSX, Claude Classic Dark is the default.
5. **Set up my Claude brain**: the prompt lands in the Claude chat, and Claude builds your brain.

<p align="center"><img src="docs/media/welcome-flow.gif" alt="First run: Claude Code installs, the welcome steps, Set up my Claude brain puts the prompt in the chat" width="100%"></p>

Run it again any time with the command **Set up VS Claude**.

---

## VS Claude vs VS Code + the Claude Code extension

| | **VS Claude** | VS Code + Claude Code extension |
| --- | --- | --- |
| Claude Code | Installed for you on first launch | You install it |
| Chat side bar | Claude Code; the built-in Copilot chat is switched off | Copilot chat built in, Claude Code beside it |
| Personal brain (index, soul, memory, skills, agents, hooks) | Built for you by a guided interview | Write your own `CLAUDE.md` |
| Tokens loaded at session start by the brain | ~2,000 to 2,500 (index, soul, memory; the rest on demand) | Whatever your `CLAUDE.md` holds |
| Memory, skills and knowledge as screens | ✅ | ❌ |
| One search over memory, knowledge, skills and sessions | ✅ | ❌ |
| 5-hour and weekly limits as a live chart | ✅ | ❌ |
| Live typing of Claude's edits | ✅ | Edits shown as diffs |
| Tasks from your Markdown notes, Focus, Home | ✅ | ❌ |
| Telemetry | **None** | On by default in Microsoft's build (can be turned off) |
| Extension gallery | Open VSX | Visual Studio Marketplace |
| Licence | MIT | Microsoft product licence (Code - OSS is MIT) |

---

## FAQ

<details>
<summary><b>Is it official?</b></summary>

No. VS Claude is an independent project, not affiliated with or endorsed by Anthropic or Microsoft. It is built on Code - OSS, the open-source base of VS Code, and built around Claude Code, which it installs from Open VSX where Anthropic publishes it. Claude Code is not part of this repository or of any VS Claude package.

</details>

<details>
<summary><b>Does it cost anything?</b></summary>

VS Claude is free and MIT licensed. To use Claude Code you need your own Claude plan or API key.

</details>

<details>
<summary><b>What happens to my data?</b></summary>

VS Claude sends **zero telemetry**: no tracking, no analytics, no phoning home. Everything stays on your machine. The brain is plain files in `~/.claude` that you own, in a local git repository that is never pushed anywhere. The hosts VS Claude contacts, measured on a first run:

- `open-vsx.org` and `openvsx.eclipsecontent.org` (its CDN): extension search and installs.
- `raw.githubusercontent.com`: the extension-control list.
- `api.github.com`: a once-a-day check for a newer VS Claude release, no sign-in sent. Turn it off with the setting `vsClaude.checkForUpdates`.
- Anthropic: only through Claude Code, with your own sign-in.

No Microsoft and no Anthropic calls come from the editor itself, and the spellcheck dictionary download to Google is switched off.

</details>

<details>
<summary><b>Which systems does it run on?</b></summary>

Linux, Windows and macOS (x64, plus Apple Silicon on macOS). Everything runs on all three except Radar and Away, which are Linux only. VS Claude is built and used daily on Linux; Windows polish is on the roadmap.

</details>

<details>
<summary><b>Can I keep my VS Code extensions?</b></summary>

Yes, from Open VSX, the open extension gallery that VSCodium and other Code - OSS builds use.

</details>

---

## Roadmap and contributing

Next up: a **crab army** view for multi-agent work, **Away** out of its lock, and **Windows polish**. Follow and vote on the [Issues page](https://github.com/ChristianAfram/vs-claude-ide/issues).

Issues and pull requests are welcome. Design PRs too: they are judged on what they look like, not on who sent them. Start with [`CONTRIBUTING.md`](CONTRIBUTING.md).

<details>
<summary><b>Building from source</b></summary>

Node `24.22.3` and pnpm `12.16.0`, on any OS:

```
pnpm install --frozen-lockfile
export VS_CLAUDE_SEQUENTIAL_BUNDLE=1      # bundle one entry point at a time (memory)
pnpm run gulp vscode-linux-x64-min        # or vscode-win32-x64-min, vscode-darwin-arm64-min, vscode-darwin-x64-min
```

Packages (`.deb`, `.rpm`, Windows setup, macOS zip), system requirements and memory tips: [`docs/BUILDING.md`](docs/BUILDING.md). How the parts fit: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Releases are built by `.github/workflows/release.yml` on a `v*` tag; `.github/workflows/test.yml` runs the cockpit tests on Linux, Windows and macOS.

Cockpit tests:

```
cd extensions/vs-claude-cockpit
node scripts/run-tests.js
```

</details>

<details>
<summary><b>Security notes</b></summary>

- Extension signature verification is off by default (`extensions.verifySignature` is `false`), because Microsoft's signing tool is not part of Code - OSS builds; VSCodium does the same. Open VSX downloads are checked by HTTPS. Set it to `true` if you ship the tool yourself.
- `product.json` trusts two publishers, `anthropic` and `h1dr0n`, so the first-run installs of Claude Code and the Claude themes show no trust dialog. Every other publisher still asks.
- Nothing is code-signed and auto-update is not configured: download new releases from GitHub.

</details>

---

## Credits

Built by [Christian. A](https://github.com/ChristianAfram).

Standing on: [Code - OSS](https://github.com/microsoft/vscode) (MIT), Clawd's art and moods from [crab-buddy](https://github.com/pvjbuilds/crab-buddy) by pvjbuilds (MIT), and the [Claude theme pack](https://open-vsx.org/extension/h1dr0n/claude-theme) by h1dr0n (MIT). Full attributions in [`NOTICE.md`](NOTICE.md).

VS Claude's own code is MIT licensed, like its upstream ([`LICENSE.txt`](LICENSE.txt)). "Claude" and "Claude Code" are trademarks of Anthropic; "Visual Studio Code" and "VS Code" are trademarks of Microsoft.
