#!/usr/bin/env node
'use strict';
// Claude live hook for VS Claude (Linux, macOS, Windows). A Claude Code PostToolUse hook for Write, Edit, MultiEdit and NotebookEdit:
// appends ONE compact JSON line per tool call to <claudeDir>/live/events.jsonl, which the Live screen types out. Never blocks, never
// fails, prints nothing, always exits 0.
// Setup, in <claudeDir>/settings.json:
//   "hooks": { "PostToolUse": [ { "matcher": "Write|Edit|MultiEdit|NotebookEdit", "hooks": [ { "type": "command", "command": "node \"<path to>/bin/vsc-live-hook.js\"" } ] } ] }
// Env for tests: VSC_CLAUDE_DIR (default ~/.claude), VSC_LIVE_MAX (rotation size in bytes, default 2 MB).
const fs = require('fs');
const os = require('os');
const path = require('path');

const TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const CAP = 65536;
const cap = s => (typeof s === 'string' && s.length > CAP ? s.slice(0, CAP) : s);
const big = s => typeof s === 'string' && s.length > CAP;
const str = v => (typeof v === 'string' ? v : '');

/** { event, chars } for one hook input, or null when it is not a file write. */
function buildEvent(input, nowMs) {
	if (!input || typeof input !== 'object') { return null; }
	const tool = str(input.tool_name), i = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};
	if (!TOOLS.has(tool)) { return null; }
	const fp0 = str(i.file_path) || str(i.notebook_path);
	if (!fp0) { return null; }
	const file_path = path.isAbsolute(fp0) ? fp0 : path.join(str(input.cwd), fp0);
	const e = tool === 'Edit' ? [{ old: str(i.old_string), new: str(i.new_string) }]
		: tool === 'MultiEdit' ? (Array.isArray(i.edits) ? i.edits : []).map(x => ({ old: str(x && x.old_string), new: str(x && x.new_string) })) : [];
	const ev = { ts: nowMs, session_id: str(input.session_id), tool, file_path };
	let chars;
	if (tool === 'Edit' || tool === 'MultiEdit') {
		ev.edits = e.map(x => ({ old: cap(x.old), new: cap(x.new) }));
		if (tool === 'Edit' && i.replace_all === true) { ev.replace_all = true; }
		if (e.some(x => big(x.old) || big(x.new))) { ev.full = true; }
		chars = e.reduce((n, x) => n + x.old.length + x.new.length, 0);
	} else { ev.full = true; chars = tool === 'Write' ? str(i.content).length : str(i.new_source).length; }
	return { event: ev, chars };
}

/** Characters per second this tool call was written at, from the transcript (this entry minus its parent), or undefined when unreliable. */
function speedCps(transcriptPath, toolUseId, chars) {
	if (!transcriptPath || !toolUseId || !(chars >= 40)) { return undefined; }
	let text;
	try {
		const fd = fs.openSync(transcriptPath, 'r');
		try { const size = fs.fstatSync(fd).size, n = Math.min(size, 400000), b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, size - n); text = b.toString('utf8'); } finally { fs.closeSync(fd); }
	} catch { return undefined; }
	const entries = [];
	for (const line of text.split('\n')) { try { const o = JSON.parse(line); if (o && (o.type === 'assistant' || o.type === 'user')) { entries.push(o); } } catch { /* partial first line */ } }
	const cur = entries.find(o => o.type === 'assistant' && Array.isArray(o.message && o.message.content) && o.message.content.some(c => c && c.type === 'tool_use' && c.id === toolUseId));
	const par = cur && entries.find(o => o.uuid === cur.parentUuid);
	if (!cur || !par || par.type !== 'assistant' || typeof cur.timestamp !== 'string' || typeof par.timestamp !== 'string') { return undefined; }
	const d = Date.parse(cur.timestamp) - Date.parse(par.timestamp);
	if (!(d >= 400)) { return undefined; }
	const cps = Math.round(chars * 1000 / d);
	return cps >= 30 && cps <= 3000 ? cps : undefined;
}

function append(dir, line, max) {
	fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
	const log = path.join(dir, 'events.jsonl');
	let size = 0;
	try { size = fs.statSync(log).size; } catch { /* new log */ }
	if (size > max) { try { fs.renameSync(log, path.join(dir, 'events.1.jsonl')); } catch { /* another session rotated it */ } }
	fs.appendFileSync(log, line + '\n', { mode: 0o600 });
}

function main() {
	try {
		const input = JSON.parse(fs.readFileSync(0, 'utf8'));
		const b = buildEvent(input, Date.now());
		if (!b) { return; }
		const cps = speedCps(str(input.transcript_path), str(input.tool_use_id), b.chars);
		if (cps !== undefined) { b.event.speed_cps = cps; }
		append(path.join(process.env.VSC_CLAUDE_DIR || path.join(os.homedir(), '.claude'), 'live'), JSON.stringify(b.event), Number(process.env.VSC_LIVE_MAX) || 2097152);
	} catch { /* a hook must never break Claude Code */ }
}

if (require.main === module) { main(); }
module.exports = { buildEvent, speedCps, append };
