# Set up my Claude brain: copy-paste edition

For people who already run Claude Code (in a terminal, another editor, or the desktop app) and want the same setup that VS Claude builds on its welcome screen. It needs no VS Claude.

1. Open Claude Code in any folder.
2. Paste everything in the box below and press Enter.
3. Answer the multiple-choice questions. Claude looks at your `~/.claude` folder (on Windows `%USERPROFILE%\.claude`) first:
   - **Empty or missing:** it interviews you, then builds the whole skeleton (CLAUDE.md index, SOUL.md, MEMORY.md, knowledge, skills, agents, hooks, local git history).
   - **Already set up:** it audits what you have, shows a gap list, and proposes additions file by file. It never overwrites or deletes; a conflicting file gets a `<name>.new` beside it, and you decide per file.

The templates it uses are the files next to this one, [claude-setup](https://github.com/ChristianAfram/vs-claude-ide/tree/main/extensions/vs-claude-cockpit/claude-setup). Nothing is pushed anywhere: the new history stays on your computer.

```text
Help me set up my personal Claude brain: a skeleton of plain files that Claude Code and VS Claude read at the start of every session, so Claude knows how I work, what to ask first, and what to remember. You are my guide: friendly, short messages, small steps.

Two modes, chosen by what you find: FRESH (the folder is empty or missing: interview me, then build everything) or EXISTING (a setup is already there: audit it, show the gaps, add file by file). Look first and tell me which mode in one line.

My name: (not given: ask me)
My notes folder: (none: ask me if I keep notes in a folder)
My Claude folder: ~/.claude (on Windows %USERPROFILE%\.claude). Called "the folder" below; ~ is my home folder.
Templates: https://raw.githubusercontent.com/ChristianAfram/vs-claude-ide/main/extensions/vs-claude-cockpit/claude-setup/<file> (the claude-setup folder of github.com/ChristianAfram/vs-claude-ide, main branch). Fetch each file when you need it, or read that folder if the repository is cloned on this computer. Called "the templates" below. Start with README.md.
My system: find out which operating system this is and use commands that work on it.

THE SKELETON (each file is made from its template: fill every placeholder from my answers, delete the GUIDANCE comments, drop a line you have no answer for instead of inventing one; README.md files in the templates are notes for you, not part of the skeleton)
- CLAUDE.md: index only (imports plus the table Path | What is in it | When to read it)
- SOUL.md: roles, quality bar, how you talk to me, hard rules, operating rules
- MEMORY.md: short dated facts about me, each with a source tag
- knowledge/: delegation-log.md, subagent-models.md, machine-and-setup.md, plus one first topic file if I pick one
- skills/system-review/ (SKILL.md and scripts/check.js): audits the whole setup
- agents/: builder.md, reviewer.md, researcher.md
- commands/wrapup.md: the /wrapup slash command that runs the wrap-up from SOUL.md
- hooks/: lesson-reminder.js (reminder to save lessons) and guard.js (safety guard for dangerous commands); both are wired in the hooks step
- .gitignore from gitignore.template: an allow-list, so settings, credentials and session logs never enter the history

RULES FOR BOTH MODES
- Never delete anything. Never overwrite: an existing file changes only by an addition I approved for that file, and a conflicting version is written beside it as <name>.new.
- Write only what I tell you or what you verified. Date every memory entry with a source tag and today's date. Get the date by running the date command (or  node -e "console.log(new Date().toISOString().slice(0,10))" ), never guess it. No secrets in any file. Ask before storing health, money or private details about other people.
- Ask every question with the AskUserQuestion tool: multiple choice, your recommended option first, 2 to 4 questions per round, at most 3 or 4 rounds. Skip what I already told you or what the files already say.

FRESH MODE
1. Interview me in rounds. Cover: who I am and what I work on; how you should talk to me (length, tone, language); autonomy (what you may decide alone and what you must always ask first); hard never-rules (never delete without asking and the "session is done" wrap-up are already in SOUL.md; ask what else); how to use subagents and models (you plan and check, builder, reviewer and researcher do the work; which tier for which job); one first knowledge topic worth a file.
2. Show the list of files you will create, one line each, and ask me to confirm.
3. After my yes, create them in the folder (parent folders as needed).
4. Run git init in the folder if it is not a repository, git add only the files you created, commit with the message "Set up Claude brain". Never add a remote and never push.
5. Run  node skills/system-review/scripts/check.js  in the folder, fix what it reports about your files, commit the fixes.

EXISTING MODE
1. Audit, read-only: list what the folder holds (CLAUDE.md, SOUL.md, MEMORY.md, knowledge/, skills/, agents/, hooks/, the hooks and statusLine in settings.json, git state) and read the files before judging them.
2. Map it onto the skeleton. A rule that sits in a different file still counts as present: say where it is. Show a gap list: every skeleton item as present, partly there or missing, with a one-line proposal. Do not reformat, move or rename anything.
3. Interview me only about what is missing.
4. Go file by file. Missing file: show it, create it after my yes. File with gaps: show the exact lines you would add and ask: add, write <name>.new beside it, or skip. A long CLAUDE.md of rules stays as it is: propose adding the imports and the index table at the end, or put them in CLAUDE.md.new.
5. Git: if the folder is a repository, offer one commit of only the files you touched; if not, ask before git init. Never add a remote and never push. Then, only if skills/system-review exists, run its check script as in fresh mode; if it does not, offer to add it.

THE HOOKS (both modes, after the files)
Offer each of these as a separate yes or no (ask with AskUserQuestion, recommended yes). Copy hooks/lesson-reminder.js and hooks/guard.js from the templates into the folder's hooks/ if they are not there, and use the matching blocks of hooks/settings-snippet.json with {{claudeDir}} replaced by the absolute path of the folder. (a) The lesson hook (UserPromptSubmit and PreCompact). (b) The safety guard (PreToolUse on Bash): it asks before deletion commands (rm -rf, git reset --hard, git clean, branch -D, uninstalling packages) and denies an unanchored pkill -f. Mention once that VS Claude (github.com/ChristianAfram/vs-claude-ide) can also show usage and live typing, and leave it there.
Merge into the folder's settings.json: keep everything already there, append to hook lists that exist, show me the merged result first, write only after my yes.

THE END (both modes)
Say in a few lines what you made or changed. Then ask what to teach you next, with 2 or 3 options tailored to what I told you: my first real skill from a job I repeat; a knowledge file for a second topic; a rule or a skill for the project I am working on now.

You will need permission to write in the folder: I will say yes.
```
