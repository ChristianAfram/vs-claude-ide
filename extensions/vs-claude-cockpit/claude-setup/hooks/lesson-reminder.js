#!/usr/bin/env node
'use strict';
// Reminds Claude to write down unsaved lessons. Plain Node, any operating system. Two modes, set by the first argument:
//   prompt   (UserPromptSubmit) at most once an hour per session, adds a short note to Claude's context
//   compact  (PreCompact) asks the summary to keep unsaved lessons so they can be written afterwards
const fs = require('fs');
const path = require('path');

const HOUR = 3600 * 1000;
const mode = process.argv[2];
let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', c => { raw += c; });
process.stdin.on('end', () => {
	try { run(); } catch { /* a reminder must never break a session */ }
});

function run() {
	if (mode === 'compact') {
		console.log("Keep a section titled 'Unsaved lessons' in the summary: every correction, mistake, decision or reusable finding from this conversation that has not yet been written to the Claude folder (MEMORY.md, knowledge/, a skill) or to the project's own notes. After compaction, write them to the right place first.");
		return;
	}
	let sid = 'none';
	try { sid = String(JSON.parse(raw).session_id || 'none'); } catch { /* no input: one shared clock */ }
	const dir = markDir();
	if (!dir) { return; }
	const mark = path.join(dir, sid.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 100) || 'none');
	const now = Date.now();
	const last = readMark(mark);
	if (!last || now - last < HOUR) {
		if (!last) { writeMark(dir, mark, now); }
		return;
	}
	writeMark(dir, mark, now);
	console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: 'Hourly reminder from the lesson hook: if this session has produced a correction, a mistake, a decision or a reusable finding that is not yet written down, save it now where SOUL.md says it belongs, commit the Claude folder, and say so in one line. If nothing is unsaved, ignore this.' } }));
}

/**
 * The private folder for the per-session clocks: <Claude folder>/.lesson-reminder (this file lives in <Claude folder>/hooks), mode 0700.
 * Never a shared temp folder: on a machine with several users another user could plant a link there. '' when the folder is not a real, private directory of ours.
 */
function markDir() {
	const dir = path.join(__dirname, '..', '.lesson-reminder');
	try { fs.mkdirSync(dir, { mode: 0o700 }); } catch { /* exists already, checked below */ }
	const st = fs.lstatSync(dir);
	if (!st.isDirectory() || st.isSymbolicLink()) { return ''; }
	if (process.platform !== 'win32') {
		if (typeof process.getuid === 'function' && st.uid !== process.getuid()) { return ''; }
		if ((st.mode & 0o077) !== 0) { fs.chmodSync(dir, 0o700); }
	}
	return dir;
}

/** The time stored in a mark, 0 when there is none. Opened without following a link. */
function readMark(mark) {
	let fd;
	try {
		fd = fs.openSync(mark, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
		if (!fs.fstatSync(fd).isFile()) { return 0; }
		return Number(fs.readFileSync(fd, 'utf8')) || 0;
	} catch { return 0; } finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* closed */ } } }
}

/** Writes the mark through a new temp file (created exclusively, never through a link) and a rename over the old one. */
function writeMark(dir, mark, now) {
	const tmp = path.join(dir, `.${path.basename(mark)}.${process.pid}.${Date.now()}.tmp`);
	try {
		fs.writeFileSync(tmp, String(now), { flag: 'wx', mode: 0o600 });
		fs.renameSync(tmp, mark);
	} catch { try { fs.unlinkSync(tmp); } catch { /* never made */ } }
}
