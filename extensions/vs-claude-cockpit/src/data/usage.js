'use strict';
const { safeRead, formatReset, hhmm } = require('./util');

const STALE_MS = 30 * 60 * 1000;

function ageText(ms) {
	const min = Math.max(0, Math.round(ms / 60000));
	return min < 60 ? `${min} min` : `${Math.round(min / 6) / 10} h`;
}

const num = v => { const n = Number(v); return Number.isFinite(n) ? n : undefined; };

/** Returns { ok, stale, fiveHourPct, weekPct, rows:[{label}], statusText } or { ok:false, message }. */
function parseUsage(text, now = Date.now()) {
	if (text === undefined) { return { ok: false, message: 'No usage file at ~/.claude/usage/latest.json' }; }
	let j;
	try { j = JSON.parse(text); } catch { return { ok: false, message: 'Usage file is not valid JSON' }; }
	const five = num(j.five_hour_pct), week = num(j.seven_day_pct), at = num(j.at);
	if (five === undefined && week === undefined) { return { ok: false, message: 'Usage file has no numbers yet' }; }
	const ageMs = at === undefined ? Infinity : now - at * 1000;
	const stale = ageMs > STALE_MS;
	const fiveReset = num(j.five_hour_resets_at), weekReset = num(j.seven_day_resets_at);
	const rows = [
		{ label: `5 hours: ${five ?? '?'}%` + (fiveReset ? `, resets ${hhmm(new Date(fiveReset * 1000))}` : '') },
		{ label: `Week: ${week ?? '?'}%` + (weekReset ? `, resets ${formatReset(weekReset * 1000, now)}` : '') },
		{ label: at === undefined ? 'Data age: unknown (stale)' : `Data age: ${ageText(ageMs)}` + (stale ? ' (stale, not live)' : '') },
	];
	const statusText = `5h ${five ?? '?'}% · week ${week ?? '?'}%` + (stale ? ' (stale)' : '');
	return {
		ok: true, stale, fiveHourPct: five, weekPct: week, rows, statusText,
		fiveResetMs: fiveReset ? fiveReset * 1000 : 0,
		fiveReset: fiveReset ? hhmm(new Date(fiveReset * 1000)) : '',
		weekReset: weekReset ? formatReset(weekReset * 1000, now) : '',
		age: at === undefined ? 'unknown age' : ageText(ageMs) + ' old',
	};
}

function loadUsage(file, now) {
	return parseUsage(safeRead(file), now);
}

module.exports = { parseUsage, loadUsage, STALE_MS };
