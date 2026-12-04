'use strict';
// "Ask my brain": one search over everything Claude knows. Pure module (no vscode import). Read-only.
// Sources: Memory & Soul, Knowledge, Skills, Agents, the vault, and the session transcripts.
// Rules this file keeps (each has a test):
//  - words are ANDed and case-insensitive, a "quoted phrase" is one exact term; a hit is one line (or one message);
//  - secret-named files are never read, and secret-looking text is masked BEFORE matching, so it is never shown or found;
//  - the host never sends HTML: a snippet is a list of { t: text, m: highlighted } parts, the page sets them as text nodes;
//  - transcripts (tens of MB) are streamed in 1 MB chunks, newest first, never loaded whole; a chunk without the rarest
//    word is skipped without splitting it into lines;
//  - a time budget (default 1.5 s) ends the search with partial = { done, total } instead of waiting.
const fs = require('fs');
const path = require('path');
const { safeReaddir, tildify, truncate, stripMarkdown, isSecretName, formatWhen } = require('./util');
const { walkMarkdown } = require('./vault');
const { maskSecrets } = require('./sessionIndex');
const { scanSession, userText, decodeDirName } = require('./sessions');

const GROUPS = [
	{ id: 'memory', label: 'Memory & Soul' },
	{ id: 'knowledge', label: 'Knowledge' },
	{ id: 'skills', label: 'Skills' },
	{ id: 'agents', label: 'Agents' },
	{ id: 'vault', label: 'Vault' },
	{ id: 'sessions', label: 'Sessions' },
];
const MAX_HITS_PER_GROUP = 30;
const MAX_HITS_PER_FILE = 3;
const MAX_HITS_PER_SESSION = 2;
const MAX_TERMS = 6;
const MAX_QUERY = 200;
const MAX_MD_BYTES = 2 * 1024 * 1024;
const CACHE_BYTES = 6 * 1024 * 1024;     // content cache for the small Markdown files
const LIST_TTL_MS = 3000;                // file lists are re-read at most this often
const CHUNK = 1024 * 1024;
const MAX_LINE = 4 * 1024 * 1024;        // a transcript line longer than this is skipped (tool output, images)
const SNIPPET_CHARS = 180;

const now = () => Number(process.hrtime.bigint() / 1000n) / 1000; // ms, monotonic

/* ---------- query ---------- */

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/**
 * A case-insensitive regex that matches the term inside RAW transcript bytes read as latin1 (one char per byte, no decoding).
 * The term is JSON-escaped first (a quote or backslash is escaped in a .jsonl line) and every letter is matched in both cases,
 * with non-ASCII letters as their UTF-8 byte sequences. Reading latin1 is 3x faster than decoding UTF-8 and lower-casing.
 */
function rawRegex(text) {
	let out = '';
	for (const ch of JSON.stringify(text).slice(1, -1)) {
		const vs = [...new Set([ch, ch.toLowerCase(), ch.toUpperCase()])];
		if (vs.every(v => v.length === 1 && v.charCodeAt(0) < 128)) { out += vs.length === 1 ? escapeRe(vs[0]) : '[' + vs.map(escapeRe).join('') + ']'; }
		else { out += '(?:' + vs.map(v => escapeRe(Buffer.from(v, 'utf8').toString('latin1'))).join('|') + ')'; }
	}
	return new RegExp(out);
}

/** "a b" c  ->  terms [{ text:'a b', lower:'a b', re }, ...]. One-letter words are dropped; at most 6 terms. */
function parseQuery(q) {
	const raw = String(q || '').slice(0, MAX_QUERY);
	const terms = [];
	const seen = new Set();
	const re = /"([^"]+)"|(\S+)/g;
	let m;
	while ((m = re.exec(raw)) && terms.length < MAX_TERMS) {
		const text = (m[1] !== undefined ? m[1] : m[2]).replace(/^"+|"+$/g, '').trim().replace(/\s+/g, ' ');
		if (text.length < 2) { continue; }
		const lower = text.toLowerCase();
		if (seen.has(lower)) { continue; }
		seen.add(lower);
		// transcripts are JSON: the raw line holds the escaped form of a quote, a backslash or a control character
		terms.push({ text, lower, re: rawRegex(text) });
	}
	return { raw: raw.trim(), terms };
}

/* ---------- snippets ---------- */

/** Matches every term, longest first so a phrase wins over its own word. */
function highlightRe(terms) {
	return new RegExp(terms.map(t => escapeRe(t.text)).sort((a, b) => b.length - a.length).join('|'), 'gi');
}

function clean(s) { return String(s).replace(/\s+/g, ' ').trim(); }

/** One line of text cut around the first hit: [{ t, m }]. The parts joined are exactly the text shown. */
function makeSnippet(text, terms, { markdown = false } = {}) {
	let s = clean(text);
	if (markdown) {
		const stripped = clean(stripMarkdown(s.replace(/^#+\s+/, '').replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '')));
		const lo = stripped.toLowerCase();
		if (stripped && terms.some(t => lo.includes(t.lower))) { s = stripped; }
	}
	const re = highlightRe(terms);
	const first = new RegExp(re.source, 'i').exec(s);
	let start = first ? Math.max(0, first.index - 50) : 0;
	let end = Math.min(s.length, start + SNIPPET_CHARS);
	if (start > 0) {
		const sp = s.indexOf(' ', start);
		if (sp > -1 && sp < (first ? first.index : end)) { start = sp + 1; }
	}
	end = Math.min(s.length, start + SNIPPET_CHARS);
	const win = s.slice(start, end);
	const parts = [];
	if (start > 0) { parts.push({ t: '…', m: false }); }
	let last = 0, m;
	re.lastIndex = 0;
	while ((m = re.exec(win))) {
		if (m[0].length === 0) { re.lastIndex++; continue; }
		if (m.index > last) { parts.push({ t: win.slice(last, m.index), m: false }); }
		parts.push({ t: m[0], m: true });
		last = m.index + m[0].length;
	}
	if (last < win.length) { parts.push({ t: win.slice(last), m: false }); }
	if (end < s.length) { parts.push({ t: '…', m: false }); }
	return parts;
}

/* ---------- Markdown files ---------- */

function isInside(root, p) {
	const r = path.relative(root, p);
	return !!r && !r.startsWith('..') && !path.isAbsolute(r);
}

function secretPath(rel) {
	return rel.split(path.sep).some(seg => isSecretName(seg));
}

function walkMd(dir, out = [], depth = 0) {
	if (depth > 6) { return out; }
	for (const e of safeReaddir(dir)) {
		if (e.name.startsWith('.')) { continue; }
		if (e.isDirectory()) { walkMd(path.join(dir, e.name), out, depth + 1); }
		else if (e.isFile() && e.name.endsWith('.md')) { out.push(path.join(dir, e.name)); }
	}
	return out;
}

/** Every searchable Markdown file: [{ group, abs, rel, root, mtime, size }]. Secret-named paths never get in. */
function listMarkdown(claudeDir, vaultPath) {
	const found = [];
	const add = (group, root, abs) => {
		const rel = path.relative(root, abs);
		if (!rel || secretPath(rel)) { return; }
		let st; try { st = fs.statSync(abs); } catch { return; }
		if (!st.isFile() || st.size > MAX_MD_BYTES || st.size === 0) { return; }
		found.push({ group, abs, rel, root, mtime: st.mtimeMs, size: st.size });
	};
	add('memory', claudeDir, path.join(claudeDir, 'MEMORY.md'));
	add('memory', claudeDir, path.join(claudeDir, 'SOUL.md'));
	const proj = path.join(claudeDir, 'projects');
	for (const e of safeReaddir(proj)) {
		if (!e.isDirectory()) { continue; }
		for (const f of safeReaddir(path.join(proj, e.name, 'memory'))) {
			if (f.isFile() && f.name.endsWith('.md')) { add('memory', claudeDir, path.join(proj, e.name, 'memory', f.name)); }
		}
	}
	for (const f of walkMd(path.join(claudeDir, 'knowledge'))) { add('knowledge', claudeDir, f); }
	const skills = path.join(claudeDir, 'skills');
	for (const e of safeReaddir(skills)) {
		if (e.isDirectory() && e.name !== 'synced') { add('skills', claudeDir, path.join(skills, e.name, 'SKILL.md')); }
	}
	const agents = path.join(claudeDir, 'agents');
	for (const f of safeReaddir(agents)) { if (f.isFile() && f.name.endsWith('.md')) { add('agents', claudeDir, path.join(agents, f.name)); } }
	if (vaultPath) { for (const f of walkMarkdown(vaultPath)) { add('vault', vaultPath, f); } }
	return found;
}

function titleOf(file, text) {
	const head = text.slice(0, 4000).split('\n').slice(0, 40);
	let name = '';
	if (head[0] && head[0].trim() === '---') {
		for (let i = 1; i < head.length && head[i].trim() !== '---'; i++) {
			const m = /^name:\s*(.+)$/.exec(head[i]);
			if (m) { name = m[1].trim().replace(/^["']|["']$/g, ''); }
		}
	}
	if (!name) { const h = head.find(l => /^#\s+\S/.test(l)); if (h) { name = stripMarkdown(h.replace(/^#\s+/, '')); } }
	const base = path.basename(file.abs, '.md');
	if (!name) { name = base === 'SKILL' ? path.basename(path.dirname(file.abs)) : base; }
	if (file.group === 'memory' && base === 'MEMORY' && file.rel.startsWith('projects')) {
		name = 'Project memory · ' + tildify(decodeDirName(file.rel.split(path.sep)[1])).replace(/^~\//, '');
	}
	return truncate(maskSecrets(name), 90);
}

/** Where a file lives, short: the vault path, "project memory · <project>", or the path below ~/.claude. */
function whereOf(f) {
	if (f.group === 'vault') { return f.rel; }
	const seg = f.rel.split(path.sep);
	if (f.group === 'memory' && seg[0] === 'projects' && seg.length >= 4) { return `project memory · ${seg[1].replace(/^-home-[^-]+-?/, '') || '~'} · ${seg[seg.length - 1]}`; }
	return f.rel;
}

/** Lines of `text` that hold every term (after masking). Falls back to one "loose" line when the terms sit on different lines. */
function matchLines(text, terms) {
	const lower = text.toLowerCase();
	if (!terms.every(t => lower.includes(t.lower))) { return null; }
	const lines = text.split('\n');
	let lowerLines = lower.split('\n');
	if (lowerLines.length !== lines.length) { lowerLines = lines.map(l => l.toLowerCase()); }
	const hits = [];
	for (let i = 0; i < lines.length; i++) {
		if (!terms.every(t => lowerLines[i].includes(t.lower))) { continue; }
		let line = lines[i].length > 2000 ? lines[i].slice(0, 2000) : lines[i];
		const masked = maskSecrets(line);
		if (masked !== line) {
			const ml = masked.toLowerCase();
			if (!terms.every(t => ml.includes(t.lower))) { continue; }
			line = masked;
		}
		hits.push({ line: i + 1, text: line });
	}
	if (!hits.length && terms.length > 1) {
		const t = terms.slice().sort((a, b) => b.lower.length - a.lower.length)[0];
		const i = lowerLines.findIndex(l => l.includes(t.lower));
		if (i >= 0) {
			const line = maskSecrets(lines[i].slice(0, 2000));
			if (line.toLowerCase().includes(t.lower)) { return { hits: [{ line: i + 1, text: line, loose: true }], loose: true }; }
		}
		return null;
	}
	return hits.length ? { hits, loose: false } : null;
}

/* ---------- transcripts ---------- */

/** [{ file, dir, id, mtime, size }] newest first, from ~/.claude/projects/<dir>/<uuid>.jsonl. */
function listSessions(claudeDir) {
	const out = [];
	const proj = path.join(claudeDir, 'projects');
	for (const e of safeReaddir(proj)) {
		if (!e.isDirectory()) { continue; }
		const dir = path.join(proj, e.name);
		for (const f of safeReaddir(dir)) {
			if (!f.isFile() || !f.name.endsWith('.jsonl') || isSecretName(f.name)) { continue; }
			let st; try { st = fs.statSync(path.join(dir, f.name)); } catch { continue; }
			if (st.size === 0) { continue; }
			out.push({ file: path.join(dir, f.name), dir, id: f.name.slice(0, -6), mtime: st.mtimeMs, size: st.size });
		}
	}
	return out.sort((a, b) => b.mtime - a.mtime);
}

/** The text of a user or assistant message record, or '' (tool calls, tool results, meta). */
function messageText(rec) {
	if (!rec || typeof rec !== 'object') { return { role: '', text: '' }; }
	if (rec.type === 'user') { return { role: 'user', text: userText(rec) }; }
	if (rec.type === 'assistant' && !rec.isSidechain) {
		const c = rec.message && rec.message.content;
		let t = '';
		if (typeof c === 'string') { t = c; }
		else if (Array.isArray(c)) { t = c.filter(b => b && b.type === 'text' && typeof b.text === 'string').map(b => b.text).join('\n'); }
		return { role: 'assistant', text: t.trim() };
	}
	return { role: '', text: '' };
}

/**
 * Streams one transcript in chunks and returns up to `maxHits` messages that hold every term.
 * Memory: one shared 1 MB buffer plus the current partial line. Stops early on the deadline or a cancel.
 */
async function scanTranscript(file, q, ctx) {
	const hits = [];
	let fh;
	try { fh = await fs.promises.open(file, 'r'); } catch { return { hits, cut: false }; }
	try {
		let carry = '', skipping = false;
		for (;;) {
			if (ctx.expired()) { return { hits, cut: true }; }
			const { bytesRead } = await fh.read(ctx.buf, 0, ctx.buf.length, null);
			const eof = bytesRead === 0;
			let text = eof ? '' : ctx.buf.latin1Slice(0, bytesRead);   // one char per byte: no decoding, a newline byte never sits inside a UTF-8 character
			if (skipping) {
				const nl = text.indexOf('\n');
				if (nl < 0) { if (eof) { break; } continue; }
				text = text.slice(nl + 1); skipping = false; carry = '';
			}
			let body;
			if (eof) { body = carry + text; carry = ''; }
			else {
				const data = carry + text;
				const nl = data.lastIndexOf('\n');
				if (nl < 0) { carry = data; if (carry.length > MAX_LINE) { carry = ''; skipping = true; } continue; }
				body = data.slice(0, nl);
				carry = data.slice(nl + 1);
				if (carry.length > MAX_LINE) { carry = ''; skipping = true; }
			}
			if (body && q.rare.re.test(body)) {
				for (const line of body.split('\n')) {
					if (!q.terms.every(t => t.re.test(line))) { continue; }
					const head = line.length > 1500 ? line.slice(0, 1500) : line;
					// a message record says so somewhere in the line (an assistant record puts its type after the content); a tool result starts with its tool_use_id
					if (!(line.includes('"type":"user"') || line.includes('"type":"assistant"')) || head.includes('"tool_use_id"')) { continue; }
					let rec; try { rec = JSON.parse(Buffer.from(line, 'latin1').toString('utf8')); } catch { continue; }
					const { role, text: msg } = messageText(rec);
					if (!msg) { continue; }
					const masked = maskSecrets(msg);
					const lt = masked.toLowerCase();
					if (!q.terms.every(t => lt.includes(t.lower))) { continue; }
					hits.push({ role, text: masked, ts: Date.parse(rec.timestamp) || 0 });
					if (hits.length >= ctx.maxHits) { return { hits, cut: false }; }
				}
			}
			if (eof) { break; }
		}
		return { hits, cut: false };
	} finally { await fh.close().catch(() => { }); }
}

/* ---------- index (file lists and a small content cache) ---------- */

function createIndex() {
	const idx = {
		mdList: null, mdAt: 0, sessList: null, sessAt: 0,
		content: new Map(), bytes: 0, titles: new Map(), sessionMeta: new Map(),
		buf: null,
	};
	idx.markdown = (claudeDir, vaultPath, nowMs) => {
		if (!idx.mdList || nowMs - idx.mdAt > LIST_TTL_MS) { idx.mdList = listMarkdown(claudeDir, vaultPath); idx.mdAt = nowMs; }
		return idx.mdList;
	};
	idx.sessions = (claudeDir, nowMs) => {
		if (!idx.sessList || nowMs - idx.sessAt > LIST_TTL_MS) { idx.sessList = listSessions(claudeDir); idx.sessAt = nowMs; }
		return idx.sessList;
	};
	idx.read = f => {
		const key = `${f.mtime}:${f.size}`;
		const hit = idx.content.get(f.abs);
		if (hit && hit.key === key) { return hit.text; }
		let text; try { text = fs.readFileSync(f.abs, 'utf8'); } catch { return undefined; }
		if (hit) { idx.bytes -= hit.text.length; idx.content.delete(f.abs); }
		if (idx.bytes + text.length <= CACHE_BYTES) { idx.content.set(f.abs, { key, text }); idx.bytes += text.length; }
		return text;
	};
	idx.buffer = () => idx.buf || (idx.buf = Buffer.allocUnsafe(CHUNK));
	idx.dropBuffer = () => { idx.buf = null; };
	return idx;
}

/* ---------- the search ---------- */

/** What each source holds, without reading any content: [{ id, label, count }] plus the session count. */
function overview({ claudeDir, vaultPath, index = createIndex(), clock = now }) {
	const t = clock();
	const md = index.markdown(claudeDir, vaultPath, t);
	const counts = new Map(GROUPS.map(g => [g.id, 0]));
	for (const f of md) { counts.set(f.group, counts.get(f.group) + 1); }
	counts.set('sessions', index.sessions(claudeDir, t).length);
	return GROUPS.map(g => ({ id: g.id, label: g.label, count: counts.get(g.id) }));
}

/**
 * @param opts { claudeDir, vaultPath, query, budgetMs=1500, clock=ms, isCancelled, index }
 * @returns {Promise<{ query, terms, short, ms, partial:null|{done,total}, hits, groups }>}
 *   groups: [{ id, label, hits (count shown), capped, items:[{ file, title, where, when, more, hits:[{ line?, role?, when?, parts }] }] }]
 *   Items carry `ref`: { kind:'open', path, line } per hit or { kind:'session', projectDir, sessionId }; the handler swaps these for ids.
 */
async function searchBrain(opts) {
	const clock = opts.clock || now;
	const t0 = clock();
	const budget = opts.budgetMs > 0 ? opts.budgetMs : 1500;
	const deadline = t0 + budget;
	const index = opts.index || createIndex();
	const { claudeDir, vaultPath } = opts;
	const parsed = parseQuery(opts.query);
	const res = { query: parsed.raw, terms: parsed.terms.map(t => t.text), short: false, ms: 0, partial: null, hits: 0, groups: [], cancelled: false };
	if (!parsed.terms.length) { res.short = true; return res; }
	const terms = parsed.terms;
	const q = { terms, rare: terms.slice().sort((a, b) => b.text.length - a.text.length)[0] };
	const cancelled = () => !!(opts.isCancelled && opts.isCancelled());
	const byGroup = new Map(GROUPS.map(g => [g.id, { id: g.id, label: g.label, hits: 0, capped: false, items: [] }]));

	// 1. the Markdown files: small, so synchronous and complete
	const md = index.markdown(claudeDir, vaultPath, t0);
	const scored = [];
	for (const f of md) {
		const text = index.read(f);
		if (text === undefined) { continue; }
		const r = matchLines(text, terms);
		if (!r) { continue; }
		const title = titleOf(f, text);
		const tl = title.toLowerCase();
		const score = (terms.every(t => tl.includes(t.lower)) ? 6 : 0) + Math.min(r.hits.length, 5) - (r.loose ? 3 : 0);
		scored.push({ f, r, title, score });
	}
	scored.sort((a, b) => b.score - a.score || b.f.mtime - a.f.mtime);
	for (const s of scored) {
		const g = byGroup.get(s.f.group);
		const room = MAX_HITS_PER_GROUP - g.hits;
		if (room <= 0) { g.capped = true; continue; }
		const take = s.r.hits.slice(0, Math.min(MAX_HITS_PER_FILE, room));
		g.hits += take.length;
		g.items.push({
			title: s.title,
			where: whereOf(s.f),
			when: formatWhen(s.f.mtime),
			more: Math.max(0, s.r.hits.length - take.length),
			loose: s.r.loose,
			hits: take.map(h => ({ line: h.line, parts: makeSnippet(h.text, terms, { markdown: true }), ref: { kind: 'open', path: s.f.abs, line: h.line } })),
		});
	}
	if (cancelled()) { res.cancelled = true; return res; }

	// 2. the transcripts: newest first, until the cap or the budget
	const sess = index.sessions(claudeDir, t0);
	const sg = byGroup.get('sessions');
	const ctx = { buf: index.buffer(), maxHits: MAX_HITS_PER_SESSION, expired: () => clock() >= deadline || cancelled() };
	let done = 0;
	const found = [];
	for (const s of sess) {
		if (sg.hits >= MAX_HITS_PER_GROUP) { sg.capped = true; break; }
		if (ctx.expired()) { break; }
		// size 0 and files that cannot hold every word are cheap; the stream does the rest
		const r = await scanTranscript(s.file, q, ctx);
		if (r.cut) { break; }
		done++;
		if (r.hits.length) {
			const take = r.hits.slice(0, MAX_HITS_PER_GROUP - sg.hits);
			sg.hits += take.length;
			found.push({ s, hits: take });
		}
	}
	index.dropBuffer();
	if (cancelled()) { res.cancelled = true; return res; }
	if (done < sess.length && !sg.capped) { res.partial = { done, total: sess.length }; }
	for (const { s, hits } of found) {
		let meta = index.sessionMeta.get(s.file);
		if (!meta || meta.key !== `${s.mtime}:${s.size}`) {
			let title = '', cwd = decodeDirName(path.basename(s.dir));
			try { const sc = scanSession(s.file); title = sc.aiTitle || sc.firstUser || ''; cwd = sc.cwd || cwd; } catch { /* keep the fallback */ }
			meta = { key: `${s.mtime}:${s.size}`, title: truncate(maskSecrets(title) || 'Untitled session', 90), cwd };
			if (index.sessionMeta.size > 200) { index.sessionMeta.clear(); }
			index.sessionMeta.set(s.file, meta);
		}
		sg.items.push({
			title: meta.title,
			where: tildify(meta.cwd),
			when: formatWhen(s.mtime),
			more: 0,
			hits: hits.map(h => ({ role: h.role, when: h.ts ? formatWhen(h.ts) : '', parts: makeSnippet(h.text, terms, { markdown: true }), ref: { kind: 'session', projectDir: s.dir, sessionId: s.id } })),
		});
	}
	for (const g of byGroup.values()) { if (g.items.length) { res.groups.push(g); res.hits += g.hits; } }
	res.ms = Math.round(clock() - t0);
	return res;
}

module.exports = { searchBrain, createIndex, overview, parseQuery, makeSnippet, matchLines, listMarkdown, listSessions, scanTranscript, messageText, GROUPS, MAX_HITS_PER_GROUP, MAX_HITS_PER_FILE, CHUNK, now };
