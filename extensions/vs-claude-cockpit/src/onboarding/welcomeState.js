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

/** status per step: done | current | todo. The profile step is done when a name or a notes folder is set. */
function buildModel({ state, claudeCodeInstalled, userName, notesDir, templatesOk, install, theme, themeInstall, themePackInstalled }) {
	const s = normalizeState(state);
	const done = {
		claudeCode: claudeCodeInstalled === true,
		signIn: claudeCodeInstalled === true && s.signedIn,
		profile: !!(cleanName(userName) || cleanFolder(notesDir)),
		theme: s.themePicked,
		brain: s.done,
	};
	const steps = STEP_IDS.map((id, i) => ({ id, status: done[id] ? 'done' : i === s.step ? 'current' : 'todo' }));
	return { step: s.step, steps, claudeCodeInstalled: claudeCodeInstalled === true, signedIn: s.signedIn, userName: cleanName(userName), notesDir: cleanFolder(notesDir), templatesOk: templatesOk !== false, finished: s.done, install: cleanInstall(install, claudeCodeInstalled === true), theme: selectedTheme(theme), themePicked: s.themePicked, themes: THEMES, themePackInstalled: themePackInstalled === true, themeInstall: cleanInstall(themeInstall, themePackInstalled === true) };
}

/**
 * The setup prompt. It is the heart of the onboarding: Claude interviews the owner in a few multiple-choice rounds, then builds
 * <claudeDir> from the templates. Paths are given in full so it works from any folder. Kept under 5000 characters (the limit of
 * Claude Code's own prompt links) so every way of delivering it works.
 */
function buildSetupPrompt({ templatesDir, claudeDir, userName, notesDir, binDir }) {
	const t = String(templatesDir), c = String(claudeDir);
	const bin = String(binDir || path.join(t, '..', 'bin'));
	const name = cleanName(userName) || '(not given: ask me)';
	const notes = cleanFolder(notesDir) || '(none: ask me if I keep notes in a folder)';
	const j = (...p) => path.join(t, ...p);
	return `Help me set up my personal Claude brain: the files in ${c} that Claude Code and VS Claude read at the start of every session. Work in small steps and keep every message short.

My name: ${name}
My notes folder: ${notes}
Templates (read them first): ${j('README.md')}, ${j('CLAUDE.md')}, ${j('SOUL.md')}, ${j('MEMORY.md')}, ${j('knowledge', 'README.md')}, ${j('skills', 'README.md')}, ${j('agents', 'README.md')}, ${j('gitignore.template')}

Rules
1. Look at ${c} first. Tell me what already exists. Never overwrite and never delete anything. For every file or folder that exists, ask me: keep it, append to it, or write the new version beside it as <name>.new.
2. Interview me before you write anything. Use the AskUserQuestion tool: multiple choice, your recommended option first, 2 to 4 questions per round, at most 3 rounds. Cover: what I do (work, study, projects); how you should talk to me (length, tone, language); how much you may decide alone and what you must always ask first; what you must never do; how to use subagents (you plan and check, builder, reviewer and researcher agents do the work); one first topic for a knowledge file. Skip what I already told you. Write down only what I tell you or what you verified. Never guess a fact about me.
3. Then create, from the templates and my answers: CLAUDE.md (an index only: imports plus a table of the other files), SOUL.md (roles, quality bar, how you communicate, operating rules), MEMORY.md (dated facts about me, short), knowledge/ and skills/ (the README of each, plus one first knowledge file if I chose a topic), agents/ (builder.md, reviewer.md and researcher.md in the format agents/README.md describes), and .gitignore from gitignore.template. Replace every {{placeholder}}; leave out sections that do not apply. No secrets in any file.
4. Show me the list of files with one line each and ask me to confirm.
5. After my yes: run git init in ${c} if it is not a repository yet, git add only the files you created, commit with the message "Set up Claude brain". Never add a remote and never push.
6. Then offer to switch on the Usage and Live screens. Show me the exact additions for ${path.join(c, 'settings.json')}: a "statusLine" of type "command" running the command line  node "${path.join(bin, 'vsc-statusline.js')}"  and a PostToolUse hook with matcher "Write|Edit|MultiEdit|NotebookEdit" running  node "${path.join(bin, 'vsc-live-hook.js')}"  (escape the quotes inside JSON). Merge them into the existing JSON without removing anything, and write only after my yes.
7. Finish with what you made and one suggestion for what to teach you next.

You will need permission to write in ${c}: I will say yes.`;
}

module.exports = { STATE_KEY, STEP_IDS, MAX_NAME, initialState, normalizeState, shouldAutoShow, reduce, cleanName, cleanFolder, buildModel, buildSetupPrompt };
