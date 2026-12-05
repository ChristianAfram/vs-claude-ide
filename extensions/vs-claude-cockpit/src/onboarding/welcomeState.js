'use strict';
// Pure logic of the first-run welcome ("Set up VS Claude"): no vscode, no fs writes. The vscode layer is ./register.js.
//   shouldAutoShow(state)  -> true only while the owner has neither finished nor skipped the setup
//   reduce(state, action)  -> the next stored state (the only thing kept in globalState)
//   buildModel(input)      -> what the page draws: five steps with a status each
//   buildSetupPrompt(opts) -> the text that is put into the Claude Code chat to build the owner's own ~/.claude brain
const path = require('path');

const STATE_KEY = 'vsClaude.welcome';
const STEP_IDS = ['claudeCode', 'signIn', 'profile', 'theme', 'brain'];
const { selectedTheme, THEMES } = require('./themes');
const MAX_NAME = 40;

function initialState() { return { v: 1, done: false, skipped: false, signedIn: false, themePicked: false, step: 0 }; }

/** Accepts whatever globalState returns (undefined, old shape, garbage) and gives back a valid state. */
function normalizeState(raw) {
	const s = initialState();
	if (!raw || typeof raw !== 'object') { return s; }
	s.done = raw.done === true;
	s.skipped = raw.skipped === true;
	s.signedIn = raw.signedIn === true;
	s.themePicked = raw.themePicked === true;
	s.step = Number.isInteger(raw.step) && raw.step >= 0 && raw.step < STEP_IDS.length ? raw.step : 0;
	return s;
}

/** The welcome opens by itself only until it was finished or skipped once. It never comes back after that. */
function shouldAutoShow(raw) { const s = normalizeState(raw); return !s.done && !s.skipped; }

/** Actions: next, back, goto {step}, signedIn {value}, themePicked, done, skip. Unknown actions change nothing. */
function reduce(raw, action) {
	const s = normalizeState(raw);
	const last = STEP_IDS.length - 1;
	switch (action && action.type) {
		case 'next': s.step = Math.min(last, s.step + 1); break;
		case 'back': s.step = Math.max(0, s.step - 1); break;
		case 'goto': if (Number.isInteger(action.step) && action.step >= 0 && action.step <= last) { s.step = action.step; } break;
		case 'signedIn': s.signedIn = action.value !== false; break;
		case 'themePicked': s.themePicked = true; break;
		case 'done': s.done = true; s.step = last; break;
		case 'skip': s.skipped = true; break;
	}
	return s;
}

/** One line, no control characters or angle brackets, trimmed and capped. Used for the name that goes into the page and the prompt. */
function cleanName(value) {
	return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f<>`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
}

/** A folder setting as typed: one line, no control characters, capped. Empty stays empty. */
function cleanFolder(value) {
	return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 500);
}

/** The Claude Code install state for the page: { status: idle | installing | installed | failed, message }. Installed always wins. */
function cleanInstall(raw, installed) {
	if (installed) { return { status: 'installed', message: '' }; }
	const status = raw && ['idle', 'installing', 'failed'].includes(raw.status) ? raw.status : 'idle';
	return { status, message: String(raw && raw.message || '').replace(/[\u0000-\u001f\u007f<>`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240) };
}

/**
 * How one segment of the progress bar looks: 'done' for every step that is behind the current one or was completed, 'current' for the
 * step being shown, 'todo' for the rest. (Before, a passed step that was not completed stayed grey: segment 2 grey beside a dim 1.)
 */
function progressSegment(index, current, completed) {
	if (index === current) { return 'current'; }
	return index < current || completed ? 'done' : 'todo';
}

/** status per step: done | current | todo; seg is the progress-bar look (see progressSegment). The profile step is done when a name or a notes folder is set. */
function buildModel({ state, claudeCodeInstalled, userName, notesDir, templatesOk, install, theme, themeInstall, themePackInstalled }) {
	const s = normalizeState(state);
	const done = {
		claudeCode: claudeCodeInstalled === true,
		signIn: claudeCodeInstalled === true && s.signedIn,
		profile: !!(cleanName(userName) || cleanFolder(notesDir)),
		theme: s.themePicked,
		brain: s.done,
	};
	const steps = STEP_IDS.map((id, i) => ({ id, status: done[id] ? 'done' : i === s.step ? 'current' : 'todo', seg: progressSegment(i, s.step, done[id]) }));
	return { step: s.step, steps, claudeCodeInstalled: claudeCodeInstalled === true, signedIn: s.signedIn, userName: cleanName(userName), notesDir: cleanFolder(notesDir), templatesOk: templatesOk !== false, finished: s.done, install: cleanInstall(install, claudeCodeInstalled === true), theme: selectedTheme(theme), themePicked: s.themePicked, themes: THEMES, themePackInstalled: themePackInstalled === true, themeInstall: cleanInstall(themeInstall, themePackInstalled === true) };
}

const RAW_BASE = 'https://raw.githubusercontent.com/ChristianAfram/vs-claude-ide/main/extensions/vs-claude-cockpit/claude-setup';
const OS_LABEL = { linux: 'Linux', darwin: 'macOS', win32: 'Windows' };

/** How the Claude folder is shown: "~/.claude" (Windows: "%USERPROFILE%\.claude") when it is the default one, else the full path. */
function showClaudeDir(claudeDir, platform, homeDir) {
	const p = platform === 'win32' ? path.win32 : path.posix;
	const c = String(claudeDir);
	const norm = x => (platform === 'win32' ? x.toLowerCase() : x);
	if (homeDir && norm(p.normalize(c)) === norm(p.join(String(homeDir), '.claude'))) { return platform === 'win32' ? '%USERPROFILE%\\.claude' : '~/.claude'; }
	return c;
}

/**
 * The setup prompt ("Set up my Claude brain"). Claude detects what the Claude folder holds and runs one of two modes: fresh (interview,
 * then build the whole skeleton from the templates) or existing (audit, gap list, additions file by file, never overwrite).
 * Paths are short: the Claude folder as ~/.claude (Windows %USERPROFILE%\.claude) and ONE templates folder, both given once at the top.
 * opts: { templatesDir, claudeDir, userName, notesDir, binDir, platform = process.platform, homeDir = os.homedir(), standalone = false }
 * standalone = the copy-paste edition for people who run Claude Code without VS Claude: templates come from GitHub, no VS Claude hooks.
 */
function buildSetupPrompt({ templatesDir, claudeDir, userName, notesDir, binDir, platform = process.platform, homeDir = require('os').homedir(), standalone = false }) {
	const win = platform === 'win32';
	const home = showClaudeDir(claudeDir || path.join(homeDir, '.claude'), platform, homeDir);
	const name = cleanName(userName) || '(not given: ask me)';
	const notes = cleanFolder(notesDir) || '(none: ask me if I keep notes in a folder)';
	const osLine = standalone ? 'My system: find out which operating system this is and use commands that work on it.' : `My system: ${OS_LABEL[platform] || platform}. Use commands that work on it${win ? ' (write files with your file tools, not shell redirection)' : ''}.`;
	const tilde = home.startsWith('~');
	const folderLine = standalone
		? 'My Claude folder: ~/.claude (on Windows %USERPROFILE%\\.claude). Called "the folder" below; ~ is my home folder.'
		: `My Claude folder: ${home}. Called "the folder" below${tilde ? '; ~ is my home folder' : ''}.`;
	const tmplLine = standalone
		? `Templates: ${RAW_BASE}/<file> (the claude-setup folder of github.com/ChristianAfram/vs-claude-ide, main branch). Fetch each file when you need it, or read that folder if the repository is cloned on this computer. Called "the templates" below. Start with README.md.`
		: `Templates: ${templatesDir}. Called "the templates" below. Read README.md there first.`;
	const bin = String(binDir || path.join(String(templatesDir), '..', 'bin'));
	const vsPart = standalone
		? 'Mention once that VS Claude (github.com/ChristianAfram/vs-claude-ide) can also show usage and live typing, and leave it there.'
		: `(c) VS Claude's Usage and Live screens. Its helper scripts vsc-statusline.js and vsc-live-hook.js are in ${bin} (called <bin>). Add a "statusLine" of type "command" running  node "<bin>/vsc-statusline.js"  and a PostToolUse hook with matcher "Write|Edit|MultiEdit|NotebookEdit" running  node "<bin>/vsc-live-hook.js"  (write <bin> out in full; escape the quotes in JSON). Never replace a statusLine that exists: ask me.`;
	return `Help me set up my personal Claude brain: a skeleton of plain files that Claude Code and VS Claude read at the start of every session, so Claude knows how I work, what to ask first, and what to remember. You are my guide: friendly, short messages, small steps.

Two modes, chosen by what you find: FRESH (the folder is empty or missing: interview me, then build everything) or EXISTING (a setup is already there: audit it, show the gaps, add file by file). Look first and tell me which mode in one line.

My name: ${name}
My notes folder: ${notes}
${folderLine}
${tmplLine}
${osLine}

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
Offer each of these as a separate yes or no (ask with AskUserQuestion, recommended yes). Copy hooks/lesson-reminder.js and hooks/guard.js from the templates into the folder's hooks/ if they are not there, and use the matching blocks of hooks/settings-snippet.json with {{claudeDir}} replaced by the absolute path of the folder. (a) The lesson hook (UserPromptSubmit and PreCompact). (b) The safety guard (PreToolUse on Bash): it asks before deletion commands (rm -rf, git reset --hard, git clean, branch -D, uninstalling packages) and denies an unanchored pkill -f. ${vsPart}
Merge into the folder's settings.json: keep everything already there, append to hook lists that exist, show me the merged result first, write only after my yes.

THE END (both modes)
Say in a few lines what you made or changed. Then ask what to teach you next, with 2 or 3 options tailored to what I told you: my first real skill from a job I repeat; a knowledge file for a second topic; a rule or a skill for the project I am working on now.

You will need permission to write in the folder: I will say yes.`;
}

module.exports = { progressSegment, RAW_BASE, showClaudeDir, STATE_KEY, STEP_IDS, MAX_NAME, initialState, normalizeState, shouldAutoShow, reduce, cleanName, cleanFolder, buildModel, buildSetupPrompt };
