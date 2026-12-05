'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { relTime, longDate, expandHome, stripMarkdown } = require('./util');
const { loadBrain } = require('./brain');
const { loadPlans, loadTasks } = require('./vault');
const { loadProjects } = require('./sessions');
const { loadUsage } = require('./usage');
const { loadClaudeTasks } = require('./claudeTasks');
const away = require('./away');
const { parseMeminfo } = require('./radar');

const MAX_TASKS = 12;
const TILE_IDS = ['skills', 'knowledge', 'memory', 'agents'];

const p2 = n => String(n).padStart(2, '0');
const isoDay = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

function greeting(d) {
	const h = d.getHours();
	return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/**
 * "**14:00 · 20 min** write the offer" -> { time: '14:00', duration: '20 min', text: 'write the offer' }.
 * Also accepts the time without asterisks. Asterisks never reach the screen.
 */
function parseTask(raw) {
	const s = String(raw || '').trim();
	const m = /^\*\*(\d{1,2}:\d{2})(?:\s*[·\-–]\s*([^*]+?))?\s*\*\*\s*(.*)$/.exec(s)
		|| /^(\d{1,2}:\d{2})(?:\s*[·\-–]\s*(\d+\s*(?:min|m|h|hr|u)\b))?\s+(.*)$/.exec(s);
	if (m) {
		const text = stripMarkdown(m[3]).replace(/^[·\-–]\s*/, '').trim();
		return { time: m[1].padStart(5, '0'), duration: (m[2] || '').trim(), text: text || stripMarkdown(s) };
	}
	return { time: '', duration: '', text: stripMarkdown(s) };
}

/** Today's plan note ("Plan ... YYYY-MM-DD") when present, else the newest plan. */
function pickPlan(plans, now) {
	const day = isoDay(new Date(now));
	return plans.find(p => p.label.includes(day)) || plans[0] || null;
}

function bar(label, pct, reset) {
	const p = Math.min(100, Math.max(0, pct ?? 0));
	return { label, pct: p, level: usageLevel(p), reset: reset || '' };
}

/** The quick cards under the hero: Focus (next task), Away inbox (finished jobs), Radar (PC memory), Brain (search box, page only). Never throws. */
function buildTools({ claudeDir, vaultDir, now, awayEnabled = false, awaySupportFn }) {
	const home = path.dirname(claudeDir);
	const out = { focus: { state: 'error', text: '' }, away: { review: 0, running: 0, queued: 0 }, radar: { ok: false } };
	try {
		const { buildFocus } = require('./focus');   // lazy: focus -> tasks -> home would be a circular load
		const m = buildFocus({ vaultDir, now }).model;
		out.focus = { state: m.state, text: m.task ? m.task.text : m.suggestion ? m.suggestion.text : '', remaining: m.remaining || 0 };
	} catch { /* the card says there is nothing to show */ }
	const sup = (awaySupportFn || require('./awaySupport').awaySupport)();
	if (!sup.supported) { out.away = { locked: true, unsupported: true, needsBwrap: /bwrap was not found/.test(sup.reason || ''), review: 0, running: 0, queued: 0 }; }
	else if (!awayEnabled) { out.away = { locked: true, review: 0, running: 0, queued: 0 }; }
	else try {
		const jobs = away.readJobs(home);
		out.away = { review: away.badgeCount(home), running: jobs.filter(j => j.status === 'running').length, queued: jobs.filter(j => j.status === 'queued' || /^waiting/.test(j.status)).length };
	} catch { /* keep zeros */ }
	try {
		let mi;
		try { mi = parseMeminfo(fs.readFileSync('/proc/meminfo', 'utf8')); } catch { mi = { MemTotal: require('os').totalmem(), MemAvailable: require('os').freemem() }; }   // no /proc (macOS, Windows): the os module
		if (mi.MemTotal) {
			const avail = mi.MemAvailable === undefined ? mi.MemFree || 0 : mi.MemAvailable, GB = 1024 ** 3;
			out.radar = { ok: true, usedPct: Math.round((1 - avail / mi.MemTotal) * 100), availGb: Math.round(avail / GB * 10) / 10, totalGb: Math.round(mi.MemTotal / GB), level: avail < 2 * GB ? 'hot' : avail < 4 * GB ? 'warn' : 'ok' };
		}
	} catch { /* no /proc: the card says so */ }
	return out;
}

function buildHome({ claudeDir, vaultDir, graphPath, usagePath, now = Date.now(), awayEnabled = false, userName = '', awaySupportFn } = {}) {
	const d = new Date(now);
	claudeDir = expandHome(claudeDir || '~/.claude');
	vaultDir = expandHome(vaultDir || '~/Notes');
	const plan = pickPlan(loadPlans(vaultDir), now);
	let tasks = [];
	if (plan) {
		const group = loadTasks(vaultDir).find(g => g.path === plan.path);
		tasks = group ? group.tasks.map(t => ({ ...parseTask(t.text), path: plan.path, line: t.line })) : [];
	}
	const nowMin = d.getHours() * 60 + d.getMinutes();
	const annotated = annotateTasks(tasks, nowMin);
	tasks = annotated.tasks;
	const tasksShown = tasks.slice(0, MAX_TASKS);
	const summary = plan
		? `Today: ${tasks.length} open ${tasks.length === 1 ? 'task' : 'tasks'} in ${plan.label}`
		: 'Today: no plan note yet';

	const u = loadUsage(usagePath || path.join(claudeDir, 'usage', 'latest.json'), now);
	const usage = u.ok
		? {
			ok: true, stale: u.stale, age: u.age,
			bars: [
				bar('5 hours', u.fiveHourPct, u.fiveResetMs && !u.stale ? (u.fiveResetMs > now ? `in ${humanMinutes((u.fiveResetMs - now) / 60000)}` : 'now') : u.fiveReset),
				bar('Week', u.weekPct, u.weekReset),
			],
		}
		: { ok: false, message: u.message };

	const sessions = [];
	for (const p of loadProjects(path.join(claudeDir, 'projects'))) {
		for (const s of p.sessions) {
			sessions.push({ id: s.id, file: s.file, title: s.title, cwd: p.path, project: p.label, projectName: projectName(p.path), ts: s.lastTs });
		}
	}
	sessions.sort((a, b) => b.ts - a.ts);
	const recent = sessions.slice(0, 7).map(s => ({ ...s, when: relTime(s.ts, now) }));

	const groups = Object.fromEntries(loadBrain(claudeDir).map(g => [g.id, g]));
	const tiles = TILE_IDS.map(id => ({ id, label: groups[id].label, count: groups[id].count, icon: TILE_INFO[id].icon, sub: TILE_INFO[id].sub }));
	const gp = graphPath ? expandHome(graphPath) : '';

	return {
		greeting: greeting(d),
		userName: String(userName || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40),
		date: longDate(d),
		summary,
		plan: plan ? { label: plan.label, path: plan.path } : null,
		tasks: tasksShown,
		hero: annotated.hero,
		moreTasks: tasks.length - tasksShown.length,
		tools: buildTools({ claudeDir, vaultDir, now, awayEnabled, awaySupportFn }),
		claudeRunning: loadClaudeTasks(vaultDir, d).open.length,
		usage,
		sessions: recent,
		brain: { tiles, mapAvailable: gp ? fs.existsSync(gp) : true },
	};
}

/** Minutes from "20 min", "1 h", "1 h 30 min", "30m". 0 when there is nothing to read. */
function durationMinutes(text) {
	const s = String(text || '').toLowerCase();
	const h = /(\d+(?:[.,]\d+)?)\s*(?:h|hr|u)\b/.exec(s);
	const m = /(\d+)\s*(?:m|min)\b/.exec(s);
	return Math.round((h ? parseFloat(h[1].replace(',', '.')) * 60 : 0) + (m ? parseInt(m[1], 10) : 0));
}

const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

function humanMinutes(min) {
	min = Math.max(0, Math.round(min));
	if (min < 60) { return `${min} min`; }
	const h = Math.floor(min / 60), r = min % 60;
	return r ? `${h} h ${r} min` : `${h} h`;
}

/**
 * Adds `state` to every task against the clock (nowMin = minutes since midnight):
 * 'missed' (slot over, still open), 'now', 'next' (first upcoming slot), 'later', 'untimed'.
 * A slot ends at start + duration; without a duration it ends at the next slot, else after 30 min.
 * Returns { tasks, hero } where hero is { kind: 'now'|'next'|'first'|'missed', task, label } or null.
 */
function annotateTasks(tasks, nowMin) {
	const timed = tasks.filter(t => t.time).map(t => ({ t, start: toMin(t.time) })).sort((a, b) => a.start - b.start);
	let nowSeen = false, nextSeen = false;
	const info = new Map();
	timed.forEach((x, i) => {
		const dur = durationMinutes(x.t.duration);
		const nextStart = timed.slice(i + 1).map(y => y.start).find(st => st > x.start);
		const end = x.start + (dur || (nextStart ? nextStart - x.start : 30));
		let state;
		if (nowMin >= end) { state = 'missed'; }
		else if (nowMin >= x.start && !nowSeen) { state = 'now'; nowSeen = true; }
		else if (nowMin >= x.start) { state = 'missed'; }
		else if (!nextSeen) { state = 'next'; nextSeen = true; }
		else { state = 'later'; }
		info.set(x.t, { state, start: x.start, end });
	});
	const out = tasks.map(t => {
		const i = info.get(t);
		return { ...t, state: i ? i.state : 'untimed', minutesLeft: i && i.state === 'now' ? i.end - nowMin : undefined, minutesUntil: i && i.state === 'next' ? i.start - nowMin : undefined, startMin: i ? i.start : undefined, endMin: i ? i.end : undefined };
	});
	let hero = null;
	const cur = out.find(t => t.state === 'now'), nxt = out.find(t => t.state === 'next');
	if (cur) {
		const progress = Math.min(100, Math.max(0, Math.round(((nowMin - cur.startMin) / (cur.endMin - cur.startMin)) * 100)));
		hero = { kind: 'now', task: cur, label: `now · ${humanMinutes(cur.minutesLeft)} left`, progress, then: nxt ? { text: nxt.text, time: nxt.time } : null, ring: ring(cur.minutesLeft, 'min left', 1 - progress / 100, true) };
	} else if (nxt) { hero = { kind: 'next', task: nxt, label: `in ${humanMinutes(nxt.minutesUntil)}`, startsAt: nxt.time, then: null, ring: ring(nxt.minutesUntil, 'until start', Math.min(1, nxt.minutesUntil / 60), false) }; }
	else {
		const open = out.find(t => t.state === 'untimed') || out[0];
		if (open) { hero = { kind: open.state === 'missed' ? 'missed' : 'first', task: open, label: open.state === 'missed' ? 'missed' : '' }; }
	}
	return { tasks: out, hero };
}

/** Countdown ring: centre text, small label, filled fraction (0..1) and whether the arc is live (accent) or muted. */
function ring(minutes, unit, fraction, live) {
	const m = Math.max(0, Math.round(minutes));
	return { value: m < 100 ? String(m) : humanMinutes(m).replace(/ min$/, '').replace(' h ', ':').replace(/ h$/, ' h'), unit, fraction: Math.min(1, Math.max(0, fraction)), live };
}

function projectName(cwd) {
	if (!cwd || cwd === os.homedir()) { return '~'; }
	return path.basename(cwd) || cwd;
}

const usageLevel = pct => (pct >= 90 ? 'hot' : pct >= 70 ? 'warn' : 'ok');

const TILE_INFO = {
	skills: { icon: 'skills', sub: "how-to's" },
	knowledge: { icon: 'knowledge', sub: 'reference' },
	memory: { icon: 'memory', sub: 'what Claude knows' },
	agents: { icon: 'agents', sub: 'helpers' },
};

module.exports = { buildHome, parseTask, pickPlan, greeting, annotateTasks, durationMinutes, humanMinutes, projectName, usageLevel };
