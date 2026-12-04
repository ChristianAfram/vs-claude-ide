'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const P = require('./helpers/platform');
const { spawnSync, spawn } = require('child_process');
const cli = require('../bin/vsc-task');
const { loadClaudeTasks, markFromClaude, splitFromClaude, trailingId } = require('../src/data/claudeTasks');

const BIN = path.join(__dirname, '..', 'bin', 'vsc-task.js');
const tmp = () => T.tmp('vsct-');
const NOW = new Date(2026, 11, 4, 14, 10);
const claudeMd = v => path.join(v, 'VS claude', 'Claude.md');
const ownerMd = v => path.join(v, 'VS claude', 'Tasks.md');
const rd = f => fs.readFileSync(f, 'utf8');
const sh = (v, ...a) => spawnSync(process.execPath, [BIN, ...a], { env: { ...process.env, VSC_VAULT: v }, encoding: 'utf8' });

test('add, done, undo round trip', () => {
	const v = tmp();
	const id = cli.add(v, 'Build the thing', { session: 'My job', now: NOW });
	assert.match(id, /^c-[0-9a-f]{6}$/);
	assert.strictEqual(rd(claudeMd(v)), `# Claude's tasks\n\n- [ ] Build the thing (claude · My job · added 2026-12-04 14:10) ^${id}\n`);
	let m = loadClaudeTasks(v, NOW);
	assert.strictEqual(m.open.length, 1);
	assert.deepStrictEqual([m.open[0].id, m.open[0].text, m.open[0].session, m.open[0].time], [id, 'Build the thing', 'My job', '14:10']);
	cli.setDone(v, id, true);
	assert.match(rd(claudeMd(v)), /- \[x\] Build the thing/);
	m = loadClaudeTasks(v, NOW);
	assert.strictEqual(m.open.length, 0);
	assert.strictEqual(m.doneToday.length, 1);
	assert.strictEqual(cli.setDone(v, id, true).changed, false);
	cli.setDone(v, id.slice(2), false); // bare hex works too
	assert.match(rd(claudeMd(v)), /- \[ \] Build the thing/);
});

test('--for-owner goes to Tasks.md, marked from Claude, and the board helper sees it', () => {
	const v = tmp();
	fs.mkdirSync(path.join(v, 'VS claude'));
	fs.writeFileSync(ownerMd(v), '# VS claude tasks\n\n- [ ] his own (added 2026-12-01)\n');
	const id = cli.add(v, 'Log in to Stripe', { forOwner: true, now: NOW });
	assert.match(id, /^o-/);
	const text = rd(ownerMd(v));
	assert.ok(text.includes(`- [ ] Log in to Stripe (from Claude · added 2026-12-04) ^${id}\n`));
	assert.ok(text.includes('- [ ] his own (added 2026-12-01)\n'), 'existing line untouched');
	assert.ok(!fs.existsSync(claudeMd(v)));
	const marked = markFromClaude([{ body: 'his own (added 2026-12-01)', text: 'his own' }, { body: `Log in to Stripe (from Claude · added 2026-12-04) ^${id}`, text: 'x' }]);
	assert.deepStrictEqual(marked.map(t => t.fromClaude), [false, true]);
	assert.strictEqual(marked[1].text, 'Log in to Stripe');
	assert.strictEqual(marked[1].claudeId, id);
	assert.strictEqual(cli.setDone(v, id, true).file, 'Tasks.md');
});

test('a tick outside the two files is refused', { skip: P.posix('symlinks need admin rights on Windows') }, () => {
	const v = tmp();
	cli.add(v, 'x', { now: NOW });
	const other = path.join(v, 'Other.md');
	fs.writeFileSync(other, '- [ ] secret job ^c-aaaaaa\n');
	const r = cli.tickLine(v, other, 0, '- [ ] secret job ^c-aaaaaa', true);
	assert.strictEqual(r.ok, false);
	assert.strictEqual(r.reason, 'outside');
	assert.strictEqual(rd(other), '- [ ] secret job ^c-aaaaaa\n');
	assert.throws(() => cli.setDone(v, 'c-aaaaaa', true), /No task with id/);
	assert.strictEqual(rd(other), '- [ ] secret job ^c-aaaaaa\n');
	// a symlink in VS claude pointing outside is refused as well
	const link = path.join(v, 'VS claude', 'Tasks.md');
	fs.symlinkSync(other, link);
	assert.strictEqual(cli.tickLine(v, link, 0, '- [ ] secret job ^c-aaaaaa', true).ok, false);
	assert.throws(() => cli.add(v, 'y', { forOwner: true }), /is a link/);
});

test('two concurrent adds both land, whole lines, unique ids', async () => {
	const v = tmp();
	fs.mkdirSync(path.join(v, 'VS claude'));
	const run = t => new Promise(res => { const c = spawn(process.execPath, [BIN, 'add', t], { env: { ...process.env, VSC_VAULT: v } }); let o = ''; c.stdout.on('data', d => { o += d; }); c.on('close', code => res({ code, id: o.trim() })); });
	const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => run(`parallel ${i}`)));
	assert.ok(rs.every(r => r.code === 0));
	assert.strictEqual(new Set(rs.map(r => r.id)).size, 8);
	const lines = rd(claudeMd(v)).split('\n').filter(l => l.startsWith('- [ ]'));
	assert.strictEqual(lines.length, 8);
	assert.strictEqual(rd(claudeMd(v)).split('# Claude').length, 2, 'one heading only');
	for (const l of lines) { assert.match(l, /^- \[ \] parallel \d \(claude · .+ · added \d{4}-\d{2}-\d{2} \d{2}:\d{2}\) \^c-[0-9a-f]{6}$/); }
});

test('missing vault: refuse, create nothing, short message, no stack', () => {
	const v = path.join(tmp(), 'nope');
	for (const args of [['add', 'x'], ['done', 'c-abcdef'], ['list']]) {
		const r = sh(v, ...args);
		assert.strictEqual(r.status, 1);
		assert.match(r.stderr, /^vsc-task: Vault not found/);
		assert.ok(!/\n\s+at /.test(r.stderr));
	}
	assert.ok(!fs.existsSync(v));
	assert.strictEqual(sh(tmp(), 'bogus').status, 2);
	assert.strictEqual(sh(tmp(), 'add', '   ').status, 2);
});

test('id lookup when the text contains ^', () => {
	const v = tmp();
	const a = cli.add(v, 'fix x^2 and ^c-aaaaaa ref', { now: NOW });
	const b = cli.add(v, 'other ^ task', { now: NOW });
	assert.strictEqual(trailingId(`t ^c-aaaaaa ref ^${a}`), a);
	assert.throws(() => cli.setDone(v, 'c-aaaaaa', true), /No task/);
	cli.setDone(v, b, true);
	const t = rd(claudeMd(v));
	assert.match(t, /- \[ \] fix x\^2/);
	assert.match(t, /- \[x\] other \^ task/);
	cli.setDone(v, a, true);
	assert.match(rd(claudeMd(v)), /- \[x\] fix x\^2/);
});

test('Obsidian-safe output: one plain line, trailing block id, file ends with newline, CRLF kept', () => {
	const v = tmp();
	const id = cli.add(v, 'multi\n line\t text', { session: 'a · b (c)', now: NOW });
	const t = rd(claudeMd(v));
	assert.ok(t.endsWith('\n'));
	assert.ok(!t.includes('\t'));
	assert.match(t, new RegExp(`^- \\[ \\] multi line text \\(claude · a - b -c- · added 2026-12-04 14:10\\) \\^${id}$`, 'm'));
	assert.strictEqual(loadClaudeTasks(v, NOW).open[0].session, 'a - b -c-');
	// a file the owner edited without final newline, with CRLF
	const w = tmp(); fs.mkdirSync(path.join(w, 'VS claude'));
	fs.writeFileSync(claudeMd(w), "# Claude's tasks\r\n\r\n- [ ] old (claude · s · added 2026-12-01 09:00)");
	cli.add(w, 'new', { now: NOW });
	const s = fs.readFileSync(claudeMd(w), 'latin1');
	assert.ok(/old \(claude · s · added 2026-12-01 09:00\)\r\n- \[ \] new/.test(Buffer.from(s, 'latin1').toString('utf8')));
	assert.ok(s.endsWith('\r\n'));
});

test('model: today vs earlier, foreign lines, splitFromClaude', () => {
	const v = tmp(); fs.mkdirSync(path.join(v, 'VS claude'));
	fs.writeFileSync(claudeMd(v), "# Claude's tasks\n\n- [x] old (claude · s · added 2020-01-01 09:00) ^c-111111\n- [ ] by hand\n```\n- [ ] in code\n```\n");
	const old = new Date(2020, 0, 2); fs.utimesSync(claudeMd(v), old, old);
	const m = loadClaudeTasks(v, NOW);
	assert.strictEqual(m.doneEarlier, 1);
	assert.deepStrictEqual(m.open.map(t => t.text), ['by hand']);
	assert.strictEqual(loadClaudeTasks(path.join(v, 'none'), NOW).exists, false);
	assert.strictEqual(splitFromClaude('plain (added 2026-12-01)').fromClaude, false);
	assert.strictEqual(cli.list(v, { now: NOW }).length, 1);
});
