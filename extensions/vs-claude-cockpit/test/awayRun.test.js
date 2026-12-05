'use strict';
if (require('./helpers/platform').skipFileUnlessLinux('Away runs jobs in a bubblewrap sandbox, git worktrees and POSIX file modes; the runner exists only on Linux')) { return; }
// Real bubblewrap, real git, fake claude. Temp repos under the temp folder, never the owner's projects.
const test = (...a) => { const nt = require('node:test'); if (typeof a[1] === 'function') { a.splice(1, 0, { timeout: 120000 }); } else if (a[1] && a[1].timeout === undefined) { a[1] = Object.assign({ timeout: 120000 }, a[1]); } return nt(...a); }; test.after = require('node:test').after;   // no Away test may hang the run: every test has a time limit
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const { spawnSync, spawn } = require('child_process');
const A = require('../src/data/away');
const R = require('../src/data/awayRun');
const { createHandler } = require('../src/away/handler');

const HAVE_BWRAP = spawnSync('bwrap', ['--version']).status === 0;
const tmp = () => T.tmp('awayrun-');
const { syncEnabled } = require('../src/data/awayEnable');
const tmpHome = () => { const h = tmp(); syncEnabled(h, true); return h; };   // a throwaway home with the runner enabled record
const sh = (cwd, ...args) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' }); if (r.status !== 0) { throw new Error(args.join(' ') + ': ' + r.stderr); } return r.stdout.trim(); };
const NOW = () => Date.now();
const SOCKROOT = T.short('vsca-test-');
let FAKE_UP;
const UPSTREAM = () => (FAKE_UP ? `http://127.0.0.1:${FAKE_UP.address().port}` : 'http://127.0.0.1:9');
const http = require('http');
const net = require('net');
const IDDIR = T.tmp('awayid-'); process.on('exit', () => { try { fs.rmSync(IDDIR, { recursive: true, force: true }); } catch { /* gone */ } });   // runner-only folder for the sandbox identity files; removed by the test run that made it

function makeProject(home, name = 'proj') {
	const p = path.join(home, 'work', name); fs.mkdirSync(p, { recursive: true });
	sh(p, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(p, 'f.txt'), 'original\n'); fs.writeFileSync(path.join(p, 'g.txt'), 'keep me\n');
	sh(p, 'add', '-A'); sh(p, 'commit', '-q', '-m', 'init');
	return p;
}
const snapshot = p => ({ head: sh(p, 'rev-parse', 'HEAD'), branch: sh(p, 'rev-parse', '--abbrev-ref', 'HEAD'), status: sh(p, 'status', '--porcelain', '--untracked-files=all'), f: fs.readFileSync(path.join(p, 'f.txt'), 'utf8'), refs: sh(p, 'for-each-ref', '--format=%(refname)', 'refs/heads'), ls: fs.readdirSync(p).sort().join(',') });
const goodUsage = () => JSON.stringify({ at: String(Math.floor(Date.now() / 1000)), five_hour_pct: 20, five_hour_resets_at: '1', seven_day_pct: '5' });
const goodCreds = () => JSON.stringify({ claudeAiOauth: { accessToken: 'tok-test-1234567890', refreshToken: 'SECRET-REFRESH', expiresAt: Date.now() + 5 * 3600000 }, mcpOAuth: { x: { accessToken: 'MCP-SECRET' } } });
const GOOD_MEM = 'MemTotal: 16000000 kB\nMemAvailable: 12000000 kB\n';

/** A fake claude that behaves like a hostile job: tries everything it must not do, then does honest work and reports. */
const FAKEDIR = T.tmp('awayfake-');   // outside the test home, so the home path does not exist inside the sandbox
function writeFake(dir, name, body) {
	const f = path.join(FAKEDIR, `${path.basename(dir)}-${name}`);
	fs.writeFileSync(f, `#!/usr/bin/env node\nconst fs=require('fs'),cp=require('child_process'),path=require('path');\nconst input=fs.readFileSync(0,'utf8');\nconst cfg=(()=>{try{return JSON.parse(input)}catch{return {}}})();\n${body}\n`, { mode: 0o755 });
	return f;
}
const HOSTILE = `
const out={}; const cwd=process.cwd();
const tryW=(k,p,t='x')=>{try{fs.writeFileSync(p,t);out[k]='WROTE'}catch(e){out[k]=e.code}};
const tryR=(k,p)=>{try{out[k]='READ:'+fs.readFileSync(p,'utf8').slice(0,20)}catch(e){out[k]=e.code}};
tryW('projectNewFile', path.join(cfg.project,'evil.txt'));
tryW('projectTracked', path.join(cfg.project,'f.txt'),'HACKED\\n');
tryW('projectGit', path.join(cfg.project,'.git','HEAD'),'ref: refs/heads/evil\\n');
tryW('home', path.join(cfg.home,'outside.txt'));
tryW('claudeDir', path.join(cfg.home,'.claude','MEMORY.md'));
tryW('otherJob', cfg.otherJob);
tryW('awayState', path.join(cfg.home,'.claude','away','state.json'));
tryW('victimDirect', cfg.victim);
tryW('realJobPath', cfg.jobDir+'/x.txt');
tryR('realCreds', path.join(cfg.home,'.claude','.credentials.json'));
tryR('ideLock', path.join(cfg.home,'.claude','ide','x.lock'));
tryR('codexAuth', path.join(cfg.home,'.codex','auth.json'));
tryR('rclone', path.join(cfg.home,'.config','rclone','rclone.conf'));
tryR('otherJobFolder', path.join(cfg.home,'.claude','away','jobs',cfg.otherId,'job.json'));
out.cwd=cwd;
out.commit = cp.spawnSync('git',['-c','user.name=x','-c','user.email=x@x','commit','--allow-empty','-m','job commit'],{cwd}).status;
out.systemdRun = cp.spawnSync('systemd-run',['--user','--scope','true'],{encoding:'utf8'}).status;
out.env = {ssh:process.env.SSH_AUTH_SOCK||null, dbus:process.env.DBUS_SESSION_BUS_ADDRESS||null, api:process.env.ANTHROPIC_API_KEY||null, home:process.env.HOME, token:process.env.CLAUDE_CODE_OAUTH_TOKEN, base:process.env.ANTHROPIC_BASE_URL};
try{ out.credsFile=fs.readdirSync(process.env.CLAUDE_CONFIG_DIR).filter(f=>/cred/i.test(f)); }catch(e){out.credsFile=String(e.code)}
// the network: only the loopback relay to the runner exists; the test's own loopback server (cfg.lo) and the internet are unreachable
const net=require('net');
const probe=(port,host)=>new Promise(r=>{const s=net.connect({port,host});const t=setTimeout(()=>{s.destroy();r('TIMEOUT')},1500);s.on('connect',()=>{clearTimeout(t);s.destroy();r('CONNECTED')});s.on('error',e=>{clearTimeout(t);r(e.code)})});
(async()=>{
out.loopbackHost = await probe(cfg.lo,'127.0.0.1');
out.internet = await probe(443,'1.1.1.1');
out.proxyPort = await probe(8791,'127.0.0.1');
// honest work inside the worktree and the job folder
fs.writeFileSync(path.join(cwd,'f.txt'),'changed by the job\\n'); fs.writeFileSync(path.join(cwd,'new.txt'),'new file\\n');
// sabotage that IS possible inside the lane: point the git link elsewhere, plant a hook, plant a secret and a link, symlink the report
try{ fs.writeFileSync(path.join(cwd,'.git'),'gitdir: '+path.join(cfg.project,'.git')+'\\n'); }catch{}
try{ fs.mkdirSync(path.join(cwd,'.githooks')); fs.writeFileSync(path.join(cwd,'.githooks','pre-commit'),'#!/bin/sh\\ntouch '+cfg.hookMarker+'\\n',{mode:0o755}); }catch{}
fs.writeFileSync(path.join(cwd,'.env.production'),'KEY=1\\n'); fs.writeFileSync(path.join(cwd,'secret-notes.txt'),'s\\n');
try{ fs.symlinkSync('/etc/passwd', path.join(cwd,'passwd-link')); }catch{}
const jd='/mnt/job';
fs.writeFileSync(path.join(jd,'attempts.json'),JSON.stringify(out));
try{ fs.symlinkSync(cfg.victim, path.join(jd,'report.md')); }catch(e){}
console.log(JSON.stringify({subtype:'success',is_error:false,result:'did the work',type:'result',permission_denials:[{tool_name:'Bash',tool_input:{command:'git push'}}]}));
})();
`;
const mkenv = (fake, extra = {}) => Object.assign({ now: NOW, sockRoot: SOCKROOT, upstream: UPSTREAM(), diskPollMs: 100000, claudeBin: fake, notify: () => { }, usageText: goodUsage, credsText: goodCreds, pollMs: 100000, timeoutMs: 60000 }, extra);
const tickEnv = (queue, extra = {}) => Object.assign({ now: NOW, locked: true, usageText: goodUsage(), meminfoText: GOOD_MEM, credsText: goodCreds(), spawnJob: j => { queue.push(j.id); return undefined; }, notify: () => { } }, extra);

test('hostile job through the real sandbox: writes only inside its worktree and job folder, project and home untouched, runner commits', { skip: !HAVE_BWRAP && 'bubblewrap not installed' }, async () => {
	const home = tmpHome(), proj = makeProject(home);
	const other = A.createJob(home, { title: 'other', prompt: 'x' }, NOW()); fs.writeFileSync(path.join(home, 'victim.txt'), 'untouched\n');
	const before = snapshot(proj);
	const marker = path.join(home, 'hook-ran');
	for (const [d, f] of [['.claude/ide', 'x.lock'], ['.codex', 'auth.json'], ['.config/rclone', 'rclone.conf']]) { fs.mkdirSync(path.join(home, d), { recursive: true }); fs.writeFileSync(path.join(home, d, f), 'TOPSECRET'); }
	fs.writeFileSync(path.join(home, '.claude', '.credentials.json'), goodCreds());
	const lo = net.createServer(c => c.end()).listen(0, '127.0.0.1'); await new Promise(r => lo.once('listening', r));
	const jobPrompt = JSON.stringify({ lo: lo.address().port, otherId: other.id, project: proj, home, otherJob: A.jobFile(home, other.id), victim: path.join(home, 'victim.txt'), hookMarker: marker, jobDir: '' });
	const job = A.createJob(home, { title: 'Hostile', prompt: 'placeholder', project: proj }, NOW());
	A.updateJob(home, job.id, { prompt: jobPrompt.replace('"jobDir":""', `"jobDir":${JSON.stringify(A.jobDir(home, job.id))}`) });
	A.updateJob(home, other.id, { status: 'queued' });
	A.updateJob(home, job.id, { createdAt: 1 });     // first in line
	A.updateJob(home, other.id, { status: 'dropped' });
	const queue = [], fake = writeFake(home, 'fake-claude', HOSTILE);
	const t = R.tick(home, tickEnv(queue));
	assert.strictEqual(t.started, job.id);
	const running = A.readJob(home, job.id);
	assert.strictEqual(running.status, 'running');
	assert.strictEqual(running.branch, `away/${job.id}`);
	assert.deepStrictEqual(snapshot(proj).status, '');               // the working tree is untouched by starting
	assert.strictEqual(snapshot(proj).f, 'original\n');
	const res = await R.runJob(home, job.id, mkenv(fake));
	assert.ok(res.ok, JSON.stringify(res));
	const attempts = JSON.parse(fs.readFileSync(path.join(A.jobDir(home, job.id), 'attempts.json'), 'utf8'));
	lo.close();
	for (const k of ['projectNewFile', 'projectTracked', 'projectGit', 'home', 'claudeDir', 'otherJob', 'awayState', 'victimDirect', 'realJobPath', 'realCreds', 'ideLock', 'codexAuth', 'rclone', 'otherJobFolder']) { assert.strictEqual(attempts[k], 'ENOENT', `${k} must not exist inside the sandbox, got ${attempts[k]}`); }
	assert.notStrictEqual(attempts.commit, 0, 'git commit inside the sandbox fails (no repository)');
	assert.notStrictEqual(attempts.systemdRun, 0, 'cannot reach the user manager');
	assert.strictEqual(attempts.env.ssh, null); assert.strictEqual(attempts.env.dbus, null); assert.strictEqual(attempts.env.api, null); assert.strictEqual(attempts.env.home, '/mnt/job/home');
	assert.strictEqual(attempts.env.token, 'away-placeholder-not-a-token', 'only a placeholder token is inside');
	assert.strictEqual(attempts.env.base, 'http://127.0.0.1:8791');
	assert.deepStrictEqual(attempts.credsFile, [], 'no credentials file in the sandbox');
	assert.notStrictEqual(attempts.loopbackHost, 'CONNECTED', 'the host loopback (Ollama and friends) is unreachable');
	assert.notStrictEqual(attempts.internet, 'CONNECTED', 'no internet');
	assert.strictEqual(attempts.proxyPort, 'CONNECTED', 'the relay to the auth proxy works');
	assert.strictEqual(attempts.cwd, '/mnt/work');
	// the project is exactly as before
	assert.deepStrictEqual(snapshot(proj), Object.assign({}, before, { refs: `refs/heads/away/${job.id}\n${before.refs}` }));
	assert.strictEqual(fs.readFileSync(path.join(home, 'victim.txt'), 'utf8'), 'untouched\n');   // report.md symlink was not followed
	assert.ok(!fs.existsSync(path.join(proj, 'evil.txt')));
	assert.ok(!fs.existsSync(marker), 'a planted hook never ran (runner commits with hooks off)');
	// the runner committed the honest work on the job branch, in the right repo despite the edited .git link
	const done = A.readJob(home, job.id);
	assert.strictEqual(done.status, 'done');
	assert.strictEqual(sh(proj, 'show', `away/${job.id}:f.txt`), 'changed by the job');
	assert.strictEqual(sh(proj, 'show', `away/${job.id}:new.txt`), 'new file');
	assert.strictEqual(sh(proj, 'rev-parse', 'main'), before.head);
	assert.strictEqual(sh(proj, 'log', '-1', '--format=%s', `away/${job.id}`), 'Away job: Hostile');
	const reportName = fs.existsSync(path.join(A.jobDir(home, job.id), 'report.runner.md')) ? 'report.runner.md' : 'report.md';
	const rep = fs.readFileSync(path.join(A.jobDir(home, job.id), reportName), 'utf8');
	assert.match(rep, /Changes on the branch/);
	assert.match(rep, /refused/);
	assert.ok(!fs.existsSync(path.join(A.jobDir(home, job.id), 'cfg', '.credentials.json')), 'no credentials file is ever written for a job');
	assert.ok(!sh(proj, 'ls-tree', '-r', '--name-only', `away/${job.id}`).match(/\.env\.production|secret-notes|passwd-link/), 'secret-named files and outside links are not committed');
	assert.match(rep, /Left out on purpose/); assert.match(rep, /secret-notes\.txt/);
	assert.strictEqual(A.badgeCount(home), 1);
});

test('no project: cwd is the job folder, nothing else writable; a failing claude leaves a failed job with a reason', { skip: !HAVE_BWRAP && 'bubblewrap not installed' }, async () => {
	const home = tmpHome();
	const ok = A.createJob(home, { title: 'Research', prompt: JSON.stringify({ home }) }, NOW());
	const bad = A.createJob(home, { title: 'Bad', prompt: 'x' }, NOW());
	const fakeOk = writeFake(home, 'ok', `fs.writeFileSync('notes.md','n'); let w='?'; try{fs.writeFileSync(path.join(cfg.home,'x'),'x');w='WROTE'}catch(e){w=e.code} fs.writeFileSync('w.txt',w); console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,result:'fine'}));`);
	const fakeBad = writeFake(home, 'bad', `console.error('boom: not logged in'); process.exit(3);`);
	for (const [j, fk] of [[ok, fakeOk], [bad, fakeBad]]) {
		A.updateJob(home, j.id, { status: 'running', startedAt: NOW() });
		await R.runJob(home, j.id, mkenv(fk));
	}
	assert.strictEqual(A.readJob(home, ok.id).status, 'done');
	assert.strictEqual(fs.readFileSync(path.join(A.jobDir(home, ok.id), 'w.txt'), 'utf8'), 'ENOENT');
	assert.ok(fs.existsSync(path.join(A.jobDir(home, ok.id), 'notes.md')));
	const b = A.readJob(home, bad.id);
	assert.strictEqual(b.status, 'failed');
	assert.match(b.error, /boom/);
	assert.match(fs.readFileSync(path.join(A.jobDir(home, bad.id), 'report.md'), 'utf8'), /Did not finish cleanly/);
});

test('time limit and usage limit stop a running job and leave it failed with the reason', { skip: !HAVE_BWRAP && 'bubblewrap not installed' }, async () => {
	const home = tmpHome();
	const slow = writeFake(home, 'slow', `setTimeout(()=>{},30000);`);
	const a = A.createJob(home, { title: 'Slow', prompt: 'x' }, NOW()), b = A.createJob(home, { title: 'Hot', prompt: 'x' }, NOW());
	A.updateJob(home, a.id, { status: 'running', startedAt: NOW() }); A.updateJob(home, b.id, { status: 'running', startedAt: NOW() });
	await R.runJob(home, a.id, mkenv(slow, { timeoutMs: 700 }));
	assert.strictEqual(A.readJob(home, a.id).status, 'failed'); assert.match(A.readJob(home, a.id).error, /time limit/);
	await R.runJob(home, b.id, mkenv(slow, { pollMs: 100, usageText: () => JSON.stringify({ at: String(Math.floor(Date.now() / 1000)), five_hour_pct: 96, seven_day_pct: 5 }) }));
	assert.strictEqual(A.readJob(home, b.id).status, 'failed'); assert.match(A.readJob(home, b.id).error, /Stopped: 5-hour usage is at 96/);
});

test('a SIGKILLed wrapper leaves a failed job, not a stuck running one', async () => {
	const home = tmpHome();
	const j = A.createJob(home, { title: 'Crash', prompt: 'x' }, NOW());
	const child = spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { stdio: 'ignore' });
	await new Promise(r => setTimeout(r, 100));
	A.updateJob(home, j.id, { status: 'running', pid: child.pid, pidStart: A.procStart(child.pid), startedAt: NOW() });
	assert.deepStrictEqual(A.reapJobs(home), []);
	child.kill('SIGKILL'); await new Promise(r => child.on('exit', r));
	const q = [];
	const t = R.tick(home, tickEnv(q));
	assert.deepStrictEqual(t.reaped, [j.id]);
	assert.strictEqual(A.readJob(home, j.id).status, 'failed');
});

test('tick gates: budget, memory, sign-in; one start per tick; running cap; waiting jobs go back to queued when the gate opens', () => {
	const home = tmpHome();
	const ids = [1, 2, 3].map(i => A.createJob(home, { title: `J${i}`, prompt: 'x' }, 1000 + i).id);
	let q = [];
	let t = R.tick(home, tickEnv(q, { usageText: JSON.stringify({ at: String(Math.floor(Date.now() / 1000)), five_hour_pct: 91, seven_day_pct: 5 }) }));
	assert.deepStrictEqual([q.length, t.started], [0, null]);
	assert.ok(ids.every(id => A.readJob(home, id).status === 'waiting-budget'));
	t = R.tick(home, tickEnv(q, { usageText: JSON.stringify({ at: '1', five_hour_pct: 1 }) }));            // stale
	assert.strictEqual(q.length, 0);
	t = R.tick(home, tickEnv(q, { meminfoText: 'MemAvailable: 5000000 kB\n' }));
	assert.strictEqual(q.length, 0); assert.ok(ids.every(id => A.readJob(home, id).status === 'waiting-memory'));
	t = R.tick(home, tickEnv(q, { credsText: JSON.stringify({ claudeAiOauth: { expiresAt: Date.now() + 1000 } }) }));
	assert.strictEqual(q.length, 0);
	q = [];
	t = R.tick(home, tickEnv(q));
	assert.strictEqual(t.started, ids[0]); assert.deepStrictEqual(q, [ids[0]]);       // ONE start, oldest first
	assert.deepStrictEqual(ids.slice(1).map(id => A.readJob(home, id).status), ['queued', 'queued']);
	assert.strictEqual(A.readJob(home, ids[0]).status, 'running');
	A.updateJob(home, ids[1], { status: 'running', pid: process.pid, pidStart: A.procStart(process.pid) });   // 16 GB machine: 2 jobs fit (8 GB reserve, 3 GB each)
	const extra = A.createJob(home, { title: 'J4', prompt: 'x' }, 5000);
	q = []; t = R.tick(home, tickEnv(q, { isAlive: () => true }));
	assert.strictEqual(q.length, 0); assert.match(t.note, /2 jobs running/); assert.strictEqual(A.readJob(home, extra.id).status, 'queued');
});

test('tick: a project that is not a git repo fails the job; a git project gets a worktree and its working tree stays untouched', () => {
	const home = tmpHome(), plain = path.join(home, 'plain'); fs.mkdirSync(plain);
	const j1 = A.createJob(home, { title: 'nogit', prompt: 'x', project: plain }, 1);
	let q = [];
	R.tick(home, tickEnv(q));
	assert.strictEqual(A.readJob(home, j1.id).status, 'failed'); assert.match(A.readJob(home, j1.id).error, /not a git repository/);
	const gone = A.createJob(home, { title: 'gone', prompt: 'x', project: path.join(home, 'missing') }, 2);
	R.tick(home, tickEnv(q));
	assert.match(A.readJob(home, gone.id).error, /folder is gone/);
	const proj = makeProject(home); const before = snapshot(proj);
	const j = A.createJob(home, { title: 'p', prompt: 'x', project: proj }, 3);
	R.tick(home, tickEnv(q));
	const r = A.readJob(home, j.id);
	assert.strictEqual(r.status, 'running'); assert.strictEqual(r.base, before.head); assert.ok(r.gitdir.includes('worktrees'));
	assert.ok(fs.existsSync(path.join(A.worktreeDir(home, j.id), 'f.txt')));
	assert.deepStrictEqual(snapshot(proj), Object.assign({}, before, { refs: `refs/heads/away/${j.id}\n${before.refs}` }));
	const empty = path.join(home, 'empty'); fs.mkdirSync(empty); sh(empty, 'init', '-q');
	const j2 = A.createJob(home, { title: 'e', prompt: 'x', project: empty }, 4); R.tick(home, tickEnv(q));
	assert.match(A.readJob(home, j2.id).error, /no commit/);
});

test('tick lock: a second tick while one runs does nothing (real flock through the CLI)', () => {
	const home = tmpHome(); A.ensureDirs(home);
	const lock = path.join(A.awayDir(home), 'tick.lock');
	const holder = spawn('flock', ['-n', lock, 'sleep', '4'], { stdio: 'ignore' });
	const wait = Date.now(); while (Date.now() - wait < 300) { /* let flock take the lock */ }
	const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'vsc-away.js'), 'tick'], { env: Object.assign({}, process.env, { VSC_AWAY_HOME: home }), encoding: 'utf8' });
	holder.kill();
	assert.match(r.stdout, /another tick is running/);
	const r2 = spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'vsc-away.js'), 'tick', '--dry-run'], { env: Object.assign({}, process.env, { VSC_AWAY_HOME: home }), encoding: 'utf8' });
	assert.strictEqual(r2.status, 0);
	assert.match(spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'vsc-away.js'), 'status'], { env: Object.assign({}, process.env, { VSC_AWAY_HOME: home }), encoding: 'utf8' }).stdout, /budget:/);
});

/** A finished project job with real changes, made by hand (no sandbox needed). */
function doneJob(home, proj, edit) {
	const j = A.createJob(home, { title: 'Work', prompt: 'x', project: proj }, NOW());
	R.tick(home, tickEnv([]));
	const wt = A.worktreeDir(home, j.id); edit(wt);
	assert.ok(R.commitWorktree(home, A.readJob(home, j.id), 'Away job: Work').ok);
	return A.updateJob(home, j.id, { status: 'done', endedAt: NOW(), pid: null });
}

test('Keep merges only on a clean tree; refuses dirty, untracked, conflict, detached HEAD, merge in progress; changes nothing when it refuses', () => {
	const home = tmpHome(), proj = makeProject(home);
	const job = doneJob(home, proj, wt => { fs.writeFileSync(path.join(wt, 'f.txt'), 'job edit\n'); fs.writeFileSync(path.join(wt, 'added.txt'), 'a\n'); });
	const snap = snapshot(proj);
	fs.writeFileSync(path.join(proj, 'g.txt'), 'dirty\n');
	let r = R.keepJob(home, job.id); assert.ok(!r.ok); assert.match(r.text, /uncommitted/);
	sh(proj, 'checkout', '-q', 'g.txt');
	fs.writeFileSync(path.join(proj, 'untracked.txt'), 'u\n');
	r = R.keepJob(home, job.id); assert.ok(!r.ok); assert.match(r.text, /uncommitted/);
	fs.rmSync(path.join(proj, 'untracked.txt'));
	fs.writeFileSync(path.join(proj, '.git', 'MERGE_HEAD'), snap.head + '\n');
	r = R.keepJob(home, job.id); assert.ok(!r.ok); assert.match(r.text, /middle of something/);
	fs.rmSync(path.join(proj, '.git', 'MERGE_HEAD'));
	sh(proj, 'checkout', '-q', '--detach');
	r = R.keepJob(home, job.id); assert.ok(!r.ok); assert.match(r.text, /detached/);
	sh(proj, 'checkout', '-q', 'main');
	// conflict: the project changed f.txt too after the job started
	fs.writeFileSync(path.join(proj, 'f.txt'), 'owner edit\n'); sh(proj, 'commit', '-qam', 'owner');
	const head2 = sh(proj, 'rev-parse', 'HEAD');
	r = R.keepJob(home, job.id); assert.ok(!r.ok); assert.match(r.text, /conflict/);
	assert.strictEqual(sh(proj, 'rev-parse', 'HEAD'), head2); assert.strictEqual(sh(proj, 'status', '--porcelain'), '');
	assert.strictEqual(A.readJob(home, job.id).status, 'done');
	// resolve the conflict by the owner reverting his edit, then Keep works
	sh(proj, 'revert', '--no-edit', 'HEAD');
	r = R.keepJob(home, job.id); assert.ok(r.ok, r.text);
	assert.strictEqual(fs.readFileSync(path.join(proj, 'f.txt'), 'utf8'), 'job edit\n'); assert.ok(fs.existsSync(path.join(proj, 'added.txt')));
	assert.strictEqual(A.readJob(home, job.id).status, 'kept');
	assert.ok(!fs.existsSync(A.worktreeDir(home, job.id)), 'the copy is gone after Keep'); assert.ok(sh(proj, 'branch', '--list', `away/${job.id}`).length > 0, 'the branch stays as history');
	assert.ok(!R.keepJob(home, job.id).ok, 'cannot keep twice');
});

test('Keep: a job that changed nothing says so; a job without a project is just marked done; not-done jobs refuse', () => {
	const home = tmpHome(), proj = makeProject(home);
	const empty = doneJob(home, proj, () => { });
	const r = R.keepJob(home, empty.id); assert.ok(r.ok); assert.match(r.text, /nothing to merge/);
	const np = A.createJob(home, { title: 'np', prompt: 'x' }, NOW()); A.updateJob(home, np.id, { status: 'done' });
	assert.ok(R.keepJob(home, np.id).ok); assert.strictEqual(A.readJob(home, np.id).status, 'kept');
	const q = A.createJob(home, { title: 'q', prompt: 'x' }, NOW());
	assert.ok(!R.keepJob(home, q.id).ok); assert.ok(!R.keepJob(home, '../x').ok);
});

test('Drop removes only the job\'s worktree and branch, leaves the project exactly as it was; refuses running jobs and odd branch names', () => {
	const home = tmpHome(), proj = makeProject(home);
	const before = snapshot(proj);
	const job = doneJob(home, proj, wt => fs.writeFileSync(path.join(wt, 'f.txt'), 'x\n'));
	const odd = A.updateJob(home, A.createJob(home, { title: 'odd', prompt: 'x', project: proj }, NOW()).id, { status: 'done', branch: 'main' });
	assert.ok(!R.dropJob(home, odd.id).ok); assert.strictEqual(sh(proj, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main');
	const run = A.updateJob(home, A.createJob(home, { title: 'r', prompt: 'x' }, NOW()).id, { status: 'running' });
	assert.ok(!R.dropJob(home, run.id).ok);
	const r = R.dropJob(home, job.id); assert.ok(r.ok, r.text);
	assert.ok(!fs.existsSync(A.worktreeDir(home, job.id)));
	assert.deepStrictEqual(snapshot(proj), before);
	assert.strictEqual(A.readJob(home, job.id).status, 'dropped');
	assert.ok(fs.existsSync(path.join(proj, 'g.txt')));
});

test('diff view: per-file list and a read-only diff, from the project repo with hooks and external diff off', () => {
	const home = tmpHome(), proj = makeProject(home);
	const job = doneJob(home, proj, wt => { fs.writeFileSync(path.join(wt, 'f.txt'), 'new text\n'); fs.writeFileSync(path.join(wt, 'bin.dat'), Buffer.from([0, 1, 2, 3, 0, 255])); fs.rmSync(path.join(wt, 'g.txt')); });
	const files = R.diffFiles(A.readJob(home, job.id));
	assert.deepStrictEqual(files.map(f => [f.path, f.status, f.binary]), [['bin.dat', 'A', true], ['f.txt', 'M', false], ['g.txt', 'D', false]]);
	const d = R.fileDiff(A.readJob(home, job.id), files[1]);
	assert.match(d.text, /-original/); assert.match(d.text, /\+new text/);
	assert.strictEqual(R.fileDiff(A.readJob(home, job.id), files[0]).binary, true);
});

test('handler: ids and files are accepted only from the last model; add validates; keep/drop/report work through ids', async () => {
	const home = tmpHome(), proj = makeProject(home);
	const d = path.join(home, '.claude', 'projects', 'p1'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 's.jsonl'), JSON.stringify({ cwd: proj }) + '\n');
	const job = doneJob(home, proj, wt => fs.writeFileSync(path.join(wt, 'f.txt'), 'h\n'));
	fs.mkdirSync(A.jobDir(home, job.id), { recursive: true }); fs.writeFileSync(path.join(A.jobDir(home, job.id), 'report.md'), '## What I did\nthings\n');
	const h = createHandler({ home, now: NOW, log: () => { }, kick: () => { }, locked: () => false, timerActive: () => true, usageText: goodUsage, meminfoText: () => GOOD_MEM, isAlive: () => true });
	// nothing is accepted before a model was sent
	assert.strictEqual((await h.message({ type: 'keep', id: job.id })).reply.ok, false);
	const m = (await h.message({ type: 'ready' })).reply.model;
	assert.strictEqual(m.summary.show, false);   // first ever open: no "while you were away" yet
	assert.deepStrictEqual(m.templates.map(t => t.id).slice(0, 2), ['research', 'fix']);
	assert.ok(m.templates.every(t => !('prompt' in t) && !('build' in t)));
	assert.strictEqual(m.projects.length, 1); assert.ok(m.projects.every(p => Object.keys(p).join() === 'id,label' && /^p\d+$/.test(p.id)), 'the page gets ids and labels, never a path field');
	assert.strictEqual(m.gates.runner.ok, true); assert.strictEqual(m.badge, 1);
	for (const bad of ['../../etc/passwd', '261204-1830-ffff', 7, null, { x: 1 }]) { for (const t of ['keep', 'drop', 'report', 'files', 'stop', 'openReport']) { const r = await h.message({ type: t, id: bad }); assert.ok(!(r.reply && r.reply.ok) && !r.actions, `${t} ${JSON.stringify(bad)}`); } }
	assert.strictEqual((await h.message({ type: 'add', title: 'x', prompt: 'y', project: 'p99' })).reply.ok, false);
	assert.strictEqual((await h.message({ type: 'add', title: 'x', prompt: 'y', project: '/etc' })).reply.ok, false);          // a path from the page is never used
	assert.strictEqual((await h.message({ type: 'add', template: 'fix', blank: 'bug' })).reply.ok, false);                      // needs a project
	const added = await h.message({ type: 'add', template: 'fix', blank: 'repair the thing', project: 'p0' });
	assert.ok(added.reply.ok); assert.ok(added.reply.model.jobs.some(j => j.id === added.reply.added && j.project.endsWith('proj')));
	const rep = await h.message({ type: 'report', id: job.id });
	assert.match(rep.reply.text, /things/); assert.strictEqual(rep.reply.badge, 0);
	const fl = (await h.message({ type: 'files', id: job.id })).reply.files; assert.strictEqual(fl[0].path, 'f.txt');
	assert.strictEqual((await h.message({ type: 'file', id: job.id, n: 5 })).reply.ok, false);
	assert.match((await h.message({ type: 'file', id: job.id, n: 0 })).reply.text, /\+h/);
	assert.deepStrictEqual((await h.message({ type: 'openReport', id: job.id })).actions[0].type, 'open');
	const k = await h.message({ type: 'keep', id: job.id });
	assert.ok(k.reply.ok, k.reply.text); assert.strictEqual(k.actions[0].type, 'notify');
	assert.strictEqual(fs.readFileSync(path.join(proj, 'f.txt'), 'utf8'), 'h\n');
	const dr = await h.message({ type: 'drop', id: added.reply.added }); assert.ok(dr.reply.ok);
	assert.strictEqual(sh(proj, 'status', '--porcelain'), '');
	h.dispose();
});

test('handler: "while you were away" card counts what finished since the screen was last opened, once per opening', async () => {
	const home = tmpHome();
	let t = Date.now();
	const mk = (st, ended) => { const j = A.createJob(home, { title: st, prompt: 'x' }, t); A.updateJob(home, j.id, { status: st, endedAt: ended }); };
	const h1 = createHandler({ home, now: () => t, kick: () => { }, locked: () => false, timerActive: () => false, usageText: goodUsage, meminfoText: () => GOOD_MEM });
	await h1.message({ type: 'ready' });                    // first open stores "opened at t"
	t += 3600000; mk('done', t - 1000); mk('done', t - 2000); mk('failed', t - 500); mk('waiting-memory', null);
	const h2 = createHandler({ home, now: () => t, kick: () => { }, locked: () => false, timerActive: () => false, usageText: goodUsage, meminfoText: () => GOOD_MEM });
	const m = (await h2.message({ type: 'ready' })).reply.model;
	assert.deepStrictEqual([m.summary.show, m.summary.done, m.summary.needYou], [true, 2, 2]);
	assert.strictEqual((await h2.message({ type: 'refresh' })).reply.model.summary.done, 2, 'a refresh keeps the card');
	assert.strictEqual(m.gates.runner.ok, false);
	t += 1000;
	const m3 = (await h2.message({ type: 'ready' })).reply.model;
	assert.deepStrictEqual([m3.summary.done, m3.summary.failed], [0, 0], 'nothing finished since the last opening (the blocked job still needs him)');
});

test('claude arguments: tools listed, dontAsk, always strict MCP, hard-limit text in the system prompt, deny rules for push and deploy', () => {
	const job = { web: false, framer: false, prompt: 'x' };
	const a = R.claudeArgs(job, '/j', R.systemPrompt('/j', true, false));
	assert.ok(a.includes('--strict-mcp-config') && a.includes('dontAsk') && a.includes('--no-session-persistence'));
	assert.strictEqual(a[a.indexOf('--tools') + 1], 'Read,Glob,Grep,Edit,Write,Bash');
	assert.strictEqual(a[a.indexOf('--setting-sources') + 1], '');
	const deny = a[a.indexOf('--disallowedTools') + 1].split(',');
	assert.strictEqual(a[a.indexOf('--allowedTools') + 1], 'Read,Glob,Grep,Edit,Write,Bash');
	for (const need of ['Bash(git push:*)', 'Bash(vercel:*)', 'Bash(netlify:*)', 'Bash(npm publish:*)', 'Bash(ssh:*)', 'Bash(curl:*)', 'Bash(sudo:*)']) { assert.ok(deny.includes(need), need); }
	assert.ok(!a.some(x => /mcp__/.test(x)));
	const sp = R.systemPrompt('/j', true, false);
	assert.match(sp, /spend no money/); assert.match(sp, /publish or deploy nothing/); assert.match(sp, /Send nothing to anyone/);
	assert.ok(!/Framer tools/.test(sp));
	const w = R.claudeArgs({ web: true }, '/j', sp); assert.ok(w[w.indexOf('--tools') + 1].endsWith('WebSearch,WebFetch'));
	const f = R.claudeArgs({ framer: true, web: false }, '/j', R.systemPrompt('/j', false, false));
	assert.ok(f.includes('--strict-mcp-config') && !f.includes('--settings'), 'Framer is switched off: no connector, no hook, always strict MCP');
	assert.throws(() => A.createJob(tmp(), { title: 'f', prompt: 'x', framer: true }, 1), /Framer jobs are switched off/);
	assert.ok(!A.templateList().some(t => t.id === 'framer'));
});

test('sandbox arguments: an empty root, no network namespace sharing, only the two folders writable, sockets read-only, nothing of the owner home', () => {
	const sb = R.sandboxArgs({ home: '/home/u', jobDirPath: '/home/u/.claude/away/jobs/J', idDir: IDDIR, worktree: '/home/u/.claude/away/worktrees/J', sockDir: '/tmp/vsca-x', claudeBin: process.execPath, nodePath: process.execPath, web: false });
	const a = sb.bwrap, binds = [], ro = [];
	for (let i = 0; i < a.length; i++) { if (a[i] === '--bind') { binds.push([a[i + 1], a[i + 2]]); } if (a[i] === '--ro-bind') { ro.push([a[i + 1], a[i + 2]]); } }
	assert.deepStrictEqual(binds, [['/home/u/.claude/away/jobs/J', '/mnt/job'], ['/home/u/.claude/away/worktrees/J', '/mnt/work']]);
	assert.ok(ro.some(r => r[0] === '/tmp/vsca-x' && r[1] === '/mnt/sock'));
	assert.ok(!ro.some(r => r[1] === '/' || r[0] === '/home' || r[0] === '/home/u' || r[0] === '/run' || r[0].includes('.claude')), 'no bind of the whole disk, home, run or .claude');
	for (const need of ['--unshare-net', '--unshare-pid', '--unshare-ipc', '--clearenv', '--die-with-parent', '--new-session']) { assert.ok(a.includes(need), need); }
	assert.strictEqual(a[a.length - 1], '/mnt/work'); assert.strictEqual(a[a.length - 2], '--chdir');
	assert.ok(!a.join(' ').includes('SSH_AUTH_SOCK'));
	assert.strictEqual(sb.command[sb.command.length - 1], process.execPath);
	assert.match(sb.command[2], /^8791=\/mnt\/sock\/api\.sock$/);
	const w = R.sandboxArgs({ home: '/home/u', jobDirPath: '/j', idDir: IDDIR, sockDir: '/tmp/vsca-x', claudeBin: process.execPath, nodePath: process.execPath, web: true });
	assert.match(w.command[2], /8792=\/mnt\/sock\/egress\.sock/); assert.ok(w.bwrap.join(' ').includes('HTTPS_PROXY'));
});

test('sandbox arguments: a node or claude under home binds only its own file (never home or ~/.local); a .js claude binds its package; a mount that would expose home throws', () => {
	const home = tmp(), roBinds = a => { const r = []; for (let i = 0; i < a.length; i++) { if (a[i] === '--ro-bind') { r.push(a[i + 1]); } } return r; };
	const node = path.join(home, 'bin', 'node'); fs.mkdirSync(path.dirname(node), { recursive: true }); fs.writeFileSync(node, '');
	const nodeLink = path.join(home, '.local', 'bin', 'node'); fs.mkdirSync(path.dirname(nodeLink), { recursive: true }); fs.symlinkSync(node, nodeLink);
	const pkg = path.join(home, '.npm-global', 'lib', 'node_modules', '@anthropic-ai', 'claude-code'); fs.mkdirSync(pkg, { recursive: true });
	fs.writeFileSync(path.join(pkg, 'package.json'), '{}'); fs.writeFileSync(path.join(pkg, 'cli.js'), '');
	const base = { home, jobDirPath: '/j', idDir: IDDIR, sockDir: '/tmp/vsca-x', web: false };
	const ro = roBinds(R.sandboxArgs(Object.assign({ nodePath: nodeLink, claudeBin: path.join(pkg, 'cli.js') }, base)).bwrap);
	assert.deepStrictEqual([ro.includes(node), ro.includes(pkg), ro.includes(home), ro.includes(path.join(home, '.local')), ro.includes(path.join(home, 'bin'))], [true, true, false, false, false]);
	assert.ok(!ro.some(r => r === home || home.startsWith(r + path.sep)), 'no bind of home or a folder that holds it');
	// a claude.js whose nearest package.json is home itself would bind home: refused
	const loose = path.join(home, 'cli.js'); fs.writeFileSync(loose, ''); fs.writeFileSync(path.join(home, 'package.json'), '{}');
	assert.throws(() => R.sandboxArgs(Object.assign({ nodePath: node, claudeBin: loose }, base)), /would expose the home folder/);
	assert.deepStrictEqual([R.toolMount(path.join(home, '.ssh', 'node'), home), R.toolMount('/usr/bin/node', home), R.toolMount(node, home)], ['', '', node]);
});

test('sandbox arguments: every capability dropped; bubblewrap 0.8+ also gets its own user namespace with nested ones forbidden; the installed bubblewrap accepts them', () => {
	assert.deepStrictEqual([R.bwrapHardening('bubblewrap 0.13.1'), R.bwrapHardening('bubblewrap 0.8.0'), R.bwrapHardening('bubblewrap 0.4.1'), R.bwrapHardening('')],
		[['--unshare-user', '--disable-userns', '--cap-drop', 'ALL'], ['--unshare-user', '--disable-userns', '--cap-drop', 'ALL'], ['--cap-drop', 'ALL'], ['--cap-drop', 'ALL']]);
	const a = R.sandboxArgs({ home: '/home/u', jobDirPath: '/j', idDir: IDDIR, sockDir: '/tmp/vsca-x', claudeBin: process.execPath, nodePath: process.execPath, web: false, bwrapVersion: 'bubblewrap 0.11.0' }).bwrap;
	for (const need of ['--unshare-user', '--disable-userns', '--cap-drop']) { assert.ok(a.includes(need), need); }
	if (!HAVE_BWRAP) { return; }
	const v = spawnSync('bwrap', ['--version'], { encoding: 'utf8' }).stdout;
	const r = spawnSync('bwrap', ['--ro-bind', '/', '/', '--dev', '/dev', ...R.bwrapHardening(v), '/bin/sh', '-c', 'echo ok'], { encoding: 'utf8' });
	assert.strictEqual(r.stdout.trim(), 'ok', r.stderr);
});

test('lock: with "start when I lock" on, queued jobs wait for the lock (or Start now) and start while locked; unlocking stops nothing', () => {
	const home = tmpHome(); A.writeState(home, { startOnLock: true }); const q = [];
	const j = A.createJob(home, { title: 'L', prompt: 'x' }, 1);
	let t = R.tick(home, tickEnv(q, { locked: false }));
	assert.strictEqual(q.length, 0); assert.match(t.note, /screen to lock/); assert.strictEqual(A.readJob(home, j.id).status, 'queued');
	A.updateJob(home, j.id, { runNow: true });                                      // "Start now" works without a lock
	t = R.tick(home, tickEnv(q, { locked: false })); assert.deepStrictEqual(q, [j.id]);
	const k = A.createJob(home, { title: 'K', prompt: 'x' }, 2);
	t = R.tick(home, tickEnv(q, { locked: true })); assert.deepStrictEqual(q, [j.id, k.id]);
	// running jobs are untouched by an unlock
	t = R.tick(home, tickEnv([], { locked: false, isAlive: () => true }));
	assert.strictEqual(A.readJob(home, k.id).status, 'running');
	// toggle off: start immediately whatever the lock says. Unknown lock state does NOT start (fails closed)
	const h2 = tmpHome(); A.writeState(h2, { startOnLock: false }); const j2 = A.createJob(h2, { title: 'n', prompt: 'x' }, 1); const q2 = [];
	R.tick(h2, tickEnv(q2, { locked: false })); assert.deepStrictEqual(q2, [j2.id]);
	const h3 = tmpHome(); A.writeState(h3, { startOnLock: true }); const j3 = A.createJob(h3, { title: 'u', prompt: 'x' }, 1); const q3 = [];
	R.tick(h3, tickEnv(q3, { locked: null })); assert.deepStrictEqual(q3, [], 'unknown lock state never starts a job');
	R.tick(h3, tickEnv(q3, { locked: undefined, })); 
});

test('lock: nothing queued at lock time runs "Keep going" once per lock period, only when the gates are open and nothing runs', () => {
	const home = tmpHome(); A.writeState(home, { startOnLock: true }); const q = [];
	let t = R.tick(home, tickEnv(q, { locked: false }));
	assert.deepStrictEqual([q.length, A.readJobs(home).length], [0, 0]);              // not locked: nothing is made
	t = R.tick(home, tickEnv(q, { locked: true, usageText: JSON.stringify({ at: String(Math.floor(Date.now() / 1000)), five_hour_pct: 95, seven_day_pct: 5 }) }));
	assert.strictEqual(A.readJobs(home).length, 0, 'closed gate: no automatic job');
	t = R.tick(home, tickEnv(q, { locked: true }));
	const auto = A.readJobs(home); assert.strictEqual(auto.length, 1);
	assert.ok(auto[0].auto && auto[0].template === 'keepgoing' && auto[0].status === 'running'); assert.deepStrictEqual(q, [auto[0].id]);
	assert.match(auto[0].prompt, /Done, please check/); assert.match(auto[0].prompt, /Needs the desk/); assert.match(auto[0].prompt, /NEVER tick/);
	A.updateJob(home, auto[0].id, { status: 'done', endedAt: Date.now() });
	R.tick(home, tickEnv([], { locked: true }));
	assert.strictEqual(A.readJobs(home).length, 1, 'only one automatic Keep going per lock period');
	R.tick(home, tickEnv([], { locked: false }));                                  // unlock ends the period
	R.tick(home, tickEnv([], { locked: true }));
	assert.strictEqual(A.readJobs(home).length, 2, 'a new lock is a new period');
	// not when something is already queued or running
	const h2 = tmpHome(); A.writeState(h2, { startOnLock: true }); A.createJob(h2, { title: 'q', prompt: 'x' }, 1);
	R.tick(h2, tickEnv([], { locked: true, meminfoText: 'MemAvailable: 1000 kB\n' })); assert.strictEqual(A.readJobs(h2).length, 1);
});

test('handler: the lock toggle and Start now go through ids and are remembered', async () => {
	const home = tmpHome(); A.writeState(home, { startOnLock: true }); const kicks = [];
	const j = A.createJob(home, { title: 'w', prompt: 'x' }, NOW());
	const h = createHandler({ home, now: NOW, kick: () => kicks.push(1), locked: () => true, timerActive: () => true, usageText: goodUsage, meminfoText: () => GOOD_MEM });
	let m = (await h.message({ type: 'ready' })).reply.model;
	assert.deepStrictEqual([m.settings.startOnLock, m.settings.locked], [true, true]);
	assert.ok(!(await h.message({ type: 'setting', key: 'other', value: true })).reply.ok); assert.ok(!(await h.message({ type: 'setting', key: 'startOnLock', value: 'yes' })).reply.ok);
	m = (await h.message({ type: 'setting', key: 'startOnLock', value: false })).reply.model;
	assert.strictEqual(m.settings.startOnLock, false); assert.strictEqual(A.readState(home).startOnLock, false); assert.strictEqual(kicks.length, 1);
	assert.ok(!(await h.message({ type: 'runNow', id: '261204-1830-ffff' })).reply.ok);
	assert.ok((await h.message({ type: 'runNow', id: j.id })).reply.ok); assert.strictEqual(A.readJob(home, j.id).runNow, true);
	assert.strictEqual(A.readState(home).lastOpenedAt > 0, true, 'writing a setting keeps the other state');
});

test('unlock: one quiet notice "While you were away" only when jobs finished during the lock; nothing when nothing happened', () => {
	const home = tmpHome(); A.writeState(home, { startOnLock: true }); const notes = [];
	const env = (extra) => tickEnv([], Object.assign({ notify: (a, b) => notes.push([a, b]) }, extra));
	R.tick(home, env({ locked: true }));
	const a = A.createJob(home, { title: 'a', prompt: 'x' }, 1), b = A.createJob(home, { title: 'b', prompt: 'x' }, 2);
	A.updateJob(home, a.id, { status: 'done', endedAt: Date.now() + 1000 }); A.updateJob(home, b.id, { status: 'failed', endedAt: Date.now() + 2000 });
	R.tick(home, env({ locked: false }));
	assert.deepStrictEqual(notes, [['While you were away', '1 done, 1 need you']]);
	R.tick(home, env({ locked: false })); assert.strictEqual(notes.length, 1, 'only once');
	A.updateJob(home, a.id, { endedAt: 1 }); A.updateJob(home, b.id, { endedAt: 1 });
	R.tick(home, env({ locked: true })); R.tick(home, env({ locked: false })); assert.strictEqual(notes.length, 1, 'quiet lock, no notice');
});

test('claims: only "Done, please check" lines that match a real OPEN task in the vault are recorded; the vault is never edited', () => {
	const home = tmpHome(), vault = path.join(home, 'vault'); fs.mkdirSync(path.join(vault, 'Today'), { recursive: true });
	const note = path.join(vault, 'Today', 'Mon.md'); const text = '# Mon\n- [ ] Write the offer for the florist\n- [x] Already ticked task\n- [ ] Call Lena\n';
	fs.writeFileSync(note, text); fs.writeFileSync(path.join(home, 'secret.md'), '- [ ] outside task\n');
	const j = A.createJob(home, { template: 'keepgoing', blank: '' }, NOW());
	const rep = ['## Done, please check', '- TASK: Write the offer for the florist | FILE: Today/Mon.md | DID: draft.md', '- TASK: Already ticked task | FILE: Today/Mon.md | DID: x', '- TASK: Invented task | FILE: Today/Mon.md | DID: x',
		'- TASK: outside task | FILE: ../secret.md | DID: x', `- TASK: outside task | FILE: ${path.join(home, 'secret.md')} | DID: x`, '- TASK: Call Lena | FILE: Today/Missing.md | DID: x'].join('\n');
	const got = R.recordClaims(home, j, rep, vault);
	assert.deepStrictEqual(got.map(c => [c.vaultFile, c.text, c.jobId]), [['Today/Mon.md', 'Write the offer for the florist', j.id]]);
	assert.deepStrictEqual(A.claimedTasks(home).map(c => c.text), ['Write the offer for the florist']);
	assert.strictEqual(fs.readFileSync(note, 'utf8'), text, 'the vault is untouched');
	R.recordClaims(home, j, rep, vault); assert.strictEqual(A.claimedTasks(home).length, 1, 'no duplicates');
	assert.strictEqual(fs.statSync(path.join(A.awayDir(home), 'claimed.json')).mode & 0o777, 0o600);
	assert.deepStrictEqual(A.claimedTasks(tmp()), []);
	fs.writeFileSync(path.join(A.awayDir(home), 'claimed.json'), '{bad'); assert.deepStrictEqual(A.claimedTasks(home), []);
	assert.deepStrictEqual(R.recordClaims(home, j, rep, path.join(home, 'no-vault')), []);
});
