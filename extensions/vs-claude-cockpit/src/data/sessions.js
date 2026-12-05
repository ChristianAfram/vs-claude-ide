'use strict';
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { safeReaddir, tildify, truncate, neutralizeMarkdown } = require('./util');

const HEAD_BYTES = 128 * 1024;
const TAIL_BYTES = 512 * 1024;

function readRange(file, start, length) {
	const fd = fs.openSync(file, 'r');
	try {
		const buf = Buffer.alloc(length);
		const n = fs.readSync(fd, buf, 0, length, start);
		return buf.toString('utf8', 0, n);
	} finally { fs.closeSync(fd); }
}

/** Plain text of a user record, or '' for tool results, meta and injected system text. */
function userText(rec) {
	if (rec.isSidechain || rec.isMeta) { return ''; }
	const c = rec.message && rec.message.content;
	let t = '';
	if (typeof c === 'string') { t = c; }
	else if (Array.isArray(c)) { t = c.filter(b => b && b.type === 'text' && typeof b.text === 'string').map(b => b.text).join('\n'); }
	t = t.trim();
	if (!t || t.startsWith('<') || t.startsWith('Caveat:') || t.startsWith('[Request interrupted')) { return ''; }
	return t;
}

function tryParse(line) {
	try { return JSON.parse(line); } catch { return undefined; }
}

/**
 * Cheap summary for the tree: reads the head (cwd, first user text) and the tail (last ai-title, last timestamp).
 * Never reads a whole file.
 */
function scanSession(file, cache) {
	const st = fs.statSync(file);
	const key = `${st.mtimeMs}:${st.size}`;
	const hit = cache && cache.get(file);
	if (hit && hit.key === key) { return hit.res; }
	const res = { file, id: path.basename(file, '.jsonl'), mtime: st.mtimeMs, cwd: undefined, aiTitle: undefined, firstUser: undefined, lastTs: st.mtimeMs };
	const head = readRange(file, 0, Math.min(st.size, HEAD_BYTES)).split('\n');
	if (st.size > HEAD_BYTES) { head.pop(); }
	for (const line of head) {
		if (!line) { continue; }
		const r = tryParse(line);
		if (!r) { continue; }
		if (!res.cwd && typeof r.cwd === 'string') { res.cwd = r.cwd; }
		if (r.type === 'ai-title' && r.aiTitle) { res.aiTitle = r.aiTitle; }
		if (!res.firstUser && r.type === 'user') { const t = userText(r); if (t) { res.firstUser = t; } }
	}
	if (st.size > HEAD_BYTES) {
		const start = Math.max(0, st.size - TAIL_BYTES);
		const tail = readRange(file, start, st.size - start).split('\n');
		tail.shift(); // first line may be cut
		for (const line of tail) {
			if (!line) { continue; }
			const r = tryParse(line);
			if (!r) { continue; }
			if (r.type === 'ai-title' && r.aiTitle) { res.aiTitle = r.aiTitle; }
			if (r.timestamp) { const ms = Date.parse(r.timestamp); if (ms) { res.lastTs = ms; } }
		}
	} else {
		for (const line of head) {
			const r = line && tryParse(line);
			if (r && r.timestamp) { const ms = Date.parse(r.timestamp); if (ms) { res.lastTs = ms; } }
		}
	}
	res.title = truncate(res.aiTitle || res.firstUser || '(untitled session)', 60);
	if (cache) { cache.set(file, { key, res }); }
	return res;
}

/** Fallback when a project's sessions carry no cwd: dashes become slashes (lossy, best effort). */
function decodeDirName(name) {
	return name.replace(/^-/, '/').replace(/-/g, '/');
}

/** [{ dir, name, path, label, lastTs, sessions:[...] }] newest project first. Missing folder gives []. */
function loadProjects(projectsDir, cache) {
	const out = [];
	for (const e of safeReaddir(projectsDir)) {
		if (!e.isDirectory()) { continue; }
		const dir = path.join(projectsDir, e.name);
		const sessions = [];
		for (const f of safeReaddir(dir)) {
			if (!f.isFile() || !f.name.endsWith('.jsonl')) { continue; }
			try { sessions.push(scanSession(path.join(dir, f.name), cache)); } catch { /* unreadable file: skip */ }
		}
		if (!sessions.length) { continue; }
		sessions.sort((a, b) => b.lastTs - a.lastTs);
		const projPath = (sessions.find(s => s.cwd) || {}).cwd || decodeDirName(e.name);
		out.push({ dir, name: e.name, path: projPath, label: tildify(projPath), lastTs: sessions[0].lastTs, sessions });
	}
	return out.sort((a, b) => b.lastTs - a.lastTs);
}

/** Full streaming pass for the Markdown summary. Memory stays bounded: only user texts are kept (cut to 200 chars). */
async function summarizeSession(file) {
	const sum = { id: path.basename(file, '.jsonl'), title: undefined, firstUser: undefined, cwd: undefined, start: undefined, end: undefined, users: 0, assistants: 0, userMessages: [] };
	const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
	for await (const line of rl) {
		if (!line) { continue; }
		const r = tryParse(line);
		if (!r) { continue; }
		if (r.type === 'ai-title' && r.aiTitle) { sum.title = r.aiTitle; }
		if (!sum.cwd && typeof r.cwd === 'string') { sum.cwd = r.cwd; }
		if (r.timestamp && (r.type === 'user' || r.type === 'assistant')) {
			if (!sum.start) { sum.start = r.timestamp; }
			sum.end = r.timestamp;
		}
		if (r.type === 'assistant' && !r.isSidechain) { sum.assistants++; }
		if (r.type === 'user') {
			const t = userText(r);
			if (t) { sum.users++; sum.userMessages.push(truncate(t, 200)); if (!sum.firstUser) { sum.firstUser = t; } }
		}
	}
	return sum;
}

const fmt = iso => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'unknown');

function renderSummary(sum) {
	const title = sum.title || truncate(sum.firstUser || '(untitled session)', 60);
	const lines = [
		`# ${title}`, '',
		`- **Project:** ${tildify(sum.cwd || '(unknown)')}`,
		`- **Started:** ${fmt(sum.start)}`,
		`- **Last message:** ${fmt(sum.end)}`,
		`- **You wrote:** ${sum.users} messages`,
		`- **Claude wrote:** ${sum.assistants} messages`,
		`- **Resume:** \`${resumeCommand(sum.cwd || '.', sum.id)}\``,
		'', '## Your messages', '',
	];
	if (!sum.userMessages.length) { lines.push('_No messages._'); }
	sum.userMessages.forEach(m => lines.push(`- ${m.replace(/\n/g, ' ')}`));
	// the session's own text (title, messages, folder) may hold images or HTML: neutralised, so the Markdown preview loads nothing from the web
	return neutralizeMarkdown(lines.join('\n')) + '\n';
}

/** The line to paste into a terminal: a POSIX shell line, or on Windows a PowerShell line (single quotes with '' inside, ";" between the commands). */
function resumeCommand(projectPath, sessionId, platform = process.platform) {
	if (platform === 'win32') { return `Set-Location -LiteralPath '${String(projectPath).replace(/'/g, "''")}'; claude --resume ${sessionId}`; }
	const q = /^[\w@%+=:,./~-]+$/.test(projectPath) ? projectPath : `'${projectPath.replace(/'/g, `'\\''`)}'`;
	return `cd ${q} && claude --resume ${sessionId}`;
}

module.exports = { loadProjects, scanSession, summarizeSession, renderSummary, resumeCommand, decodeDirName, userText };
