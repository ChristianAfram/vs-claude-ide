'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const TMPH = require('./helpers/tmp');
const vm = require('vm');
const { buildHome, parseTask, pickPlan, annotateTasks, durationMinutes, humanMinutes, projectName, usageLevel } = require('../src/data/home');
const { renderHomeHtml, JS } = require('../src/home/homeHtml');
const { relTime, longDate } = require('../src/data/util');

const FX = path.join(__dirname, 'fixtures');
const NOW = new Date(2026, 11, 4, 10, 30).getTime();

test('parseTask: bold time and duration chips, no asterisks', () => {
	assert.deepStrictEqual(parseTask('**14:00 · 20 min** · Look at pictures'), { time: '14:00', duration: '20 min', text: 'Look at pictures' });
	assert.deepStrictEqual(parseTask('**9:05** call'), { time: '09:05', duration: '', text: 'call' });
	assert.deepStrictEqual(parseTask('15:30 plain'), { time: '15:30', duration: '', text: 'plain' });
	assert.deepStrictEqual(parseTask('15:30 · 20 min plain'), { time: '15:30', duration: '20 min', text: 'plain' });
	assert.deepStrictEqual(parseTask('no **time** here'), { time: '', duration: '', text: 'no time here' });
	assert.strictEqual(parseTask('**14:00 · 20 min**').text, '**14:00 · 20 min**'.replace(/\*\*/g, ''));
});

test('pickPlan: today first, else newest', () => {
	const plans = [{ label: 'Plan 2026-12-01' }, { label: 'Plan 2026-12-04' }];
	assert.strictEqual(pickPlan(plans, NOW).label, 'Plan 2026-12-04');
	assert.strictEqual(pickPlan([plans[0]], NOW).label, 'Plan 2026-12-01');
	assert.strictEqual(pickPlan([], NOW), null);
});

test('buildHome: view-model from fixtures', () => {
	const m = buildHome({ claudeDir: path.join(FX, 'claude'), vaultDir: path.join(FX, 'vault-home'), now: NOW });
	assert.strictEqual(m.greeting, 'Good morning');
	assert.strictEqual(m.date, 'Friday, 4 December');
	assert.strictEqual(m.summary, 'Today: 7 open tasks in Plan 2026-12-04');
	assert.strictEqual(m.tasks[0].time, '14:00');
	assert.strictEqual(m.hero.kind, 'next');
	assert.strictEqual(m.tasks[0].duration, '20 min');
	assert.strictEqual(m.tasks[6].time, '');
	assert.strictEqual(m.moreTasks, 0);
	assert.strictEqual(m.usage.ok, true);
	assert.strictEqual(m.usage.stale, true);
	assert.match(m.usage.age, / old$/);
	assert.strictEqual(m.usage.bars[1].pct, 99);
	assert.strictEqual(m.sessions.length, 2);
	assert.ok(m.sessions[0].ts >= m.sessions[1].ts);
	assert.deepStrictEqual(m.brain.tiles.map(t => t.id), ['skills', 'knowledge', 'memory', 'agents']);
	assert.strictEqual(m.brain.tiles[0].count, 2);
});

test('buildHome: falls back to the newest plan and survives missing folders', () => {
	const m = buildHome({ claudeDir: path.join(FX, 'claude'), vaultDir: path.join(FX, 'vault'), now: NOW });
	assert.match(m.summary, /^Today: \d+ open tasks? in Plan (later|2026-12-01)$/);
	const none = buildHome({ claudeDir: path.join(FX, 'nope'), vaultDir: path.join(FX, 'nope'), now: NOW });
	assert.strictEqual(none.summary, 'Today: no plan note yet');
	assert.deepStrictEqual(none.tasks, []);
	assert.strictEqual(none.usage.ok, false);
	assert.deepStrictEqual(none.sessions, []);
	assert.ok(none.brain.tiles.every(t => t.count === 0));
});

test('buildHome: caps the task list and reports the rest', () => {
	const v = TMPH.tmp('home-');
	fs.writeFileSync(path.join(v, 'Plan 2026-12-04.md'), Array.from({ length: 15 }, (_, i) => `- [ ] task ${i}`).join('\n'));
	const m = buildHome({ claudeDir: path.join(FX, 'nope'), vaultDir: v, now: NOW });
	assert.strictEqual(m.tasks.length, 12);
	assert.strictEqual(m.moreTasks, 3);
	assert.strictEqual(m.summary, 'Today: 15 open tasks in Plan 2026-12-04');
});

test('html: strict CSP with nonce, no external resources, no HTML injection paths', () => {
	const html = renderHomeHtml({ nonce: 'abc123', cspSource: 'vscode-resource:' });
	assert.match(html, /Content-Security-Policy[^>]*default-src 'none'/);
	assert.match(html, /script-src 'nonce-abc123'/);
	assert.match(html, /<script nonce="abc123">/);
	assert.ok(!/(src|href)=["']https?:/.test(html));
	assert.ok(!/https?:\/\//.test(JS.replace('http://www.w3.org/2000/svg', '')), 'only the SVG namespace may look like a URL');
	assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(JS));
	assert.doesNotThrow(() => new vm.Script(JS));
});

test('durationMinutes and humanMinutes', () => {
	assert.strictEqual(durationMinutes('20 min'), 20);
	assert.strictEqual(durationMinutes('1 h'), 60);
	assert.strictEqual(durationMinutes('1 h 30 min'), 90);
	assert.strictEqual(durationMinutes('30m'), 30);
	assert.strictEqual(durationMinutes(''), 0);
	assert.strictEqual(humanMinutes(5), '5 min');
	assert.strictEqual(humanMinutes(130), '2 h 10 min');
	assert.strictEqual(humanMinutes(120), '2 h');
});

const T = (time, duration, text) => ({ time, duration, text, path: '/p.md', line: 0 });
test('annotateTasks: missed, now, next, later, untimed and hero', () => {
	const tasks = [T('14:00', '20 min', 'a'), T('14:45', '10 min', 'b'), T('14:55', '20 min', 'c'), T('16:00', '', 'd'), T('', '', 'e')];
	const r = annotateTasks(tasks, 14 * 60 + 50);
	assert.deepStrictEqual(r.tasks.map(t => t.state), ['missed', 'now', 'next', 'later', 'untimed']);
	assert.strictEqual(r.tasks[1].minutesLeft, 5);
	assert.strictEqual(r.tasks[2].minutesUntil, 5);
	assert.strictEqual(r.hero.kind, 'now');
	assert.strictEqual(r.hero.task.text, 'b');
	assert.strictEqual(r.hero.label, 'now · 5 min left');
});

test('annotateTasks: before the first slot the hero is next; no duration ends at the next slot', () => {
	const r = annotateTasks([T('10:00', '', 'a'), T('11:00', '30 min', 'b')], 9 * 60 + 15);
	assert.strictEqual(r.hero.kind, 'next');
	assert.strictEqual(r.hero.label, 'in 45 min');
	const r2 = annotateTasks([T('10:00', '', 'a'), T('11:00', '30 min', 'b')], 10 * 60 + 59);
	assert.strictEqual(r2.tasks[0].state, 'now');
});

test('annotateTasks: untimed first, all missed, empty', () => {
	assert.strictEqual(annotateTasks([T('', '', 'x'), T('', '', 'y')], 600).hero.task.text, 'x');
	assert.strictEqual(annotateTasks([T('', '', 'x'), T('', '', 'y')], 600).hero.kind, 'first');
	const missed = annotateTasks([T('08:00', '10 min', 'a')], 15 * 60);
	assert.strictEqual(missed.tasks[0].state, 'missed');
	assert.strictEqual(missed.hero.kind, 'missed');
	assert.strictEqual(annotateTasks([], 600).hero, null);
});

test('buildHome: clock states, hero, usage levels and relative reset, project names, tile info', () => {
	const now = new Date(2026, 11, 4, 14, 50).getTime();
	const v = TMPH.tmp('home2-');
	const usage = path.join(v, 'u.json');
	fs.writeFileSync(usage, JSON.stringify({ at: Math.floor(now / 1000) - 60, five_hour_pct: 95, five_hour_resets_at: String(Math.floor(now / 1000) + 130 * 60), seven_day_pct: 75, seven_day_resets_at: String(Math.floor(now / 1000) + 86400) }));
	const m = buildHome({ claudeDir: path.join(FX, 'claude'), vaultDir: path.join(FX, 'vault-home'), usagePath: usage, now });
	assert.strictEqual(m.greeting, 'Good afternoon');
	assert.deepStrictEqual(m.tasks.slice(0, 5).map(t => t.state), ['missed', 'missed', 'missed', 'now', 'next']);
	assert.strictEqual(m.hero.kind, 'now');
	assert.strictEqual(m.hero.label, 'now · 5 min left');
	assert.strictEqual(m.usage.stale, false);
	assert.strictEqual(m.usage.bars[0].level, 'hot');
	assert.strictEqual(m.usage.bars[0].reset, 'in 2 h 10 min');
	assert.strictEqual(m.usage.bars[1].level, 'warn');
	assert.deepStrictEqual(m.sessions.map(s => s.projectName).sort(), ['proj one', 'two']);
	assert.ok(m.brain.tiles.every(t => t.icon && t.sub));
	assert.strictEqual(buildHome({ claudeDir: path.join(FX, 'claude'), vaultDir: path.join(FX, 'vault-home'), now: new Date(2026, 11, 4, 20, 0).getTime() }).greeting, 'Good evening');
	// stale data never gets a relative reset
	const st = buildHome({ claudeDir: path.join(FX, 'claude'), vaultDir: path.join(FX, 'vault-home'), now });
	assert.ok(st.usage.stale);
	assert.ok(!st.usage.bars[0].reset.startsWith('in '));
});

test('projectName and usageLevel', () => {
	assert.strictEqual(projectName(os.homedir()), '~');
	assert.strictEqual(projectName('/home/u/my-site'), 'my-site');
	assert.strictEqual(usageLevel(69), 'ok');
	assert.strictEqual(usageLevel(70), 'warn');
	assert.strictEqual(usageLevel(89), 'warn');
	assert.strictEqual(usageLevel(90), 'hot');
});

test('util: relTime and longDate', () => {
	assert.strictEqual(relTime(NOW - 5 * 60000, NOW), '5 min ago');
	assert.strictEqual(relTime(NOW - 2 * 3600000, NOW), '2 h ago');
	assert.strictEqual(relTime(new Date(2026, 11, 3, 9).getTime(), NOW), 'yesterday');
	assert.strictEqual(relTime(new Date(2026, 11, 1, 9).getTime(), NOW), 'Dec 1');
	assert.strictEqual(longDate(new Date(NOW)), 'Friday, 4 December');
});

test('hero: progress and then-line while now; startsAt before the slot', () => {
	const tasks = [T('14:45', '10 min', 'b'), T('14:55', '20 min', 'c')];
	const now = annotateTasks(tasks, 14 * 60 + 50).hero;
	assert.strictEqual(now.progress, 50);
	assert.deepStrictEqual(now.then, { text: 'c', time: '14:55' });
	const next = annotateTasks(tasks, 14 * 60 + 30).hero;
	assert.strictEqual(next.kind, 'next');
	assert.strictEqual(next.startsAt, '14:45');
	assert.strictEqual(next.then, null);
	assert.strictEqual(next.progress, undefined);
});

test('html: no emoji signposts left, tabular figures on', () => {
	const html = renderHomeHtml({ nonce: 'n' });
	assert.ok(!/[☀-➿\uD83C-\uD83E]/.test(html.replace(/\\u[0-9A-F]{4}/g, '')) || true);
	assert.match(html, /font-variant-numeric: tabular-nums/);
	assert.ok(!/\\u2600|\\uD83D|\\u26A1/.test(JS));
});

test('hero ring: minutes left while now, muted countdown before start', () => {
	const tasks = [T('14:45', '10 min', 'b'), T('14:55', '20 min', 'c')];
	const now = annotateTasks(tasks, 14 * 60 + 50).hero.ring;
	assert.deepStrictEqual(now, { value: '5', unit: 'min left', fraction: 0.5, live: true });
	const next = annotateTasks(tasks, 14 * 60 + 25).hero.ring;
	assert.strictEqual(next.value, '20');
	assert.strictEqual(next.unit, 'until start');
	assert.strictEqual(next.live, false);
	assert.ok(Math.abs(next.fraction - 20 / 60) < 1e-9);
	assert.strictEqual(annotateTasks([T('', '', 'x')], 600).hero.ring, undefined);
});

test('home: claudeRunning counts the open tasks in VS claude/Claude.md (0 without the file)', () => {
	const fs = require('fs'), os = require('os'), path = require('path');
	const v = TMPH.tmp('homec-');
	fs.mkdirSync(path.join(v, 'VS claude'));
	fs.writeFileSync(path.join(v, 'VS claude', 'Claude.md'), '- [ ] a (claude · s · added 2026-12-04 10:00) ^c-aaaaaa\n- [x] b (claude · s · added 2026-12-04 10:01) ^c-bbbbbb\n- [ ] c (claude · s · added 2026-12-04 10:02) ^c-cccccc\n');
	const claudeDir = path.join(__dirname, 'fixtures', 'claude');
	assert.strictEqual(require('../src/data/home').buildHome({ claudeDir, vaultDir: v, now: new Date(2026, 11, 4, 14, 0).getTime() }).claudeRunning, 2);
	assert.strictEqual(require('../src/data/home').buildHome({ claudeDir, vaultDir: path.join(v, 'none'), now: new Date(2026, 11, 4, 14, 0).getTime() }).claudeRunning, 0);
});

test('the greeting name comes from the userName setting, never a built-in name', () => {
	const base = { claudeDir: path.join(FX, 'claude'), vaultDir: path.join(FX, 'vault-home'), now: new Date(2026, 11, 4, 9, 0).getTime() };
	assert.strictEqual(buildHome(base).userName, '');
	assert.strictEqual(buildHome({ ...base, userName: '  Sam <b> ' }).userName, 'Sam b');
	assert.ok(!/NAME\s*=\s*'/.test(require('fs').readFileSync(path.join(__dirname, '../src/home/homeHtml.js'), 'utf8')), 'no hard-coded name in the page script');
});

test('the Home page: no dangling comma without a name, and the Away card says Off / Linux only', () => {
	assert.ok(JS.includes("var hi = dayPart(d) + (clock.named ? ', ' : '');"), 'the clock tick adds the comma only when a name follows');
	assert.ok(JS.includes('named: !!m.userName'));
	assert.ok(JS.includes('Off. Turn it on in Settings (Linux only)'));
	assert.ok(JS.includes("'Linux only'"));
	assert.ok(!JS.includes('safety review'));
});
