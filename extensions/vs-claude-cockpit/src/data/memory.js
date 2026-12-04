'use strict';
// Data for the Memory & Soul screen. Pure module (no vscode import). Read-only.
// Sources: <claude>/MEMORY.md (facts), <claude>/SOUL.md (how Claude works), <claude>/projects/*/memory/*.md (project notes).
// Nothing else in the folder is read; secret-named files are skipped. The page only ever gets ids: the host keeps the
// id -> { file, line } map (the second value this module returns) and opens files from that map alone.
const fs = require('fs');
const path = require('path');
const { isSecretName, safeReaddir, tildify, truncate, stripMarkdown, longDate } = require('./util');

const MAX_FILE = 512 * 1024;      // read at most this much of any file
const MAX_BODY = 6000;            // characters of a project note shown in the detail panel
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** First MAX_FILE bytes of a file as text, or undefined when it is missing or unreadable. */
function readCapped(file) {
	let fd;
	try {
		fd = fs.openSync(file, 'r');
		const size = fs.fstatSync(fd).size;
		const buf = Buffer.alloc(Math.min(size, MAX_FILE));
		const n = fs.readSync(fd, buf, 0, buf.length, 0);
		return buf.toString('utf8', 0, n);
	} catch { return undefined; } finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* ignore */ } } }
}

function mtimeOf(file) { try { return fs.statSync(file).mtimeMs; } catch { return 0; } }

// ---------------------------------------------------------------- inline Markdown -> safe parts

/**
 * Splits text into display parts: { k: 't' | 'b' | 'c', v }. Bold and code are kept, links become their label as plain
 * text, other emphasis markers are dropped. The page renders every part with textContent: no HTML ever.
 */
function inlineParts(text) {
	const src = String(text || '');
	const parts = [];
	const push = (k, v) => {
		if (!v) { return; }
		const last = parts[parts.length - 1];
		if (k === 't' && last && last.k === 't') { last.v += v; } else { parts.push({ k, v }); }
	};
	const re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]*)\)/g;
	let at = 0, m;
	while ((m = re.exec(src))) {
		if (m.index > at) { push('t', plainEmphasis(src.slice(at, m.index))); }
		if (m[1] !== undefined) { push('b', stripMarkdown(m[1])); }
		else if (m[2] !== undefined) { push('c', m[2]); }
		else { push('t', stripMarkdown(m[3])); }
		at = m.index + m[0].length;
	}
	if (at < src.length) { push('t', plainEmphasis(src.slice(at))); }
	return parts;
}

/** Drops italic and strike-through markers but keeps the spacing around the text. */
function plainEmphasis(s) {
	return s.replace(/(?<![*\w])\*(?![\s*])(.+?)(?<![\s*])\*(?![*\w])/g, '$1')
		.replace(/(?<![\w])_(?![\s_])(.+?)(?<![\s_])_(?![\w])/g, '$1')
		.replace(/~~(.+?)~~/g, '$1');
}

const partsText = parts => parts.map(p => p.v).join('');

// ---------------------------------------------------------------- generic Markdown outline

/**
 * Splits a Markdown file into "##" and "###" sections. Each section has its own bullets (top level and nested)
 * and the plain lines that are not bullets (intro). A bullet may continue on indented lines.
 * @returns {{ title: string, sections: Array<{level:number, title:string, line:number, items:Array<{text:string,line:number,sub:boolean}>, intro:string[]}> }}
 */
function parseOutline(text) {
	const lines = String(text || '').split(/\r?\n/);
	const out = { title: '', sections: [] };
	let cur = null, last = null, fence = false;
	for (let i = 0; i < lines.length; i++) {
		const raw = lines[i];
		if (/^\s*(```|~~~)/.test(raw)) { fence = !fence; last = null; continue; }
		if (fence) { continue; }
		const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(raw);
		if (h) {
			last = null;
			if (h[1].length === 1) { if (!out.title) { out.title = h[2]; } cur = null; continue; }
			if (h[1].length > 3) { if (cur) { cur.intro.push(h[2]); } continue; }
			cur = { level: h[1].length, title: h[2], line: i + 1, items: [], intro: [] };
			out.sections.push(cur);
			continue;
		}
		if (!cur) { continue; }
		const b = /^(\s*)[-*+]\s+(.*)$/.exec(raw);
		if (b) {
			last = { text: b[2].trim(), line: i + 1, sub: b[1].length >= 2 };
			cur.items.push(last);
			continue;
		}
		if (!raw.trim()) { last = null; continue; }
		if (last && /^\s{2,}\S/.test(raw)) { last.text += ' ' + raw.trim(); continue; }
		last = null;
		cur.intro.push(raw.trim());
	}
	return out;
}

// ---------------------------------------------------------------- facts (MEMORY.md)

const DATE_RE = /\d{4}-\d{2}-\d{2}/;

/** Separates the trailing "(I said, 2026-11-29; ...)" tag from a fact. A tag in the middle of the text also counts. */
function splitTag(raw) {
	const s = String(raw || '').replace(/\s+/g, ' ').trim();
	let m = /\s*\(([^()]*\d{4}-\d{2}-\d{2}[^()]*)\)\s*[.!]?\s*$/.exec(s);
	if (m) { return { text: s.slice(0, m.index).trim(), tag: m[1].trim() }; }
	const re = /\(((?:he|his|verified|seen|my|i)\b[^()]*\d{4}-\d{2}-\d{2}[^()]*)\)/gi;
	let found = null;
	while ((m = re.exec(s))) { found = m; }
	if (found) { return { text: (s.slice(0, found.index) + ' ' + s.slice(found.index + found[0].length)).replace(/\s+/g, ' ').trim(), tag: found[1].trim() }; }
	return { text: s, tag: '' };
}

const SOURCES = { said: 'said', correction: 'correction', seen: 'seen', verified: 'verified', note: 'noted' };

/** { kind, label, date } from a tag such as "his correction, 2026-12-01; the how is mine". */
function classifyTag(tag) {
	if (!tag) { return { kind: '', label: '', date: '' }; }
	const dm = DATE_RE.exec(tag);
	const head = (dm ? tag.slice(0, dm.index) : tag).toLowerCase();
	let kind = 'note';
	if (/correction|corrected|nudge/.test(head)) { kind = 'correction'; }
	else if (/\bverified\b/.test(head)) { kind = 'verified'; }
	else if (/^\s*seen\b/.test(head) || /\bseen\b/.test(head)) { kind = 'seen'; }
	else if (/^\s*(he|his)\b/.test(head) || /^\s*(i|you|she|they)\s+(said|says|told|asked|wrote)\b/.test(head) || /^\s*(my|your|her|their)\s+(own\s+)?words\b/.test(head)) { kind = 'said'; }
	return { kind, label: SOURCES[kind], date: dm ? dm[0] : '' };
}

function isoToMs(iso) {
	const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
	return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : 0;
}

function dayLabel(iso) {
	const ms = isoToMs(iso);
	if (!ms) { return ''; }
	const d = new Date(ms);
	return `${longDate(d)} ${d.getFullYear()}`;
}

function shortDate(iso, now) {
	const ms = isoToMs(iso);
	if (!ms) { return ''; }
	const d = new Date(ms);
	return `${MONTHS[d.getMonth()]} ${d.getDate()}` + (d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : '');
}

const SECTION_ICONS = [[/who|about|he is/i, 'user'], [/business|work/i, 'briefcase'], [/prefer/i, 'sliders'], [/decision/i, 'flag'], [/pointer|link/i, 'link']];
const SOUL_ICONS = [
	[/role/i, 'user'], [/quality/i, 'star'], [/communicat/i, 'chat'], [/operating|orchestrat/i, 'layers'], [/improv/i, 'spark'],
	[/where/i, 'folder'], [/saved/i, 'save'], [/maintenance/i, 'tool'], [/limit/i, 'ruler'],
];
const iconFor = (table, title, fallback) => { const hit = table.find(([re]) => re.test(title)); return hit ? hit[1] : fallback; };
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';

// ---------------------------------------------------------------- details (what the side panel shows)

/** Markdown text -> blocks: { k: 'h' | 'p' | 'li' | 'pre', parts | text }. Capped so a huge note stays small. */
function toBlocks(text, cap = MAX_BODY) {
	const lines = String(text || '').slice(0, cap).split(/\r?\n/);
	const blocks = [];
	let para = [], fence = null;
	const flush = () => { if (para.length) { blocks.push({ k: 'p', parts: inlineParts(para.join(' ')) }); para = []; } };
	for (const raw of lines) {
		if (/^\s*(```|~~~)/.test(raw)) {
			if (fence) { blocks.push({ k: 'pre', text: fence.join('\n') }); fence = null; } else { flush(); fence = []; }
			continue;
		}
		if (fence) { fence.push(raw); continue; }
		const h = /^#{1,6}\s+(.*)$/.exec(raw);
		const li = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(raw);
		if (!raw.trim()) { flush(); }
		else if (h) { flush(); blocks.push({ k: 'h', parts: inlineParts(h[1]) }); }
		else if (li) { flush(); blocks.push({ k: 'li', parts: inlineParts(li[1]), sub: /^\s{2,}/.test(raw) }); }
		else { para.push(raw.trim()); }
	}
	if (fence && fence.length) { blocks.push({ k: 'pre', text: fence.join('\n') }); }
	flush();
	return blocks.slice(0, 80);
}

// ---------------------------------------------------------------- project folders

/** Letters and digits stay, everything else becomes a dash: the way Claude Code names a project folder. */
const encodeName = s => s.replace(/[^a-zA-Z0-9]/g, '-');

/**
 * "-home-ann-My-Project" -> "/home/ann/My_Project": the folder name is lossy (a dash may be a slash, a dot, an
 * underscore or a dash), so it is matched against the real folders. Anything that cannot be matched keeps its dashes.
 */
function decodeProjectDir(name, root = '/') {
	const rest = String(name || '').replace(/^-/, '');
	const cache = new Map();
	let budget = 400;
	const kids = dir => {
		if (!cache.has(dir)) {
			budget--;
			cache.set(dir, budget < 0 ? [] : safeReaddir(dir).filter(e => e.isDirectory() || e.isSymbolicLink()).map(e => ({ name: e.name, enc: encodeName(e.name) })));
		}
		return cache.get(dir);
	};
	let best = { dir: root, left: rest };
	(function walk(dir, left) {
		if (left.length < best.left.length) { best = { dir, left }; }
		if (!left) { return; }
		for (const k of kids(dir).sort((a, b) => b.enc.length - a.enc.length)) {
			if (left === k.enc) { walk(path.join(dir, k.name), ''); }
			else if (left.startsWith(k.enc + '-')) { walk(path.join(dir, k.name), left.slice(k.enc.length + 1)); }
			if (best.left === '') { return; }
		}
	})(root, rest);
	return best.left ? path.join(best.dir, best.left) : best.dir;
}

const TYPES = ['project', 'feedback', 'user', 'reference'];

/** Frontmatter keys (nested keys as "metadata.type") and the body. Tolerant: bad YAML gives no keys. */
function parseFrontmatter(text) {
	const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
	if (!m) { return { meta: {}, body: text, bodyLine: 1 }; }
	const meta = {};
	let parent = '', folding = '';
	for (const line of m[1].split(/\r?\n/)) {
		const kv = /^(\s*)([A-Za-z_][\w-]*):\s*(.*?)\s*$/.exec(line);
		if (kv) {
			const nested = kv[1].length > 0 && parent;
			const key = nested ? `${parent}.${kv[2]}` : kv[2];
			let val = kv[3];
			if (/^[>|][+-]?$/.test(val)) { folding = key; meta[key] = ''; continue; }
			folding = '';
			if (/^(["']).*\1$/.test(val)) { val = val.slice(1, -1); }
			meta[key] = val;
			if (!nested) { parent = val === '' ? kv[2] : ''; }
			continue;
		}
		if (folding && /^\s+\S/.test(line)) { meta[folding] = (meta[folding] + ' ' + line.trim()).trim(); }
	}
	return { meta, body: text.slice(m[0].length), bodyLine: m[0].split('\n').length };
}

// ---------------------------------------------------------------- the model

function emptyMeta() { return { facts: 0, notes: 0, projects: 0, updated: 0, updatedLabel: '' }; }

function updatedLabel(ms, now) {
	if (!ms) { return ''; }
	const d = new Date(ms), n = new Date(now);
	if (d.toDateString() === n.toDateString()) { return 'today'; }
	return `${MONTHS[d.getMonth()]} ${d.getDate()}` + (d.getFullYear() !== n.getFullYear() ? ` ${d.getFullYear()}` : '');
}

/**
 * Builds everything the page needs. `root` and `home` only matter for tests and the preview (where project folders live, and what "~" means).
 * @returns {{ model: object, targets: Map<string, {file: string, line: number}> }}
 * The model carries ids only; targets stays in the host.
 */
function buildMemory({ claudeDir, now = Date.now(), root = '/', home = '' } = {}) {
	const tilde = p => (home && (p === home || p.startsWith(home + '/')) ? '~' + p.slice(home.length) : tildify(p));
	const targets = new Map();
	const details = {};
	const meta = emptyMeta();
	let newest = 0;
	const track = ms => { if (ms > newest) { newest = ms; } };
	const mk = (id, file, line) => { targets.set(id, { file, line }); return id; };

	// --- About you
	const memoryFile = path.join(claudeDir, 'MEMORY.md');
	const memoryText = readCapped(memoryFile);
	const about = { exists: memoryText !== undefined, path: tilde(memoryFile), sections: [] };
	if (memoryText !== undefined) {
		track(mtimeOf(memoryFile));
		let n = 0;
		for (const sec of parseOutline(memoryText).sections) {
			if (sec.level !== 2) { continue; }
			const facts = [];
			let item = null;
			for (const it of sec.items) {
				if (it.sub && item) { item.text += '; ' + it.text; continue; }
				item = { text: it.text, line: it.line };
				facts.push(item);
			}
			const out = [];
			for (const f of facts) {
				const { text, tag } = splitTag(f.text);
				const src = classifyTag(tag);
				const id = mk(`f${++n}`, memoryFile, f.line);
				const parts = inlineParts(text);
				const plain = partsText(parts);
				out.push({
					id, parts, source: src.kind ? { kind: src.kind, label: src.label } : null, date: src.date,
					shortDate: shortDate(src.date, now), dayLabel: dayLabel(src.date), section: sec.title, sectionId: slug(sec.title),
					q: `${plain} ${src.label} ${sec.title}`.toLowerCase(),
				});
				details[id] = {
					title: truncate(plain, 70), kicker: sec.title, chip: src.kind ? { kind: src.kind, label: src.label } : null, tag,
					stat: ['Date', dayLabel(src.date) || 'No date'], blocks: [{ k: 'p', parts }], path: tilde(memoryFile), line: f.line, button: 'Open at line',
				};
			}
			if (out.length) { about.sections.push({ id: slug(sec.title), title: sec.title, icon: iconFor(SECTION_ICONS, sec.title, 'dots'), facts: out }); }
		}
		meta.facts = about.sections.reduce((a, s) => a + s.facts.length, 0);
	}

	// --- How I work
	const soulFile = path.join(claudeDir, 'SOUL.md');
	const soulText = readCapped(soulFile);
	const how = { exists: soulText !== undefined, path: tilde(soulFile), cards: [] };
	if (soulText !== undefined) {
		track(mtimeOf(soulFile));
		const sections = parseOutline(soulText).sections;
		let parent = '';
		sections.forEach((sec, i) => {
			if (sec.level === 2) { parent = sec.title; }
			const hasKids = sec.level === 2 && sections[i + 1] && sections[i + 1].level === 3;
			if (!sec.items.length && !sec.intro.length) { return; }          // a heading that only groups ### cards
			const hard = /hard rule|never delete/i.test(sec.title);
			const id = mk(`s${how.cards.length + 1}`, soulFile, sec.line);
			const bullets = sec.items.map(it => ({ parts: inlineParts(it.text), sub: it.sub }));
			const intro = sec.intro.map(l => inlineParts(l));
			const group = sec.level === 3 ? parent : '';
			how.cards.push({
				id, title: sec.title, group, hard, hasKids: !!hasKids, icon: hard ? 'lock' : iconFor(SOUL_ICONS, sec.title, group ? iconFor(SOUL_ICONS, group, 'heart') : 'heart'),
				intro, bullets, q: `${sec.title} ${group} ${intro.map(partsText).join(' ')} ${bullets.map(b => partsText(b.parts)).join(' ')}`.toLowerCase(),
			});
			details[id] = {
				title: sec.title, kicker: group ? `${group} · SOUL.md` : 'SOUL.md', chip: hard ? { kind: 'hard', label: 'hard rule' } : null, tag: '', stat: ['Part of', group || 'Top level'],
				blocks: [...intro.map(parts => ({ k: 'p', parts })), ...bullets.map(b => ({ k: 'li', parts: b.parts, sub: b.sub }))],
				path: tilde(soulFile), line: sec.line, button: 'Open at line',
			};
		});
	}

	// --- Projects
	const projectsDir = path.join(claudeDir, 'projects');
	const projects = [];
	let pn = 0, nn = 0;
	for (const e of safeReaddir(projectsDir)) {
		if (!e.isDirectory() || isSecretName(e.name)) { continue; }
		const memDir = path.join(projectsDir, e.name, 'memory');
		const entries = safeReaddir(memDir).filter(f => f.isFile() && f.name.endsWith('.md') && !isSecretName(f.name));
		if (!entries.length) { continue; }
		const indexFile = path.join(memDir, 'MEMORY.md');
		const indexText = readCapped(indexFile);
		const hooks = new Map();
		if (indexText) {
			for (const line of indexText.split(/\r?\n/)) {
				const m = /\[([^\]]*)\]\(([^)]+\.md)\)\s*(?:[—–:-]+\s*)?(.*)$/.exec(line);
				if (m) { hooks.set(path.basename(m[2]), { title: m[1], hook: m[3].trim() }); }
			}
		}
		const notes = [];
		for (const f of entries) {
			if (f.name === 'MEMORY.md') { continue; }
			const file = path.join(memDir, f.name);
			const text = readCapped(file);
			if (text === undefined) { continue; }
			const fm = parseFrontmatter(text);
			const hook = hooks.get(f.name) || { title: '', hook: '' };
			const type = (fm.meta.type || fm.meta['metadata.type'] || '').toLowerCase();
			const modified = Date.parse(fm.meta['metadata.modified'] || '') || mtimeOf(file);
			track(modified);
			const firstLine = fm.body.split(/\r?\n/).map(l => l.replace(/^#+\s*/, '').trim()).find(Boolean) || '';
			const description = truncate(stripMarkdown(fm.meta.description || hook.hook || firstLine), 280);
			const name = fm.meta.name || hook.title || f.name.replace(/\.md$/, '');
			const body = fm.body.trim();
			notes.push({ file, name, description, type: TYPES.includes(type) ? type : 'note', modified, body });
		}
		if (!notes.length && !(indexText && /^\s*[-*]\s/m.test(indexText))) { continue; }
		notes.sort((a, b) => b.modified - a.modified || a.name.localeCompare(b.name));
		const projPath = decodeProjectDir(e.name, root);
		const label = tilde(projPath);
		const pid = `p${++pn}`;
		const rows = notes.map(nt => {
			const id = mk(`n${++nn}`, nt.file, 1);
			const when = updatedLabel(nt.modified, now);
			details[id] = {
				title: nt.name, kicker: `${nt.type === 'note' ? 'note' : nt.type + ' note'} · ${label}`, chip: { kind: nt.type, label: nt.type }, tag: '', stat: ['Updated', when],
				blocks: [...(nt.description ? [{ k: 'lead', parts: inlineParts(nt.description) }] : []), ...toBlocks(nt.body)],
				path: tilde(nt.file), line: 1, button: 'Open at line',
			};
			return { id, name: nt.name, description: nt.description, type: nt.type, when, q: `${nt.name} ${nt.description} ${nt.type} ${nt.body.slice(0, 2000)}`.toLowerCase() };
		});
		let index = null;
		if (indexText !== undefined) {
			const id = mk(`i${pn}`, indexFile, 1);
			index = { id };
			details[id] = { title: 'Memory index', kicker: label, chip: null, tag: '', stat: ['Updated', updatedLabel(mtimeOf(indexFile), now)], blocks: toBlocks(indexText), path: tilde(indexFile), line: 1, button: 'Open at line' };
			track(mtimeOf(indexFile));
		}
		projects.push({ id: pid, label, updated: updatedLabel(notes[0] ? notes[0].modified : 0, now), index, notes: rows, newest: notes[0] ? notes[0].modified : 0, q: label.toLowerCase() });
		meta.notes += rows.length;
	}
	projects.sort((a, b) => b.newest - a.newest || a.label.localeCompare(b.label));
	meta.projects = projects.length;
	meta.updated = newest;
	meta.updatedLabel = updatedLabel(newest, now);

	const any = about.exists || how.exists || projects.length > 0;
	return {
		model: { ok: any, message: any ? '' : `No MEMORY.md or SOUL.md found in ${tilde(claudeDir)}`, meta, about, how, projects, details },
		targets,
	};
}

module.exports = { buildMemory, inlineParts, splitTag, classifyTag, parseOutline, parseFrontmatter, decodeProjectDir, toBlocks, readCapped };
