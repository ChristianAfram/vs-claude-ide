'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const P = require('./helpers/platform');
const vm = require('vm');
const { toggleTask, parseTaskLine, scanTaskLines } = require('../src/data/taskWrite');
const { buildBoard, cleanText, knownNotePaths, isKnownNote } = require('../src/data/tasks');
const { appendTask, loadTasks } = require('../src/data/vault');
const { renderTasksHtml, JS } = require('../src/tasks/tasksHtml');

const tmp = () => T.tmp('tasks-');
const NOW = new Date(2026, 11, 4, 14, 10).getTime();

function vaultWith(files) {
	const v = tmp();
	for (const [name, body] of Object.entries(files)) {
		const f = path.join(v, name);
		fs.mkdirSync(path.dirname(f), { recursive: true });
		fs.writeFileSync(f, body);
	}
	return v;
}
const read = f => fs.readFileSync(f, 'latin1');

test('parseTaskLine: boxes, bullets, quotes, not tasks', () => {
	assert.deepStrictEqual(parseTaskLine('- [ ] a b'), { done: false, body: 'a b', markIndex: 3 });
	assert.strictEqual(parseTaskLine('  * [x] done').done, true);
	assert.strictEqual(parseTaskLine('> - [X] quoted').done, true);
	assert.strictEqual(parseTaskLine('- [ ]nope'), null);
	assert.strictEqual(parseTaskLine('- [ ] '), null);
	assert.strictEqual(parseTaskLine('- [-] cancelled'), null);
	assert.strictEqual(parseTaskLine('plain'), null);
});

test('toggle: ticks and unticks, changing exactly one character', () => {
	const v = vaultWith({ 'Note.md': '# T\n- [ ] first\n- [ ] second [ ] inside\n\ntail\n' });
	const f = path.join(v, 'Note.md');
	const before = read(f);
	const r = toggleTask({ vault: v, file: f, line: 2, expectedRaw: '- [ ] second [ ] inside', done: true });
	assert.deepStrictEqual([r.ok, r.changed, r.raw], [true, true, '- [x] second [ ] inside']);
	const after = read(f);
	assert.strictEqual(after.length, before.length);
	const diff = [...before].map((c, i) => (c === after[i] ? null : i)).filter(i => i !== null);
	assert.strictEqual(diff.length, 1);
	assert.strictEqual(after, '# T\n- [ ] first\n- [x] second [ ] inside\n\ntail\n');
	const back = toggleTask({ vault: v, file: f, line: 2, expectedRaw: '- [x] second [ ] inside', done: false });
	assert.strictEqual(back.ok, true);
	assert.strictEqual(read(f), before);
});

test('toggle: already in the wanted state is a quiet no-op', () => {
	const v = vaultWith({ 'N.md': '- [x] a\n' });
	const f = path.join(v, 'N.md');
	const r = toggleTask({ vault: v, file: f, line: 0, expectedRaw: '- [x] a', done: true });
	assert.deepStrictEqual([r.ok, r.changed], [true, false]);
});

test('toggle: a mismatch is refused and the file is untouched', () => {
	const v = vaultWith({ 'N.md': '- [ ] edited text\n' });
	const f = path.join(v, 'N.md');
	const r = toggleTask({ vault: v, file: f, line: 0, expectedRaw: '- [ ] old text', done: true });
	assert.deepStrictEqual([r.ok, r.reason], [false, 'changed']);
	assert.strictEqual(read(f), '- [ ] edited text\n');
});

test('toggle: a line that moved because lines were inserted above is refused, not guessed', () => {
	const v = vaultWith({ 'N.md': '- [ ] one\n- [ ] two\n' });
	const f = path.join(v, 'N.md');
	fs.writeFileSync(f, 'new line above\n- [ ] one\n- [ ] two\n');
	const r = toggleTask({ vault: v, file: f, line: 1, expectedRaw: '- [ ] two', done: true });
	assert.deepStrictEqual([r.ok, r.reason], [false, 'changed']);
	assert.strictEqual(read(f), 'new line above\n- [ ] one\n- [ ] two\n');
	// same for a line past the end of a shortened file
	fs.writeFileSync(f, '- [ ] one\n');
	assert.strictEqual(toggleTask({ vault: v, file: f, line: 5, expectedRaw: '- [ ] two', done: true }).reason, 'changed');
});

test('toggle: CRLF stays CRLF, a missing final newline stays missing, other bytes stay', () => {
	const v = tmp();
	const f = path.join(v, 'C.md');
	const bytes = Buffer.concat([Buffer.from('﻿# Title\r\n- [ ] café task\r\n', 'utf8'), Buffer.from([0xff, 0xfe, 0x0d, 0x0a]), Buffer.from('- [ ] last', 'utf8')]);
	fs.writeFileSync(f, bytes);
	const r1 = toggleTask({ vault: v, file: f, line: 1, expectedRaw: '- [ ] café task', done: true });
	assert.strictEqual(r1.ok, true);
	const r2 = toggleTask({ vault: v, file: f, line: 3, expectedRaw: '- [ ] last', done: true });
	assert.strictEqual(r2.ok, true);
	const out = fs.readFileSync(f);
	const want = Buffer.from(bytes);
	want[bytes.indexOf('[ ] caf') + 1] = 0x78;
	want[bytes.indexOf('[ ] last') + 1] = 0x78;
	assert.ok(out.equals(want));
	assert.strictEqual((out.toString('latin1').match(/\r\n/g) || []).length, 3);
	assert.strictEqual((out.toString('latin1').match(/(^|[^\r])\n/g) || []).length, 0);
});

test('toggle: expectedRaw may carry a trailing CR from a CRLF read', () => {
	const v = vaultWith({ 'N.md': '- [ ] a\r\n' });
	const f = path.join(v, 'N.md');
	assert.strictEqual(toggleTask({ vault: v, file: f, line: 0, expectedRaw: '- [ ] a\r', done: true }).ok, true);
	assert.strictEqual(read(f), '- [x] a\r\n');
});

test('toggle: missing file, outside the vault, hidden or skipped folders, other files', () => {
	const v = vaultWith({ 'ok.md': '- [ ] a\n', '.obsidian/x.md': '- [ ] a\n', 'Files/y.md': '- [ ] a\n', 'z.txt': '- [ ] a\n', 'my-secret.md': '- [ ] a\n' });
	const other = vaultWith({ 'out.md': '- [ ] a\n' });
	const t = (file, vault = v) => toggleTask({ vault, file, line: 0, expectedRaw: '- [ ] a', done: true });
	assert.strictEqual(t(path.join(v, 'gone.md')).reason, 'missing');
	assert.strictEqual(t(path.join(other, 'out.md')).reason, 'outside');
	assert.strictEqual(t(path.join(v, '.obsidian', 'x.md')).reason, 'outside');
	assert.strictEqual(t(path.join(v, 'Files', 'y.md')).reason, 'outside');
	assert.strictEqual(t(path.join(v, 'z.txt')).reason, 'outside');
	assert.strictEqual(t(path.join(v, 'my-secret.md')).reason, 'outside');
	assert.strictEqual(t(path.join(v, 'ok.md'), path.join(v, 'nope')).reason, 'no-vault');
	assert.strictEqual(t(path.join(v, 'ok.md', '..', '..', path.basename(other), 'out.md')).reason, 'outside');
	for (const p of ['.obsidian/x.md', 'Files/y.md', 'z.txt', 'my-secret.md']) { assert.strictEqual(read(path.join(v, p)), '- [ ] a\n'); }
	assert.strictEqual(read(path.join(other, 'out.md')), '- [ ] a\n');
});

test('toggle: bad input is refused', () => {
	const v = vaultWith({ 'N.md': '- [ ] a\n' });
	const f = path.join(v, 'N.md');
	for (const bad of [{ line: -1 }, { line: 1.5 }, { line: '0' }, { expectedRaw: 5 }, { done: 'yes' }]) {
		assert.strictEqual(toggleTask({ vault: v, file: f, line: 0, expectedRaw: '- [ ] a', done: true, ...bad }).reason, 'bad-input');
	}
});

test('toggle: in place - same inode, mode 0666 kept, exactly one byte differs, no other file appears, symlink followed', { skip: P.posix('symlinks and file modes') }, () => {
	const v = vaultWith({ 'N.md': '- [ ] a\n- [ ] b\n' });
	const f = path.join(v, 'N.md');
	fs.chmodSync(f, 0o666);
	const before = fs.readFileSync(f), st = fs.statSync(f);
	const r = toggleTask({ vault: v, file: f, line: 1, expectedRaw: '- [ ] b', done: true });
	assert.strictEqual(r.ok, true);
	const st2 = fs.statSync(f), after = fs.readFileSync(f);
	assert.strictEqual(st2.ino, st.ino);
	assert.strictEqual(st2.mode & 0o777, 0o666);
	assert.strictEqual(after.length, before.length);
	assert.strictEqual([...before].filter((c, i) => c !== after[i]).length, 1);
	assert.deepStrictEqual(fs.readdirSync(v), ['N.md']);
	fs.symlinkSync(f, path.join(v, 'Link.md'));
	assert.strictEqual(toggleTask({ vault: v, file: path.join(v, 'Link.md'), line: 1, expectedRaw: '- [x] b', done: false }).ok, true);
	assert.ok(fs.lstatSync(path.join(v, 'Link.md')).isSymbolicLink());
	assert.strictEqual(fs.statSync(f).ino, st.ino);
	assert.strictEqual(read(f), '- [ ] a\n- [ ] b\n');
});

test('toggle: a read-only note is refused and untouched', { skip: P.posix('file modes') || (typeof process.getuid === 'function' && process.getuid() === 0) }, () => {
	const v = vaultWith({ 'N.md': '- [ ] a\n' });
	const f = path.join(v, 'N.md');
	fs.chmodSync(f, 0o444);
	const r = toggleTask({ vault: v, file: f, line: 0, expectedRaw: '- [ ] a', done: true });
	assert.deepStrictEqual([r.ok, r.reason], [false, 'readonly']);
	assert.strictEqual(read(f), '- [ ] a\n');
});

test('toggle: BOM on the first line - listed by the board and tickable, BOM kept', () => {
	const v = tmp();
	const f = path.join(v, 'B.md');
	fs.writeFileSync(f, '\ufeff- [ ] first\n- [ ] second\n');
	const b = buildBoard({ vaultDir: v, now: NOW });
	const t = b.open[0].tasks.find(x => x.text === 'first');
	assert.ok(t);
	assert.strictEqual(t.raw, '- [ ] first');
	assert.strictEqual(toggleTask({ vault: v, file: f, line: 0, expectedRaw: t.raw, done: true }).ok, true);
	assert.strictEqual(fs.readFileSync(f, 'utf8'), '\ufeff- [x] first\n- [ ] second\n');
	assert.strictEqual(toggleTask({ vault: v, file: f, line: 1, expectedRaw: '- [ ] second', done: true }).ok, true);
});

test('matcher: fenced code blocks are skipped everywhere; non-breaking space lines are not tasks; board and Work agree', () => {
	const text = '- [ ] real\n```\n- [ ] in code\n```\n~~~md\n- [ ] in tilde\n~~~\n- [ ] after\n\u00a0- [ ] nbsp\n-\u00a0[ ] nbsp2\n\t- [ ] tabbed\n> - [ ] quoted\n';
	assert.deepStrictEqual(scanTaskLines(text).map(t => t.parsed.body), ['real', 'after', 'tabbed', 'quoted']);
	const v = vaultWith({ 'F.md': text });
	assert.deepStrictEqual(loadTasks(v)[0].tasks.map(t => t.text), ['real', 'after', 'tabbed', 'quoted']);
	assert.deepStrictEqual(buildBoard({ vaultDir: v, now: NOW }).open[0].tasks.map(t => t.line), loadTasks(v)[0].tasks.map(t => t.line));
	// the writer refuses a line inside a code block
	const f = path.join(v, 'F.md');
	assert.strictEqual(toggleTask({ vault: v, file: f, line: 2, expectedRaw: '- [ ] in code', done: true }).reason, 'changed');
	assert.strictEqual(read(f), toBytes0(text));
});
const toBytes0 = s => Buffer.from(s, 'utf8').toString('latin1');

test('append: refuses a missing vault, a symlinked escape; keeps CRLF; never creates the vault', { skip: P.posix('symlinks need admin rights on Windows') }, () => {
	const gone = path.join(tmp(), 'nope');
	assert.throws(() => appendTask(gone, 'x'), /vault folder was not found/);
	assert.ok(!fs.existsSync(gone));
	const outside = tmp();
	const v1 = tmp();
	fs.symlinkSync(outside, path.join(v1, 'VS claude'));
	assert.throws(() => appendTask(v1, 'x'), /not a folder inside the vault/);
	assert.deepStrictEqual(fs.readdirSync(outside), []);
	const v2 = tmp();
	fs.mkdirSync(path.join(v2, 'VS claude'));
	fs.writeFileSync(path.join(outside, 'T.md'), 'secret\n');
	fs.symlinkSync(path.join(outside, 'T.md'), path.join(v2, 'VS claude', 'Tasks.md'));
	assert.throws(() => appendTask(v2, 'x'), /outside the vault/);
	assert.strictEqual(fs.readFileSync(path.join(outside, 'T.md'), 'utf8'), 'secret\n');
	const v3 = tmp();
	fs.mkdirSync(path.join(v3, 'VS claude'));
	const f = path.join(v3, 'VS claude', 'Tasks.md');
	fs.writeFileSync(f, '# T\r\n\r\n- [ ] old (added 2026-12-01)');
	appendTask(v3, 'new', new Date(2026, 11, 4));
	assert.strictEqual(fs.readFileSync(f, 'utf8'), '# T\r\n\r\n- [ ] old (added 2026-12-01)\r\n- [ ] new (added 2026-12-04)\r\n');
});

test('known-note gate: only notes of the model we sent', () => {
	const v = boardVault();
	const m = buildBoard({ vaultDir: v, now: NOW });
	const known = knownNotePaths(m);
	assert.ok(isKnownNote(known, path.join(v, 'Plan 2026-12-04.md')));
	assert.ok(isKnownNote(known, path.join(v, 'Notes/Ideas.md')));
	assert.ok(!isKnownNote(known, '/etc/passwd'));
	assert.ok(!isKnownNote(known, path.join(v, '.obsidian/skip.md')));
	assert.ok(!isKnownNote(known, undefined));
	assert.ok(!isKnownNote(known, { toString: () => path.join(v, 'Notes/Ideas.md') }));
	assert.strictEqual(knownNotePaths({ ok: false }).size, 0);
	assert.strictEqual(knownNotePaths(null).size, 0);
});

test('append: creates the folder and the file, then only appends', () => {
	const v = tmp();
	const f = appendTask(v, 'one', new Date(2026, 11, 4));
	assert.ok(fs.existsSync(path.join(v, 'VS claude')));
	appendTask(v, 'two', new Date(2026, 11, 4));
	assert.strictEqual(fs.readFileSync(f, 'utf8'), '# VS claude tasks\n\n- [ ] one (added 2026-12-04)\n- [ ] two (added 2026-12-04)\n');
});

// ---- the board

const PLAN = [
	'# Plan 2026-12-04', '',
	'- [ ] **14:00 · 20 min** · Look at pictures',
	'- [x] **13:00 · 10 min** · Early thing',
	'- [ ] **14:20 · 10 min** · Compare layouts',
	'- [ ] **16:15 · 15 min** · Pick the first 3',
	'    - sub bullet, not a task',
	'- [ ] untimed idea',
	'- [x] **12:00** · Done already', '',
].join('\n');

function boardVault() {
	const v = vaultWith({
		'Plan 2026-12-04.md': PLAN,
		'Plan 2026-12-01.md': '- [ ] **09:00** old plan task\n- [x] old done\n',
		'Notes/Ideas.md': '- [ ] idea one (added 2026-12-02)\n- [x] shipped idea\n> - [ ] quoted [[Plan 2026-12-04|the plan]]\n',
		'.obsidian/skip.md': '- [ ] hidden\n', 'Files/skip.md': '- [ ] hidden\n',
		'VS claude/Tasks.md': '# VS claude tasks\n\n- [ ] from the board (added 2026-12-04)\n',
	});
	const t = Date.now();
	fs.utimesSync(path.join(v, 'Notes/Ideas.md'), new Date(t - 5000), new Date(t - 5000));
	fs.utimesSync(path.join(v, 'Plan 2026-12-01.md'), new Date(t - 9000), new Date(t - 9000));
	return v;
}

test('board: today column in time order with clock states, progress, other notes grouped, skips hidden folders', () => {
	const v = boardVault();
	const b = buildBoard({ vaultDir: v, now: NOW });
	assert.strictEqual(b.ok, true);
	assert.strictEqual(b.plan.label, 'Plan 2026-12-04');
	assert.strictEqual(b.plan.isToday, true);
	assert.deepStrictEqual(b.today.map(t => [t.time, t.text, t.state]), [
		['14:00', 'Look at pictures', 'now'], ['14:20', 'Compare layouts', 'next'], ['16:15', 'Pick the first 3', 'later'], ['', 'untimed idea', 'untimed'],
	]);
	assert.strictEqual(b.today[0].duration, '20 min');
	assert.deepStrictEqual(b.progress, { done: 2, total: 6 });
	assert.deepStrictEqual(b.open.map(g => g.label), ['VS claude/Tasks', 'Notes/Ideas', 'Plan 2026-12-01']);
	const flat = b.open.flatMap(g => g.tasks.map(t => t.text));
	assert.ok(!flat.includes('hidden'));
	assert.ok(flat.includes('idea one'));
	assert.ok(flat.includes('quoted the plan'));
	assert.ok(flat.includes('from the board'));
	assert.strictEqual(b.open.find(g => g.label === 'Notes/Ideas').tasks[0].added, 'Dec 2');
	// today's plan ticked lines are in Done, time order; other notes' ticked lines are not
	assert.deepStrictEqual(b.done.map(t => t.text), ['Done already', 'Early thing']);
	assert.deepStrictEqual(b.counts, { today: 4, open: b.open.reduce((n, g) => n + g.tasks.length, 0), done: 2, claude: 0 });
	// raw line and line number are kept
	const t = b.today[1];
	assert.strictEqual(t.raw, '- [ ] **14:20 · 10 min** · Compare layouts');
	assert.strictEqual(fs.readFileSync(t.path, 'utf8').split('\n')[t.line], t.raw);
});

test('board: ticks made through the board show first in Done; unticked ones leave', () => {
	const v = boardVault();
	const ideas = path.join(v, 'Notes/Ideas.md');
	const ticks = [{ path: ideas, body: 'shipped idea' }, { path: path.join(v, 'Plan 2026-12-04.md'), body: '**12:00** · Done already' }, { path: ideas, body: 'not a done line' }];
	const b = buildBoard({ vaultDir: v, now: NOW, ticks });
	assert.deepStrictEqual(b.done.map(t => t.text), ['Done already', 'shipped idea', 'Early thing']);
});

test('board: a plan from another day is shown without clock states and its ticks stay out of Done', () => {
	const v = vaultWith({ 'Plan 2026-12-01.md': '- [ ] **09:00** a\n- [x] b\n' });
	const b = buildBoard({ vaultDir: v, now: NOW });
	assert.strictEqual(b.plan.isToday, false);
	assert.strictEqual(b.plan.dayLabel, 'Dec 1');
	assert.strictEqual(b.today[0].state, 'later');
	assert.deepStrictEqual(b.progress, { done: 1, total: 2 });
	assert.deepStrictEqual(b.done, []);
});

test('board: "✅ today" marks count as done today; no plan, empty vault, missing vault', () => {
	const v = vaultWith({ 'A.md': '- [x] shipped ✅ 2026-12-04\n- [x] old ✅ 2026-11-30\n' });
	const b = buildBoard({ vaultDir: v, now: NOW });
	assert.strictEqual(b.plan, null);
	assert.deepStrictEqual(b.done.map(t => t.text), ['shipped']);
	assert.deepStrictEqual(b.today, []);
	assert.deepStrictEqual(b.progress, { done: 0, total: 0 });
	const e = buildBoard({ vaultDir: tmp(), now: NOW });
	assert.deepStrictEqual([e.ok, e.counts.open, e.open.length], [true, 0, 0]);
	const m = buildBoard({ vaultDir: path.join(tmp(), 'nope'), now: NOW });
	assert.deepStrictEqual([m.ok, m.error], [false, 'no-vault']);
});

test('board: a toggle and the next read agree (end to end on a temp vault)', () => {
	const v = boardVault();
	const b1 = buildBoard({ vaultDir: v, now: NOW });
	const t = b1.today[1];
	const r = toggleTask({ vault: v, file: t.path, line: t.line, expectedRaw: t.raw, done: true });
	assert.strictEqual(r.ok, true);
	const b2 = buildBoard({ vaultDir: v, now: NOW });
	assert.deepStrictEqual(b2.progress, { done: 3, total: 6 });
	assert.ok(!b2.today.some(x => x.text === 'Compare layouts'));
	assert.ok(b2.done.some(x => x.text === 'Compare layouts'));
});

test('cleanText: markdown, links, added tail, done mark', () => {
	assert.deepStrictEqual(cleanText('see [[Home|the home]] and **bold** (added 2026-12-04)'), { text: 'see the home and bold', added: '2026-12-04' });
	assert.strictEqual(cleanText('ship it ✅ 2026-12-04').text, 'ship it');
});

test('page: parses, CSP has a nonce, no inline handlers, no HTML injection paths', () => {
	new vm.Script(JS);
	const html = renderTasksHtml({ nonce: 'abc123', cspSource: 'vscode-resource:' });
	assert.match(html, /script-src 'nonce-abc123'/);
	assert.match(html, /<style nonce="abc123">/);
	assert.ok(!/ on(click|load|error)=/i.test(html));
	assert.ok(!/innerHTML|insertAdjacentHTML|eval\(/.test(JS));
	for (const m of ['toggle', 'add', 'openTask', 'refresh', 'ready']) { assert.ok(JS.includes(`'${m}'`), m); }
});

// ---- Claude column
const CL = (done, text, id, added = '2026-12-04 13:00') => `- [${done ? 'x' : ' '}] ${text} (claude · Job one · added ${added}) ^c-${id}\n`;
function claudeVault() {
	const v = claudeVaultFiles();
	fs.utimesSync(path.join(v, 'VS claude', 'Claude.md'), new Date(NOW), new Date(NOW));   // "edited today" on the fixed test clock, not the real date
	return v;
}
function claudeVaultFiles() {
	return vaultWith({
		'Plan 2026-12-04.md': '- [ ] **14:20 · 10 min** · Compare layouts\n',
		'Notes/Ideas.md': '- [ ] idea one ^c-abcdef\n- [ ] not mine ^x-1\n',
		'VS claude/Claude.md': `# Claude tasks\n\n${CL(false, 'Build the column', '3f9a1b')}${CL(true, 'Shipped the cards', '7a1c9e')}${CL(true, 'Old job', '0e6a12', '2026-11-20 09:00')}`,
		'VS claude/Tasks.md': '- [ ] Log in to Vercel (from Claude · added 2026-12-04) ^o-4b7e21\n- [ ] Plain one (added 2026-12-03)\n',
	});
}

test('board: Claude column has its tasks, with session and time, and Claude.md is not listed twice', () => {
	const v = claudeVault();
	const b = buildBoard({ vaultDir: v, now: NOW });
	assert.ok(b.claude.exists);
	assert.deepStrictEqual(b.claude.open.map(t => [t.text, t.session, t.at, t.spark, t.done]), [['Build the column', 'Job one', '13:00', true, false]]);
	assert.deepStrictEqual(b.claude.done.map(t => t.text), ['Shipped the cards', 'Old job']);   // the file was edited today and a tick has no date, so both count for today
	// not in Open
	const flat = b.open.flatMap(g => g.tasks.map(t => t.text));
	assert.ok(!b.open.some(g => g.path.endsWith('Claude.md')));
	assert.ok(!flat.some(t => /Build the column|Shipped the cards/.test(t)));
	// Claude's done task of today also shows in Done, once
	assert.strictEqual(b.done.filter(t => t.text === 'Shipped the cards').length, 1);
	assert.strictEqual(b.done.find(t => t.text === 'Shipped the cards').spark, true);
	assert.strictEqual(b.counts.claude, 1);
	// every Claude task appears exactly once over the whole model
	const all = [...b.today, ...b.open.flatMap(g => g.tasks), ...b.done, ...b.claude.open];
	assert.strictEqual(all.filter(t => /Build the column/.test(t.text)).length, 1);
});

test('board: owner tasks "from Claude" get the flag and lose the tail and the id; the board never shows ^id', () => {
	const v = claudeVault();
	const b = buildBoard({ vaultDir: v, now: NOW });
	const g = b.open.find(x => x.label === 'VS claude/Tasks');
	const owner = g.tasks.find(t => /Vercel/.test(t.text));
	assert.deepStrictEqual([owner.text, owner.fromClaude, owner.added], ['Log in to Vercel', true, 'Dec 4']);
	assert.strictEqual(g.tasks.find(t => /Plain one/.test(t.text)).fromClaude, false);
	const ideas = b.open.find(x => x.label === 'Notes/Ideas').tasks;
	assert.strictEqual(ideas[0].text, 'idea one');             // a trailing ^c-id of an ordinary line is hidden
	assert.strictEqual(ideas[1].text, 'not mine ^x-1');        // anything else with a caret stays
	const json = JSON.stringify(b);
	assert.ok(!/\^[co]-[0-9a-f]{6}/.test(json.replace(/"(raw|body)":"[^"]*"/g, '')), 'no ^id in any displayed field');
});

test('cleanText: strips only a trailing ^c-/^o- id block, with or without an added tail', () => {
	assert.strictEqual(cleanText('Build it ^c-3f9a1b').text, 'Build it');
	assert.strictEqual(cleanText('Build it (added 2026-12-04) ^o-3f9a1b').text, 'Build it');
	assert.strictEqual(cleanText('a ^c-3f9a1b b').text, 'a ^c-3f9a1b b');
	assert.strictEqual(cleanText('x^c-3f9a1b').text, 'x^c-3f9a1b');
	assert.strictEqual(cleanText('Look at 2^3').text, 'Look at 2^3');
});

test('board: the owner ticks a Claude task through the guarded toggle; it moves to Done and stays one byte', () => {
	const v = claudeVault();
	let b = buildBoard({ vaultDir: v, now: NOW });
	const known = knownNotePaths(b);
	const t = b.claude.open[0];
	assert.ok(isKnownNote(known, t.path), 'the board may name Claude.md');
	const before = read(t.path);
	const r = toggleTask({ vault: v, file: t.path, line: t.line, expectedRaw: t.raw, done: true });
	assert.deepStrictEqual([r.ok, r.changed], [true, true]);
	const after = read(t.path);
	assert.strictEqual(after.length, before.length);
	assert.strictEqual([...before].filter((c, i) => c !== after[i]).length, 1);
	fs.utimesSync(t.path, new Date(NOW), new Date(NOW));
	b = buildBoard({ vaultDir: v, now: NOW, ticks: [{ path: t.path, body: parseTaskLine(r.raw).body }] });
	assert.strictEqual(b.claude.open.length, 0);
	assert.deepStrictEqual(b.done.map(x => x.text), ['Build the column', 'Shipped the cards', 'Old job']);   // ticked through the board: first
	// a stale view is refused, as for any note
	const stale = toggleTask({ vault: v, file: t.path, line: t.line, expectedRaw: t.raw, done: true });
	assert.strictEqual(stale.ok, false);
});

test('board: without Claude.md the column is empty and the model still holds together', () => {
	const v = vaultWith({ 'Plan 2026-12-04.md': '- [ ] a\n' });
	const b = buildBoard({ vaultDir: v, now: NOW });
	assert.deepStrictEqual([b.claude.exists, b.claude.open, b.claude.done, b.counts.claude], [false, [], [], 0]);
	assert.ok(!knownNotePaths(b).has(b.claude.path));
});

test('page: has the Claude column and tab, the spark, the from-Claude chip and the live tick', () => {
	const html = renderTasksHtml({ nonce: 'n' });
	for (const needle of ["claudeCol(m)", "'Claude', m.counts.claude", "from Claude", "just-added", "data-col=\"done\"", "function onModel"]) {
		assert.ok(html.includes(needle), needle);
	}
	new vm.Script(JS);
});
