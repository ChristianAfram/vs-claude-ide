'use strict';
// Claude live: reads the hook's event log (~/.claude/live/events.jsonl). Pure Node, no vscode import.
const fs = require('fs');

const TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const MAX_EDITS = 64;
const MAX_STR = 65536;

/** One log line -> a clean event, or null when it is not a usable event. Never throws. */
function parseEventLine(line) {
	let o;
	try { o = JSON.parse(line); } catch { return null; }
	if (!o || typeof o !== 'object' || Array.isArray(o)) { return null; }
	if (!TOOLS.has(o.tool)) { return null; }
	const fp = o.file_path;
	if (typeof fp !== 'string' || !require('path').isAbsolute(fp) || fp.includes('\0') || fp.length > 4096) { return null; }
	const ev = {
		ts: Number.isFinite(o.ts) ? o.ts : 0,
		sessionId: typeof o.session_id === 'string' ? o.session_id : '',
		tool: o.tool,
		filePath: fp,
		edits: [],
		full: o.full === true || o.tool === 'Write' || o.tool === 'NotebookEdit',
		replaceAll: o.replace_all === true,
		speedCps: Number.isFinite(o.speed_cps) && o.speed_cps > 0 ? o.speed_cps : undefined,
	};
	if (o.tool === 'Edit' || o.tool === 'MultiEdit') {
		if (!Array.isArray(o.edits)) { return null; }
		for (const e of o.edits.slice(0, MAX_EDITS)) {
			if (!e || typeof e.new !== 'string') { continue; }
			ev.edits.push({ old: typeof e.old === 'string' ? e.old.slice(0, MAX_STR) : '', new: e.new.slice(0, MAX_STR) });
		}
		if (!ev.edits.length) { return null; }
	}
	return ev;
}

/**
 * Follows a growing log file. Starts at the END (never replays history). Survives rotation
 * (moved to <name>.1.jsonl): the unread rest of the old file is read first, then the new file from 0.
 */
class Tailer {
	constructor(file, onEvent, rotated) {
		this.file = file;
		this.rotated = rotated || file.replace(/\.jsonl$/, '.1.jsonl');
		this.onEvent = onEvent;
		this.pos = 0;
		this.ino = undefined;
		this.buf = '';
		const st = this._stat();
		if (st) { this.pos = st.size; this.ino = st.ino; }
	}
	_stat() { try { return fs.statSync(this.file); } catch { return undefined; } }
	_read(file, from, to) {
		const len = to - from;
		if (len <= 0) { return ''; }
		const take = Math.min(len, 4 * 1024 * 1024); // a huge gap is skipped to its last 4 MB
		let fd;
		try {
			fd = fs.openSync(file, 'r');
			const b = Buffer.alloc(take);
			const n = fs.readSync(fd, b, 0, take, to - take);
			return b.toString('utf8', 0, n);
		} catch { return ''; } finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* ignore */ } } }
	}
	_emit(text) {
		this.buf += text;
		let i;
		while ((i = this.buf.indexOf('\n')) >= 0) {
			const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1);
			if (!line) { continue; }
			const ev = parseEventLine(line);
			if (ev) { try { this.onEvent(ev); } catch { /* a bad handler must not stop the tail */ } }
		}
		if (this.buf.length > 4 * MAX_STR * MAX_EDITS) { this.buf = ''; }
	}
	/** Call often (cheap: one stat). */
	poll() {
		const st = this._stat();
		if (!st) { return; }
		if (this.ino !== undefined && st.ino !== this.ino) {
			// rotated: finish the old file (now the .1 file) if it is the one we were reading
			try {
				const old = fs.statSync(this.rotated);
				if (old.ino === this.ino) { this._emit(this._read(this.rotated, this.pos, old.size)); }
			} catch { /* gone */ }
			this.buf = ''; this.pos = 0; this.ino = st.ino;
		} else if (this.ino === undefined) { this.ino = st.ino; }
		if (st.size < this.pos) { this.pos = 0; this.buf = ''; }
		if (st.size > this.pos) { const text = this._read(this.file, this.pos, st.size); this.pos = st.size; this._emit(text); }
	}
}

module.exports = { parseEventLine, Tailer, TOOLS };
