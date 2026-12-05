'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const T = require('./helpers/tmp');
const army = require('../src/data/crabArmy');

const FX = path.join(__dirname, 'fixtures', 'crab-army');
const NOW = Date.parse('2026-12-05T10:00:00Z');
const lines = name => fs.readFileSync(path.join(FX, name), 'utf8').split('\n');

/** Builds a fake home: each entry is { name: fixture, session, sub?: fixture, ageSec, parent? } and gets its mtime set to NOW - age. */
function makeHome(entries) {
	const home = T.tmp('crab-');
	const proj = path.join(home, '.claude', 'projects', '-home-dev-Projects-demo-shop');
	fs.mkdirSync(proj, { recursive: true });
	for (const e of entries) {
		let file;
		if (e.sub) {
			const d = path.join(proj, e.session, 'subagents');
			fs.mkdirSync(d, { recursive: true });
			file = path.join(d, 'agent-' + e.id + '.jsonl');
			if (e.meta) { fs.writeFileSync(path.join(d, 'agent-' + e.id + '.meta.json'), JSON.stringify(e.meta)); }
		} else { file = path.join(proj, e.session + '.jsonl'); }
		fs.copyFileSync(path.join(FX, e.fixture), file);
		const t = (NOW - e.ageSec * 1000) / 1000;
		fs.utimesSync(file, t, t);
	}
	return home;
}

test('summarizeTail: working edit has a pending tool, usage and the last tool target', () => {
	const s = army.summarizeTail(lines('main-working.jsonl'));
	assert.deepStrictEqual({ tool: s.tool, pending: s.pending, endTurn: s.endTurn, usage: s.usage, calls: s.toolCalls, cwd: s.cwd },
		{ tool: { name: 'Edit', target: 'src/cart.js' }, pending: true, endTurn: false, usage: { input: 5, cacheRead: 84000, cacheWrite: 900, output: 150 }, calls: 2, cwd: '/home/dev/Projects/demo-shop' });
});

test('summarizeTail: a finished turn, a failed result, an api error and an interrupt', () => {
	const pick = n => { const s = army.summarizeTail(lines(n)); return { pending: s.pending, endTurn: s.endTurn, err: s.lastResultError, api: s.apiError, intr: s.interrupted }; };
	assert.deepStrictEqual(pick('main-done.jsonl'), { pending: false, endTurn: true, err: false, api: false, intr: false });
	assert.deepStrictEqual(pick('main-failed-tool.jsonl'), { pending: false, endTurn: false, err: true, api: false, intr: false });
	assert.deepStrictEqual(pick('main-api-error.jsonl'), { pending: false, endTurn: false, err: false, api: true, intr: false });
	assert.deepStrictEqual(pick('main-interrupted.jsonl'), { pending: false, endTurn: false, err: true, api: false, intr: true });
});

test('summarizeTail survives a torn first line and junk, and still finds the last tool', () => {
	const s = army.summarizeTail(lines('torn.jsonl'));
	assert.deepStrictEqual({ tool: s.tool, pending: s.pending }, { tool: { name: 'WebSearch', target: 'pixel crab sprites' }, pending: true });
});

test('statusOf: the rules', () => {
	const sum = n => army.summarizeTail(lines(n));
	const st = (n, idle, subs) => army.statusOf(sum(n), idle * 1000, subs).status;
	assert.deepStrictEqual({
		editFresh: st('main-working.jsonl', 3), editWaiting: st('main-waiting.jsonl', 20), editVeryOld: st('main-waiting.jsonl', 400),
		afterResult: st('main-working-done-call.jsonl', 10), done: st('main-done.jsonl', 5), failedFresh: st('main-failed-tool.jsonl', 5), failedIdle: st('main-failed-tool.jsonl', 120),
		api: st('main-api-error.jsonl', 5), interrupted: st('main-interrupted.jsonl', 5), parentOfLiveSubs: st('main-spawning.jsonl', 60, 2), parentNoSubs: st('main-spawning.jsonl', 60, 0),
	}, {
		editFresh: 'working', editWaiting: 'waiting', editVeryOld: 'failed', afterResult: 'working', done: 'done', failedFresh: 'working', failedIdle: 'failed',
		api: 'failed', interrupted: 'done', parentOfLiveSubs: 'working', parentNoSubs: 'working',
	});
});

test('contextOf: 200k window, switches to 1M when usage passes 200k, null without usage', () => {
	assert.deepStrictEqual(army.contextOf({ input: 5, cacheRead: 84000, cacheWrite: 900, output: 1 }), { used: 84905, window: 200000, pct: 42 });
	assert.deepStrictEqual(army.contextOf({ input: 5, cacheRead: 300000, cacheWrite: 0, output: 1 }), { used: 300005, window: 1000000, pct: 30 });
	assert.strictEqual(army.contextOf(null), null);
});

test('armyFromHome groups subagents under their parent session and counts statuses', () => {
	const S = 'aaaaaaaa-1111';
	const home = makeHome([
		{ fixture: 'main-spawning.jsonl', session: S, ageSec: 30 },
		{ fixture: 'sub-working.jsonl', session: S, sub: true, id: 'a1', ageSec: 4, meta: { description: 'Write cart tests', agentType: 'builder' } },
		{ fixture: 'sub-done.jsonl', session: S, sub: true, id: 'a2', ageSec: 20, meta: { description: 'Write cart styles', agentType: 'builder', finished: true } },
		{ fixture: 'main-waiting.jsonl', session: 'bbbbbbbb-2222', ageSec: 25 },
		{ fixture: 'main-done.jsonl', session: 'cccccccc-3333', ageSec: 600 },
	]);
	const a = army.armyFromHome({ home, now: NOW });
	assert.deepStrictEqual(a.formations.map(f => ({ id: f.id, main: f.main && f.main.status, subs: f.subs.map(c => [c.name, c.status, c.tool && c.tool.name]) })), [
		{ id: 'bbbbbbbb-2222', main: 'waiting', subs: [] },
		{ id: S, main: 'working', subs: [['Write cart tests', 'working', 'Write'], ['Write cart styles', 'done', null]] },
		{ id: 'cccccccc-3333', main: 'done', subs: [] },
	]);
	assert.deepStrictEqual(a.summary, { crabs: 5, sessions: 3, working: 2, waiting: 1, done: 2, failed: 0 });
});

test('run time: running crabs count up to now, finished crabs stop at their last record', () => {
	const home = makeHome([{ fixture: 'main-working.jsonl', session: 's1', ageSec: 5 }, { fixture: 'main-done.jsonl', session: 's2', ageSec: 300 }]);
	const f = Object.fromEntries(army.armyFromHome({ home, now: NOW }).formations.map(x => [x.id, x.main]));
	assert.deepStrictEqual({ running: f.s1.runMs, finished: f.s2.runMs }, { running: NOW - Date.parse('2026-12-05T09:00:00Z'), finished: 15000 });
});

test('files older than 30 minutes are not opened; only the visible window shows', () => {
	const home = makeHome([{ fixture: 'main-done.jsonl', session: 'old', ageSec: 31 * 60 }, { fixture: 'main-done.jsonl', session: 'fresh', ageSec: 29 * 60 }]);
	assert.deepStrictEqual(army.armyFromHome({ home, now: NOW }).formations.map(f => f.id), ['fresh']);
});

test('only the tail is read: a 5 MB transcript is summarized from the last bytes', () => {
	const home = T.tmp('crab-big-');
	const proj = path.join(home, '.claude', 'projects', 'p');
	fs.mkdirSync(proj, { recursive: true });
	const file = path.join(proj, 'big.jsonl');
	const filler = JSON.stringify({ type: 'user', timestamp: '2026-12-05T09:00:00Z', message: { role: 'user', content: 'x'.repeat(1000) } }) + '\n';
	fs.writeFileSync(file, filler.repeat(5000) + fs.readFileSync(path.join(FX, 'main-waiting.jsonl'), 'utf8'));
	const t = (NOW - 20000) / 1000; fs.utimesSync(file, t, t);
	const t0 = process.hrtime.bigint();
	const { lines: ls, size } = army.readTailLines(file);
	const ms = Number(process.hrtime.bigint() - t0) / 1e6;
	assert.ok(size > 5e6 && ls.join('\n').length <= army.TAIL_BYTES, 'tail is bounded');
	assert.ok(ms < 200, 'tail read took ' + ms + ' ms');
	const c = army.armyFromHome({ home, now: NOW }).formations[0].main;
	assert.deepStrictEqual({ status: c.status, tool: c.tool.name }, { status: 'waiting', tool: 'Write' });
});

test('an empty or missing projects folder gives an empty army', () => {
	assert.deepStrictEqual(army.armyFromHome({ home: T.tmp('crab-none-'), now: NOW }).summary, { crabs: 0, sessions: 0, working: 0, waiting: 0, done: 0, failed: 0 });
});
