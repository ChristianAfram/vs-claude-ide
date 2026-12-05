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

const WARN_PCT = 80, ERROR_PCT = 95;

/** Colour level for the status bar item: 'error' at 95% or more, 'warning' at 80% or more (either limit), else 'neutral'. The tooltip names each high limit and when it resets. Pure: takes the result of parseUsage. */
function usageSeverity(u) {
	if (!u || !u.ok) { return { level: 'neutral', background: undefined, tooltip: (u && u.message) || '' }; }
	const limits = [
		{ name: '5-hour limit', pct: u.fiveHourPct, reset: u.fiveReset ? `resets at ${u.fiveReset}` : '' },
		{ name: 'Weekly limit', pct: u.weekPct, reset: u.weekReset ? `resets ${u.weekReset}` : '' },
	];
	const top = Math.max(...limits.map(l => (l.pct === undefined ? -1 : l.pct)));
	const level = top >= ERROR_PCT ? 'error' : top >= WARN_PCT ? 'warning' : 'neutral';
	const high = limits.filter(l => l.pct !== undefined && l.pct >= WARN_PCT);
	const lines = high.map(l => `${l.name} is at ${l.pct}%` + (l.reset ? `, ${l.reset}` : ''));
	const tooltip = lines.concat(u.rows.map(r => r.label)).join('\n');
	const background = level === 'error' ? 'statusBarItem.errorBackground' : level === 'warning' ? 'statusBarItem.warningBackground' : undefined;
	return { level, background, tooltip };
}

function loadUsage(file, now) {
	return parseUsage(safeRead(file), now);
}

module.exports = { parseUsage, loadUsage, usageSeverity, STALE_MS, WARN_PCT, ERROR_PCT };
