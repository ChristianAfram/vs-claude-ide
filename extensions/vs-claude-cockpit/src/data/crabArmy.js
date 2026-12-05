'use strict';
// Crab army data: turns transcript tails into one crab per running Claude Code session and subagent.
// PURE and READ ONLY: reads ~/.claude/projects/<project>/<session>.jsonl and <session>/subagents/agent-*.jsonl (last TAIL_BYTES and first HEAD_BYTES only),
// plus the small agent-*.meta.json. Writes nothing. Design: docs/crab-army.md.
// armyFromHome({ home, now }) -> { at, formations: [{ id, projectDir, project, main, subs }], summary }.
const fs = require('fs');
const path = require('path');
const { safeReaddir, truncate, tildify } = require('./util');

const TAIL_BYTES = 48 * 1024;      // enough for the last few turns; a tool_result can be large, so lines that start before the window are dropped
const HEAD_BYTES = 4 * 1024;       // the first record carries the start time and cwd
const WORKING_MS = 90 * 1000;      // a file touched this recently with an open turn is working
const WAITING_MS = 8 * 1000;       // a tool_use with no result for this long: probably waiting for permission
const STALLED_MS = 5 * 60 * 1000;  // an open turn silent for this long was interrupted
const VISIBLE_MS = 30 * 60 * 1000; // sessions untouched for longer are not shown
const MAX_CRABS = 60;
const NO_WAIT_TOOLS = new Set(['Task', 'Agent', 'Bash', 'BashOutput', 'Monitor', 'Workflow', 'WebFetch', 'WebSearch']); // these legitimately run for a long time
const CONTEXT_STANDARD = 200000, CONTEXT_LARGE = 1000000;

function readTailLines(file, maxBytes = TAIL_BYTES) {
	const fd = fs.openSync(file, 'r');
	try {
		const size = fs.fstatSync(fd).size;
		const start = Math.max(0, size - maxBytes), len = size - start;
		const buf = Buffer.alloc(len);
		const n = fs.readSync(fd, buf, 0, len, start);
		const lines = buf.toString('utf8', 0, n).split('\n');
		if (start > 0) { lines.shift(); }
		return { lines, size };
	} finally { fs.closeSync(fd); }
}

function readHeadRecord(file) {
	const fd = fs.openSync(file, 'r');
	try {
		const buf = Buffer.alloc(HEAD_BYTES);
		const n = fs.readSync(fd, buf, 0, HEAD_BYTES, 0);
		for (const line of buf.toString('utf8', 0, n).split('\n')) {
			if (!line) { continue; }
			try { const r = JSON.parse(line); if (r && typeof r === 'object') { return r; } } catch { /* partial last line */ }
		}
		return null;
	} finally { fs.closeSync(fd); }
}

function target(name, input) {
	input = input || {};
	const file = input.file_path || input.notebook_path || (typeof input.path === 'string' ? input.path : '');
	if (file) { return String(file).split(/[\\/]/).slice(-2).join('/'); }
	const t = input.command || input.pattern || input.description || input.url || input.query || input.skill || '';
	return truncate(String(t).replace(/\s+/g, ' '), 60);
}

/**
 * Reads the lines of a transcript tail into a plain summary: the last tool call, whether it has a result, usage, last timestamp, end of turn.
 * @param {string[]} lines JSONL lines (unparsable lines are skipped)
 */
function summarizeTail(lines) {
	const s = { lastTs: 0, firstTs: 0, tool: null, pending: false, lastResultError: false, endTurn: false, interrupted: false, apiError: false, usage: null, model: '', cwd: '', sessionId: '', gitBranch: '', toolCalls: 0, spawned: 0 };
	const open = new Map(); // tool_use id -> true until a tool_result for it appears
	for (const line of lines) {
		if (!line || line.charCodeAt(0) !== 123) { continue; }
		let r; try { r = JSON.parse(line); } catch { continue; }
		if (!r || typeof r !== 'object') { continue; }
		const ts = Date.parse(r.timestamp || '');
		if (ts) { s.lastTs = Math.max(s.lastTs, ts); if (!s.firstTs) { s.firstTs = ts; } }
		if (r.cwd) { s.cwd = r.cwd; }
		if (r.sessionId) { s.sessionId = r.sessionId; }
		if (r.gitBranch) { s.gitBranch = r.gitBranch; }
		const content = r.message && r.message.content;
		if (r.type === 'assistant' && r.message) {
			if (r.message.model && r.message.model !== '<synthetic>') { s.model = r.message.model; }
			if (r.isApiErrorMessage) { s.apiError = true; }
			else { s.apiError = false; }
			const u = r.message.usage;
			if (u && typeof u === 'object') { s.usage = { input: u.input_tokens || 0, cacheRead: u.cache_read_input_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0, output: u.output_tokens || 0 }; }
			s.endTurn = r.message.stop_reason === 'end_turn';
			s.interrupted = false;
			if (Array.isArray(content)) {
				for (const b of content) {
					if (b && b.type === 'tool_use' && b.name) {
						s.tool = { name: String(b.name), target: target(b.name, b.input) };
						s.toolCalls++;
						if (b.name === 'Task' || b.name === 'Agent') { s.spawned++; }
						if (b.id) { open.set(b.id, true); }
						s.endTurn = false;
						s.lastResultError = false;
					}
				}
			}
		} else if (r.type === 'user' && r.message) {
			if (Array.isArray(content)) {
				for (const b of content) {
					if (b && b.type === 'tool_result') {
						open.delete(b.tool_use_id);
						s.lastResultError = b.is_error === true;
					} else if (b && b.type === 'text' && /^\[Request interrupted/.test(String(b.text || ''))) { s.interrupted = true; }
				}
			}
			if (typeof content === 'string' && !r.isMeta) { s.endTurn = false; s.interrupted = /^\[Request interrupted/.test(content); }
		} else if (r.type === 'system' && /error/i.test(String(r.subtype || '')) && r.level === 'error') { s.apiError = true; }
	}
	s.pending = open.size > 0;
	return s;
}

/** Context in use (tokens) from the last usage record, and the assumed window. The window is a guess: 200k, or 1M once usage passes 200k. */
function contextOf(usage) {
	if (!usage) { return null; }
	const used = usage.input + usage.cacheRead + usage.cacheWrite;
	const window = used > CONTEXT_STANDARD ? CONTEXT_LARGE : CONTEXT_STANDARD;
	return { used, window, pct: Math.min(100, Math.round(100 * used / window)) };
}

/**
 * Status of one crab. idleMs = now - file mtime. subsLive = live subagents of this session.
 * working | waiting | done | failed. `reason` is a short human line.
 */
function statusOf(s, idleMs, subsLive) {
	subsLive = subsLive || 0;
	if (s.apiError) { return { status: 'failed', reason: 'API error' }; }
	if (s.interrupted) { return { status: 'done', reason: 'Stopped by you' }; }
	if (s.pending) {
		const waitsOnSubs = s.tool && (s.tool.name === 'Task' || s.tool.name === 'Agent') && subsLive > 0;
		if (waitsOnSubs && idleMs < STALLED_MS) { return { status: 'working', reason: 'Waiting for its subagents' }; }
		if (idleMs >= STALLED_MS) { return { status: 'failed', reason: 'Went silent mid-call' }; }
		if (s.tool && !NO_WAIT_TOOLS.has(s.tool.name) && idleMs >= WAITING_MS) { return { status: 'waiting', reason: 'Waiting for permission' }; }
		return { status: 'working', reason: '' };
	}
	if (s.endTurn) { return { status: 'done', reason: 'Turn finished' }; }
	if (s.lastResultError && idleMs >= WORKING_MS) { return { status: 'failed', reason: 'Last call failed' }; }
	if (idleMs < WORKING_MS) { return { status: 'working', reason: '' }; }
	if (idleMs < STALLED_MS) { return { status: 'working', reason: 'Thinking' }; }
	return { status: 'done', reason: 'Quiet' };
}

function readMeta(file) {
	try { return JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, '.meta.json'), 'utf8')) || {}; } catch { return {}; }
}

/** One crab from a transcript file. kind: 'main' | 'sub'. Returns null when unreadable or too old. */
function crabFromFile(file, kind, now, extra) {
	let st; try { st = fs.statSync(file); } catch { return null; }
	const idleMs = Math.max(0, now - st.mtimeMs);
	if (idleMs > VISIBLE_MS) { return null; }
	let tail, head;
	try { tail = readTailLines(file); head = readHeadRecord(file); } catch { return null; }
	const s = summarizeTail(tail.lines);
	const startTs = Date.parse(head && head.timestamp || '') || s.firstTs || st.mtimeMs;
	const meta = kind === 'sub' ? readMeta(file) : {};
	const subsLive = extra && extra.subsLive || 0;
	let state = statusOf(s, idleMs, subsLive);
	if (kind === 'sub' && meta.finished === true && state.status !== 'failed') { state = { status: 'done', reason: 'Finished' }; }
	const ctx = contextOf(s.usage);
	const endTs = state.status === 'done' || state.status === 'failed' ? (s.lastTs || st.mtimeMs) : now;
	return {
		id: kind === 'sub' ? path.basename(file, '.jsonl') : path.basename(file, '.jsonl'),
		kind, status: state.status, reason: state.reason,
		name: kind === 'sub' ? truncate(meta.description || meta.agentType || 'Subagent', 48) : '',
		role: kind === 'sub' ? String(meta.agentType || '') : '',
		tool: s.tool, cwd: (head && head.cwd) || s.cwd, model: s.model, gitBranch: s.gitBranch,
		startedAt: startTs, runMs: Math.max(0, endTs - startTs), idleMs,
		tokens: s.usage ? s.usage.input + s.usage.cacheRead + s.usage.cacheWrite + s.usage.output : null,
		context: ctx, toolCalls: s.toolCalls, spawned: s.spawned,
		file,
	};
}

/**
 * Walks <home>/.claude/projects and returns crabs grouped by parent session. Only files touched within VISIBLE_MS are opened.
 * A subagent whose parent transcript is old still shows, inside a formation whose main crab is the (done) parent.
 */
function armyFromHome({ home, now }) {
	now = now || Date.now();
	const root = path.join(home, '.claude', 'projects');
	const formations = [];
	for (const pd of safeReaddir(root)) {
		if (!pd.isDirectory()) { continue; }
		const dir = path.join(root, pd.name);
		for (const e of safeReaddir(dir)) {
			if (!e.isFile() || !e.name.endsWith('.jsonl')) { continue; }
			const sessionId = e.name.slice(0, -6);
			const file = path.join(dir, e.name);
			const subs = [];
			for (const se of safeReaddir(path.join(dir, sessionId, 'subagents'))) {
				if (se.isFile() && /^agent-.+\.jsonl$/.test(se.name)) {
					const c = crabFromFile(path.join(dir, sessionId, 'subagents', se.name), 'sub', now);
					if (c) { subs.push(c); }
				}
			}
			const live = subs.filter(c => c.status === 'working' || c.status === 'waiting').length;
			const main = crabFromFile(file, 'main', now, { subsLive: live });
			if (!main && !subs.length) { continue; }
			subs.sort((a, b) => a.startedAt - b.startedAt);
			formations.push({ id: sessionId, projectDir: pd.name, project: main ? tildify(main.cwd) : '', main, subs });
		}
	}
	const rank = f => { const all = [f.main].concat(f.subs).filter(Boolean); return all.some(c => c.status === 'waiting') ? 0 : all.some(c => c.status === 'working') ? 1 : all.some(c => c.status === 'failed') ? 2 : 3; };
	formations.sort((a, b) => rank(a) - rank(b) || (a.main ? a.main.idleMs : 1e12) - (b.main ? b.main.idleMs : 1e12));
	let budget = MAX_CRABS;
	const shown = [];
	for (const f of formations) { if (budget <= 0) { break; } const n = (f.main ? 1 : 0) + f.subs.length; budget -= n; shown.push(f); }
	const all = shown.flatMap(f => [f.main].concat(f.subs)).filter(Boolean);
	const count = st => all.filter(c => c.status === st).length;
	return { at: now, formations: shown, summary: { crabs: all.length, sessions: shown.length, working: count('working'), waiting: count('waiting'), done: count('done'), failed: count('failed') } };
}

module.exports = { armyFromHome, summarizeTail, statusOf, contextOf, crabFromFile, readTailLines, TAIL_BYTES, WORKING_MS, WAITING_MS, STALLED_MS, VISIBLE_MS };
