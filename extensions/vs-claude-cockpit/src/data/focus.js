'use strict';
// View-model of the Focus screen. Pure: reads the vault through the Tasks board model, never writes (the tick lives in taskWrite.js).
// One task at a time: the first open task of the board's Today column, in the board's order. Skipped tasks are remembered in memory only.
const { buildBoard } = require('./tasks');

/** Key that survives the line moving: the note and the task text. */
const skipKey = t => `${t.path}\u0000${t.raw.replace(/\r$/, '')}`;

const pageTask = t => ({ claimed: !!t.claimed, id: t.id, text: t.text, time: t.time || '', duration: t.duration || '', note: t.note || '', added: t.added || '', fromClaude: !!t.fromClaude });

/**
 * @param {{vaultDir?: string, now?: number, skipped?: Set<string>}} o  skipped: skipKey values (memory only)
 * @returns {{model: object, internal: Map<string, {path, line, raw}>, board?: object}}
 *   model.state: 'task' | 'win' (Today is all ticked) | 'noplan' | 'error'
 *   internal maps every id the page may name to the file position the host needs; the page never sees paths.
 */
function buildFocus({ vaultDir, now = Date.now(), skipped = new Set(), claims = [] } = {}) {
	const board = buildBoard({ vaultDir, now, claims });
	const internal = new Map();
	if (!board.ok) { return { model: { ok: false, state: 'error', error: board.error, message: board.message }, internal }; }

	const remember = t => internal.set(t.id, { path: t.path, line: t.line, raw: t.raw });
	const open = board.today.filter(t => !t.done);
	let list = open.filter(t => !skipped.has(skipKey(t)));
	let wrapped = false;
	if (!list.length && open.length) { list = open; wrapped = true; }   // all skipped: start the round again, the way a stack of cards does

	const suggestionOf = () => {
		const g = board.open.find(x => x.tasks.length);
		if (!g) { return null; }
		const t = g.tasks[0];
		remember(t);
		return { ...pageTask({ ...t, note: g.label }) };
	};
	const base = { ok: true, day: board.day, longDay: board.longDay, progress: board.progress, plan: board.plan ? { dayLabel: board.plan.dayLabel, isToday: board.plan.isToday } : null };

	if (!list.length) {
		return { model: { ...base, state: board.plan ? 'win' : 'noplan', task: null, remaining: 0, suggestion: suggestionOf() }, internal, board };
	}
	const cur = list[0];
	remember(cur);
	return {
		model: { ...base, state: 'task', task: pageTask(cur), remaining: open.length, skipped: wrapped ? 0 : open.length - list.length, wrapped, suggestion: null },
		internal, board,
	};
}

module.exports = { buildFocus, skipKey };
