'use strict';
// Data for the Knowledge library: reads <claudeDir>/knowledge/**/*.md into a small index. No vscode import.
// Per file: title, summary, chapters (## and ###, with the line number and a short preview), reading time, last change.
// The page gets only headings plus the first 300 characters of each chapter.
const fs = require('fs');
const path = require('path');
const { stripMarkdown, truncate, safeReaddir, isSecretName } = require('./util');

const MAX_BYTES = 600 * 1024;     // longer files are read only up to here
const SNIP = 300;                 // characters of body text kept per chapter
const WORDS_PER_MIN = 200;
const ROOT = '_root';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const ICONS = { [ROOT]: 'book', framer: 'layers', seo: 'search', imagery: 'image', writing: 'pen', reels: 'film', selling: 'tag', 'ai-engineering': 'chip' };
const LABELS = { [ROOT]: 'Core', 'ai-engineering': 'AI engineering', seo: 'SEO' };

const labelFor = id => LABELS[id] || id.charAt(0).toUpperCase() + id.slice(1).replace(/[-_]+/g, ' ');

function dateText(ms, now = Date.now()) {
	if (!ms) { return ''; }
	const d = new Date(ms);
	return `${MONTHS[d.getMonth()]} ${d.getDate()}` + (d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : '');
}

/** Markdown text -> { title, summary, chapters, words, lines }. Headings inside fenced code are ignored. */
function parseMarkdown(text, fallbackTitle) {
	const lines = text.split('\n');
	let i = 0;
	if (lines[0] && lines[0].trim() === '---') {          // front matter
		const end = lines.findIndex((l, n) => n > 0 && l.trim() === '---');
		if (end > 0) { i = end + 1; }
	}
	let title = '';
	const heads = [];                                      // { level, title, line }
	let fence = '';
	const body = new Array(lines.length).fill(true);       // false = fence line (not prose)
	for (let n = i; n < lines.length; n++) {
		const l = lines[n];
		const f = l.match(/^\s*(`{3,}|~{3,})/);
		if (f) {
			if (!fence) { fence = f[1][0]; } else if (f[1][0] === fence) { fence = ''; }
			body[n] = false; continue;
		}
		if (fence) { body[n] = false; continue; }
		const m = l.match(/^(#{1,3})\s+(.+?)\s*#*\s*$/);
		if (!m) { continue; }
		const level = m[1].length, t = stripMarkdown(m[2]);
		if (level === 1) { if (!title) { title = t; } continue; }
		heads.push({ level, title: t, line: n + 1, idx: n });
	}
	const prose = (from, to, max) => {
		let out = '';
		for (let n = from; n < to && out.length < max; n++) {
			if (!body[n]) { continue; }
			let l = lines[n].trim();
			if (!l || /^#{1,6}\s/.test(l) || /^[-*_]{3,}$/.test(l) || /^\|?[\s:|-]+\|?$/.test(l)) { continue; }
			l = stripMarkdown(l.replace(/^>\s*/, '').replace(/^[-*+]\s+(\[[ x]\]\s+)?/, '').replace(/^\d+[.)]\s+/, '').replace(/^\|/, '').replace(/\|/g, ' · '));
			if (l) { out += (out ? ' ' : '') + l; }
		}
		return truncate(out, max);
	};
	const firstHead = heads.length ? heads[0].idx : lines.length;
	// summary: the first paragraph before the first chapter (or the first prose lines when there is none)
	let summary = '';
	{
		let para = [];
		for (let n = i; n < firstHead; n++) {
			if (!body[n]) { continue; }
			const l = lines[n].trim();
			if (!l || /^#{1,6}\s/.test(l) || /^[-*_]{3,}$/.test(l)) { if (para.length) { break; } continue; }
			para.push(l.replace(/^>\s*/, ''));
		}
		summary = truncate(stripMarkdown(para.join(' ')), 220) || prose(i, lines.length, 220);
	}
	const chapters = heads.map((h, k) => ({
		level: h.level, title: h.title, line: h.line,
		text: prose(h.idx + 1, k + 1 < heads.length ? heads[k + 1].idx : lines.length, SNIP),
	}));
	const words = (text.match(/\S+/g) || []).length;
	return { title: title || fallbackTitle, summary, intro: prose(i, firstHead, SNIP), chapters, words, lineCount: lines.length };
}

function walk(dir, rel, out, depth) {
	for (const e of safeReaddir(dir)) {
		if (e.name.startsWith('.') || isSecretName(e.name)) { continue; }
		const abs = path.join(dir, e.name), r = rel ? rel + '/' + e.name : e.name;
		if (e.isDirectory()) { if (depth < 4) { walk(abs, r, out, depth + 1); } }
		else if (e.isFile() && /\.md$/i.test(e.name)) { out.push({ abs, rel: r }); }
	}
}

function readHead(file) {
	let fd;
	try {
		fd = fs.openSync(file, 'r');
		const size = fs.fstatSync(fd).size;
		const buf = Buffer.alloc(Math.min(size, MAX_BYTES));
		fs.readSync(fd, buf, 0, buf.length, 0);
		return { text: buf.toString('utf8'), size };
	} catch { return null; } finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* ignore */ } } }
}

/** Every knowledge file as a plain record plus its absolute path (the page never sees paths). */
function listKnowledgeFiles(claudeDir) {
	const root = path.join(claudeDir, 'knowledge');
	const found = [];
	walk(root, '', found, 0);
	return found.map(f => ({ ...f, folder: f.rel.includes('/') ? f.rel.split('/')[0] : ROOT }));
}

/** id -> absolute path for ids that exist now, or undefined. Ids are relative paths below knowledge/. */
function resolveKnowledge(claudeDir, id) {
	if (typeof id !== 'string' || !id) { return undefined; }
	const hit = listKnowledgeFiles(claudeDir).find(f => f.rel === id);
	if (!hit) { return undefined; }
	let lines = 0;
	const r = readHead(hit.abs);
	if (r) { lines = r.text.split('\n').length; }
	return { id, path: hit.abs, lines };
}

function buildKnowledgeModel({ claudeDir, now = Date.now() }) {
	const files = listKnowledgeFiles(claudeDir);
	if (!files.length) { return { ok: false, total: 0, topics: [], message: 'No knowledge files found in ~/.claude/knowledge' }; }
	const by = new Map();
	let newest = 0;
	for (const f of files) {
		const r = readHead(f.abs);
		if (!r) { continue; }
		let mtime = 0; try { mtime = fs.statSync(f.abs).mtimeMs; } catch { /* ignore */ }
		newest = Math.max(newest, mtime);
		const base = path.basename(f.rel, path.extname(f.rel));
		const p = parseMarkdown(r.text, base);
		const rec = {
			id: f.rel, name: path.basename(f.rel), title: p.title, summary: p.summary, intro: p.intro,
			chapters: p.chapters, chapterCount: p.chapters.filter(c => c.level === 2).length,
			lines: p.lineCount, words: p.words, readMin: Math.max(1, Math.round(p.words / WORDS_PER_MIN)),
			changed: dateText(mtime, now), mtime,
		};
		if (!by.has(f.folder)) { by.set(f.folder, []); }
		by.get(f.folder).push(rec);
	}
	const ids = [...by.keys()].sort((a, b) => a === ROOT ? -1 : b === ROOT ? 1 : a.localeCompare(b));
	const topics = ids.map(id => ({
		id, label: labelFor(id), icon: ICONS[id] || 'folder',
		files: by.get(id).sort((a, b) => a.title.localeCompare(b.title)),
	}));
	const total = topics.reduce((n, t) => n + t.files.length, 0);
	return { ok: true, total, topics, newest: dateText(newest, now), message: '' };
}

module.exports = { buildKnowledgeModel, parseMarkdown, listKnowledgeFiles, resolveKnowledge, dateText, ROOT, SNIP };
