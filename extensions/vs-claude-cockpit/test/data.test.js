'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const P = require('./helpers/platform');
const { loadBrain, parseFrontmatterDescription } = require('../src/data/brain');
const { parseUsage, loadUsage } = require('../src/data/usage');
const { loadPlans, loadTasks, appendTask } = require('../src/data/vault');
const { parseTimersJson, parseTimersPlain, loadTimers } = require('../src/data/timers');
const { loadProjects, summarizeSession, renderSummary, resumeCommand, decodeDirName } = require('../src/data/sessions');
const { firstSentence, formatWhen, truncate } = require('../src/data/util');

const FX = path.join(__dirname, 'fixtures');
const CLAUDE = path.join(FX, 'claude');
const VAULT = path.join(FX, 'vault');
const tmp = () => T.tmp('cockpit-');

test('brain: groups, skills, synced skipped, secrets skipped', () => {
	const g = Object.fromEntries(loadBrain(CLAUDE).map(x => [x.id, x]));
	assert.deepStrictEqual(g.skills.items.map(i => i.label), ['alpha', 'beta']);
	assert.strictEqual(g.skills.items[0].description, 'Does alpha things.');
	assert.strictEqual(g.skills.items[1].description, 'Folded beta text spans two lines.');
	assert.strictEqual(g.soul.count, 1);
	assert.strictEqual(g.memory.count, 2);
	assert.strictEqual(g.agents.count, 1);
	assert.deepStrictEqual(g.hooks.items.map(i => i.label), ['guard.sh']);
});

test('brain: knowledge folders are tree nodes, only .md, no secret names', () => {
	const k = loadBrain(CLAUDE).find(x => x.id === 'knowledge');
	assert.strictEqual(k.count, 3);
	assert.strictEqual(k.items[0].label, 'sub');
	assert.strictEqual(k.items[0].children[0].label, 'deep');
	assert.ok(!JSON.stringify(k).includes('api-token'));
});

test('brain: missing folder gives empty groups with empty text, no crash', () => {
	const g = loadBrain(path.join(FX, 'does-not-exist'));
	assert.strictEqual(g.length, 6);
	assert.ok(g.every(x => x.count === 0 && x.emptyText));
	assert.match(g.find(x => x.id === 'skills').emptyText, /No skills found in ~\/\.claude\/skills/);
});

test('frontmatter: description limits to 80 chars via firstSentence', () => {
	assert.strictEqual(parseFrontmatterDescription('no frontmatter'), '');
	assert.strictEqual(parseFrontmatterDescription('---\ndescription: "Quoted. Two."\n---'), 'Quoted. Two.');
	assert.ok(firstSentence('x'.repeat(200), 80).length <= 80);
});

test('usage: fresh numbers are live', () => {
	const now = 1796316401 * 1000 + 5 * 60000;
	const u = loadUsage(path.join(CLAUDE, 'usage/latest.json'), now);
	assert.ok(u.ok && !u.stale);
	assert.strictEqual(u.fiveHourPct, 30);
	assert.strictEqual(u.weekPct, 99);
	assert.match(u.rows[0].label, /^5 hours: 30%, resets \d\d:\d\d$/);
	assert.match(u.rows[1].label, /^Week: 99%, resets /);
	assert.strictEqual(u.rows[2].label, 'Data age: 5 min');
	assert.strictEqual(u.statusText, '5h 30% · week 99%');
});

test('usage: older than 30 minutes is stale and says so', () => {
	const now = 1796316401 * 1000 + 3 * 3600 * 1000;
	const u = loadUsage(path.join(CLAUDE, 'usage/latest.json'), now);
	assert.ok(u.stale);
	assert.match(u.statusText, /\(stale\)$/);
	assert.match(u.rows[2].label, /Data age: 3 h \(stale/);
});

test('usage: missing, broken and empty files', () => {
	assert.strictEqual(loadUsage(path.join(FX, 'nope.json')).ok, false);
	assert.strictEqual(parseUsage('{{').ok, false);
	assert.strictEqual(parseUsage('{}').ok, false);
	assert.ok(parseUsage('{"five_hour_pct":1,"seven_day_pct":2}').stale);
});

test('vault: plans newest first, nested', () => {
	const plans = loadPlans(VAULT);
	assert.deepStrictEqual(plans.map(p => p.label).sort(), ['Plan 2026-12-01', 'Plan later']);
});

test('vault: open tasks grouped by note, nested folders, skips .obsidian and Files', () => {
	const groups = loadTasks(VAULT);
	const byLabel = Object.fromEntries(groups.map(g => [g.label, g]));
	assert.deepStrictEqual(Object.keys(byLabel).sort(), ['Notes/Nested/Deep', 'Plan 2026-12-01']);
	assert.deepStrictEqual(byLabel['Notes/Nested/Deep'].tasks.map(t => [t.text, t.line]), [['nested one', 1], ['indented two', 2]]);
	assert.strictEqual(byLabel['Plan 2026-12-01'].tasks.length, 1);
});

test('vault: missing vault gives nothing', () => {
	assert.deepStrictEqual(loadTasks(path.join(FX, 'none')), []);
	assert.deepStrictEqual(loadPlans(path.join(FX, 'none')), []);
});

test('vault: appendTask creates folder and file, then only appends', () => {
	const v = tmp();
	const f = appendTask(v, '  buy   milk ', new Date(2026, 11, 4));
	assert.strictEqual(path.relative(v, f), path.join('VS claude', 'Tasks.md'));
	appendTask(v, 'second', new Date(2026, 11, 5));
	const text = fs.readFileSync(f, 'utf8');
	assert.match(text, /- \[ \] buy milk \(added 2026-12-04\)\n- \[ \] second \(added 2026-12-05\)\n$/);
	// existing file without trailing newline is never rewritten
	const v2 = tmp(); fs.mkdirSync(path.join(v2, 'VS claude'));
	fs.writeFileSync(path.join(v2, 'VS claude', 'Tasks.md'), 'old line');
	appendTask(v2, 'x', new Date(2026, 11, 4));
	assert.ok(fs.readFileSync(path.join(v2, 'VS claude', 'Tasks.md'), 'utf8').startsWith('old line\n- [ ] x'));
	assert.throws(() => appendTask(v, '   '));
});

test('timers: json, plain fallback, none', async () => {
	const j = parseTimersJson(fs.readFileSync(path.join(FX, 'timers.json'), 'utf8'));
	assert.strictEqual(j.length, 2);
	assert.strictEqual(j[1].nextMs, 0);
	assert.strictEqual(parseTimersJson('garbage'), undefined);
	assert.strictEqual(parseTimersPlain(fs.readFileSync(path.join(FX, 'timers.txt'), 'utf8'))[0].unit, 'a.timer');
	assert.strictEqual((await loadTimers(async a => (a.includes('--output=json') ? 'nope' : fs.readFileSync(path.join(FX, 'timers.txt'), 'utf8')))).length, 1);
	assert.deepStrictEqual(await loadTimers(async () => undefined), []);
	assert.deepStrictEqual(await loadTimers(async () => '[]'), []);
});

test('sessions: projects, labels, ordering, cwd path', () => {
	const projects = loadProjects(path.join(CLAUDE, 'projects'));
	assert.deepStrictEqual(projects.map(p => p.path), ['/home/u/two', '/home/u/proj one']);
	const one = projects[1].sessions[0];
	assert.strictEqual(one.title, 'Latest synthetic title');
	assert.strictEqual(one.id, 'aaaa1111');
	const two = projects[0].sessions[0];
	assert.strictEqual(two.aiTitle, undefined);
	assert.strictEqual(two.title.length, 60);
	assert.ok(two.title.startsWith('No title here, this first message'));
});

test('sessions: missing projects folder, decode fallback', () => {
	assert.deepStrictEqual(loadProjects(path.join(FX, 'none')), []);
	assert.strictEqual(decodeDirName('-home-u-x'), '/home/u/x');
});

test('sessions: large file reads head and tail only and still finds latest title', () => {
	const d = tmp(); const pd = path.join(d, '-home-u-big'); fs.mkdirSync(pd);
	const lines = [JSON.stringify({ type: 'user', cwd: '/home/u/big', timestamp: '2026-12-01T10:00:00Z', message: { role: 'user', content: 'start' } })];
	const filler = JSON.stringify({ type: 'attachment', pad: 'x'.repeat(1000) });
	for (let i = 0; i < 2000; i++) { lines.push(filler); }
	lines.push(JSON.stringify({ type: 'ai-title', aiTitle: 'Tail title' }));
	lines.push(JSON.stringify({ type: 'assistant', timestamp: '2026-12-02T11:00:00Z', message: { role: 'assistant', content: [] } }));
	fs.writeFileSync(path.join(pd, 's1.jsonl'), lines.join('\n') + '\n');
	const [p] = loadProjects(d);
	assert.strictEqual(p.sessions[0].title, 'Tail title');
	assert.strictEqual(p.sessions[0].lastTs, Date.parse('2026-12-02T11:00:00Z'));
});

test('sessions: summary counts and markdown', async () => {
	const sum = await summarizeSession(path.join(CLAUDE, 'projects/-home-u-proj-one/aaaa1111.jsonl'));
	assert.strictEqual(sum.title, 'Latest synthetic title');
	assert.strictEqual(sum.users, 2);
	assert.strictEqual(sum.assistants, 2);
	const md = renderSummary(sum);
	assert.match(md, /^# Latest synthetic title/);
	assert.match(md, /- first synthetic question/);
	assert.match(md, /claude --resume aaaa1111/);
	assert.ok(!md.includes('tool_result'));
});

test('sessions: summary of a file without ai-title falls back to first message', async () => {
	const sum = await summarizeSession(path.join(CLAUDE, 'projects/-home-u-proj-two/bbbb2222.jsonl'));
	assert.strictEqual(sum.title, undefined);
	assert.match(renderSummary(sum), /^# No title here/);
});

test('resume command quotes paths with spaces', { skip: P.posix('the resume command is a POSIX shell line') }, () => {
	assert.strictEqual(resumeCommand('/home/u/two', 'abc'), 'cd /home/u/two && claude --resume abc');
	assert.strictEqual(resumeCommand('/home/u/proj one', 'abc'), "cd '/home/u/proj one' && claude --resume abc");
});

test('resume command on Windows is a PowerShell line: single quotes doubled, ";" between the commands', () => {
	assert.deepStrictEqual([resumeCommand('C:\\Users\\u\\it\'s here', 'abc', 'win32'), resumeCommand('/home/u/two', 'abc', 'linux')],
		["Set-Location -LiteralPath 'C:\\Users\\u\\it''s here'; claude --resume abc", 'cd /home/u/two && claude --resume abc']);
});

test('sessions: the summary neutralises images and raw HTML from the session text, so its Markdown preview loads nothing from the web', () => {
	const md = renderSummary({ id: 'x1', title: 'look ![t](https://evil.example/t.png)', cwd: '/home/u/p', users: 1, assistants: 0, userMessages: ['<img src="https://evil.example/a.png"> and ![a](https://evil.example/b.png)'] });
	assert.ok(!/(^|[^\\])!\[/m.test(md) && !/<img/i.test(md), md);
});

test('util: formatWhen', () => {
	const now = new Date(2026, 11, 4, 15, 0).getTime();
	assert.strictEqual(formatWhen(new Date(2026, 11, 4, 14, 2).getTime(), now), 'today 14:02');
	assert.strictEqual(formatWhen(new Date(2026, 11, 3, 9, 0).getTime(), now), 'Dec 3');
	assert.strictEqual(truncate('a  b', 10), 'a b');
});
