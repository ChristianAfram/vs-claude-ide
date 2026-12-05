'use strict';
// View-model of the Tasks board. Pure: reads the vault, never writes (writes live in vault.js and taskWrite.js).
// Every "- [ ]" and "- [x]" line in the vault's .md files is a task. Notes under .obsidian and Files are skipped.
const fs = require('fs');
const path = require('path');
const { expandHome, stripMarkdown, truncate, safeRead, longDate, toPosix } = require('./util');
const { walkMarkdown } = require('./vault');
const { scanTaskLines, parseTaskLine } = require('./taskWrite');
const { parseTask, annotateTasks } = require('./home');
const { FOLDER, CLAUDE_FILE, loadClaudeTasks, splitFromClaude, trailingId } = require('./claudeTasks');
const { sameTask } = require('./taskText');

const PLAN_NAME = /^Plan (\d{4}-\d{2}-\d{2})/;
const p2 = n => String(n).padStart(2, '0');
const isoDay = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDay = iso => { const [, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${d}`; };

/** Text for the screen: no Markdown, wiki links as their name, the "(added DATE)" tail split off, a trailing "^c-xxxxxx" id block dropped. */
function cleanText(text) {
	let added = '';
	let s = String(text || '');
	if (trailingId(s)) { s = s.replace(/\s+\^[co]-[0-9a-f]{6}$/, ''); }
	s = s.replace(/\s*\(added (\d{4}-\d{2}-\d{2})\)\s*$/, (_, d) => { added = d; return ''; });
	s = s.replace(/\s*✅\s*\d{4}-\d{2}-\d{2}/g, '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1');
	return { text: truncate(stripMarkdown(s), 220), added };
}

function makeTask(file, line, raw, parsed, mtimeMs) {
	const from = splitFromClaude(parsed.body);   // "(from Claude · added DATE) ^o-id" tail: a chip on the board instead of text
	const p = parseTask(from.fromClaude ? from.text : parsed.body);
	const c = cleanText(p.text);
	const added = c.added || from.added;
	return {
		id: `${file}:${line}`, path: file, line, raw, done: parsed.done, body: parsed.body, fromClaude: from.fromClaude,
		text: c.text || truncate(stripMarkdown(cleanText(parsed.body).text), 220), time: p.time, duration: p.duration,
		added: added ? shortDay(added) : '', doneOn: /✅\s*(\d{4}-\d{2}-\d{2})/.exec(parsed.body)?.[1] || '', mtime: mtimeMs,
	};
}

/** Every task line of the vault: [{ path, label, mtime, tasks: [task] }] (files without tasks left out). */
function scanVault(vault) {
	const notes = [];
	const claudeFile = path.join(vault, FOLDER, CLAUDE_FILE);   // Claude's own log has its column; never list its lines twice
	for (const file of walkMarkdown(vault)) {
		if (file === claudeFile) { continue; }
		const text = safeRead(file);
		if (!text || !/\[[ xX]\]/.test(text)) { continue; }
		let mtime = 0;
		try { mtime = fs.statSync(file).mtimeMs; } catch { /* keep 0 */ }
		const tasks = scanTaskLines(text).map(t => makeTask(file, t.line, t.raw, t.parsed, mtime));
		if (tasks.length) { notes.push({ path: file, label: toPosix(path.relative(vault, file)).replace(/\.md$/, ''), mtime, tasks }); }
	}
	return notes;
}

/** The newest "Plan YYYY-MM-DD" note (by the date in its name, then by edit time), or null. */
function newestPlan(notes) {
	let best = null;
	for (const n of notes) {
		const m = PLAN_NAME.exec(path.basename(n.path));
		if (!m) { continue; }
		if (!best || m[1] > best.day || (m[1] === best.day && n.mtime > best.note.mtime)) { best = { day: m[1], note: n }; }
	}
	return best;
}

/** Time order: slots by start time, then untimed tasks in note order. */
function timeOrder(tasks) {
	const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
	const timed = tasks.filter(t => t.time).sort((a, b) => toMin(a.time) - toMin(b.time) || a.line - b.line);
	return [...timed, ...tasks.filter(t => !t.time)];
}

const view = t => ({
	id: t.id, path: t.path, line: t.line, raw: t.raw, done: t.done, text: t.text, time: t.time, duration: t.duration, added: t.added,
	fromClaude: !!t.fromClaude, spark: !!t.spark, session: t.session || '', at: t.at || '',
	state: t.state || '', minutesLeft: t.minutesLeft, minutesUntil: t.minutesUntil, note: t.note || '',
});

/**
 * @param {{vaultDir?: string, now?: number, ticks?: {path: string, body: string}[]}} o
 *   ticks: tasks ticked through the board today, oldest first (the board keeps them, a note carries no tick time).
 * @returns the model for the page: { ok, day, longDay, plan, progress, today, open, done, counts } or { ok: false, error, message }.
 */
function buildBoard({ vaultDir, now = Date.now(), ticks = [], claims = [], sounds = true } = {}) {
	const vault = expandHome(vaultDir || '~/Notes');
	let isDir = false;
	try { isDir = fs.statSync(vault).isDirectory(); } catch { /* handled below */ }
	if (!isDir) { return { ok: false, error: 'no-vault', message: `No vault found at ${vault}`, vault }; }

	const d = new Date(now), today = isoDay(d), nowMin = d.getHours() * 60 + d.getMinutes();
	const notes = scanVault(vault);
	const best = newestPlan(notes);
	const planNote = best ? best.note : null;
	const isToday = !!best && best.day === today;

	let todayTasks = [], progress = { done: 0, total: 0 }, planDone = [];
	if (planNote) {
		const open = planNote.tasks.filter(t => !t.done).map(t => ({ ...t, note: planNote.label }));
		todayTasks = isToday
			? annotateTasks(timeOrder(open), nowMin).tasks
			: timeOrder(open).map(t => ({ ...t, state: t.time ? 'later' : 'untimed' }));
		planDone = timeOrder(planNote.tasks.filter(t => t.done).map(t => ({ ...t, note: planNote.label })));
		progress = { done: planDone.length, total: planNote.tasks.length };
	}

	// Claude's column: its own log (VS claude/Claude.md). Its done ones of today also show in Done, with the spark.
	const cl = loadClaudeTasks(vault, d);
	const claudeView = t => {
		const c = cleanText(t.text);
		return { ...view({ id: `${t.path}:${t.line}`, path: t.path, line: t.line, raw: t.raw, done: t.done, text: c.text || t.text, spark: true, session: t.session, at: t.time }), key: t.id || `${t.path}:${t.line}` };
	};
	const claude = { exists: cl.exists, path: cl.file, open: cl.open.map(claudeView), done: cl.doneToday.map(claudeView), doneEarlier: cl.doneEarlier };

	// Done column: ticked through the board today (latest first), then lines ticked in today's plan, then "✅ today" marks.
	const tickKey = (p, b) => `${p}\u0000${b}`;
	const byKey = new Map();
	for (const n of notes) { for (const t of n.tasks) { if (t.done) { byKey.set(tickKey(t.path, t.body), { ...t, note: n.label }); } } }
	for (const t of claude.done) { const p = parseTaskLine(t.raw); if (p) { byKey.set(tickKey(t.path, p.body), t); } }
	const done = [], seen = new Set();
	const push = t => { if (t && !seen.has(t.id)) { seen.add(t.id); done.push(t); } };
	for (const k of ticks.slice().reverse()) { push(byKey.get(tickKey(k.path, k.body))); }
	if (isToday) { planDone.forEach(push); }
	for (const n of notes) { for (const t of n.tasks) { if (t.done && t.doneOn === today) { push({ ...t, note: n.label }); } } }
	claude.done.forEach(push);

	const planPath = planNote ? planNote.path : null;
	const open = notes
		.filter(n => n.path !== planPath)
		.map(n => ({ label: n.label, path: n.path, mtime: n.mtime, tasks: n.tasks.filter(t => !t.done).map(t => view({ ...t, note: n.label })) }))
		.filter(g => g.tasks.length)
		.sort((a, b) => b.mtime - a.mtime)
		.map(({ label, path: p, tasks }) => ({ label, path: p, tasks }));

	const openCount = open.reduce((n, g) => n + g.tasks.length, 0);
	// "Claude did this, check it": open tasks that an away job reported as done (~/.claude/away/claimed.json). Matched the way the
	// job recorded them: vault-relative file, the whole normalised line text equal to the claim (taskText.sameTask). The vault is never edited.
	const claimed = t => !t.done && Array.isArray(claims) && claims.some(c => c && c.vaultFile === toPosix(path.relative(vault, t.path)) && sameTask(t.raw, c.text));
	const mark = t => { t.claimed = claimed(t); return t; };
	const todayView = todayTasks.map(view).map(mark);
	open.forEach(g => g.tasks.forEach(mark));
	return {
		sounds: sounds !== false,
		ok: true,
		vault,
		day: today,
		longDay: longDate(d),
		plan: planNote ? { label: planNote.label, path: planNote.path, isToday, dayLabel: isToday ? 'today' : shortDay(best.day) } : null,
		progress,
		today: todayView,
		open,
		done: done.map(view),
		claude,
		counts: { today: todayTasks.length, open: openCount, done: done.length, claude: claude.open.length },
	};
}

/** The notes the page may name: those in the model we sent. Anything else is refused before any file is touched. */
function knownNotePaths(model) {
	if (!model || !model.ok) { return new Set(); }
	return new Set([...(model.plan ? [model.plan.path] : []), ...(model.claude && model.claude.exists ? [model.claude.path] : []), ...model.open.map(g => g.path), ...model.done.map(t => t.path)]);
}
const isKnownNote = (known, p) => typeof p === 'string' && known instanceof Set && known.has(p);

module.exports = { knownNotePaths, isKnownNote, buildBoard, scanVault, newestPlan, cleanText, timeOrder };
