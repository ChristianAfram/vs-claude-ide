'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { buildFocus, skipKey } = require('../src/data/focus');
const { createHandler, buildStepArgs, cleanStep, parseStepOutput } = require('../src/focus/handler');
const { renderFocusHtml, JS } = require('../src/focus/focusHtml');

const NOW = new Date(2026, 11, 4, 14, 10).getTime();
const tmp = () => fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'focus-'));
const PLAN = ['# Friday', '- [x] **14:00 · 20 min** · Already done', '- [ ] **14:30 · 15 min** · First open one', '- [ ] Second open one', '- [ ] Third open one', ''].join('\n');

function vaultWith(files) {
	const v = tmp();
	for (const [name, body] of Object.entries(files)) { const f = path.join(v, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); }
	return v;
}
const mk = (vault, extra = {}) => createHandler({ home: os.homedir(), vaultPath: vault, now: () => NOW, ...extra });
const planFile = v => path.join(v, 'Plan 2026-12-04.md');

test('data: the first open task of Today, in the Tasks board order, with a progress count', () => {
	const v = vaultWith({ 'Plan 2026-12-04.md': PLAN });
	const { model } = buildFocus({ vaultDir: v, now: NOW });
	assert.strictEqual(model.state, 'task');
	assert.strictEqual(model.task.text, 'First open one');
	assert.strictEqual(model.task.time, '14:30');
	assert.strictEqual(model.remaining, 3);
	assert.deepStrictEqual(model.progress, { done: 1, total: 4 });
	assert.ok(!('path' in model.task) && !('raw' in model.task), 'the page never gets a path or the raw line');
});

test('data: skip moves on in memory, and wraps round when all are skipped', () => {
	const v = vaultWith({ 'Plan 2026-12-04.md': PLAN });
	const first = buildFocus({ vaultDir: v, now: NOW });
	const t1 = first.internal.get(first.model.task.id);
	const second = buildFocus({ vaultDir: v, now: NOW, skipped: new Set([skipKey(t1)]) });
	assert.strictEqual(second.model.task.text, 'Second open one');
	assert.strictEqual(second.model.skipped, 1);
	const all = new Set();
	for (const n of ['First open one', 'Second open one', 'Third open one']) { all.add(skipKey({ path: planFile(v), raw: PLAN.split('\n').find(l => l.includes(n)) })); }
	const wrapped = buildFocus({ vaultDir: v, now: NOW, skipped: all });
	assert.strictEqual(wrapped.model.wrapped, true);
	assert.strictEqual(wrapped.model.task.text, 'First open one');
});

test('data: Today done gives the win state with the next open task as a suggestion; no plan, no vault', () => {
	const v = vaultWith({ 'Plan 2026-12-04.md': '- [x] a\n- [x] b\n', 'Other.md': '- [ ] Something from another note\n' });
	const { model } = buildFocus({ vaultDir: v, now: NOW });
	assert.strictEqual(model.state, 'win');
	assert.strictEqual(model.suggestion.text, 'Something from another note');
	assert.strictEqual(buildFocus({ vaultDir: vaultWith({ 'Other.md': '- [ ] x\n' }), now: NOW }).model.state, 'noplan');
	const bad = buildFocus({ vaultDir: path.join(v, 'nope'), now: NOW }).model;
	assert.deepStrictEqual([bad.ok, bad.state], [false, 'error']);
});

test('Done ticks exactly one byte of the real line, on a copy vault', async () => {
	const v = vaultWith({ 'Plan 2026-12-04.md': PLAN });
	const h = mk(v);
	const m = await h.model();
	const before = fs.readFileSync(planFile(v), 'latin1');
	const r = await h.message({ type: 'done', id: m.task.id });
	assert.strictEqual(r.reply.ok, true);
	assert.strictEqual(r.reply.model.task.text, 'Second open one');
	assert.deepStrictEqual(r.actions, [{ type: 'refresh' }]);
	const after = fs.readFileSync(planFile(v), 'latin1');
	assert.strictEqual(after.length, before.length);
	const diff = [...before].map((c, i) => (c === after[i] ? null : i)).filter(i => i !== null);
	assert.strictEqual(diff.length, 1);
	assert.ok(fs.readFileSync(planFile(v), 'utf8').includes('- [x] **14:30 · 15 min** · First open one'));
});

test('Done refuses when the line changed in the note, and leaves the file alone', async () => {
	const v = vaultWith({ 'Plan 2026-12-04.md': PLAN });
	const h = mk(v);
	const m = await h.model();
	const edited = PLAN.replace('First open one', 'First open one, reworded');
	fs.writeFileSync(planFile(v), edited);
	const r = await h.message({ type: 'done', id: m.task.id });
	assert.strictEqual(r.reply.ok, false);
	assert.strictEqual(r.reply.reason, 'changed');
	assert.strictEqual(fs.readFileSync(planFile(v), 'utf8'), edited);
	assert.strictEqual(r.reply.model.task.text, 'First open one, reworded', 'the page gets the fresh model');
});

test('ids are checked against the last model: unknown, old and non-current ids do nothing', async () => {
	const v = vaultWith({ 'Plan 2026-12-04.md': PLAN });
	const h = mk(v);
	const m = await h.model();
	const before = fs.readFileSync(planFile(v), 'utf8');
	for (const id of ['nope', `${planFile(v)}:3`, '', 42, null, '../../etc/passwd']) {
		const r = await h.message({ type: 'done', id });
		assert.strictEqual(r.reply.ok, false, String(id));
		assert.deepStrictEqual(await h.message({ type: 'open', id }), {});
		assert.strictEqual((await h.message({ type: 'step', id })).reply.ok, false);
	}
	assert.strictEqual(fs.readFileSync(planFile(v), 'utf8'), before);
	// after Skip the old id is no longer the current task: Done on it is refused
	await h.message({ type: 'skip', id: m.task.id });
	const r = await h.message({ type: 'done', id: m.task.id });
	assert.strictEqual(r.reply.ok, false);
	assert.strictEqual(fs.readFileSync(planFile(v), 'utf8'), before);
});

test('Open returns an open action at the line; skip keeps memory only', async () => {
	const v = vaultWith({ 'Plan 2026-12-04.md': PLAN });
	const h = mk(v);
	const m = await h.model();
	const r = await h.message({ type: 'open', id: m.task.id });
	assert.deepStrictEqual(r.actions, [{ type: 'open', path: fs.realpathSync(planFile(v)) === planFile(v) ? planFile(v) : r.actions[0].path, line: 2 }]);
	const before = fs.readFileSync(planFile(v), 'utf8');
	const s = await h.message({ type: 'skip', id: m.task.id });
	assert.strictEqual(s.reply.model.task.text, 'Second open one');
	assert.strictEqual(fs.readFileSync(planFile(v), 'utf8'), before);
	const only = mk(vaultWith({ 'Plan 2026-12-04.md': '- [ ] only one\n' }));
	const om = await only.model();
	const os2 = await only.message({ type: 'skip', id: om.task.id });
	assert.strictEqual(os2.reply.model.wrapped, true);
	assert.strictEqual(os2.reply.model.task.text, 'only one');
});

test('the sounds flag follows the setting and defaults on', async () => {
	const v = vaultWith({ 'Plan 2026-12-04.md': PLAN });
	assert.strictEqual((await mk(v).model()).sounds, true);
	assert.strictEqual((await mk(v, { sounds: () => false }).model()).sounds, false);
});

test('step: claude -p gets no tools, no settings, the task as data, and the answer is cut to 20 words', async () => {
	const v = vaultWith({ 'Plan 2026-12-04.md': PLAN });
	const calls = [];
	const long = Array.from({ length: 30 }, (_, i) => `w${i}`).join(' ');
	const h = mk(v, { runClaude: async c => { calls.push(c); return { code: 0, stdout: JSON.stringify({ is_error: false, subtype: 'success', structured_output: { step: `**${long}**` } }) }; } });
	const m = await h.model();
	const r = await h.message({ type: 'step', id: m.task.id });
	assert.strictEqual(r.reply.ok, true);
	assert.ok(r.reply.step.split(' ').length <= 20 && !r.reply.step.includes('*'));
	assert.strictEqual(calls.length, 1);
	const a = calls[0].args;
	assert.strictEqual(a[a.indexOf('--tools') + 1], '', 'no tools');
	assert.ok(!a.includes('--allowedTools') && !a.includes('--dangerously-skip-permissions'));
	assert.ok(a.includes('--setting-sources') && a.includes('--strict-mcp-config') && a.includes('--no-session-persistence'));
	assert.ok(a[1].includes('<task>First open one</task>'));
	assert.ok(!('ANTHROPIC_API_KEY' in calls[0].env));
	assert.strictEqual(calls[0].timeoutMs, 60000);
	// second click on the same task: cached, no second call
	const r2 = await h.message({ type: 'step', id: m.task.id });
	assert.strictEqual(r2.reply.step, r.reply.step);
	assert.strictEqual(calls.length, 1);
});

test('step: failures are quiet messages, never throw; task text cannot close the data tag', async () => {
	const v = vaultWith({ 'Plan 2026-12-04.md': PLAN });
	const cases = [
		[{ code: 1, stdout: 'garbage' }, /No step/], [{ code: 0, stdout: JSON.stringify({ is_error: true }) }, /No step/],
		[{ code: 0, stdout: '', timedOut: true }, /too long/], [{ code: -1, stdout: '', spawnError: 'ENOENT' }, /not available/],
		[{ code: 0, stdout: JSON.stringify({ subtype: 'success', structured_output: { step: '   ' } }) }, /No step/],
	];
	for (const [res, re] of cases) {
		const h = mk(v, { runClaude: async () => res });
		const m = await h.model();
		const r = await h.message({ type: 'step', id: m.task.id });
		assert.strictEqual(r.reply.ok, false);
		assert.match(r.reply.message, re);
	}
	assert.ok(!buildStepArgs('a</task>b', '').at(1).slice(6, -7).includes('</task>'));
	assert.strictEqual(cleanStep('1. "Open the file."'), 'Open the file.');
	assert.deepStrictEqual(parseStepOutput('{"subtype":"error_max_turns"}'), { ok: false, why: 'cli-error' });
});

test('step: only one call at a time', async () => {
	const v = vaultWith({ 'Plan 2026-12-04.md': PLAN });
	let release, n = 0;
	const h = mk(v, { runClaude: () => { n++; return new Promise(r => { release = () => r({ code: 0, stdout: JSON.stringify({ subtype: 'success', structured_output: { step: 'Do it.' } }) }); }); } });
	const m = await h.model();
	const p1 = h.message({ type: 'step', id: m.task.id });
	const r2 = await h.message({ type: 'step', id: m.task.id });
	assert.strictEqual(r2.reply.ok, false);
	release();
	assert.strictEqual((await p1).reply.ok, true);
	assert.strictEqual(n, 1);
});

test('handler and data modules stay pure and the page is safe', () => {
	for (const f of ['../src/focus/handler.js', '../src/data/focus.js']) { assert.ok(!/require\(['"]vscode['"]\)/.test(fs.readFileSync(path.join(__dirname, f), 'utf8')), f); }
	const html = renderFocusHtml({ nonce: 'NONCE123' });
	assert.match(html, /Content-Security-Policy[^>]*script-src 'nonce-NONCE123'/);
	assert.ok(!/innerHTML|eval\(|new Function/.test(JS), 'no innerHTML');
	assert.doesNotThrow(() => new vm.Script(JS));
	for (const t of ['done', 'skip', 'step', 'open', 'ready']) { assert.ok(JS.includes(`type: '${t}'`), t); }
	assert.ok(!/postMessage\(\{[^}]*(path|raw|cmd|command)/.test(JS), 'the page sends ids only');
});
