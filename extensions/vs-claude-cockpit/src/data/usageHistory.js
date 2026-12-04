'use strict';
// Data for the Usage screen: the status line's log (usage over time), message activity from the session files,
// and the view-model the page renders. Pure module (no vscode import). Read-only; session files are streamed.
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { safeRead, safeReaddir, hhmm } = require('./util');
const { parseUsage } = require('./usage');
const { decodeDirName } = require('./sessions');
const { shortPath } = require('./sessionIndex');

const DAY = 86400000;
const HOUR = 3600000;
const SERIES_DAYS = 7;
const DAILY_DAYS = 30;
const HEAT_DAYS = 90;
const GAP_MS = 3 * HOUR;            // a gap longer than this breaks the line instead of joining two windows
const RESET_DRIFT_MS = 10 * 60000;  // the reset time wobbles by seconds or a minute between polls; changes this small are the same reset
const MAX_POINTS = 900;
const MAX_PROJECTS = 8;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FULL_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const p2 = n => String(n).padStart(2, '0');
const startOfDay = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const dayLabel = ms => { const d = new Date(ms); return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* ---------- the usage log ---------- */

const num = v => { const n = Number(v); return v !== '' && v !== undefined && Number.isFinite(n) ? n : undefined; };
// The script writes local times without an offset ("2026-12-01T02:04"), which Date parses as local time.
const when = s => { const t = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s || '') ? Date.parse(s) : NaN; return Number.isFinite(t) ? t : 0; };

/**
 * Parses log.csv (time,five_hour_pct,five_hour_resets,seven_day_pct,seven_day_resets).
 * Rows that do not parse are skipped. Returns points sorted by time: { t, five, fiveReset, week, weekReset } (ms; "?" gives undefined).
 */
function parseUsageLog(text) {
	if (typeof text !== 'string') { return []; }
	const out = [];
	for (const line of text.split(/\r?\n/)) {
		const c = line.trim().split(',');
		if (c.length < 4) { continue; }
		const t = when(c[0]);
		if (!t) { continue; }
		const five = num(c[1]), week = num(c[3]);
		if (five === undefined && week === undefined) { continue; }
		out.push({ t, five, fiveReset: when(c[2]), week, weekReset: when(c[4]) });
	}
	return out.sort((a, b) => a.t - b.t);
}

function loadUsageLog(file) { return parseUsageLog(safeRead(file)); }

/**
 * When did the window that a point belongs to end? Reset moments inside [from, to] where the reset time moved to a new window.
 * The reset time drifts by a minute between polls (13:59 / 14:00), so a change under 10 minutes is not a reset,
 * and resets closer than 10 minutes to each other count once.
 */
function findResets(points, key, from, to) {
	const out = [];
	for (let i = 1; i < points.length; i++) {
		const prev = points[i - 1], cur = points[i];
		if (!prev[key] || !cur[key] || Math.abs(cur[key] - prev[key]) < RESET_DRIFT_MS) { continue; }
		// The old window ended at prev's reset time; if that is after this point (clock skew), use this point's time.
		const at = prev[key] <= cur.t ? prev[key] : cur.t;
		if (at < from || at > to) { continue; }
		if (out.length && Math.abs(at - out[out.length - 1]) < RESET_DRIFT_MS) { continue; }
		out.push(at);
	}
	return out;
}

function thin(points, max) {
	if (points.length <= max) { return points; }
	const step = points.length / max, out = [];
	for (let i = 0; i < max; i++) { out.push(points[Math.floor(i * step)]); }
	if (out[out.length - 1] !== points[points.length - 1]) { out.push(points[points.length - 1]); }
	return out;
}

/** The model of chart 1. state: 'missing' (no log), 'few' (fewer than 2 points in the window) or 'ok'. */
function buildSeries(allPoints, now) {
	const from = now - SERIES_DAYS * DAY, to = now;
	const base = { from, to, weekStart: null, segments: [], resets: { five: [], week: [] }, count: 0 };
	if (!allPoints.length) { return { ...base, state: 'missing', message: 'The status line writes a point about once a minute while Claude Code runs.', summary: 'No usage history to chart.' }; }
	const recent = allPoints.filter(p => p.t >= from && p.t <= to + 60000);
	// The chart starts at the latest weekly reset; older samples are not drawn (display only, the log is never touched).
	const weekStart = findResets(recent, 'weekReset', from, to).pop() ?? null;
	const inWin = weekStart === null ? recent : recent.filter(p => p.t >= weekStart);
	base.weekStart = weekStart;
	if (inWin.length < (weekStart === null ? 2 : 1)) {
		return { ...base, count: inWin.length, state: 'few', message: 'The chart needs at least two points in the last 7 days.', summary: 'Not enough usage history to chart.' };
	}
	const pts = thin(inWin, MAX_POINTS);
	const segments = [];
	let cur = [];
	for (const p of pts) {
		if (cur.length && p.t - cur[cur.length - 1].t > GAP_MS) { segments.push(cur); cur = []; }
		cur.push({ t: p.t, five: p.five, week: p.week });
	}
	if (cur.length) { segments.push(cur); }
	const resets = { five: findResets(inWin, 'fiveReset', from, to), week: weekStart === null ? [] : [weekStart] };
	const maxFive = Math.max(...inWin.map(p => p.five ?? 0));
	const last = inWin[inWin.length - 1];
	const summary = `Usage ${weekStart === null ? 'over the last 7 days' : 'this week, since the weekly reset'}, ${plural(inWin.length, 'point', 'points')}. Latest: 5 hours ${last.five ?? '?'}%, week ${last.week ?? '?'}%. `
		+ `The 5-hour figure peaked at ${maxFive}%. ${plural(resets.five.length, '5-hour reset', '5-hour resets')} and ${plural(resets.week.length, 'weekly reset', 'weekly resets')} in this period.`;
	return { ...base, weekStart, state: 'ok', segments, resets, count: inWin.length, summary };
}

/* ---------- activity from the session files ---------- */

const TS_RE = /"timestamp":"([^"]+)"/;
const CWD_RE = /"cwd":"((?:[^"\\]|\\.)*)"/;
const MSGID_RE = /"id":"(msg_[^"]+)"/;

/**
 * One streaming pass over one session file: the timestamps (ms) of assistant messages newer than `cutoff`.
 * Only the raw line text is tested; no line is parsed as JSON. Streaming copies the pattern in sessionIndex.js:
 * sub-agent (sidechain) lines are left out and a message id that repeats counts once.
 */
async function scanFile(file, cutoff) {
	const e = { cwd: undefined, times: [] };
	const seen = new Set();
	const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
	for await (const line of rl) {
		if (!line.includes('"type":"assistant"') || line.includes('"isSidechain":true')) { continue; }
		const t = TS_RE.exec(line);
		const ms = t ? Date.parse(t[1]) : 0;
		if (!ms) { continue; }
		if (!e.cwd) { const c = CWD_RE.exec(line); if (c) { try { e.cwd = JSON.parse('"' + c[1] + '"'); } catch { /* skip */ } } }
		if (ms < cutoff) { continue; }
		const id = MSGID_RE.exec(line);
		if (id) { if (seen.has(id[1])) { continue; } seen.add(id[1]); }
		e.times.push(ms);
	}
	return e;
}

/**
 * Activity entries for every ~/.claude/projects/<dir>/*.jsonl: [{ dirName, cwd, times:[ms] }] (last 90 days).
 * `cache` (a Map) keeps each file's entry until its mtime or size changes; a file untouched for 90 days is not opened.
 * A missing folder gives []. One unreadable file is skipped.
 */
async function scanActivity(projectsDir, cache, now = Date.now()) {
	const cutoff = startOfDay(now) - HEAT_DAYS * DAY;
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
	for (const f of files) {
		try {
			const st = fs.statSync(f.file);
			if (st.mtimeMs < cutoff) { continue; }
			const key = `${st.mtimeMs}:${st.size}`;
			const hit = cache && cache.get(f.file);
			let entry;
			if (hit && hit.key === key) { entry = hit.entry; }
			else { entry = { dirName: f.dirName, ...(await scanFile(f.file, cutoff)) }; if (cache) { cache.set(f.file, { key, entry }); } }
			if (entry.times.length) { out.push(entry); }
		} catch { /* unreadable or vanished file: skip it */ }
	}
	return out;
}

/** Monday-first row index for a Date: Mon 0 ... Sun 6. */
const row = d => (d.getDay() + 6) % 7;

/**
 * Pure: turns entries into the three activity charts.
 * daily: 30 days ending today; heat: 7 (Mon..Sun) x 24 hours over the last 90 days; projects: top of this week (today and the 6 days before).
 */
function buildActivity(entries, now = Date.now()) {
	const today = startOfDay(now);
	const dailyStart = today - (DAILY_DAYS - 1) * DAY, weekStart = today - (SERIES_DAYS - 1) * DAY, heatStart = today - (HEAT_DAYS - 1) * DAY;
	const counts = new Map();
	const heat = Array.from({ length: 7 }, () => new Array(24).fill(0));
	const projects = new Map();
	let heatTotal = 0;
	for (const e of entries || []) {
		const label = shortPath(e.cwd || decodeDirName(e.dirName || ''));
		for (const ms of e.times) {
			if (ms < heatStart || ms > now + HOUR) { continue; }
			const d = new Date(ms);
			heat[row(d)][d.getHours()]++; heatTotal++;
			if (ms >= dailyStart) { const k = dayKey(ms); counts.set(k, (counts.get(k) || 0) + 1); }
			if (ms >= weekStart) { projects.set(label, (projects.get(label) || 0) + 1); }
		}
	}
	const daily = [];
	for (let i = 0; i < DAILY_DAYS; i++) {
		const d = new Date(dailyStart); d.setDate(d.getDate() + i);
		const ts = d.getTime();
		daily.push({ ts, label: dayLabel(ts), short: `${d.getDate()} ${MONTHS[d.getMonth()]}`, count: counts.get(dayKey(ts)) || 0, today: dayKey(ts) === dayKey(today) });
	}
	const dailyTotal = daily.reduce((s, d) => s + d.count, 0);
	const busiest = daily.reduce((b, d) => (d.count > b.count ? d : b), daily[0]);
	const heatMax = Math.max(0, ...heat.map(r => Math.max(...r)));
	let peak = { r: 0, h: 0, n: 0 };
	heat.forEach((r, ri) => r.forEach((n, h) => { if (n > peak.n) { peak = { r: ri, h, n }; } }));
	const top = [...projects.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
	const projList = top.slice(0, MAX_PROJECTS).map(([label, count]) => ({ label, count }));
	const weekTotal = top.reduce((s, p) => s + p[1], 0);
	return {
		daily: {
			items: daily, total: dailyTotal, max: Math.max(0, ...daily.map(d => d.count)),
			summary: dailyTotal ? `Claude messages per day, last 30 days: ${dailyTotal} in total. Busiest day ${busiest.label} with ${busiest.count}. Today so far: ${daily[daily.length - 1].count}.` : 'No Claude messages in the last 30 days.',
		},
		heat: {
			rows: heat.map((r, ri) => ({ day: DAYS[(ri + 1) % 7], full: FULL_DAYS[(ri + 1) % 7], hours: r })), max: heatMax, total: heatTotal, days: HEAT_DAYS,
			summary: heatTotal ? `When you work, last ${HEAT_DAYS} days, ${heatTotal} messages by weekday and hour. Busiest slot: ${FULL_DAYS[(peak.r + 1) % 7]} at ${p2(peak.h)}:00 with ${peak.n}.` : `No Claude messages in the last ${HEAT_DAYS} days.`,
		},
		projects: {
			items: projList, total: weekTotal, more: Math.max(0, top.length - projList.length),
			summary: projList.length ? `Top projects this week by messages: ${projList.map(p => `${p.label} ${p.count}`).join(', ')}.` : 'No Claude messages this week.',
		},
	};
}

/* ---------- the header ---------- */

function untilText(ms) {
	const min = Math.round(ms / 60000);
	if (min < 60) { return `${Math.max(1, min)} min`; }
	const h = Math.floor(min / 60), m = min % 60;
	if (h < 24) { return m ? `${h} h ${m} min` : `${h} h`; }
	const d = Math.floor(h / 24);
	return `${d} d ${h % 24} h`;
}

const levelOf = pct => (pct >= 95 ? 'high' : pct >= 80 ? 'warn' : 'ok');

function resetText(resetMs, now) {
	if (!resetMs) { return { reset: '', note: '' }; }
	const d = new Date(resetMs);
	const sameDay = d.toDateString() === new Date(now).toDateString();
	const reset = sameDay ? hhmm(d) : `${DAYS[d.getDay()]} ${hhmm(d)}`;
	return resetMs > now ? { reset, note: `in ${untilText(resetMs - now)}`, passed: false } : { reset, note: `${untilText(now - resetMs)} ago`, passed: true };
}

function buildHeader(usage, now) {
	if (!usage || !usage.ok) { return { ok: false, message: (usage && usage.message) || 'No usage file at ~/.claude/usage/latest.json' }; }
	const five = resetText(usage.fiveResetMs, now);
	const weekMs = usage.weekResetMs;
	const week = resetText(weekMs, now);
	const g = (id, label, pct, r) => ({ id, label, pct: pct === undefined ? null : Math.max(0, Math.min(100, Math.round(pct))), level: pct === undefined ? 'ok' : levelOf(pct), reset: r.reset, resetNote: r.note, resetPassed: !!r.passed });
	return {
		ok: true, stale: usage.stale, age: usage.age,
		gauges: [g('five', '5 hours', usage.fiveHourPct, five), g('week', 'Week', usage.weekPct, week)],
		summary: `5 hours: ${usage.fiveHourPct ?? '?'}%${five.reset ? `, resets ${five.reset}` : ''}. Week: ${usage.weekPct ?? '?'}%${week.reset ? `, resets ${week.reset}` : ''}.${usage.stale ? ` Stale: this data is ${usage.age}.` : ''}`,
	};
}

/**
 * The whole model for the page. `activity` is null while the scan still runs (the page shows placeholders for charts 2 to 4).
 * `usageText` is the content of latest.json (undefined when missing).
 */
function buildUsageModel({ usageText, points, activityEntries, now = Date.now() }) {
	const usage = parseUsage(usageText, now);
	if (usage.ok) {
		// latest.json also carries the week's reset time; parseUsage keeps only the formatted text, so read it again.
		try { const j = JSON.parse(usageText); const w = Number(j.seven_day_resets_at); usage.weekResetMs = Number.isFinite(w) && w > 0 ? w * 1000 : 0; } catch { usage.weekResetMs = 0; }
	}
	const header = buildHeader(usage, now);
	const series = buildSeries(points || [], now);
	const loading = activityEntries === null || activityEntries === undefined;
	const activity = loading ? { loading: true } : { loading: false, ...buildActivity(activityEntries, now) };
	const meta = header.ok ? (header.stale ? `Stale: data is ${header.age}` : `Updated ${header.age.replace(/ old$/, ' ago')}`) : 'No current numbers';
	return { ok: true, now, meta, header, series, activity };
}

module.exports = { parseUsageLog, loadUsageLog, buildSeries, findResets, scanActivity, scanFile, buildActivity, buildHeader, buildUsageModel, SERIES_DAYS, DAILY_DAYS, HEAT_DAYS };
