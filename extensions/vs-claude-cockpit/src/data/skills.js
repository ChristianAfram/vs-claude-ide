'use strict';
// Data for the Skills screen: every ~/.claude/skills/*/SKILL.md (not "synced"), grouped by topic.
// Pure module (no vscode import). Read-only.
const fs = require('fs');
const path = require('path');
const { isSecretName, safeReaddir, safeRead } = require('./util');
const { parseFrontmatterDescription } = require('./brain');
const { TOPICS, topicFor } = require('./skillTopics');

const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthDay = ms => { const d = new Date(ms); return `${MONTHS[d.getMonth()]} ${d.getDate()}`; };

/** Splits a description into the purpose and the "Use when / Use for ..." part. */
function splitDescription(desc) {
	const text = String(desc || '').replace(/\s+/g, ' ').trim();
	const m = /(?:^|[.!?]\s+)(Use\s)/.exec(text);
	if (!m) { return { purpose: text, whenToUse: '' }; }
	const idx = m.index + m[0].length - m[1].length;
	return { purpose: text.slice(0, idx).trim(), whenToUse: text.slice(idx).trim() };
}

/** One short line for the card (the CSS clamps it to two lines). */
function shortPurpose(purpose, max = 150) {
	let s = String(purpose || '').trim();
	const first = /^(.+?[.!?])(\s|$)/.exec(s);
	if (first) { s = first[1]; }
	s = s.replace(/\s+headlessly\b.*$/i, '');
	s = s.replace(/[,;:.\s]+$/, '');
	if (s.length > max) {
		const cut = s.slice(0, max - 1);
		const sp = cut.lastIndexOf(' ');
		s = (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;:\s(-]+$/, '') + '…';
	}
	return s;
}

function hasDir(p) { try { return fs.statSync(p).isDirectory(); } catch { return false; } }

/** Reads all skills. Never throws; a missing folder gives { ok: false, skills: [] }. */
function listSkillFiles(claudeDir) {
	const dir = path.join(claudeDir, 'skills');
	if (!hasDir(dir)) { return { ok: false, dir, skills: [] }; }
	const skills = [];
	for (const e of safeReaddir(dir)) {
		if (!e.isDirectory() || e.name === 'synced' || e.name.startsWith('.') || isSecretName(e.name)) { continue; }
		const file = path.join(dir, e.name, 'SKILL.md');
		const text = safeRead(file);
		if (text === undefined) { continue; }
		let mtime = 0;
		try { mtime = fs.statSync(file).mtimeMs; } catch { /* keep 0 */ }
		const description = parseFrontmatterDescription(text).replace(/\s+/g, ' ').trim();
		const { purpose, whenToUse } = splitDescription(description);
		const lines = text.length ? text.replace(/\n$/, '').split('\n').length : 0;
		skills.push({
			name: e.name,
			path: file,
			folder: path.join(dir, e.name),
			topic: topicFor(e.name, description),
			description,
			purpose: purpose || description,
			short: shortPurpose(purpose || description),
			whenToUse,
			mtime,
			changed: mtime ? monthDay(mtime) : '',
			lines,
			hasReferences: hasDir(path.join(dir, e.name, 'references')),
		});
	}
	skills.sort((a, b) => a.name.localeCompare(b.name));
	return { ok: true, dir, skills };
}

const CALL_RE = /"id":"(toolu_[A-Za-z0-9_]+)","name":"Skill","input":\{[^{}]*?"skill":"([^"]+)"/g;

/**
 * Counts real Skill tool calls per skill name in the *.jsonl files of the last 30 days.
 * One file at a time, in chunks (files reach many MB). Calls are de-duplicated by tool-use id,
 * because resumed sessions copy history. Resolves to { counts: Map, files, ms }.
 */
async function scanUsage(projectsDir, { now = Date.now(), days = 30, signal } = {}) {
	const t0 = Date.now();
	const counts = new Map();
	const seen = new Set();
	let files = 0;
	const cutoff = now - days * DAY;
	for (const p of safeReaddir(projectsDir)) {
		if (!p.isDirectory()) { continue; }
		for (const f of safeReaddir(path.join(projectsDir, p.name))) {
			if (!f.isFile() || !f.name.endsWith('.jsonl')) { continue; }
			const file = path.join(projectsDir, p.name, f.name);
			let st;
			try { st = fs.statSync(file); } catch { continue; }
			if (st.mtimeMs < cutoff) { continue; }
			if (signal && signal.aborted) { return { counts, files, ms: Date.now() - t0, aborted: true }; }
			files++;
			await scanFile(file, counts, seen);
		}
	}
	return { counts, files, ms: Date.now() - t0 };
}

function scanFile(file, counts, seen) {
	return new Promise(resolve => {
		let carry = '';
		const stream = fs.createReadStream(file, { encoding: 'utf8', highWaterMark: 1 << 20 });
		stream.on('data', chunk => {
			if (!(carry + chunk).includes('"name":"Skill"')) { carry = chunk.slice(-300); return; }
			const text = carry + chunk;
			CALL_RE.lastIndex = 0;
			let m;
			while ((m = CALL_RE.exec(text))) {
				if (!seen.has(m[1])) { seen.add(m[1]); counts.set(m[2], (counts.get(m[2]) || 0) + 1); }
			}
			carry = text.slice(-300);
		});
		stream.on('end', resolve);
		stream.on('error', resolve);
	});
}

/**
 * A usage cache: get() returns the last result at once and starts a refresh when it is older than
 * `ttl` (10 min). `scan` and `now` can be injected for tests. Only one scan runs at a time.
 */
function createUsageCache({ projectsDir, scan = scanUsage, now = () => Date.now(), ttl = 10 * 60 * 1000 } = {}) {
	let result = null, at = 0, running = null;
	const start = () => {
		if (running) { return running; }
		running = Promise.resolve(scan(projectsDir, { now: now() })).then(r => { result = r; at = now(); return r; }, () => result).finally(() => { running = null; });
		return running;
	};
	return {
		/** { counts, ready, ms }: ready is false until the first scan has finished. */
		peek() { return { counts: result ? result.counts : null, ready: !!result, ms: result ? result.ms : 0 }; },
		/** Starts a scan when none is cached or the cache is stale; resolves with the (new) result. */
		refreshIfStale() { return !result || now() - at >= ttl ? start() : Promise.resolve(result); },
		isStale() { return !result || now() - at >= ttl; },
	};
}

/** The view-model for the page. `counts` is a Map, or null while the scan has not finished. */
function buildSkillsModel({ claudeDir, counts = null, now = Date.now() } = {}) {
	const r = listSkillFiles(claudeDir);
	const model = { ok: r.ok, total: 0, usageReady: !!counts, topics: [], now, message: '' };
	if (!r.ok) { model.message = 'No skills found in ~/.claude/skills'; return model; }
	if (!r.skills.length) { model.message = 'No skills found in ~/.claude/skills'; }
	const by = new Map(TOPICS.map(t => [t.id, []]));
	for (const s of r.skills) {
		by.get(s.topic).push({
			name: s.name, topic: s.topic, short: s.short, purpose: s.purpose, whenToUse: s.whenToUse,
			changed: s.changed, mtime: s.mtime, lines: s.lines, hasReferences: s.hasReferences,
			uses: counts ? (counts.get(s.name) || 0) : null,
		});
	}
	for (const t of TOPICS) { const skills = by.get(t.id); if (skills.length) { model.topics.push({ ...t, skills }); } }
	model.total = r.skills.length;
	return model;
}

/** Path of one skill by name, resolved on the host from its own list (the page only sends a name). */
function resolveSkill(claudeDir, name) {
	return listSkillFiles(claudeDir).skills.find(s => s.name === name) || null;
}

module.exports = { listSkillFiles, splitDescription, shortPurpose, scanUsage, createUsageCache, buildSkillsModel, resolveSkill };
