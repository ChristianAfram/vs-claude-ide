'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const P = require('./helpers/platform');
const vm = require('vm');
const { parseUsageLog, buildSeries, findResets, scanActivity, buildActivity, buildUsageModel } = require('../src/data/usageHistory');
const { renderUsageHtml, JS } = require('../src/usage/usageHtml');

const tmp = () => T.tmp('usage-');
const NOW = new Date(2026, 11, 4, 18, 0).getTime();           // Fri 4 Dec 2026, 18:00 local
const L = (d, h, m) => new Date(2026, 11, d, h, m).getTime();
const iso = (d, h, m) => `2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
const HEAD = 'time,five_hour_pct,five_hour_resets,seven_day_pct,seven_day_resets\n';

test('parseUsageLog: reads rows, skips the header, bad rows and rows without numbers', () => {
	const txt = HEAD + [
		`${iso(4, 9, 0)},10,${iso(4, 12, 0)},50,${iso(8, 14, 0)}`,
		'garbage line',
		`${iso(4, 9, 5)},12.5,${iso(4, 12, 0)},50,${iso(8, 14, 0)}`,
		`not-a-time,1,x,2,y`,
		`${iso(4, 9, 6)},?,?,?,?`,
		`${iso(4, 8, 59)},9,${iso(4, 12, 0)},49,`,
	].join('\n');
	const p = parseUsageLog(txt);
	assert.strictEqual(p.length, 3);
	assert.deepStrictEqual(p.map(x => x.five), [9, 10, 12.5]);          // sorted by time
	assert.strictEqual(p[1].t, L(4, 9, 0));
	assert.strictEqual(p[1].fiveReset, L(4, 12, 0));
	assert.strictEqual(p[0].weekReset, 0);
	assert.deepStrictEqual(parseUsageLog(undefined), []);
	assert.deepStrictEqual(parseUsageLog(''), []);
});

test('findResets: a changed reset time marks the end of the old window', () => {
	const pts = parseUsageLog(HEAD + [
		`${iso(4, 9, 0)},70,${iso(4, 10, 0)},50,${iso(8, 14, 0)}`,
		`${iso(4, 9, 30)},80,${iso(4, 10, 0)},50,${iso(8, 14, 0)}`,
		`${iso(4, 11, 0)},3,${iso(4, 16, 0)},51,${iso(8, 14, 0)}`,
	].join('\n'));
	assert.deepStrictEqual(findResets(pts, 'fiveReset', L(4, 0, 0), NOW), [L(4, 10, 0)]);
	assert.deepStrictEqual(findResets(pts, 'weekReset', L(4, 0, 0), NOW), []);
});

test('findResets: reset times that drift by a minute are one reset, and nearby resets count once', () => {
	const rows = [];
	for (let m = 0; m < 6; m++) { rows.push(`${iso(4, 9, m)},${10 + m},${iso(4, 10, 0)},50,${iso(8, m % 2 ? 14 : 13, m % 2 ? 0 : 59)}`); }   // weekly reset wobbles 13:59 / 14:00
	rows.push(`${iso(4, 11, 0)},3,${iso(4, 16, 0)},51,${iso(8, 14, 0)}`);
	rows.push(`${iso(4, 11, 1)},4,${iso(4, 16, 3)},51,${iso(8, 14, 0)}`);       // 16:00 -> 16:03 is drift, not a reset
	rows.push(`${iso(4, 16, 5)},5,${iso(4, 21, 0)},52,${iso(8, 14, 0)}`);       // a real new window
	const pts = parseUsageLog(HEAD + rows.join('\n'));
	assert.deepStrictEqual(findResets(pts, 'weekReset', L(4, 0, 0), NOW), []);
	assert.deepStrictEqual(findResets(pts, 'fiveReset', L(4, 0, 0), NOW), [L(4, 10, 0), L(4, 16, 3)]);
	// two flips of the reset time inside ten minutes give one marker
	const flip = parseUsageLog(HEAD + [`${iso(4, 9, 0)},1,${iso(4, 10, 0)},5,x`, `${iso(4, 9, 1)},2,${iso(4, 15, 0)},5,x`, `${iso(4, 9, 2)},3,${iso(4, 10, 0)},5,x`].join('\n'));
	assert.strictEqual(findResets(flip, 'fiveReset', L(4, 0, 0), NOW).length, 1);
});

test('buildSeries: missing log, one point and a real series', () => {
	assert.strictEqual(buildSeries([], NOW).state, 'missing');
	const one = parseUsageLog(HEAD + `${iso(4, 9, 0)},10,${iso(4, 12, 0)},50,${iso(8, 14, 0)}`);
	assert.strictEqual(buildSeries(one, NOW).state, 'few');
	const old = parseUsageLog(HEAD + [`${iso(1, 9, 0)},10,${iso(1, 12, 0)},50,x`, `${iso(1, 9, 5)},11,${iso(1, 12, 0)},50,x`].join('\n'));
	assert.strictEqual(buildSeries(old, new Date(2026, 11, 20).getTime()).state, 'few');   // both points older than 7 days
	const rows = [];
	for (let m = 0; m < 60; m += 10) { rows.push(`${iso(4, 9, m)},${m},${iso(4, 12, 0)},50,${iso(8, 14, 0)}`); }
	for (let m = 0; m < 30; m += 10) { rows.push(`${iso(4, 15, m)},${m},${iso(4, 20, 0)},51,${iso(8, 14, 0)}`); }
	const s = buildSeries(parseUsageLog(HEAD + rows.join('\n')), NOW);
	assert.strictEqual(s.state, 'ok');
	assert.strictEqual(s.count, 9);
	assert.strictEqual(s.segments.length, 2);                        // a gap over 90 minutes breaks the line
	assert.deepStrictEqual(s.resets.five, [L(4, 12, 0)]);
	assert.match(s.summary, /9 points/);
	assert.match(s.summary, /peaked at 50%/);
});

test('buildSeries: the chart starts at the latest weekly reset and drops older samples', () => {
	const rows = [];
	for (let m = 0; m < 30; m += 10) { rows.push(`${iso(2, 10, m)},${m},${iso(2, 15, 0)},80,${iso(4, 14, 0)}`); }          // old week
	for (let m = 0; m < 30; m += 10) { rows.push(`${iso(4, 14, 5 + m)},${m},${iso(4, 19, 0)},2,${iso(11, 14, 0)}`); }      // after the reset
	const s = buildSeries(parseUsageLog(HEAD + rows.join('\n')), NOW);
	assert.strictEqual(s.state, 'ok');
	assert.strictEqual(s.weekStart, L(4, 14, 0));
	assert.deepStrictEqual(s.resets.week, [L(4, 14, 0)]);
	assert.strictEqual(s.count, 3);
	assert.ok(s.segments.flat().every(p => p.t >= L(4, 14, 0)));
	// a reset only minutes ago: one point is enough, the chart still starts at the reset
	const fresh = [`${iso(4, 17, 50)},80,${iso(4, 19, 0)},90,${iso(4, 17, 58)}`, `${iso(4, 17, 59)},1,${iso(4, 23, 0)},1,${iso(11, 17, 58)}`];
	const f = buildSeries(parseUsageLog(HEAD + fresh.join('\n')), NOW);
	assert.strictEqual(f.state, 'ok');
	assert.strictEqual(f.weekStart, L(4, 17, 58));
	assert.strictEqual(f.count, 1);
});

test('buildSeries: a long log is thinned but keeps the last point', () => {
	const pts = [];
	for (let i = 0; i < 3000; i++) { pts.push({ t: NOW - (3000 - i) * 60000, five: i % 100, week: 5, fiveReset: 0, weekReset: 0 }); }
	const s = buildSeries(pts, NOW);
	const flat = s.segments.flat();
	assert.ok(flat.length <= 901 && flat.length > 500);
	assert.strictEqual(s.count, 3000);
});

function sessionFile(dir, name, lines) {
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(path.join(dir, name + '.jsonl'), lines.map(l => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n');
}
const asst = (ts, id, extra) => ({ type: 'assistant', cwd: '/home/u/proj', timestamp: new Date(ts).toISOString(), message: { id, role: 'assistant', content: [] }, ...extra });
const user = ts => ({ type: 'user', timestamp: new Date(ts).toISOString(), message: { role: 'user', content: 'hello' } });

test('scanActivity: counts assistant messages once, skips user lines, sidechains and bad lines; missing folder is empty', async () => {
	assert.deepStrictEqual(await scanActivity(path.join(tmp(), 'nope'), new Map(), NOW), []);
	const root = tmp();
	sessionFile(path.join(root, '-home-u-proj'), 's1', [
		user(L(4, 9, 0)), asst(L(4, 9, 1), 'msg_1'), asst(L(4, 9, 1), 'msg_1'),              // same id twice: once
		asst(L(4, 9, 2), 'msg_2', { isSidechain: true }), 'not json at all', asst(L(3, 22, 30), 'msg_3'),
	]);
	sessionFile(path.join(root, '-home-u-other'), 's2', [asst(L(2, 10, 0), 'msg_4', { cwd: '/home/u/other' })]);
	const e = await scanActivity(root, new Map(), NOW);
	assert.strictEqual(e.length, 2);
	const proj = e.find(x => x.dirName === '-home-u-proj');
	assert.deepStrictEqual(proj.times.sort(), [L(3, 22, 30), L(4, 9, 1)].sort());
	assert.strictEqual(proj.cwd, '/home/u/proj');
});

test('scanActivity: cache is reused until the file changes', async () => {
	const root = tmp(), cache = new Map();
	const dir = path.join(root, '-home-u-proj');
	sessionFile(dir, 's1', [asst(L(4, 9, 0), 'msg_1')]);
	assert.strictEqual((await scanActivity(root, cache, NOW))[0].times.length, 1);
	const first = cache.get(path.join(dir, 's1.jsonl'));
	await scanActivity(root, cache, NOW);
	assert.strictEqual(cache.get(path.join(dir, 's1.jsonl')), first);       // same entry object: not read again
	sessionFile(dir, 's1', [asst(L(4, 9, 0), 'msg_1'), asst(L(4, 9, 5), 'msg_2')]);
	assert.strictEqual((await scanActivity(root, cache, NOW))[0].times.length, 2);
});

test('buildActivity: daily bars, today, heat by local weekday and hour, top projects of the week', () => {
	const entries = [
		{ dirName: '-home-u-a', cwd: '/home/u/a', times: [L(4, 9, 0), L(4, 9, 30), L(4, 10, 0), L(3, 22, 0), L(1, 9, 15)] },
		{ dirName: '-home-u-b', cwd: '/home/u/b', times: [L(4, 9, 5)] },
		{ dirName: '-home-u-old', cwd: '/home/u/old', times: [new Date(2026, 10, 10, 12, 0).getTime()] },   // 24 days ago: daily yes, week no
	];
	const a = buildActivity(entries, NOW);
	assert.strictEqual(a.daily.items.length, 30);
	const last = a.daily.items[29];
	assert.ok(last.today);
	assert.strictEqual(last.count, 4);                                        // Dec 4: three from a, one from b
	assert.strictEqual(a.daily.items.filter(d => d.today).length, 1);
	assert.strictEqual(a.daily.items[28].count, 1);                           // Dec 3
	assert.strictEqual(a.daily.total, 7);                                     // 5 from a, 1 from b, 1 from old
	assert.strictEqual(a.heat.rows.length, 7);
	assert.strictEqual(a.heat.rows[0].day, 'Mon');
	assert.strictEqual(a.heat.rows[4].day, 'Fri');                            // Dec 4 2026 is a Friday
	assert.strictEqual(a.heat.rows[4].hours[9], 3);                           // 9:00, 9:30 from a and 9:05 from b
	assert.strictEqual(a.heat.rows[4].hours[10], 1);
	assert.strictEqual(a.heat.rows[3].hours[22], 1);                          // Thu 3 Dec 22:00
	assert.strictEqual(a.heat.max, 3);
	assert.deepStrictEqual(a.projects.items.map(p => [p.label, p.count]), [['/home/u/a', 5], ['/home/u/b', 1]]);
	assert.match(a.heat.summary, /Friday at 09:00 with 3/);
	assert.match(a.daily.summary, /last 30 days/);
	assert.match(a.projects.summary, /a 5/);
});

test('buildActivity: no entries gives empty summaries, and a message from the future is ignored', () => {
	const a = buildActivity([], NOW);
	assert.strictEqual(a.daily.total, 0);
	assert.match(a.daily.summary, /No Claude messages/);
	assert.deepStrictEqual(a.projects.items, []);
	const f = buildActivity([{ dirName: '-x', cwd: '/x', times: [NOW + 5 * 86400000] }], NOW);
	assert.strictEqual(f.daily.total, 0);
});

test('buildUsageModel: live, stale, missing and loading', () => {
	const at = Math.floor((NOW - 120000) / 1000);
	const fresh = JSON.stringify({ at, five_hour_pct: 18, five_hour_resets_at: String(Math.floor(L(4, 20, 0) / 1000)), seven_day_pct: '2', seven_day_resets_at: String(Math.floor(L(8, 14, 0) / 1000)) });
	const m = buildUsageModel({ usageText: fresh, points: [], activityEntries: [], now: NOW });
	assert.strictEqual(m.header.ok, true);
	assert.strictEqual(m.header.stale, false);
	assert.deepStrictEqual(m.header.gauges.map(g => [g.id, g.pct, g.reset]), [['five', 18, '20:00'], ['week', 2, 'Tue 14:00']]);
	assert.strictEqual(m.header.gauges[0].resetNote, 'in 2 h');
	assert.strictEqual(m.series.state, 'missing');
	assert.strictEqual(m.activity.loading, false);
	assert.match(m.meta, /^Updated 2 min ago$/);
	const old = buildUsageModel({ usageText: JSON.stringify({ at: Math.floor((NOW - 3 * 3600000) / 1000), five_hour_pct: 90, five_hour_resets_at: String(Math.floor(L(4, 16, 0) / 1000)), seven_day_pct: '97', seven_day_resets_at: '0' }), points: [], activityEntries: null, now: NOW });
	assert.strictEqual(old.header.stale, true);
	assert.match(old.header.age, /3 h old/);
	assert.match(old.meta, /^Stale/);
	assert.strictEqual(old.header.gauges[0].resetPassed, true);              // the 16:00 reset is already behind us
	assert.strictEqual(old.header.gauges[0].level, 'warn');
	assert.strictEqual(old.header.gauges[1].level, 'high');
	assert.strictEqual(old.activity.loading, true);
	assert.match(old.header.summary, /Stale/);
	const none = buildUsageModel({ usageText: undefined, points: [], activityEntries: [], now: NOW });
	assert.strictEqual(none.header.ok, false);
	assert.match(none.header.message, /No usage file/);
});

test('the page: strict CSP with a nonce, parses, builds charts in a fake DOM-less check, no HTML injection', () => {
	const html = renderUsageHtml({ nonce: 'abc123' });
	assert.match(html, /default-src 'none'; style-src 'nonce-abc123'; script-src 'nonce-abc123'/);
	assert.ok(!/<script(?![^>]*nonce)/.test(html));
	assert.ok(!/style="/.test(html));
	new vm.Script(JS);
	assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|eval\(|new Function/.test(JS), 'strings go in as text only');
	for (const w of ['role', 'aria-label', 'aria-describedby', 'tabindex', 'prefers-reduced-motion']) { assert.ok((JS + html).includes(w), w); }
});

test('the module writes nothing and reads only the allowed places', () => {
	for (const f of ['../src/data/usageHistory.js', '../src/usage/register.js', '../src/usage/usageHtml.js']) {
		const src = fs.readFileSync(path.join(__dirname, f), 'utf8');
		assert.deepStrictEqual(src.match(/writeFile|appendFile|unlink|rmSync|rename|mkdirSync|copyFile/g) || [], [], f);
	}
});

test('top projects show the home folder as ~ (never the raw home path)', { skip: P.posix('os.homedir() on Windows reads USERPROFILE, not HOME') }, () => {
	const prev = process.env.HOME;
	process.env.HOME = '/home/u';
	try {
		const t = new Date(2026, 11, 4, 9, 0).getTime();
		const a = buildActivity([
			{ cwd: '/home/u/Projects/vs-claude', times: [t, t] },
			{ cwd: '/home/u', times: [t] },
			{ dirName: '-home-u-notes', times: [t] },
		], NOW);
		const labels = a.projects.items.map(p => p.label);
		assert.deepStrictEqual(labels.slice(0, 2), ['~/Projects/vs-claude', '~']);
		assert.ok(labels.every(l => !l.startsWith('/home/u')), labels.join(','));
		assert.doesNotMatch(a.projects.summary, /\/home\/u/);
	} finally { if (prev === undefined) { delete process.env.HOME; } else { process.env.HOME = prev; } }
});
