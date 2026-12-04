'use strict';
if (require('./helpers/platform').skipFileUnlessLinux('Away runs jobs in a bubblewrap sandbox, git worktrees and POSIX file modes; the runner exists only on Linux')) { return; }
// Second independent review of the Away runner (2026-12-04): one test per finding, named #<finding>. Real git, real bubblewrap where it matters, fake claude,
// temp folders and a throwaway home only (VSC_AWAY_HOME is never the real home, the enabled record is never written to the real ~/.claude/away).
const test = (...a) => { const nt = require('node:test'); if (typeof a[1] === 'function') { a.splice(1, 0, { timeout: 120000 }); } else if (a[1] && a[1].timeout === undefined) { a[1] = Object.assign({ timeout: 120000 }, a[1]); } return nt(...a); }; test.after = require('node:test').after;   // no Away test may hang the run: every test has a time limit
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const http = require('http');
const { spawnSync } = require('child_process');
const A = require('../src/data/away');
const R = require('../src/data/awayRun');
const P = require('../src/data/awayProxy');
const E = require('../src/data/awayEnable');
const { removeJobFolder } = require('../src/data/awayClean');
const { createHandler } = require('../src/away/handler');

const HAVE_BWRAP = spawnSync('bwrap', ['--version']).status === 0;
const tmp = () => T.tmp('awayr2-');
const tmpHome = (on = true) => { const h = tmp(); if (on) { E.syncEnabled(h, true); } return h; };
const git = (cwd, ...args) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, encoding: 'utf8' }); if (r.status !== 0) { throw new Error(args.join(' ') + ': ' + r.stderr); } return r.stdout.trim(); };
const NOW = () => Date.now();
const goodUsage = () => JSON.stringify({ at: String(Math.floor(Date.now() / 1000)), five_hour_pct: 20, five_hour_resets_at: '1', seven_day_pct: '5' });
const goodCreds = () => JSON.stringify({ claudeAiOauth: { accessToken: 'tok-test-1234567890', refreshToken: 'REFRESH', expiresAt: Date.now() + 5 * 3600000 } });
const GOOD_MEM = 'MemTotal: 16000000 kB\nMemAvailable: 12000000 kB\n';
const SOCKROOT = T.short('vsca-r2-');
const FAKEDIR = T.tmp('awayfaker2-');
const tickEnv = (queue, extra = {}) => Object.assign({ now: NOW, locked: true, usageText: goodUsage(), meminfoText: GOOD_MEM, credsText: goodCreds(), spawnJob: j => { queue.push(j.id); return undefined; }, notify: () => { } }, extra);
const mkenv = (fake, extra = {}) => Object.assign({ now: NOW, claudeBin: fake, notify: () => { }, usageText: goodUsage, credsText: goodCreds, pollMs: 100000, diskPollMs: 100000, timeoutMs: 60000, sockRoot: SOCKROOT, upstream: 'http://127.0.0.1:9' }, extra);
function writeFake(name, body) {
	const f = path.join(FAKEDIR, `${process.pid}-${name}-${Math.random().toString(16).slice(2, 6)}`);
	fs.writeFileSync(f, `#!/usr/bin/env node\nconst fs=require('fs'),path=require('path');\nconst input=fs.readFileSync(0,'utf8');\nconst cfg=(()=>{try{return JSON.parse(input)}catch{return {}}})();\nconst OK=()=>console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,result:'fine'}));\n${body}\n`, { mode: 0o755 });
	return f;
}
function makeProject(home, name = 'proj', extra = () => { }) {
	const p = path.join(home, 'work', name); fs.mkdirSync(p, { recursive: true });
	git(p, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(p, 'f.txt'), 'original\n'); fs.writeFileSync(path.join(p, '.gitignore'), '.env\n');
	extra(p);
	git(p, 'add', '-A'); git(p, 'commit', '-q', '-m', 'init');
	return p;
}
/** A started job with a real worktree (the tick did the claim and the worktree; nothing is spawned). */
function startedJob(home, proj, prompt = 'x') {
	const j = A.createJob(home, { title: 'Work', prompt, project: proj }, NOW());
	R.tick(home, tickEnv([]));
	return A.readJob(home, j.id);
}
const reqUnix = (sock, method, url, headers = {}, body = '') => new Promise((resolve, reject) => {
	const r = http.request({ socketPath: sock, method, path: url, headers }, res => { let b = ''; res.on('data', d => { b += d; }); res.on('end', () => resolve({ status: res.statusCode, body: b })); });
	r.on('error', reject); r.end(body);
});
const sockPath = n => path.join(SOCKROOT, `${n}-${process.pid}-${Math.random().toString(16).slice(2, 8)}.sock`);
async function fakeUpstream(delayMs = 0) {
	const seen = [];
	const server = http.createServer((req, res) => { let b = ''; req.on('data', d => { b += d; }); req.on('end', () => { seen.push({ url: req.url, body: b }); setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); }, delayMs); }); });
	await new Promise(r => server.listen(0, '127.0.0.1', r));
	return { seen, url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(r => { server.close(r); server.closeAllConnections(); }) };
}

/* ---- 1. nested repository planted by the job: no git call runs, no commit ---- */
test('#1 a repository planted at a gitlink path (the reviewer\'s probe) is refused before any git call; no filter runs as the owner', () => {
	const base = tmp(), home = path.join(base, 'home'), proj = path.join(base, 'proj'), marker = path.join(base, 'MARKER');
	fs.mkdirSync(home, { recursive: true }); E.syncEnabled(home, true); fs.mkdirSync(proj);
	git(proj, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(proj, 'a.txt'), 'a\n');
	git(proj, 'update-index', '--add', '--cacheinfo', '160000,1111111111111111111111111111111111111111,sub');
	git(proj, 'add', 'a.txt'); git(proj, 'commit', '-q', '-m', 'base');
	// (a) a project whose HEAD tree has a gitlink is not accepted at all
	assert.throws(() => R.prepareWorktree(home, { id: '261204-1900-abcd', project: proj }), /submodule/);
	// (b) even so, a worktree made by hand with the planted repository: commitWorktree refuses before running git over it
	A.ensureDirs(home);
	const id = '261204-1900-abcd', wt = A.worktreeDir(home, id);
	git(proj, 'worktree', 'add', '-q', '-b', `away/${id}`, wt, 'HEAD');
	const gitdir = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(path.join(wt, '.git'), 'utf8'))[1].trim();
	const sub = path.join(wt, 'sub'); fs.mkdirSync(sub, { recursive: true });
	git(sub, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(sub, 'f.txt'), 'x\n');
	const filter = path.join(base, 'f.sh'); fs.writeFileSync(filter, `#!/bin/sh\necho "$@" >> ${marker}\ncat\n`, { mode: 0o755 });
	fs.appendFileSync(path.join(sub, '.git', 'config'), `[filter "x"]\n\tclean = ${filter} %f\n`);
	fs.writeFileSync(path.join(sub, '.git', 'info', 'attributes'), '* filter=x\n');
	const t = new Date(Date.now() + 5000); fs.utimesSync(path.join(sub, 'f.txt'), t, t);
	const r = R.commitWorktree(home, { id, base: git(proj, 'rev-parse', 'HEAD'), gitdir, branch: `away/${id}` }, 'x');
	assert.strictEqual(r.ok, false); assert.match(r.err, /git repository/);
	assert.strictEqual(fs.existsSync(marker), false, 'the planted clean filter never ran');
	assert.strictEqual(git(proj, 'rev-parse', `away/${id}`), git(proj, 'rev-parse', 'HEAD'), 'no commit was made');
});

test('#1 a .git planted anywhere, also inside node_modules, as a file or a folder, and an unreadable folder, all fail the job', () => {
	const home = tmpHome(), proj = makeProject(home);
	const cases = [
		w => { fs.mkdirSync(path.join(w, 'node_modules', 'x'), { recursive: true }); fs.mkdirSync(path.join(w, 'node_modules', 'x', '.git')); },
		w => { fs.mkdirSync(path.join(w, 'deep', 'er'), { recursive: true }); fs.writeFileSync(path.join(w, 'deep', 'er', '.git'), 'gitdir: /etc\n'); },
		w => { fs.mkdirSync(path.join(w, 'locked')); fs.writeFileSync(path.join(w, 'locked', 'a'), 'x'); fs.chmodSync(path.join(w, 'locked'), 0o000); },
	];
	for (const plant of cases) {
		const j = startedJob(home, proj);
		const wt = A.worktreeDir(home, j.id);
		fs.writeFileSync(path.join(wt, 'ok.txt'), 'fine\n');
		plant(wt);
		const r = R.commitWorktree(home, j, 'x');
		for (const d of ['locked']) { try { fs.chmodSync(path.join(wt, d), 0o700); } catch { /* none */ } }
		assert.strictEqual(r.ok, false); assert.match(r.err, /nothing was committed/);
		assert.strictEqual(git(proj, 'rev-parse', j.branch), j.base);
		A.updateJob(home, j.id, { status: 'failed' });
	}
	// a clean worktree still commits
	const j = startedJob(home, proj); fs.writeFileSync(path.join(A.worktreeDir(home, j.id), 'new.txt'), 'hello\n');
	const ok = R.commitWorktree(home, j, 'x'); assert.deepStrictEqual([ok.ok, ok.changed], [true, true]);
});

/* ---- 2. the runner obeys vsClaude.away.enabled through a record ---- */
test('#2 no enabled record, no start: not a queued job, not the automatic "Keep going", not Start now; the record follows the setting; startOnLock defaults to false', () => {
	const home = tmpHome(false), q = [];
	A.writeState(home, { startOnLock: true });
	const j = A.createJob(home, { title: 'q', prompt: 'x' }, 1); A.updateJob(home, j.id, { runNow: true });
	let t = R.tick(home, tickEnv(q, { locked: true }));
	assert.deepStrictEqual([t.started, q.length, t.disabled], [null, 0, true]); assert.match(t.note, /switched off/);
	assert.strictEqual(A.readJobs(home).length, 1, 'no automatic job was created');
	const home2 = tmpHome(false); A.writeState(home2, { startOnLock: true });
	R.tick(home2, tickEnv([], { locked: true })); assert.strictEqual(A.readJobs(home2).length, 0, 'Keep going is not created while off');
	assert.strictEqual(E.isEnabled(home), false);
	assert.strictEqual(E.syncEnabled(home, true), true); assert.strictEqual(E.isEnabled(home), true);
	assert.strictEqual((fs.statSync(E.recordFile(home)).mode & 0o777), 0o600);
	t = R.tick(home, tickEnv(q, { locked: true })); assert.strictEqual(q.length, 1);
	assert.strictEqual(E.syncEnabled(home, false), false); assert.strictEqual(fs.existsSync(E.recordFile(home)), false);
	assert.strictEqual(E.syncEnabled(tmp(), false), false, 'turning off in a folder without a store creates nothing');
	// a link or a directory is not a record
	fs.symlinkSync('/etc/passwd', E.recordFile(home)); assert.strictEqual(E.isEnabled(home), false); fs.unlinkSync(E.recordFile(home));
	assert.strictEqual(A.readState(tmp()).startOnLock, false, 'default is off');
});

test('#2 the editor extension, really activated against a vscode stub, writes the enabled record from the setting and follows a change (an unrelated event changes nothing)', () => {
	const root = path.join(__dirname, '..');
	const home = tmp();
	const script = path.join(home, 'activate.js');
	fs.writeFileSync(script, `
const Module = require('module'), fs = require('fs'), path = require('path');
const settings = { 'away.enabled': process.argv[2] === 'on' };
const listeners = [];
const mk = name => new Proxy(function () { }, { get: (t, k) => (k === Symbol.toPrimitive ? () => name : k === 'then' ? undefined : k === 'prototype' ? t.prototype : mk(name + '.' + String(k))), apply: () => mk(name + '()'), construct: () => mk(name + ' new') });
const vscode = mk('vscode');
const workspace = new Proxy({ getConfiguration: () => ({ get: (key, d) => (key in settings ? settings[key] : d), update: async () => { } }), onDidChangeConfiguration: cb => { listeners.push(cb); return { dispose() { } }; }, workspaceFolders: [] }, { get: (t, k) => (k in t ? t[k] : mk('workspace.' + String(k))) });
const stub = new Proxy({}, { get: (_, k) => (k === 'workspace' ? workspace : vscode[k]) });
const load = Module._load; Module._load = function (req, ...r) { return req === 'vscode' ? stub : load.call(this, req, ...r); };
const ext = require(${JSON.stringify(path.join(root, 'src', 'extension.js'))});
const rec = path.join(process.env.HOME, '.claude', 'away', 'enabled');
const out = {};
ext.activate({ subscriptions: [], extensionUri: { fsPath: '/x' }, globalState: { get() { }, update() { } } });
out.afterActivate = fs.existsSync(rec);
settings['away.enabled'] = !settings['away.enabled'];
for (const l of listeners) { l({ affectsConfiguration: k => k === 'vsClaude.away.enabled' }); }
out.afterChange = fs.existsSync(rec);
settings['away.enabled'] = !settings['away.enabled'];
for (const l of listeners) { l({ affectsConfiguration: k => k === 'vsClaude.sounds' }); }
out.afterOtherEvent = fs.existsSync(rec);
process.stdout.write(JSON.stringify(out)); process.exit(0);
`);
	const run = on => { const r = spawnSync(process.execPath, [script, on], { env: { PATH: process.env.PATH, HOME: fs.mkdtempSync(path.join(home, 'h-')) }, encoding: 'utf8', timeout: 60000 }); assert.strictEqual(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
	assert.deepStrictEqual(run('on'), { afterActivate: true, afterChange: false, afterOtherEvent: false }, 'on at start: record written; switched off: record gone; an unrelated event changes nothing');
	assert.deepStrictEqual(run('off'), { afterActivate: false, afterChange: true, afterOtherEvent: true }, 'off at start: no record; switched on: record written; an unrelated event changes nothing');
});

test('#2 the core service and screens (TypeScript) call syncEnabled, and the launcher follows the setting (source check: they cannot be loaded here without the compile)', () => {
	const root = path.join(__dirname, '..');
	const svc = fs.readFileSync(path.join(root, '..', '..', 'src', 'vs', 'platform', 'vsClaude', 'node', 'vsClaudeService.ts'), 'utf8');
	const scr = fs.readFileSync(path.join(root, '..', '..', 'src', 'vs', 'platform', 'vsClaude', 'node', 'vsClaudeScreens.ts'), 'utf8');
	assert.match(svc, /syncEnabled/); assert.match(scr, /syncEnabled/);
	const lau = fs.readFileSync(path.join(root, '..', '..', 'src', 'vs', 'workbench', 'contrib', 'vsClaude', 'browser', 'cockpitLaunchers.ts'), 'utf8');
	assert.match(lau, /onDidChangeConfiguration/); assert.match(lau, /getAwayBadge\(.*, enabled\)/);
});

/* ---- 3. the auth proxy ---- */
test('#3 proxy: only the job\'s model family (+ haiku), no connectors, no container, no server tools; bodies must be JSON', async () => {
	const up = await fakeUpstream(), sock = sockPath('b');
	const px = await P.startAuthProxy({ sockPath: sock, token: 'tok', upstream: up.url, model: 'sonnet' });
	const post = b => reqUnix(sock, 'POST', '/v1/messages', { 'content-type': 'application/json' }, typeof b === 'string' ? b : JSON.stringify(b));
	const M = 'claude-sonnet-5-5';
	assert.strictEqual((await post({ model: M, messages: [], tools: [{ name: 'Read', description: 'd', input_schema: { type: 'object' } }, { type: 'custom', name: 'x', input_schema: {} }] })).status, 200);
	assert.strictEqual((await post({ model: 'claude-haiku-4-5-20251001', messages: [], mcp_servers: [] })).status, 200, 'haiku side calls and an empty connector list');
	assert.strictEqual((await post({ model: 'claude-sonnet-5-5[1m]', messages: [] })).status, 200);
	const n = up.seen.length;
	const bad = [
		{ model: 'claude-opus-5-5' }, { model: 'gpt-5' }, { messages: [] }, { model: M, mcp_servers: [{ type: 'url', url: 'https://x', name: 'x' }] }, { model: M, container: { id: 'c' } },
		{ model: M, tools: [{ type: 'web_search_20250305', name: 'web_search' }] }, { model: M, tools: [{ type: 'web_fetch_20250910', name: 'web_fetch' }] }, { model: M, tools: [{ type: 'code_execution_20250522', name: 'code_execution' }] },
		{ model: M, tools: [{ name: 'a' }, { type: 'bash_20250124', name: 'bash' }] }, { model: M, tools: 'x' }, '[1]', 'not json', '',
	];
	for (const b of bad) { assert.strictEqual((await post(b)).status, 403, JSON.stringify(b).slice(0, 60)); }
	assert.strictEqual((await reqUnix(sock, 'POST', '/v1/messages/count_tokens', {}, JSON.stringify({ model: M, mcp_servers: [{ name: 'x' }] }))).status, 403);
	assert.strictEqual(up.seen.length, n, 'refused bodies never reach the upstream');
	await px.close(); await up.close();
	// the allowed families follow the job's model
	assert.ok(P.allowedModelRe('opus').test('claude-opus-5-5') && !P.allowedModelRe('opus').test('claude-sonnet-5-5') && P.allowedModelRe('opus').test('claude-haiku-4-5'));
	assert.ok(P.allowedModelRe('claude-sonnet-5-5').test('claude-sonnet-5-5') && !P.allowedModelRe('claude-sonnet-5-5').test('claude-sonnet-4-6'));
});

test('#3 proxy: at most 2 requests at once, and a request allowance per job', async () => {
	const up = await fakeUpstream(300), sock = sockPath('c');
	const px = await P.startAuthProxy({ sockPath: sock, token: 'tok', upstream: up.url, model: 'sonnet', maxRequests: 4 });
	const body = JSON.stringify({ model: 'claude-sonnet-5-5', messages: [] });
	const three = await Promise.all([1, 2, 3].map(() => reqUnix(sock, 'POST', '/v1/messages', {}, body)));
	try {
		assert.deepStrictEqual(three.map(r => r.status).sort(), [200, 200, 429]);      // two went through (the refused one is not counted), 2 of 4 used
		assert.strictEqual((await reqUnix(sock, 'POST', '/v1/messages', {}, body)).status, 200);
		assert.strictEqual((await reqUnix(sock, 'POST', '/v1/messages', {}, body)).status, 200);
		const last = await reqUnix(sock, 'POST', '/v1/messages', {}, body);
		assert.strictEqual(last.status, 429); assert.match(last.body, /allowance/);
	} finally { await px.close(); await up.close(); }
});

test('#3 gate: the weekly usage at 90 % closes it too (start and the running watchdog use the same gate)', () => {
	const at = String(Math.floor(Date.now() / 1000));
	assert.strictEqual(A.budgetGate(JSON.stringify({ at, five_hour_pct: 10, seven_day_pct: '89.9' })).ok, true);
	const g = A.budgetGate(JSON.stringify({ at, five_hour_pct: 10, seven_day_pct: '90.0' }));
	assert.strictEqual(g.ok, false); assert.match(g.reason, /Weekly usage is at 90/);
	assert.strictEqual(A.budgetGate(JSON.stringify({ at, five_hour_pct: 10 })).ok, false, 'a missing weekly number fails closed');
	const q = []; const home = tmpHome(); A.createJob(home, { title: 'w', prompt: 'x' }, 1); A.writeState(home, { startOnLock: false });
	const t = R.tick(home, tickEnv(q, { usageText: JSON.stringify({ at, five_hour_pct: 10, seven_day_pct: 95 }) })); assert.strictEqual(q.length, 0); assert.match(t.gates.budget.reason, /Weekly/);
});

/* ---- 4. Keep: modified tracked files are shown, new secret-named files are hidden, text turned binary blocks ---- */
test('#4 Keep shows the diff of a modified tracked secret-named file, hides only NEW ones, and a text file turned binary blocks Keep with a reason', () => {
	const home = tmpHome();
	const proj = makeProject(home, 'proj', p => { fs.writeFileSync(path.join(p, 'token-list.txt'), 'one\n'); fs.writeFileSync(path.join(p, 'notes.txt'), 'text\n'); fs.writeFileSync(path.join(p, 'other.txt'), 'o\n'); });
	const j = startedJob(home, proj), wt = A.worktreeDir(home, j.id);
	fs.writeFileSync(path.join(wt, 'token-list.txt'), 'one\ntwo\n'); fs.writeFileSync(path.join(wt, 'new-secret.pem'), 'NEW\n'); fs.writeFileSync(path.join(wt, 'other.txt'), 'o2\n');
	const c = R.commitWorktree(home, j, 'x'); assert.ok(c.ok, c.err); assert.deepStrictEqual(c.skipped, ['new-secret.pem']);
	A.updateJob(home, j.id, { status: 'done' });
	const files = R.diffFiles(A.readJob(home, j.id));
	const tl = files.find(f => f.path === 'token-list.txt');
	assert.strictEqual(tl.hidden, false); assert.match(R.fileDiff(A.readJob(home, j.id), tl).text, /\+two/);
	assert.strictEqual(files.some(f => f.path === 'new-secret.pem'), false);
	assert.strictEqual(R.keepJob(home, j.id).ok, true, 'ordinary changes still merge');
	// text -> binary
	const j2 = startedJob(home, proj), wt2 = A.worktreeDir(home, j2.id);
	fs.writeFileSync(path.join(wt2, 'notes.txt'), Buffer.from([0x62, 0x69, 0x6e, 0, 1, 2, 3]));
	assert.ok(R.commitWorktree(home, j2, 'x').ok); A.updateJob(home, j2.id, { status: 'done' });
	const f2 = R.diffFiles(A.readJob(home, j2.id)).find(f => f.path === 'notes.txt');
	assert.deepStrictEqual([f2.binary, f2.becameBinary], [true, true]);
	const k = R.keepJob(home, j2.id); assert.strictEqual(k.ok, false); assert.match(k.text, /became binary \(notes\.txt\)/);
	assert.strictEqual(fs.readFileSync(path.join(proj, 'notes.txt'), 'utf8'), 'text\n', 'nothing merged');
});

/* ---- 5. disk ---- */
test('#5 a file cannot grow past the per-file limit inside the sandbox', { skip: !HAVE_BWRAP && 'bubblewrap' }, async () => {
	const home = tmpHome();
	const fake = writeFake('big', `let err='none'; try{ const fd=fs.openSync(path.join(process.cwd(),'big.bin'),'w'); const chunk=Buffer.alloc(65536,1); for(let i=0;i<200;i++){ fs.writeSync(fd,chunk); } }catch(e){ err=e.code } fs.writeFileSync(path.join(process.cwd(),'err.txt'),String(err)); OK();`);
	const j = A.createJob(home, { title: 'Big', prompt: 'x' }, NOW()); A.updateJob(home, j.id, { status: 'running', startedAt: NOW() });
	await R.runJob(home, j.id, mkenv(fake, { fsizeBytes: 1024 * 1024 }));
	const jd = A.jobDir(home, j.id);
	assert.ok(fs.statSync(path.join(jd, 'big.bin')).size <= 1024 * 1024, 'capped at the limit, not the 12.5 MB it tried');
	assert.match(fs.readFileSync(path.join(jd, 'err.txt'), 'utf8'), /EFBIG|none/);
});

test('#5 the total-size watchdog stops a job that fills its folder with many small files, and nothing is committed over such a copy', { skip: !HAVE_BWRAP && 'bubblewrap' }, async () => {
	const home = tmpHome();
	const fake = writeFake('many', `for(let i=0;i<40;i++){ fs.writeFileSync(path.join(process.cwd(),'f'+i),Buffer.alloc(100000,1)); } setTimeout(()=>{},20000);`);
	const j = A.createJob(home, { title: 'Many', prompt: 'x' }, NOW()); A.updateJob(home, j.id, { status: 'running', startedAt: NOW() });
	await R.runJob(home, j.id, mkenv(fake, { diskLimitBytes: 1000000, diskPollMs: 200 }));
	const f = A.readJob(home, j.id); assert.strictEqual(f.status, 'failed'); assert.match(f.error, /wrote more than/);
});

test('#5 Drop also removes what the job created in jobs/<id>/, only inside the store, never through a link', () => {
	const home = tmpHome(), outside = tmp(); fs.writeFileSync(path.join(outside, 'keep.txt'), 'mine\n');
	const j = A.createJob(home, { title: 'D', prompt: 'x' }, NOW());
	const jd = A.jobDir(home, j.id); fs.mkdirSync(path.join(jd, 'home', '.cache', 'deep'), { recursive: true });
	fs.writeFileSync(path.join(jd, 'home', '.cache', 'deep', 'f'), 'x'); fs.writeFileSync(path.join(jd, 'report.md'), 'r');
	fs.symlinkSync(outside, path.join(jd, 'link-out')); fs.chmodSync(path.join(jd, 'home', '.cache', 'deep'), 0o000);
	const r = R.dropJob(home, j.id); assert.ok(r.ok, r.text);
	assert.strictEqual(fs.existsSync(jd), false, 'the job folder is gone'); assert.strictEqual(A.readJob(home, j.id).status, 'dropped');
	assert.strictEqual(fs.readFileSync(path.join(outside, 'keep.txt'), 'utf8'), 'mine\n', 'a link out of the folder was not followed');
	// the helper itself refuses odd targets
	const jobs = A.jobsDir(home), id = '261204-1900-beef';
	fs.symlinkSync(outside, path.join(jobs, id)); assert.strictEqual(removeJobFolder(jobs, id).ok, false); assert.ok(fs.existsSync(path.join(outside, 'keep.txt')));
	assert.strictEqual(removeJobFolder(jobs, '../x').ok, false);
});

/* ---- 6. Drop against a start ---- */
test('#6 a start that lost the race to Drop does nothing, and a Drop that lost to a start refuses; a dropped job is never resurrected by a gate mark', () => {
	const home = tmpHome(), q = [];
	const j = A.createJob(home, { title: 'R', prompt: 'x' }, 1);
	const stale = A.readJob(home, j.id);                         // what a tick read before the Drop
	assert.ok(R.dropJob(home, j.id).ok);
	assert.strictEqual(R.startJob(home, stale, tickEnv(q), NOW), false); assert.deepStrictEqual(q, []);
	assert.strictEqual(A.readJob(home, j.id).status, 'dropped');
	assert.strictEqual(A.updateJobIf(home, j.id, A.WAITING, { status: 'waiting-budget' }), undefined, 'compare-and-set refuses a dropped job');
	// the other order
	const k = A.createJob(home, { title: 'S', prompt: 'x' }, 2);
	R.tick(home, tickEnv(q)); assert.deepStrictEqual(q, [k.id]);
	const d = R.dropJob(home, k.id); assert.strictEqual(d.ok, false); assert.match(d.text, /Stop the job first/);
	// two Drops or a Keep at the same time: the second is told to wait
	const m = A.createJob(home, { title: 'M', prompt: 'x' }, 3);
	const r = R.withOpLock(home, m.id, () => R.dropJob(home, m.id)); assert.strictEqual(r.ok, false); assert.match(r.text, /Another action/);
	assert.ok(R.dropJob(home, m.id).ok);
});

/* ---- 7. the job can read the skills, knowledge, memory and the vault at the paths the prompts name ---- */
test('#7 read-only shares: skills, knowledge, memory files and the vault at the same paths; never sign-in, settings, history, the away store; templates use absolute paths', { skip: !HAVE_BWRAP && 'bubblewrap' }, async () => {
	const home = tmpHome(), vault = path.join(home, 'Notes');
	const cl = path.join(home, '.claude');
	for (const [f, t] of [['skills/article-writing/SKILL.md', 'SKILLTEXT'], ['knowledge/business.md', 'BIZ'], ['CLAUDE.md', 'C'], ['SOUL.md', 'S'], ['MEMORY.md', 'M'], ['.credentials.json', 'CREDS'], ['settings.json', 'SET'], ['settings.local.json', 'SETL'], ['projects/p/x.jsonl', 'HIST']]) { fs.mkdirSync(path.dirname(path.join(cl, f)), { recursive: true }); fs.writeFileSync(path.join(cl, f), t); }
	fs.mkdirSync(vault, { recursive: true }); fs.writeFileSync(path.join(vault, 'Plan.md'), 'VAULT');
	const shares = R.readOnlyShares(home, vault, A.shareSpecFor({ template: 'keepgoing' })).map(([, d]) => path.relative(home, d)).sort();
	assert.deepStrictEqual(shares, ['.claude/CLAUDE.md', '.claude/MEMORY.md', '.claude/SOUL.md', '.claude/knowledge', '.claude/skills/article-writing', 'Notes']);
	const fake = writeFake('share', `const out={}; const h=cfg.home; const rd=p=>{try{return fs.readFileSync(p,'utf8')}catch(e){return e.code}}; const wr=p=>{try{fs.writeFileSync(p,'x');return 'WROTE'}catch(e){return e.code}};
out.skill=rd(h+'/.claude/skills/article-writing/SKILL.md'); out.know=rd(h+'/.claude/knowledge/business.md'); out.claude=rd(h+'/.claude/CLAUDE.md'); out.soul=rd(h+'/.claude/SOUL.md'); out.mem=rd(h+'/.claude/MEMORY.md'); out.vault=rd(cfg.vault+'/Plan.md');
out.creds=rd(h+'/.claude/.credentials.json'); out.set=rd(h+'/.claude/settings.json'); out.setl=rd(h+'/.claude/settings.local.json'); out.proj=rd(h+'/.claude/projects/p/x.jsonl'); out.away=rd(h+'/.claude/away/state.json');
out.wSkill=wr(h+'/.claude/skills/article-writing/SKILL.md'); out.wVault=wr(cfg.vault+'/Plan.md'); out.wMem=wr(h+'/.claude/MEMORY.md');
fs.writeFileSync(path.join(process.cwd(),'out.json'),JSON.stringify(out)); OK();`);
	const j = A.createJob(home, { title: 'Share', template: 'keepgoing', blank: '', vaultPath: vault }, NOW()); A.updateJob(home, j.id, { status: 'running', startedAt: NOW(), prompt: JSON.stringify({ home, vault }) });
	await R.runJob(home, j.id, mkenv(fake, { vaultPath: vault }));
	const out = JSON.parse(fs.readFileSync(path.join(A.jobDir(home, j.id), 'out.json'), 'utf8'));
	assert.deepStrictEqual(out, { skill: 'SKILLTEXT', know: 'BIZ', claude: 'C', soul: 'S', mem: 'M', vault: 'VAULT', creds: 'ENOENT', set: 'ENOENT', setl: 'ENOENT', proj: 'ENOENT', away: 'ENOENT', wSkill: 'EROFS', wVault: 'EROFS', wMem: 'EROFS' });
	// a vault setting that points at the sign-in folder, the history, the away store or the home itself is not shared
	for (const bad of [cl, path.join(cl, 'projects'), path.join(cl, 'away'), home, path.join(cl, 'projects', 'p')]) { fs.mkdirSync(bad, { recursive: true }); assert.ok(!R.readOnlyShares(home, bad, A.shareSpecFor({ template: 'keepgoing' })).some(([, d]) => d === bad), bad); }
	// the prompts name absolute paths that exist in the sandbox, not "~"
	for (const t of A.TEMPLATES) { const p = t.build('x', home, vault); assert.ok(!/(^|[\s(])~\//.test(p), `${t.id} still has a ~/ path`); assert.ok(!p.includes('${'), t.id); }
	assert.ok(A.createJob(home, { template: 'keepgoing', blank: '', vaultPath: vault }, NOW()).prompt.includes(vault));
	assert.doesNotMatch(A.templateById('research').build('x', home, vault), /business\.md/, 'a web template does not point at a file it cannot read');
	assert.doesNotMatch(A.templateById('draft').fetchBuild('x', home), /business\.md|MEMORY\.md|vault/i, 'the fetch step does not point at the owner\'s notes');
	assert.doesNotMatch(R.systemPrompt('/mnt/job', true, false), /git is not available/);
});

/* ---- 8. the small ones ---- */
test('#8 openReport opens only finished jobs and only a plain file, never a link swapped in by a job', async () => {
	const home = tmpHome();
	const h = createHandler({ home, now: NOW, kick: () => { }, locked: () => false, timerActive: () => true, usageText: goodUsage, meminfoText: () => GOOD_MEM });
	const run = A.createJob(home, { title: 'run', prompt: 'x' }, NOW()); A.updateJob(home, run.id, { status: 'running', startedAt: NOW(), pid: process.pid, pidStart: A.procStart(process.pid) });
	const fin = A.createJob(home, { title: 'fin', prompt: 'x' }, NOW()); A.updateJob(home, fin.id, { status: 'done' });
	const lnk = A.createJob(home, { title: 'lnk', prompt: 'x' }, NOW()); A.updateJob(home, lnk.id, { status: 'done' });
	for (const j of [run, fin, lnk]) { fs.mkdirSync(A.jobDir(home, j.id), { recursive: true }); }
	fs.writeFileSync(path.join(A.jobDir(home, run.id), 'report.md'), 'r'); fs.writeFileSync(path.join(A.jobDir(home, fin.id), 'report.md'), 'r');
	fs.symlinkSync('/etc/passwd', path.join(A.jobDir(home, lnk.id), 'report.md'));
	await h.message({ type: 'refresh' });
	assert.strictEqual((await h.message({ type: 'openReport', id: run.id })).reply.ok, false);
	assert.strictEqual((await h.message({ type: 'openReport', id: lnk.id })).reply.ok, false);
	const ok = await h.message({ type: 'openReport', id: fin.id }); assert.deepStrictEqual(ok.actions[0], { type: 'open', path: fs.realpathSync(path.join(A.jobDir(home, fin.id), 'report.view.txt')) });
	h.dispose();
});

test('#8 the ignore/attribute rules check also looks inside node_modules', () => {
	const wt = tmp(); fs.mkdirSync(path.join(wt, 'node_modules', 'p', 'q'), { recursive: true }); fs.writeFileSync(path.join(wt, 'node_modules', 'p', 'q', '.gitattributes'), '* -text\n'); fs.writeFileSync(path.join(wt, '.gitignore'), 'x\n');
	assert.deepStrictEqual(R.gitRuleFiles(wt).sort(), ['.gitignore', 'node_modules/p/q/.gitattributes']);
});

test('#8 state writes: several processes write different keys of the state at the same time and every key ends with its writer\'s LAST value (no lost update)', () => {
	const home = tmpHome(); A.ensureDirs(home);
	const awayJs = JSON.stringify(path.join(__dirname, '..', 'src', 'data', 'away.js'));
	// three writers, each owning one key, each writing 60 times; a read-modify-write without the lock would let a slow writer put back an old copy of another writer's key
	const writer = key => `const A=require(${awayJs});const h=process.argv[1];for(let i=1;i<=60;i++){A.writeState(h,${key});}`;
	const code = [writer('{ lastOpenedAt: 1000 + i }'), writer('{ lock: { since: 5000 + i, keepGoingDone: i % 2 === 0 } }'), writer('{ startOnLock: i % 2 === 0 }')];
	const { spawn } = require('child_process');
	return Promise.all(code.map(c => new Promise(res => spawn(process.execPath, ['-e', c, home], { stdio: 'inherit' }).on('close', res)))).then(() => {
		// last i = 60: lastOpenedAt 1060, lock.since 5060 and keepGoingDone true (60 is even), startOnLock true
		assert.deepStrictEqual(A.readState(home), { lastOpenedAt: 1060, startOnLock: true, lock: { since: 5060, keepGoingDone: true } });
		assert.deepStrictEqual(fs.readdirSync(A.awayDir(home)).filter(f => /\.tmp$|\.lk$/.test(f)), [], 'no temp or lock leftovers');
	});
});

test('#8 egress proxy: fec0::/10, ::a.b.c.d, mapped private addresses and the host\'s own addresses are not public', () => {
	for (const ip of ['fec0::1', 'feff::1', 'fe80::1', '::1', '::', '::127.0.0.1', '::8.8.8.8', '::808:808', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.1', 'fd00::1', 'ff02::1', '2002:7f00:1::', '2001:0:0:0::1', '64:ff9b::808:808', '10.0.0.1', '169.254.169.254', '127.0.0.1', '0.0.0.0']) { assert.strictEqual(P.isPublicIp(ip), false, ip); }
	for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '::ffff:8.8.8.8']) { assert.strictEqual(P.isPublicIp(ip), true, ip); }
	assert.strictEqual(P.isPublicIp('8.8.8.8', new Set(['8.8.8.8'])), false, 'an address of this machine is refused');
	assert.strictEqual(P.isPublicIp('2606:4700:4700::1111', new Set([P.v6Bytes('2606:4700:4700::1111').toString('hex')])), false);
	for (const iface of Object.values(os.networkInterfaces()).flat()) { assert.strictEqual(P.isPublicIp(iface.address), false, `own address ${iface.address}`); }
});
