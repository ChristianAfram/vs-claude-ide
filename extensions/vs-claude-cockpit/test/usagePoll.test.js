'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const T = require('./helpers/tmp');
const { pollOnce, startPoller, parseCredentials, parseResponse } = require('../src/data/usagePoll');
const { loadUsage } = require('../src/data/usage');

const NOW = Date.UTC(2026, 11, 5, 10, 0, 0);
const GOOD = { five_hour: { utilization: 42.5, resets_at: '2026-12-05T13:00:00+00:00' }, seven_day: { utilization: 7, resets_at: '2026-12-09T08:00:00+00:00' } };
const cred = (over = {}) => JSON.stringify({ claudeAiOauth: { accessToken: 'tok-SECRET', expiresAt: NOW + 3600e3, ...over } });
const home = (credText) => { const d = T.tmp('poll-'); if (credText !== undefined) { fs.writeFileSync(path.join(d, '.credentials.json'), credText); } return d; };
const reply = (status, body) => async () => ({ status, json: async () => { if (body === undefined) { throw new Error('no json'); } return body; } });
const status = d => fs.readFileSync(path.join(d, 'usage', 'poll-status.txt'), 'utf8').trim();

test('a good answer writes latest.json in the shape the Usage screen reads, plus a log row and ok status', async () => {
	const d = home(cred());
	let seen;
	const r = await pollOnce({ claudeDir: d, now: () => NOW, fetchFn: async (url, init) => { seen = { url, init }; return reply(200, GOOD)(); } });
	assert.deepStrictEqual(r, { ok: true, note: 'ok' });
	assert.strictEqual(seen.url, 'https://api.anthropic.com/api/oauth/usage');
	assert.strictEqual(seen.init.headers.Authorization, 'Bearer tok-SECRET');
	assert.strictEqual(seen.init.redirect, 'error');
	const j = JSON.parse(fs.readFileSync(path.join(d, 'usage', 'latest.json'), 'utf8'));
	assert.deepStrictEqual(j, { at: NOW / 1000, five_hour_pct: 42.5, five_hour_resets_at: String(Date.UTC(2026, 11, 5, 13) / 1000), seven_day_pct: '7', seven_day_resets_at: String(Date.UTC(2026, 11, 9, 8) / 1000) });
	const u = loadUsage(path.join(d, 'usage', 'latest.json'), NOW);
	assert.ok(u.ok && !u.stale && u.fiveHourPct === 42.5 && u.weekPct === 7);
	const rows = fs.readFileSync(path.join(d, 'usage', 'log.csv'), 'utf8').trim().split('\n');
	assert.strictEqual(rows[0], 'time,five_hour_pct,five_hour_resets,seven_day_pct,seven_day_resets');
	assert.strictEqual(rows.length, 2);
	assert.match(rows[1], /^\d{4}-\d\d-\d\dT\d\d:\d\d,42\.5,\d{4}-\d\d-\d\dT\d\d:\d\d,7,\d{4}-\d\d-\d\dT\d\d:\d\d$/);
	assert.match(status(d), / ok$/);
	assert.ok(!fs.readFileSync(path.join(d, 'usage', 'poll-status.txt'), 'utf8').includes('SECRET'));
});

test('log.csv gets at most one row per minute; latest.json fresher than 2 minutes means no request at all', async () => {
	const d = home(cred());
	const f = reply(200, GOOD);
	const lj = path.join(d, 'usage', 'latest.json'), log = path.join(d, 'usage', 'log.csv');
	const rowCount = () => fs.readFileSync(log, 'utf8').trim().split('\n').length - 1;
	const setAge = (file, secondsBeforeNow) => { const t = new Date(NOW - secondsBeforeNow * 1000); fs.utimesSync(file, t, t); };
	await pollOnce({ claudeDir: d, now: () => NOW, fetchFn: f });
	assert.strictEqual(rowCount(), 1);
	setAge(lj, 600); setAge(log, 30);                                   // latest.json is old, the last row is 30 s old
	await pollOnce({ claudeDir: d, now: () => NOW, fetchFn: f });
	assert.strictEqual(rowCount(), 1);
	setAge(lj, 600); setAge(log, 90);                                   // last row is 90 s old
	await pollOnce({ claudeDir: d, now: () => NOW, fetchFn: f });
	assert.strictEqual(rowCount(), 2);
	let calls = 0;
	setAge(lj, 10);                                                     // the status line wrote it 10 s ago
	const r = await pollOnce({ claudeDir: d, now: () => NOW, fetchFn: async () => { calls++; return f(); } });
	assert.strictEqual(calls, 0); assert.strictEqual(r.ok, true);
});

test('quiet failures: no file, no token, expired, 401, 500, no answer, bad body; old data stays', async () => {
	const keep = home(cred());
	fs.mkdirSync(path.join(keep, 'usage')); fs.writeFileSync(path.join(keep, 'usage', 'latest.json'), '{"keep":1}\n');
	const old = new Date(NOW - 3600e3); fs.utimesSync(path.join(keep, 'usage', 'latest.json'), old, old);
	const cases = [
		[home(), reply(200, GOOD), /no credentials found/, { keychain: async () => undefined }],
		[home('{}'), reply(200, GOOD), /no token/],
		[home(cred({ expiresAt: NOW - 1000 })), reply(200, GOOD), /token expired/],
		[home(cred()), reply(401), /token rejected \(HTTP 401\)/],
		[home(cred()), reply(500), /failed \(HTTP 500\)/],
		[home(cred()), async () => { throw new Error('offline'); }, /no answer/],
		[home(cred()), reply(200), /not understood/],
		[home(cred()), reply(200, { five_hour: { utilization: 150, resets_at: 'x' }, seven_day: { utilization: 1, resets_at: 'x' } }), /out of range/],
		[home(cred()), reply(200, { five_hour: { utilization: 1, resets_at: 'nope' }, seven_day: { utilization: 1, resets_at: 'x' } }), /not parseable/],
		[keep, reply(500), /HTTP 500/],
	];
	for (const [d, fetchFn, re, extra] of cases) {
		const r = await pollOnce({ claudeDir: d, now: () => NOW, fetchFn, ...extra });
		assert.strictEqual(r.ok, false); assert.match(r.note, re); assert.match(status(d), re);
		assert.ok(!fs.existsSync(path.join(d, 'usage', 'log.csv')));
	}
	assert.strictEqual(fs.readFileSync(path.join(keep, 'usage', 'latest.json'), 'utf8'), '{"keep":1}\n');
});

test('the macOS keychain text is used when there is no credentials file', async () => {
	const d = home();
	const r = await pollOnce({ claudeDir: d, now: () => NOW, keychain: async () => cred(), fetchFn: reply(200, GOOD) });
	assert.strictEqual(r.ok, true);
});

test('parseCredentials and parseResponse', () => {
	assert.deepStrictEqual(parseCredentials(cred()), { token: 'tok-SECRET', expiresAtMs: NOW + 3600e3 });
	assert.strictEqual(parseCredentials('nope'), undefined);
	assert.strictEqual(parseCredentials(JSON.stringify({ claudeAiOauth: { accessToken: '' } })), undefined);
	assert.deepStrictEqual(parseCredentials(JSON.stringify({ claudeAiOauth: { accessToken: 'a' } })), { token: 'a', expiresAtMs: 0 });
	assert.deepStrictEqual(parseResponse({ five_hour: { utilization: '10', resets_at: '2026-12-05T13:00:00Z' }, seven_day: { utilization: 0, resets_at: '2026-12-09T08:00:00Z' } }), { five: 10, week: 0, r5: Date.UTC(2026, 11, 5, 13) / 1000, r7: Date.UTC(2026, 11, 9, 8) / 1000 });
	assert.ok(parseResponse(null).error);
});

test('startPoller: first poll after the delay, then on the interval, never overlapping, stoppable, honours enabled()', async () => {
	const timers = [];
	const setTimer = (fn, ms) => { const t = { fn, ms, cleared: false }; timers.push(t); return t; };
	const clearTimer = t => { if (t) { t.cleared = true; } };
	const d = home(cred());
	let calls = 0, on = true, release;
	const fetchFn = async () => { calls++; if (release) { await new Promise(r => { release = r; }); } return reply(200, GOOD)(); };
	let now = NOW; const results = [];
	const p = startPoller({ claudeDir: d, now: () => now, fetchFn, setTimer, clearTimer, intervalMs: 1000, firstDelayMs: 50, enabled: () => on, onResult: r => results.push(r.ok) });
	assert.deepStrictEqual(timers.map(t => t.ms), [50]);
	await timers[0].fn();
	assert.strictEqual(calls, 1); assert.deepStrictEqual(results, [true]);
	assert.deepStrictEqual(timers.map(t => t.ms), [50, 1000]);
	on = false; now += 600e3;
	await timers[1].fn();
	assert.strictEqual(calls, 1);                                   // disabled: no request, the timer still re-arms
	assert.strictEqual(timers.length, 3);
	on = true;
	release = () => { }; const first = p.pollNow(); const second = p.pollNow();   // second while the first waits
	assert.strictEqual(await second, undefined);
	release(); await first;
	p.stop();
	assert.strictEqual(timers[timers.length - 1].cleared, true);
	assert.strictEqual(await p.pollNow(), undefined);
});
