'use strict';
// Data for the Sessions browser: a light index of every ~/.claude/projects/*/*.jsonl and the view-model built from it.
// Pure module (no vscode import). Read-only. Files are streamed line by line, never loaded whole; the index keeps
// only titles, times, counts, tool names and the user's own messages cut to 200 characters.
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { safeReaddir, tildify, truncate } = require('./util');
const { userText, decodeDirName } = require('./sessions');

const MAX_MESSAGES = 200;      // kept per session (the rest is only counted)
const MSG_CHARS = 200;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* ---------- secrets ---------- */

const MASK = '•••';
const TOKEN_PATTERNS = [
	/-----BEGIN[\s\S]*/g,                        // a key block: everything after it goes
	/\bsk-[A-Za-z0-9_-]{8,}/g,
	/\bgh[pousr]_[A-Za-z0-9_]{8,}/g,
	/\bAKIA[0-9A-Z]{8,}/g,
	/\bxox[abprs]-[A-Za-z0-9-]{8,}/g,
	/\bAIza[0-9A-Za-z_-]{20,}/g,
	/\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/g,
];
const ASSIGNED_RE = /\b(password|passwd|secret|token|api[_-]?key)(\s*[:=]\s*)(\S+)/gi;
const LONG_RE = /[A-Za-z0-9+/_=-]{32,}/g;

/** Replaces key-like tokens with "•••". Long base64-looking runs need upper case, lower case and digits (paths and ids stay). */
function maskSecrets(text) {
	let s = String(text || '');
	for (const re of TOKEN_PATTERNS) { s = s.replace(re, MASK); }
	s = s.replace(ASSIGNED_RE, (m, k, sep) => k + sep + MASK);
	s = s.replace(LONG_RE, run => (/[A-Z]/.test(run) && /[a-z]/.test(run) && /\d/.test(run) ? MASK : run));
	return s;
}

/** Text cut to n characters with secrets masked. Masks before cutting a wider slice so a token is never half shown. */
function safeText(text, n) {
	return truncate(maskSecrets(truncate(text, n * 2)), n);
}

/* ---------- resume ---------- */

function isSessionId(id) { return typeof id === 'string' && UUID_RE.test(id); }

function isDir(p) { try { return fs.statSync(p).isDirectory(); } catch { return false; } }

/**
 * What to do for "Resume in terminal". Refuses before anything is sent unless the id is a UUID and the project folder exists.
 * @returns {{ok:true, name:string, cwd:string, text:string} | {ok:false, message:string}}
 */
function planResume(s, exists = isDir) {
	if (!s || !isSessionId(s.id)) { return { ok: false, message: 'This session id does not look right, so nothing was sent.' }; }
	if (typeof s.cwd !== 'string' || !path.isAbsolute(s.cwd) || !exists(s.cwd)) {
		return { ok: false, message: `The project folder is gone: ${tildify(String(s.cwd || 'unknown'))}` };
	}
	const name = 'Claude: ' + truncate(String(s.title || 'session').replace(/[\u0000-\u001f\u007f]/g, ' '), 40);
	return { ok: true, name, cwd: s.cwd, text: `claude --resume ${s.id}` };
}

/* ---------- streaming index ---------- */

const TS_RE = /"timestamp":"([^"]+)"/;
const CWD_RE = /"cwd":"((?:[^"\\]|\\.)*)"/;
const MSGID_RE = /"id":"(msg_[^"]+)"/;
const TOOL_RE = /"type":"tool_use","id":"[^"]+","name":"([^"]+)"/g;

function parseOr(line) { try { return JSON.parse(line); } catch { return undefined; } }

/**
 * One streaming pass over one session file.
 * Only the raw line text is tested for the cheap facts (type, timestamp, tool names); a line is parsed as JSON only
 * when it is a title record or a user message. Tool results (the bulk of a file) are never parsed.
 */
async function indexFile(file, dirName) {
	const e = {
		file, id: path.basename(file, '.jsonl'), dirName, cwd: undefined, aiTitle: undefined, firstUser: undefined,
		firstTs: 0, lastTs: 0, users: 0, assistants: 0, messages: [], tools: {},
	};
	const seen = new Set();
	const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
	for await (const line of rl) {
		if (!line) { continue; }
		if (line.includes('"type":"ai-title"')) {
			const r = parseOr(line);
			if (r && r.type === 'ai-title' && r.aiTitle) { e.aiTitle = String(r.aiTitle); }
			continue;
		}
		const isAssistant = line.includes('"type":"assistant"');
		const isUser = !isAssistant && line.includes('"type":"user"');
		if (!isAssistant && !isUser) { continue; }
		if (line.includes('"isSidechain":true')) { continue; }
		const t = TS_RE.exec(line);
		const ms = t ? Date.parse(t[1]) : 0;
		if (ms) { if (!e.firstTs) { e.firstTs = ms; } e.lastTs = ms; }
		if (!e.cwd) {
			const c = CWD_RE.exec(line);
			if (c) { try { e.cwd = JSON.parse('"' + c[1] + '"'); } catch { /* skip */ } }
		}
		if (isAssistant) {
			const id = MSGID_RE.exec(line);
			if (id) { if (seen.has(id[1])) { continue; } seen.add(id[1]); }
			e.assistants++;
			TOOL_RE.lastIndex = 0;
			let m;
			while ((m = TOOL_RE.exec(line))) { e.tools[m[1]] = (e.tools[m[1]] || 0) + 1; }
		} else if (!line.includes('"type":"tool_result"')) {
			const r = parseOr(line);
			if (!r || r.type !== 'user') { continue; }
			const text = userText(r);
			if (!text) { continue; }
			e.users++;
			if (!e.firstUser) { e.firstUser = safeText(text, MSG_CHARS); }
			if (e.messages.length < MAX_MESSAGES) { e.messages.push({ ts: ms, text: safeText(text, MSG_CHARS) }); }
		}
	}
	return e;
}

/**
 * Index of all sessions. `cache` (a Map) keeps each file's entry until its mtime or size changes.
 * Never throws for one bad file. `onProgress(done, total, entriesSoFar)` is called after each file.
 */
async function indexAll(projectsDir, cache, onProgress) {
	const files = [];
	for (const d of safeReaddir(projectsDir)) {
		if (!d.isDirectory()) { continue; }
		const dir = path.join(projectsDir, d.name);
		for (const f of safeReaddir(dir)) {
			if (f.isFile() && f.name.endsWith('.jsonl')) { files.push({ file: path.join(dir, f.name), dirName: d.name }); }
		}
	}
	if (cache) { const live = new Set(files.map(f => f.file)); for (const k of [...cache.keys()]) { if (!live.has(k)) { cache.delete(k); } } }
	const out = [];
	let done = 0;
	for (const f of files) {
		try {
			const st = fs.statSync(f.file);
			const key = `${st.mtimeMs}:${st.size}`;
			const hit = cache && cache.get(f.file);
			let entry;
			if (hit && hit.key === key) { entry = hit.entry; }
			else {
				entry = await indexFile(f.file, f.dirName);
				if (!entry.lastTs) { entry.lastTs = entry.firstTs = st.mtimeMs; }
				if (cache) { cache.set(f.file, { key, entry }); }
			}
			out.push(entry);
		} catch { /* unreadable or vanished file: skip it */ }
		done++;
		if (onProgress) { onProgress(done, files.length, out); }
	}
	return out;
}

/* ---------- view-model ---------- */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = 86400000;
const p2 = n => String(n).padStart(2, '0');
const hhmm = ms => { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const md = ms => { const d = new Date(ms); return `${MONTHS[d.getMonth()]} ${d.getDate()}`; };
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

function startOfDay(ms) { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }

/** today, yesterday, week (2 to 6 days ago) or earlier. */
function dayGroup(ms, now) {
	const t = startOfDay(now);
	if (ms >= t) { return 'today'; }
	if (ms >= t - DAY) { return 'yesterday'; }
	if (ms >= t - 6 * DAY) { return 'week'; }
	return 'earlier';
}

function formatDuration(ms) {
	const min = Math.round(ms / 60000);
	if (min < 1) { return '< 1 min'; }
	if (min < 60) { return `${min} min`; }
	const h = Math.floor(min / 60), m = min % 60;
	if (h < 24) { return m ? `${h} h ${m} min` : `${h} h`; }
	const d = Math.floor(h / 24), hh = h % 24;
	return hh ? `${d} d ${hh} h` : `${d} d`;
}

/** "14:02 – 15:30"; older sessions get the date in front; a session over midnight shows both dates. */
function timeRange(start, end, group) {
	if (!sameDay(start, end)) { return `${md(start)} ${hhmm(start)} – ${md(end)} ${hhmm(end)}`; }
	const span = hhmm(start) === hhmm(end) ? hhmm(start) : `${hhmm(start)} – ${hhmm(end)}`;
	return group === 'today' || group === 'yesterday' ? span : `${md(start)}, ${span}`;
}

/** Short label for a project chip: ~ for home, long paths cut to the last two folders. */
function shortPath(p) {
	const t = tildify(p);
	if (t.length <= 30) { return t; }
	const parts = t.split(/[\\/]/).filter(Boolean);
	return '…/' + parts.slice(-2).join('/');
}

const longDay = ms => { const d = new Date(ms); return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${hhmm(ms)}`; };

/**
 * The model the page renders. `entries` come from indexAll. `progress` ({done,total}) is set while the scan still runs.
 * @returns {{ok:boolean, message?:string, loading:boolean, progress?:object, meta:object, projects:object[], sessions:object[]}}
 */
function buildSessionsModel(entries, { now = Date.now(), progress, exists } = {}) {
	void exists;
	const weekStart = startOfDay(now) - 6 * DAY;
	const projIds = new Map();    // path -> project
	const list = entries.slice().sort((a, b) => b.lastTs - a.lastTs);
	const sessions = [];
	for (const e of list) {
		const pPath = e.cwd || decodeDirName(e.dirName || '');
		let p = projIds.get(pPath);
		if (!p) { p = { id: 'p' + projIds.size, path: pPath, label: shortPath(pPath), full: tildify(pPath), count: 0, emptyCount: 0, lastTs: e.lastTs }; projIds.set(pPath, p); }
		const empty = e.users === 0;
		if (empty) { p.emptyCount++; } else { p.count++; }
		const group = dayGroup(e.lastTs, now);
		const title = truncate(e.aiTitle ? maskSecrets(e.aiTitle) : (e.firstUser || (empty ? '(no messages)' : '(untitled session)')), 80);
		let prevDay = '';
		const msgs = e.messages.map(m => {
			const day = md(m.ts);
			const t = (day !== prevDay ? day + ' ' : '') + hhmm(m.ts);
			prevDay = day;
			return { t, text: m.text };
		});
		sessions.push({
			id: e.id, file: e.file, cwd: pPath, title, projectId: p.id, project: p.label, group, ts: e.lastTs, empty,
			time: timeRange(e.firstTs || e.lastTs, e.lastTs, group), duration: formatDuration(Math.max(0, e.lastTs - (e.firstTs || e.lastTs))),
			start: longDay(e.firstTs || e.lastTs), end: longDay(e.lastTs),
			users: e.users, assistants: e.assistants, messages: e.users + e.assistants,
			preview: e.firstUser || '', msgs, more: Math.max(0, e.users - msgs.length),
			tools: Object.entries(e.tools).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([name, count]) => ({ name, count })),
		});
	}
	const projects = [...projIds.values()].sort((a, b) => b.lastTs - a.lastTs);
	const real = sessions.filter(s => !s.empty);
	const meta = {
		sessions: real.length,
		projects: projects.filter(p => p.count > 0).length,
		thisWeek: real.filter(s => s.ts >= weekStart).length,
		empty: sessions.length - real.length,
	};
	return { ok: true, loading: !!progress, progress, meta, projects, sessions };
}

module.exports = { indexAll, indexFile, buildSessionsModel, maskSecrets, safeText, planResume, isSessionId, formatDuration, timeRange, shortPath, dayGroup, MASK };
