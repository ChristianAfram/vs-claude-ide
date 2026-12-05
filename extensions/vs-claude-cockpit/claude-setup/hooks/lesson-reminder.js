#!/usr/bin/env node
'use strict';
// Reminds Claude to write down unsaved lessons. Plain Node, any operating system. Two modes, set by the first argument:
//   prompt   (UserPromptSubmit) at most once an hour per session, adds a short note to Claude's context
//   compact  (PreCompact) asks the summary to keep unsaved lessons so they can be written afterwards
const fs = require('fs');
const os = require('os');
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
	const dir = path.join(os.tmpdir(), 'claude-lesson-reminder');
	fs.mkdirSync(dir, { recursive: true });
	const mark = path.join(dir, sid.replace(/[^A-Za-z0-9_-]/g, '') || 'none');
	const now = Date.now();
	let last = 0;
	try { last = Number(fs.readFileSync(mark, 'utf8')) || 0; } catch { /* first prompt of a session */ }
	if (!last || now - last < HOUR) {
		if (!last) { fs.writeFileSync(mark, String(now)); }
		return;
	}
	fs.writeFileSync(mark, String(now));
	console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: 'Hourly reminder from the lesson hook: if this session has produced a correction, a mistake, a decision or a reusable finding that is not yet written down, save it now where SOUL.md says it belongs, commit the Claude folder, and say so in one line. If nothing is unsaved, ignore this.' } }));
}
