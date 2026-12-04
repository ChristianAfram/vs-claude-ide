'use strict';
// Claude's own task log (contract: third allowed write). Pure: reads and parses, never writes (writes live in bin/vsc-task.js).
//   <vault>/VS claude/Claude.md : - [ ] text (claude · session · added YYYY-MM-DD HH:MM) ^c-3f9a1b
//   <vault>/VS claude/Tasks.md  : - [ ] text (from Claude · added YYYY-MM-DD) ^o-3f9a1b      (a task for the owner)
const fs = require('fs');
const path = require('path');
const { scanTaskLines } = require('./taskWrite');

const FOLDER = 'VS claude';
const CLAUDE_FILE = 'Claude.md';
const OWNER_FILE = 'Tasks.md';
const ID_TAIL = /(?:\s+\^([co]-[0-9a-f]{6}))?$/;
const CLAUDE_META = /^(.*?)\s*\(claude · (.*) · added (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})\)(?:\s+\^([co]-[0-9a-f]{6}))?$/;
const OWNER_META = /^(.*?)\s*\(from Claude · added (\d{4}-\d{2}-\d{2})\)(?:\s+\^([co]-[0-9a-f]{6}))?$/;

const p2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const hm = d => `${p2(d.getHours())}:${p2(d.getMinutes())}`;

/** The id at the very end of a task body ("... ^c-3f9a1b"), or ''. Only the trailing block counts, a "^" inside the text never does. */
function trailingId(body) {
	const m = /\s\^([co]-[0-9a-f]{6})$/.exec(String(body));
	return m ? m[1] : '';
}

/** Parse the body of a Claude.md task line: { text, session, added, time, id } or null when it is not one of ours. */
function parseClaudeBody(body) {
	const m = CLAUDE_META.exec(String(body));
	if (!m) { return null; }
	return { text: m[1], session: m[2], added: m[3], time: m[4], id: m[5] || '' };
}

/**
 * For the owner's board: is this Tasks.md task one Claude added? Returns { fromClaude, text, added, id }.
 * `text` is the body without the "(from Claude · added DATE)" tail and the id, so the screen can show a chip instead.
 */
function splitFromClaude(body) {
	const m = OWNER_META.exec(String(body));
	if (!m) { return { fromClaude: false, text: String(body), added: '', id: '' }; }
	return { fromClaude: true, text: m[1], added: m[2], id: m[3] || '' };
}

/** Mark board tasks (objects with a `body`) that came from Claude: adds fromClaude, claudeId; leaves the rest untouched. */
function markFromClaude(tasks) {
	return tasks.map(t => {
		const s = splitFromClaude(t.body);
		return s.fromClaude ? { ...t, fromClaude: true, claudeId: s.id, text: s.text || t.text } : { ...t, fromClaude: false };
	});
}

/**
 * Model for the "Claude" column. now = Date. A done task counts for "today" when it was added today or the note was edited today
 * (the tick is one byte and cannot carry a date).
 * @returns {{file: string, exists: boolean, open: object[], doneToday: object[], doneEarlier: number}}
 */
function loadClaudeTasks(vault, now = new Date()) {
	const file = path.join(vault, FOLDER, CLAUDE_FILE);
	const out = { file, exists: false, open: [], doneToday: [], doneEarlier: 0 };
	let text, mtime = 0;
	try { text = fs.readFileSync(file, 'utf8'); mtime = fs.statSync(file).mtimeMs; } catch { return out; }
	out.exists = true;
	const today = ymd(now);
	const editedToday = ymd(new Date(mtime)) === today;
	for (const t of scanTaskLines(text)) {
		const p = parseClaudeBody(t.parsed.body);
		const task = {
			id: p ? p.id : '', text: p ? p.text : t.parsed.body, session: p ? p.session : '', added: p ? p.added : '',
			time: p ? p.time : '', done: t.parsed.done, path: file, line: t.line, raw: t.raw, spark: true,
		};
		if (!task.done) { out.open.push(task); }
		else if (task.added === today || editedToday) { out.doneToday.push(task); }
		else { out.doneEarlier++; }
	}
	return out;
}

module.exports = { FOLDER, CLAUDE_FILE, OWNER_FILE, ID_TAIL, ymd, hm, trailingId, parseClaudeBody, splitFromClaude, markFromClaude, loadClaudeTasks };
