'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const P = require('./helpers/platform');
const { spawnSync } = require('child_process');
const { parseEventLine, Tailer } = require('../src/live/events');
const { locateEdits, matchEol } = require('../src/live/locate');
const { resolveSpeed, DEFAULT_CPS } = require('../src/live/speed');
const { buildPlan, frameAt, followTarget } = require('../src/live/reveal');

const HOOK = path.join(os.homedir(), '.claude', 'hooks', 'live-write.sh');
const tmp = () => T.tmp('live-test-');

// ---- parser
test('parser: Edit, MultiEdit, Write, junk', () => {
	const e = parseEventLine(JSON.stringify({ ts: 5, session_id: 's', tool: 'Edit', file_path: '/a/b.js', edits: [{ old: 'x', new: 'y' }], speed_cps: 280 }));
	assert.deepStrictEqual(e.edits, [{ old: 'x', new: 'y' }]);
	assert.strictEqual(e.speedCps, 280);
	assert.strictEqual(e.full, false);
	const w = parseEventLine('{"tool":"Write","file_path":"/a/b.js","full":true}');
	assert.strictEqual(w.full, true);
	assert.strictEqual(w.speedCps, undefined);
	assert.strictEqual(parseEventLine('{"tool":"Edit","file_path":"rel.js","edits":[{"new":"a"}]}'), null);
	assert.strictEqual(parseEventLine('{"tool":"Bash","file_path":"/a"}'), null);
	assert.strictEqual(parseEventLine('{"tool":"Edit","file_path":"/a","edits":[]}'), null);
	assert.strictEqual(parseEventLine('not json'), null);
	assert.strictEqual(parseEventLine('{"tool":"Write","file_path":"/a\\u0000b"}'), null);
	const m = parseEventLine('{"tool":"MultiEdit","file_path":"/a","edits":[{"old":"1","new":"2"},{"bad":1},{"old":"3","new":"4"}],"speed_cps":-3}');
	assert.strictEqual(m.edits.length, 2);
	assert.strictEqual(m.speedCps, undefined);
});

test('tailer: starts at the end, reads appended lines, joins partial lines, survives rotation', () => {
	const d = tmp(); const f = path.join(d, 'events.jsonl');
	const line = n => JSON.stringify({ tool: 'Write', file_path: `/x/${n}`, full: true }) + '\n';
	fs.writeFileSync(f, line('old1') + line('old2'));
	const got = [];
	const t = new Tailer(f, e => got.push(e.filePath));
	t.poll(); assert.deepStrictEqual(got, []);                       // no replay
	fs.appendFileSync(f, line('a')); t.poll(); assert.deepStrictEqual(got, ['/x/a']);
	const l = line('b'); fs.appendFileSync(f, l.slice(0, 10)); t.poll(); assert.strictEqual(got.length, 1);
	fs.appendFileSync(f, l.slice(10)); t.poll(); assert.deepStrictEqual(got, ['/x/a', '/x/b']);
	fs.appendFileSync(f, line('c'));                                  // unread, then rotated
	fs.renameSync(f, path.join(d, 'events.1.jsonl'));
	fs.writeFileSync(f, line('d'));
	t.poll(); assert.deepStrictEqual(got, ['/x/a', '/x/b', '/x/c', '/x/d']);
	fs.writeFileSync(f, '{"tool":"Write","file_path":"/x/e"}\n');   // truncated in place (shorter)
	t.poll(); assert.strictEqual(got[got.length - 1], '/x/e');
});

test('tailer: a log that appears after startup is read from 0', () => {
	const d = tmp(); const f = path.join(d, 'events.jsonl');
	const got = []; const t = new Tailer(f, e => got.push(e.filePath));
	t.poll();
	fs.writeFileSync(f, JSON.stringify({ tool: 'Write', file_path: '/x/1' }) + '\n');
	t.poll(); assert.deepStrictEqual(got, ['/x/1']);
});

// ---- locator
test('locate: one edit, several edits, overlap, missing, empty', () => {
	const text = 'alpha\nbeta GAMMA\ndelta\n';
	let r = locateEdits(text, [{ old: 'x', new: 'GAMMA' }]);
	assert.deepStrictEqual(r.segments, [{ start: 11, end: 16, old: 'x' }]);
	r = locateEdits(text, [{ old: '', new: 'delta' }, { old: 'o', new: 'alpha' }]);
	assert.deepStrictEqual(r.segments.map(s => s.start), [17, 0]);    // event order kept
	r = locateEdits(text, [{ old: '', new: 'GAMMA' }, { old: '', new: 'MMA\nd' }]); // second overlaps the first
	assert.strictEqual(r.segments.length, 1); assert.strictEqual(r.missing, 1);
	r = locateEdits(text, [{ old: 'q', new: 'gone since' }, { old: 'x', new: '' }]);
	assert.deepStrictEqual(r, { segments: [], missing: 2 });
	r = locateEdits('ab ab ab', [{ old: 'q', new: 'ab' }, { old: '', new: 'ab' }]);  // same text twice: two places
	assert.deepStrictEqual(r.segments.map(s => s.start), [0, 3]);
	r = locateEdits('ab ab ab', [{ old: 'q', new: 'ab' }], { replaceAll: true });
	assert.deepStrictEqual(r.segments.map(s => [s.start, s.old]), [[0, 'q'], [3, ''], [6, '']]);
});

test('locate: CRLF documents', () => {
	const doc = 'a\r\nnew line\r\nb';
	const e = matchEol(doc, [{ old: '', new: 'new line\nx' }]);
	assert.strictEqual(e[0].new, 'new line\r\nx');
	assert.deepStrictEqual(matchEol('a\nb', [{ old: 'x\ny', new: 'z' }])[0].old, 'x\ny');
});

// ---- speed
test('speed: setting beats the estimate, estimate beats the default, no cap', () => {
	assert.strictEqual(resolveSpeed('real', 280), 280);
	assert.strictEqual(resolveSpeed('real', undefined), DEFAULT_CPS);
	assert.strictEqual(resolveSpeed(undefined, undefined), 300);
	assert.strictEqual(resolveSpeed(1000, 280), 1000);
	assert.strictEqual(resolveSpeed('450', 280), 450);
	assert.strictEqual(resolveSpeed(250000, 280), 250000);
	assert.strictEqual(resolveSpeed(0, 280), 280);
	assert.strictEqual(resolveSpeed('fast', NaN), 300);
});

// ---- reveal stepping
test('reveal: types in order at the given speed, hides the rest, ends done', () => {
	const plan = buildPlan([{ start: 10, end: 110, old: '' }, { start: 200, end: 250, old: '' }], 100); // 1000 ms + 500 ms
	assert.strictEqual(plan.totalMs, 1500);
	let f = frameAt(plan, 0);
	assert.deepStrictEqual(f.hidden, [[10, 110], [200, 250]]); assert.strictEqual(f.caret, 10); assert.strictEqual(f.typed, null);
	f = frameAt(plan, 500);
	assert.deepStrictEqual(f.hidden, [[60, 110], [200, 250]]); assert.strictEqual(f.caret, 60); assert.deepStrictEqual(f.typed, [10, 60]);
	f = frameAt(plan, 1250);
	assert.deepStrictEqual(f.hidden, [[225, 250]]); assert.strictEqual(f.caret, 225);
	assert.strictEqual(frameAt(plan, 1500).done, true);
	assert.deepStrictEqual(frameAt(plan, 99999).hidden, []);
});

test('reveal: removed text shows as a ghost for 300 ms and collapses before typing', () => {
	const plan = buildPlan([{ start: 5, end: 15, old: 'old\ntext' }], 100);
	let f = frameAt(plan, 50);
	assert.deepStrictEqual(f.ghost, { at: 5, text: 'old↵text' }); assert.deepStrictEqual(f.hidden, [[5, 15]]);
	f = frameAt(plan, 240);                                              // shrinking
	assert.ok(f.ghost && f.ghost.text.length < 8 && f.ghost.text.length > 0);
	f = frameAt(plan, 320);                                              // typing: 20 ms of 120 ms (the minimum) = 1 of 10 chars
	assert.strictEqual(f.ghost, null); assert.strictEqual(f.caret, 5 + 1);
});

test('reveal: fast speeds are not capped; tiny edits still take a visible moment; pairs stay whole', () => {
	const plan = buildPlan([{ start: 0, end: 100000, old: '' }], 1e6);
	assert.ok(plan.totalMs >= 100 && plan.totalMs <= 130);
	const text = 'a\uD83D\uDE00b';                                    // 4 UTF-16 units, 1000 ms at 4 chars/s
	const f = frameAt(buildPlan([{ start: 0, end: 4, old: '' }], 4), 500, i => text.charCodeAt(i));
	assert.strictEqual(f.caret, 3);                                      // 2 would split the pair
});

// ---- hook (shell)
function runHook(input, env) {
	const t0 = process.hrtime.bigint();
	const r = spawnSync('bash', [HOOK], { input: typeof input === 'string' ? input : JSON.stringify(input), env: { ...process.env, ...env }, encoding: 'utf8' });
	return { r, ms: Number(process.hrtime.bigint() - t0) / 1e6 };
}
test('follow: scrolls once the caret nears the bottom, leaving it a third from the bottom; never when away or at the end', () => {
	// 30 visible lines (0-29) of a 500-line file: third = 10
	assert.deepStrictEqual([
		followTarget(5, 0, 29, 500, false),      // well inside: leave alone
		followTarget(23, 0, 29, 500, false),     // still comfortable
		followTarget(25, 0, 29, 500, false),     // near the fold: scroll so the caret sits 10 lines above the bottom
		followTarget(60, 0, 29, 500, false),     // caret far below the fold (fast typing): still follows
		followTarget(495, 400, 429, 500, false), // target clamps to the last line
		followTarget(100, 90, 499, 500, false),  // end of file already in view
		followTarget(25, 0, 29, 500, true),      // owner scrolled away
		followTarget(3, 10, 40, 500, false),     // caret above the view: bring it back to the middle
		followTarget(3, 10, 40, 500, true),
		followTarget(0, 0, 0, 0, false),
		followTarget(3, 0, 4, 100, false),       // tiny viewport
	], [
		null, null,
		{ line: 35, center: false },
		{ line: 70, center: false },
		{ line: 499, center: false },
		null, null,
		{ line: 3, center: true },
		null, null,
		{ line: 5, center: false },
	]);
});

const lines = f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));

test('hook: Edit, MultiEdit, Write, NotebookEdit; silent, exit 0, fast, 0700 dir and 0600 file', { skip: P.posix('the hook is a bash script and the checks read POSIX file modes') || !fs.existsSync(HOOK) }, () => {
	const d = path.join(tmp(), 'live'); const f = path.join(d, 'events.jsonl'); const env = { CLAUDE_LIVE_DIR: d };
	const base = { session_id: 's1', cwd: '/proj', transcript_path: '/nonexistent' };
	const times = [];
	for (const input of [
		{ ...base, tool_name: 'Edit', tool_input: { file_path: '/p/a.js', old_string: 'o', new_string: 'n', replace_all: true } },
		{ ...base, tool_name: 'MultiEdit', tool_input: { file_path: 'rel/b.js', edits: [{ old_string: '1', new_string: '2' }, { old_string: '3', new_string: '4' }] } },
		{ ...base, tool_name: 'Write', tool_input: { file_path: '/p/c.js', content: 'x'.repeat(200000) } },
		{ ...base, tool_name: 'NotebookEdit', tool_input: { notebook_path: '/p/d.ipynb', new_source: 'x' } },
		{ ...base, tool_name: 'Bash', tool_input: { command: 'ls' } },
		{ ...base, tool_name: 'Edit', tool_input: { file_path: '/p/big.js', old_string: 'o', new_string: 'n'.repeat(70000) } },
	]) {
		const { r, ms } = runHook(input, env);
		assert.strictEqual(r.status, 0); assert.strictEqual(r.stdout, ''); assert.strictEqual(r.stderr, '');
		times.push(ms);
	}
	const ev = lines(f);
	assert.strictEqual(ev.length, 5);                                                          // Bash ignored
	assert.deepStrictEqual(ev[0].edits, [{ old: 'o', new: 'n' }]); assert.strictEqual(ev[0].replace_all, true);
	assert.strictEqual(ev[1].file_path, '/proj/rel/b.js'); assert.strictEqual(ev[1].edits.length, 2);
	assert.strictEqual(ev[2].full, true); assert.strictEqual(ev[2].edits, undefined);
	assert.strictEqual(ev[3].file_path, '/p/d.ipynb');
	assert.strictEqual(ev[4].full, true); assert.strictEqual(ev[4].edits[0].new.length, 65536);
	assert.strictEqual(ev[0].speed_cps, undefined);
	assert.strictEqual(fs.statSync(f).mode & 0o777, 0o600);
	assert.strictEqual(fs.statSync(d).mode & 0o777, 0o700);
	times.sort((a, b) => a - b);
	assert.ok(times[Math.floor(times.length / 2)] < 100, `median ${times}`);
	for (const t of times) { assert.ok(t < 250, `slow ${t}`); }
	assert.strictEqual(runHook('garbage', env).r.status, 0);
	assert.strictEqual(runHook('', env).r.stdout, '');
});

test('hook: rotates past the limit, only overwriting the one rotation file', { skip: P.posix('the hook is a bash script and the checks read POSIX file modes') || !fs.existsSync(HOOK) }, () => {
	const d = path.join(tmp(), 'live'); const env = { CLAUDE_LIVE_DIR: d, CLAUDE_LIVE_MAX: '3000' };
	const input = { session_id: 's', tool_name: 'Edit', tool_input: { file_path: '/p/a.js', old_string: 'o', new_string: 'n'.repeat(500) } };
	for (let i = 0; i < 12; i++) { assert.strictEqual(runHook(input, env).r.status, 0); }
	assert.ok(fs.existsSync(path.join(d, 'events.1.jsonl')));
	assert.ok(fs.statSync(path.join(d, 'events.jsonl')).size <= 3600);
	assert.strictEqual(fs.statSync(path.join(d, 'events.1.jsonl')).mode & 0o777, 0o600);
	assert.deepStrictEqual(fs.readdirSync(d).sort(), ['.lock', 'events.1.jsonl', 'events.jsonl']);
});

test('hook: several sessions at once never tear a line', { skip: P.posix('the hook is a bash script and the checks read POSIX file modes') || !fs.existsSync(HOOK) }, async () => {
	const d = path.join(tmp(), 'live'); const env = { ...process.env, CLAUDE_LIVE_DIR: d };
	const { spawn } = require('child_process');
	await Promise.all(Array.from({ length: 30 }, (_, i) => new Promise(res => {
		const p = spawn('bash', [HOOK], { env, stdio: ['pipe', 'ignore', 'ignore'] });
		p.on('close', res);
		p.stdin.end(JSON.stringify({ session_id: 's' + i, tool_name: 'Edit', tool_input: { file_path: '/p/' + i, old_string: 'a', new_string: 'b'.repeat(30000) } }));
	})));
	const ev = lines(path.join(d, 'events.jsonl'));
	assert.strictEqual(ev.length, 30);
	assert.strictEqual(new Set(ev.map(e => e.session_id)).size, 30);
});

test('hook: speed estimate from the transcript (and omitted when unreliable)', { skip: P.posix('the hook is a bash script and the checks read POSIX file modes') || !fs.existsSync(HOOK) }, () => {
	const d = tmp(); const tr = path.join(d, 't.jsonl'); const env = { CLAUDE_LIVE_DIR: path.join(d, 'live') };
	const ent = (uuid, parent, type, ts, content) => JSON.stringify({ type, uuid, parentUuid: parent, timestamp: ts, message: { content } });
	fs.writeFileSync(tr, [
		'{"partial', // a cut first line
		ent('u0', null, 'user', '2026-12-04T10:00:00.000Z', [{ type: 'text', text: 'hi' }]),
		ent('a1', 'u0', 'assistant', '2026-12-04T10:00:05.000Z', [{ type: 'thinking' }]),
		ent('a2', 'a1', 'assistant', '2026-12-04T10:00:15.000Z', [{ type: 'tool_use', id: 'tu_1', name: 'Write', input: {} }]),   // 10 s after the entry before
		ent('a3', 'a2', 'assistant', '2026-12-04T10:00:15.050Z', [{ type: 'tool_use', id: 'tu_2', name: 'Write', input: {} }]),   // parallel call: 50 ms
		ent('u1', 'a3', 'user', '2026-12-04T10:00:16.000Z', [{ type: 'tool_result', tool_use_id: 'tu_1' }]),
		ent('a4', 'u1', 'assistant', '2026-12-04T10:00:20.000Z', [{ type: 'tool_use', id: 'tu_3', name: 'Write', input: {} }]),   // parent is a user entry
	].join('\n') + '\n');
	const call = (id, chars) => runHook({ session_id: 's', transcript_path: tr, tool_use_id: id, tool_name: 'Write', tool_input: { file_path: '/p/x', content: 'z'.repeat(chars) } }, env);
	assert.strictEqual(call('tu_1', 3000).r.status, 0);   // 3000 chars / 10 s = 300
	call('tu_2', 3000); call('tu_3', 3000); call('tu_1', 10);        // tiny, parallel, after tool_result, too short
	const ev = lines(path.join(env.CLAUDE_LIVE_DIR, 'events.jsonl'));
	assert.strictEqual(ev[0].speed_cps, 300);
	assert.strictEqual(ev[1].speed_cps, undefined);
	assert.strictEqual(ev[2].speed_cps, undefined);
	assert.strictEqual(ev[3].speed_cps, undefined);
});

test('live module never writes or deletes anything', () => {
	for (const f of fs.readdirSync(path.join(__dirname, '../src/live'))) {
		const src = fs.readFileSync(path.join(__dirname, '../src/live', f), 'utf8');
		assert.ok(!/writeFile|appendFile|unlink|rmSync|rename|mkdirSync|copyFile|WorkspaceEdit|\.edit\(/.test(src), f);
	}
});
