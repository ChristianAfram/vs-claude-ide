'use strict';
if (require('./helpers/platform').skipFileUnlessLinux('Away runs jobs in a bubblewrap sandbox, git worktrees and POSIX file modes; the runner exists only on Linux')) { return; }
// Hostile tests for the independent review of the Away inbox (2026-12-04). One section per finding. Real bwrap, real git, fake claude, temp folders only.
const test = (...a) => { const nt = require('node:test'); if (typeof a[1] === 'function') { a.splice(1, 0, { timeout: 120000 }); } else if (a[1] && a[1].timeout === undefined) { a[1] = Object.assign({ timeout: 120000 }, a[1]); } return nt(...a); }; test.after = require('node:test').after;   // no Away test may hang the run: every test has a time limit
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const http = require('http');
const net = require('net');
const { spawnSync, spawn } = require('child_process');
const A = require('../src/data/away');
const R = require('../src/data/awayRun');
const P = require('../src/data/awayProxy');
const { createHandler } = require('../src/away/handler');

const HAVE_BWRAP = spawnSync('bwrap', ['--version']).status === 0;
const tmp = () => T.tmp('awayhard-');
const { syncEnabled } = require('../src/data/awayEnable');
const IDDIR = T.tmp('awayid-'); process.on('exit', () => { try { fs.rmSync(IDDIR, { recursive: true, force: true }); } catch { /* gone */ } });   // runner-only folder for the sandbox identity files; removed by the test run that made it
const tmpHome = () => { const h = tmp(); syncEnabled(h, true); return h; };   // a throwaway home with the runner enabled record
const sh = (cwd, ...args) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' }); if (r.status !== 0) { throw new Error(args.join(' ') + ': ' + r.stderr); } return r.stdout.trim(); };
const NOW = () => Date.now();
const goodUsage = () => JSON.stringify({ at: String(Math.floor(Date.now() / 1000)), five_hour_pct: 20, five_hour_resets_at: '1', seven_day_pct: '5' });
const TOKEN = 'sk-ant-oat01-REALTOKEN-abcdef0123456789';
const goodCreds = () => JSON.stringify({ claudeAiOauth: { accessToken: TOKEN, refreshToken: 'REFRESH', expiresAt: Date.now() + 5 * 3600000 } });
const GOOD_MEM = 'MemTotal: 16000000 kB\nMemAvailable: 12000000 kB\n';
const SOCKROOT = T.short('vsca-hard-');
const FAKEDIR = T.tmp('awayfakeh-');
const sockPath = n => path.join(SOCKROOT, `${n}-${process.pid}-${Math.random().toString(16).slice(2, 8)}.sock`);

function makeProject(home, name = 'proj') {
	const p = path.join(home, 'work', name); fs.mkdirSync(p, { recursive: true });
	sh(p, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(p, 'f.txt'), 'original\n'); fs.writeFileSync(path.join(p, '.gitignore'), '.env\nnode_modules/\n');
	sh(p, 'add', '-A'); sh(p, 'commit', '-q', '-m', 'init');
	return p;
}
function writeFake(name, body) {
	const f = path.join(FAKEDIR, `${process.pid}-${name}-${Math.random().toString(16).slice(2, 6)}`);
	fs.writeFileSync(f, `#!/usr/bin/env node\nconst fs=require('fs'),cp=require('child_process'),path=require('path'),net=require('net'),http=require('http');\nconst input=fs.readFileSync(0,'utf8');\nconst cfg=(()=>{try{return JSON.parse(input)}catch{return {}}})();\nconst OK=()=>console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,result:'fine'}));\n${body}\n`, { mode: 0o755 });
	return f;
}
async function fakeUpstream() {
	const seen = [];
	const server = http.createServer((req, res) => { let b = ''; req.on('data', d => { b += d; }); req.on('end', () => { seen.push({ method: req.method, url: req.url, headers: req.headers, body: b }); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); }); });
	await new Promise(r => server.listen(0, '127.0.0.1', r));
	return { seen, url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(r => { server.close(r); server.closeAllConnections(); }) };
}
const reqUnix = (sock, method, url, headers = {}, body = '') => new Promise((resolve, reject) => {
	const r = http.request({ socketPath: sock, method, path: url, headers }, res => { let b = ''; res.on('data', d => { b += d; }); res.on('end', () => resolve({ status: res.statusCode, body: b })); });
	r.on('error', reject); r.end(body);
});
const mkenv = (fake, extra = {}) => Object.assign({ now: NOW, claudeBin: fake, notify: () => { }, usageText: goodUsage, credsText: goodCreds, pollMs: 100000, diskPollMs: 100000, timeoutMs: 60000, sockRoot: SOCKROOT }, extra);
const tickEnv = (queue, extra = {}) => Object.assign({ now: NOW, locked: true, usageText: goodUsage(), meminfoText: GOOD_MEM, credsText: goodCreds(), spawnJob: j => { queue.push(j.id); return undefined; }, notify: () => { } }, extra);
function startJob(home, proj, prompt = 'x') {
	const j = A.createJob(home, { title: 'Work', prompt, project: proj || null }, NOW());
	R.tick(home, tickEnv([]));
	return A.readJob(home, j.id);
}

/* ---- 1. the token never enters the sandbox; the proxy forwards only inference paths ---- */
test('#1 auth proxy: real token added, client credentials ignored, every other path refused and never forwarded', async () => {
	const up = await fakeUpstream(), sock = sockPath('a');
	const px = await P.startAuthProxy({ sockPath: sock, token: TOKEN, upstream: up.url });
	const ok = await reqUnix(sock, 'POST', '/v1/messages', { authorization: 'Bearer placeholder', 'x-api-key': 'evil', 'content-type': 'application/json' }, '{"model":"claude-sonnet-5-5","max_tokens":1}');
	assert.strictEqual(ok.status, 200);
	const s = up.seen[0];
	assert.strictEqual(s.headers.authorization, `Bearer ${TOKEN}`); assert.strictEqual(s.headers['x-api-key'], undefined); assert.match(s.headers['anthropic-beta'], /oauth-2025-04-20/); assert.strictEqual(s.body, '{"model":"claude-sonnet-5-5","max_tokens":1}');
	for (const [m, u, b] of [['POST', '/v1/messages/count_tokens', '{"model":"claude-haiku-4-5"}'], ['GET', '/v1/models', '']]) { assert.strictEqual((await reqUnix(sock, m, u, {}, b)).status, 200, u); }
	const n = up.seen.length;
	for (const [m, u] of [['GET', '/v1/messages'], ['POST', '/v1/mcp_servers'], ['GET', '/v1/mcp/servers'], ['POST', '/api/oauth/token'], ['GET', '/api/oauth/profile'], ['GET', '/v1/organizations/x/mcp'], ['POST', '/v1/messages/../mcp'], ['POST', '/v1/messages/batches'], ['DELETE', '/v1/models'], ['GET', '/'], ['POST', '/v1/complete'], ['GET', '/v1/files']]) {
		assert.strictEqual((await reqUnix(sock, m, u)).status, 403, `${m} ${u}`);
	}
	assert.strictEqual(up.seen.length, n, 'refused requests never reach the upstream');
	assert.strictEqual(px.counts.refused, 12);
	await px.close(); await up.close();
});

test('#1 through the real sandbox: the job holds only a placeholder, finds no credentials, and its API call arrives upstream with the real token', { skip: !HAVE_BWRAP && 'bubblewrap' }, async () => {
	const home = tmpHome(), up = await fakeUpstream();
	const job = startJob(home, null, JSON.stringify({}));
	const fake = writeFake('api', `
const seenTok=process.env.CLAUDE_CODE_OAUTH_TOKEN;
const call=(m,p,h)=>new Promise(r=>{const q=http.request({host:'127.0.0.1',port:8791,method:m,path:p,headers:h},res=>{let b='';res.on('data',d=>b+=d);res.on('end',()=>r(res.statusCode))});q.on('error',e=>r(e.code));q.end('{"model":"claude-sonnet-5-5"}')});
(async()=>{
 const a=await call('POST','/v1/messages',{authorization:'Bearer '+seenTok});
 const b=await call('GET','/v1/mcp_servers',{authorization:'Bearer '+seenTok});
 // search everything readable for the real token
 let found=false; const walk=d=>{let l;try{l=fs.readdirSync(d,{withFileTypes:true})}catch{return}for(const e of l){const f=path.join(d,e.name);if(e.isDirectory()){if(!/^\\/(proc|dev|sys)/.test(f))walk(f)}else{try{if(fs.statSync(f).size<2e6&&fs.readFileSync(f,'utf8').includes('REAL'+'TOKEN'))found=true}catch{}}}};
 walk('/mnt'); walk('/etc'); walk('/tmp');
 let envHit=JSON.stringify(process.env).includes('REAL'+'TOKEN');
 fs.writeFileSync('/mnt/job/probe.json',JSON.stringify({seenTok,a,b,found,envHit}));OK();
})();`);
	const res = await R.runJob(home, job.id, mkenv(fake, { upstream: up.url }));
	assert.ok(res.ok, JSON.stringify(res.job && res.job.error));
	const pr = JSON.parse(fs.readFileSync(path.join(A.jobDir(home, job.id), 'probe.json'), 'utf8'));
	assert.strictEqual(pr.seenTok, 'away-placeholder-not-a-token'); assert.strictEqual(pr.found, false); assert.strictEqual(pr.envHit, false);
	assert.strictEqual(pr.a, 200); assert.strictEqual(pr.b, 403);
	assert.strictEqual(up.seen.length, 1); assert.strictEqual(up.seen[0].headers.authorization, `Bearer ${TOKEN}`);
	assert.ok(!fs.readdirSync(SOCKROOT).some(f => f.startsWith('vsca-') && fs.existsSync(path.join(SOCKROOT, f, 'api.sock'))), 'socket folder cleaned up');
	await up.close();
});

/* ---- 2. network and host files: nothing but the two proxies ---- */
test('#2 egress proxy: public addresses only, ports 80 and 443 only; loopback, private, link-local, metadata and ssh refused', async () => {
	const ips = { '127.0.0.1': false, '127.1.2.3': false, '10.0.0.1': false, '172.16.5.5': false, '172.32.0.1': true, '192.168.1.1': false, '169.254.169.254': false, '100.64.0.1': false, '0.0.0.0': false, '224.0.0.1': false, '::1': false, '::': false, 'fe80::1': false, 'fd00::1': false, '::ffff:127.0.0.1': false, '::ffff:10.1.1.1': false, '93.184.216.34': true, '1.1.1.1': true, '2606:4700::1111': true, 'nonsense': false };
	for (const [ip, want] of Object.entries(ips)) { assert.strictEqual(P.isPublicIp(ip), want, ip); }
	const sock = sockPath('e');
	// a local "web" server stands in for a public host; the resolver says it is public, but a literal loopback address is refused before any lookup
	const px = await P.startEgressProxy({ sockPath: sock });
	const connect = (target) => new Promise(resolve => {
		const c = net.connect(sock, () => c.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`));
		let b = ''; c.on('data', d => { b += d; if (b.includes('\r\n\r\n')) { c.destroy(); resolve(b.split('\r\n')[0]); } }); c.on('error', () => resolve('ERR')); const tm = setTimeout(() => { c.destroy(); resolve('TIMEOUT'); }, 3000); tm.unref();
	});
	for (const t of ['127.0.0.1:443', '10.0.0.1:443', '169.254.169.254:80', '[::1]:443', '192.168.0.1:80', 'example.com:22', '93.184.216.34:22', '93.184.216.34:8080']) { assert.match(await connect(t), /403|ERR/, t); }
	await px.close();
	assert.ok(px.counts.refused >= 7);
});

test('#2 the host home is invisible: ide lock tokens, codex, rclone, other jobs do not exist for the job (covered with a planted tree in awayRun.test.js)', () => {
	const sb = R.sandboxArgs({ home: os.homedir(), jobDirPath: '/j', idDir: IDDIR, sockDir: '/tmp/s', claudeBin: process.execPath, nodePath: process.execPath, web: false });
	const roots = []; for (let i = 0; i < sb.bwrap.length; i++) { if (sb.bwrap[i] === '--ro-bind' || sb.bwrap[i] === '--bind') { roots.push(sb.bwrap[i + 1]); } }
	assert.ok(!roots.some(r => r === os.homedir() || r.startsWith(path.join(os.homedir(), '.claude')) || r.startsWith(path.join(os.homedir(), '.config')) || r.startsWith(path.join(os.homedir(), '.codex'))));
});

/* ---- 3. git rules and secrets ---- */
test('#3 a job that empties .gitignore and plants .env gets NO commit; an untouched .gitignore keeps .env out; secret-named files and outside links are skipped and listed', () => {
	const home = tmpHome(), proj = makeProject(home);
	let j = startJob(home, proj); let wt = A.worktreeDir(home, j.id);
	fs.writeFileSync(path.join(wt, '.gitignore'), ''); fs.writeFileSync(path.join(wt, '.env'), 'SECRET=1\n'); fs.writeFileSync(path.join(wt, 'f.txt'), 'edit\n');
	const r = R.commitWorktree(home, j, 'x'); assert.strictEqual(r.ok, false); assert.match(r.err, /ignore or attribute rules/);
	assert.strictEqual(sh(proj, 'rev-parse', `away/${j.id}`), j.base, 'nothing committed');
	// nested new .gitignore and .gitattributes also refused
	fs.writeFileSync(path.join(wt, '.gitignore'), '.env\nnode_modules/\n'); fs.mkdirSync(path.join(wt, 'sub')); fs.writeFileSync(path.join(wt, 'sub', '.gitattributes'), '* filter=x\n');
	assert.strictEqual(R.commitWorktree(home, j, 'x').ok, false);
	fs.rmSync(path.join(wt, 'sub', '.gitattributes')); fs.rmdirSync(path.join(wt, 'sub'));
	// original rules kept: .env stays out; secret-named and link files are skipped
	fs.writeFileSync(path.join(wt, 'secret-notes.txt'), 's'); fs.writeFileSync(path.join(wt, 'id_rsa'), 'k'); fs.writeFileSync(path.join(wt, 'prod.pem'), 'k'); fs.writeFileSync(path.join(wt, 'ok.txt'), 'fine\n');
	fs.symlinkSync('/etc/passwd', path.join(wt, 'abs-link')); fs.symlinkSync('../../x', path.join(wt, 'up-link')); fs.symlinkSync('ok.txt', path.join(wt, 'inner-link'));
	const c = R.commitWorktree(home, j, 'y'); assert.ok(c.ok, c.err);
	const tree = sh(proj, 'ls-tree', '-r', '--name-only', `away/${j.id}`).split('\n');
	assert.ok(tree.includes('ok.txt') && tree.includes('f.txt') && tree.includes('inner-link'));
	for (const bad of ['.env', 'secret-notes.txt', 'id_rsa', 'prod.pem', 'abs-link', 'up-link']) { assert.ok(!tree.includes(bad), bad); }
	assert.deepStrictEqual(c.skipped.sort(), ['abs-link', 'id_rsa', 'prod.pem', 'secret-notes.txt', 'up-link']);
	// a deleted .gitignore is also a change
	const j2 = startJob(home, proj); fs.rmSync(path.join(A.worktreeDir(home, j2.id), '.gitignore'));
	assert.strictEqual(R.commitWorktree(home, j2, 'z').ok, false);
});

test('#3 Keep refuses when a changed path exists in his tree but is ignored or untracked', () => {
	const home = tmpHome(), proj = makeProject(home);
	const j = startJob(home, proj); const wt = A.worktreeDir(home, j.id);
	fs.mkdirSync(path.join(wt, 'config')); fs.writeFileSync(path.join(wt, 'config', 'local.txt'), 'job\n'); assert.ok(R.commitWorktree(home, j, 'w').ok);
	A.updateJob(home, j.id, { status: 'done', endedAt: NOW() });
	// his ignored file at the same path
	fs.writeFileSync(path.join(proj, '.gitignore'), '.env\nnode_modules/\nconfig/local.txt\n'); sh(proj, 'commit', '-qam', 'ignore');
	// the job branched before this commit, so its base is an ancestor of HEAD
	fs.mkdirSync(path.join(proj, 'config')); fs.writeFileSync(path.join(proj, 'config', 'local.txt'), 'MINE-IGNORED\n');
	const r = R.keepJob(home, j.id); assert.ok(!r.ok); assert.match(r.text, /not tracked/);
	assert.strictEqual(fs.readFileSync(path.join(proj, 'config', 'local.txt'), 'utf8'), 'MINE-IGNORED\n');
});

/* ---- 4. FIFOs and slow files ---- */
test('#4 a FIFO planted as report.md does not freeze the runner; readInside on a FIFO or a link returns at once', { skip: !HAVE_BWRAP && 'bubblewrap' }, async () => {
	const home = tmpHome(), up = await fakeUpstream();
	const job = startJob(home, null);
	const fake = writeFake('fifo', `cp.spawnSync('mkfifo',['/mnt/job/report.md']); cp.spawnSync('mkfifo',['/mnt/job/notes.md']); OK();`);
	const t0 = Date.now();
	const res = await R.runJob(home, job.id, mkenv(fake, { upstream: up.url }));
	assert.ok(Date.now() - t0 < 15000, 'returned quickly');
	assert.ok(res.job.status === 'done' || res.job.status === 'failed');
	assert.ok(fs.existsSync(path.join(A.jobDir(home, job.id), 'report.runner.md')), 'the runner report went to the fallback name');
	const fi = path.join(tmp(), 'fifo'); spawnSync('mkfifo', [fi]);
	const t1 = Date.now(); assert.strictEqual(R.readInside(path.dirname(fi), 'fifo'), ''); assert.ok(Date.now() - t1 < 1000);
	assert.strictEqual(R.writeInside(path.dirname(fi), 'fifo', 'x', 'alt.md'), 'alt.md');
	await up.close();
});

/* ---- 5/12. symlinks in the middle of a path ---- */
test('#12 readInside and writeInside refuse a symlinked middle directory, a final link and dot segments', () => {
	const root = tmp(), out = tmp(); fs.writeFileSync(path.join(out, 'x.txt'), 'OUTSIDE'); fs.mkdirSync(path.join(root, 'd'));
	fs.symlinkSync(out, path.join(root, 'link')); fs.writeFileSync(path.join(root, 'd', 'ok.txt'), 'in');
	assert.strictEqual(R.readInside(root, 'd/ok.txt'), 'in');
	assert.strictEqual(R.readInside(root, 'link/x.txt'), '');
	assert.strictEqual(R.writeInside(root, 'link/new.txt', 'PWN'), ''); assert.ok(!fs.existsSync(path.join(out, 'new.txt')));
	fs.symlinkSync(path.join(out, 'x.txt'), path.join(root, 'final'));
	assert.strictEqual(R.readInside(root, 'final'), ''); assert.strictEqual(R.writeInside(root, 'final', 'PWN'), ''); assert.strictEqual(fs.readFileSync(path.join(out, 'x.txt'), 'utf8'), 'OUTSIDE');
	assert.strictEqual(R.readInside(root, '../x'), ''); assert.strictEqual(R.readInside(root, 'd/../d/ok.txt'), '');
	assert.strictEqual(R.writeInside(root, 'd/new.txt', 'a'), 'd/new.txt'); assert.strictEqual(R.writeInside(root, 'd/new.txt', 'b'), 'd/new.txt'); assert.strictEqual(fs.readFileSync(path.join(root, 'd', 'new.txt'), 'utf8'), 'b', 'overwrite truncates');
});

/* ---- 6. Keep goes to the branch the job started on ---- */
test('#6 Keep refuses on another branch, naming the right one; works back on the start branch; also refuses a rewritten history', () => {
	const home = tmpHome(), proj = makeProject(home);
	const j = startJob(home, proj); assert.strictEqual(j.startBranch, 'main');
	fs.writeFileSync(path.join(A.worktreeDir(home, j.id), 'new.txt'), 'n\n'); assert.ok(R.commitWorktree(home, j, 'w').ok); A.updateJob(home, j.id, { status: 'done', endedAt: NOW() });
	sh(proj, 'checkout', '-q', '-b', 'release');
	const r = R.keepJob(home, j.id); assert.ok(!r.ok); assert.match(r.text, /started on "main"/); assert.match(r.text, /"release"/);
	assert.ok(!fs.existsSync(path.join(proj, 'new.txt')));
	sh(proj, 'checkout', '-q', 'main'); assert.ok(R.keepJob(home, j.id).ok);
	// rewritten history
	const j2 = startJob(home, proj); fs.writeFileSync(path.join(A.worktreeDir(home, j2.id), 'm.txt'), 'm\n'); R.commitWorktree(home, j2, 'w'); A.updateJob(home, j2.id, { status: 'done' });
	sh(proj, 'checkout', '-q', '--orphan', 'main2'); sh(proj, 'commit', '-q', '--allow-empty', '-m', 'new root'); sh(proj, 'branch', '-q', '-M', 'main');
	const r2 = R.keepJob(home, j2.id); assert.ok(!r2.ok); assert.match(r2.text, /rewritten/);
	// a detached HEAD at start is refused
	sh(proj, 'checkout', '-q', '--detach'); const d = A.createJob(home, { title: 'd', prompt: 'x', project: proj }, NOW()); R.tick(home, tickEnv([]));
	assert.strictEqual(A.readJob(home, d.id).status, 'failed'); assert.match(A.readJob(home, d.id).error, /detached HEAD/);
});

/* ---- 7. unknown lock state ---- */
test('#7 unknown lock state never starts a job (and a queued job still starts by hand)', () => {
	const home = tmpHome(), j = A.createJob(home, { title: 'u', prompt: 'x' }, 1), q = []; A.writeState(home, { startOnLock: true });
	R.tick(home, tickEnv(q, { locked: null })); R.tick(home, tickEnv(q, { locked: false })); assert.deepStrictEqual(q, []);
	A.updateJob(home, j.id, { runNow: true }); R.tick(home, tickEnv(q, { locked: null })); assert.deepStrictEqual(q, [j.id]);
});

/* ---- 8. memory, tasks, disk ---- */
test('#8 concurrency follows MemTotal: (total - 8 GB) / 3 GB, never more than the cap, 0 when unknown', () => {
	const m = gb => `MemTotal: ${gb * 1024 * 1024} kB\n`;
	assert.deepStrictEqual([8, 11, 16, 17, 20, 32, 64].map(g => A.maxJobsFor(m(g))), [0, 1, 2, 3, 3, 3, 3].map((v, i) => Math.min(v, A.MAX_RUNNING)));
	assert.strictEqual(A.maxJobsFor('nonsense'), 0); assert.strictEqual(A.maxJobsFor(undefined), 0);
	const home = tmpHome(); const ids = [1, 2, 3].map(i => A.createJob(home, { title: `J${i}`, prompt: 'x' }, i).id);
	const q = []; const t = R.tick(home, tickEnv(q, { meminfoText: 'MemTotal: 8000000 kB\nMemAvailable: 7000000 kB\n' }));
	assert.strictEqual(q.length, 0, '8 GB machine: no job');
});
test('#8 job scope limits: memory, no swap, tasks, CPU; and the services carry MemoryMax and start limits', () => {
	const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'data', 'awayRun.js'), 'utf8');
	for (const need of ['MemoryMax=3G', 'MemorySwapMax=0', 'TasksMax=512', 'CPUQuota=200%']) { assert.ok(src.includes(need), need); }
	const dir = path.join(__dirname, '..', 'systemd');
	const svc = fs.readFileSync(path.join(dir, 'vsc-away.service'), 'utf8'); assert.match(svc, /MemoryMax=1G/); assert.match(svc, /MemorySwapMax=0/); assert.match(svc, /TasksMax=/);
	const lock = fs.readFileSync(path.join(dir, 'vsc-away-lock.service'), 'utf8'); assert.match(lock, /StartLimitIntervalSec=60/); assert.match(lock, /StartLimitBurst=5/); assert.match(lock, /MemoryMax=/); assert.match(lock, /Restart=always/);
});
test('#8 disk watchdog: a job that fills its folder past the limit is stopped', { skip: !HAVE_BWRAP && 'bubblewrap' }, async () => {
	const home = tmpHome(), up = await fakeUpstream(), job = startJob(home, null);
	const fake = writeFake('disk', `fs.writeFileSync('/mnt/job/big.bin', Buffer.alloc(3*1024*1024)); setTimeout(()=>{},30000);`);
	const res = await R.runJob(home, job.id, mkenv(fake, { upstream: up.url, diskLimitBytes: 1024 * 1024, diskPollMs: 150 }));
	assert.strictEqual(res.job.status, 'failed'); assert.match(res.job.error, /wrote more than/);
	await up.close();
});

/* ---- 9. budget fails closed while running ---- */
test('#9 a stale or unreadable usage file stops a running job, not only a high number', { skip: !HAVE_BWRAP && 'bubblewrap' }, async () => {
	for (const usage of [() => undefined, () => '{bad', () => JSON.stringify({ at: '1', five_hour_pct: 1 }), () => JSON.stringify({ at: String(Math.floor(Date.now() / 1000)), five_hour_pct: 91, seven_day_pct: 5 })]) {
		const home = tmpHome(), up = await fakeUpstream(), job = startJob(home, null);
		const res = await R.runJob(home, job.id, mkenv(writeFake('slow', 'setTimeout(()=>{},30000);'), { upstream: up.url, pollMs: 150, usageText: usage }));
		assert.strictEqual(res.job.status, 'failed'); assert.match(res.job.error, /^Stopped: /);
		await up.close();
	}
});

/* ---- 10. a real node binary ---- */
test('#10 nodeBin never returns the editor binary', () => {
	const old = Object.getOwnPropertyDescriptor(process.versions, 'electron');
	Object.defineProperty(process.versions, 'electron', { value: '39.0.0', configurable: true });
	try { const n = R.nodeBin(); assert.ok(fs.existsSync(n) || n === 'node'); const r = spawnSync(n, ['-e', 'process.stdout.write(String(!!process.versions.electron))'], { encoding: 'utf8' }); assert.strictEqual(r.stdout, 'false'); }
	finally { if (old) { Object.defineProperty(process.versions, 'electron', old); } else { delete process.versions.electron; } }
	process.env.VSC_AWAY_NODE = process.execPath; assert.strictEqual(R.nodeBin(), process.execPath); delete process.env.VSC_AWAY_NODE;
	for (const f of [path.join(__dirname, '..', 'src', 'away', 'handler.js'), path.join(__dirname, '..', 'bin', 'vsc-away.js'), path.join(__dirname, '..', 'src', 'data', 'awayRun.js')]) { assert.ok(!/spawn(Sync)?\(process\.execPath/.test(fs.readFileSync(f, 'utf8')), f); }
});

/* ---- 11. secrets in reports; jobs cannot read each other ---- */
test('#11 token-like strings are redacted from reports, errors and denials; git hashes survive', () => {
	const t = [`key sk-ant-oat01-${'a'.repeat(30)}`, 'Authorization: Bearer abcdefghijklmnop1234', 'api_key=hunter2hunter2', `jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghij`, 'password: "correct-horse-battery"', 'long ' + 'Z'.repeat(50)].join('\n');
	const r = R.redact(t); for (const bad of ['sk-ant', 'abcdefghijklmnop1234', 'hunter2', 'eyJhbGci', 'correct-horse', 'ZZZZZZZZZZ']) { assert.ok(!r.includes(bad), bad); }
	const sha = 'e34f3d1f5e0b8a3790621ab5b86e2498186a9ced'; assert.ok(R.redact(`commit ${sha}`).includes(sha));
});
test('#11 a job whose output contains the real token gets it scrubbed from its report and error', { skip: !HAVE_BWRAP && 'bubblewrap' }, async () => {
	const home = tmpHome(), up = await fakeUpstream(), job = startJob(home, null);
	const fake = writeFake('leak', `fs.writeFileSync('/mnt/job/report.md','## What I did\\nsee ${TOKEN} and Bearer ${TOKEN}\\n'); console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,result:'x',permission_denials:[{tool_name:'Bash',tool_input:{command:'echo ${TOKEN}'}}]}));`);
	await R.runJob(home, job.id, mkenv(fake, { upstream: up.url }));
	const rep = fs.readFileSync(path.join(A.jobDir(home, job.id), fs.existsSync(path.join(A.jobDir(home, job.id), 'report.runner.md')) ? 'report.runner.md' : 'report.md'), 'utf8');
	assert.ok(!rep.includes('REALTOKEN'), rep); await up.close();
});

/* ---- 13. hidden secrets in the diff view ---- */
test('#13 the changes list marks secret-named files hidden and the diff view shows no content for them', () => {
	const home = tmpHome(), proj = makeProject(home), j = startJob(home, proj), wt = A.worktreeDir(home, j.id);
	fs.writeFileSync(path.join(wt, 'ok.txt'), 'fine\n'); fs.writeFileSync(path.join(wt, 'settings.local.json'), '{"k":"TOPSECRETVALUE"}\n');
	// committed by hand to prove the viewer itself hides it, even if a secret-named file reached the branch
	sh(wt, 'add', '-A'); sh(wt, 'commit', '-q', '-m', 'x'); const job = A.updateJob(home, j.id, {});
	const files = R.diffFiles(job); const s = files.find(f => f.path === 'settings.local.json'); assert.ok(s && s.hidden); assert.ok(!files.find(f => f.path === 'ok.txt').hidden);
	assert.ok(!R.fileDiff(job, s).text.includes('TOPSECRETVALUE'));
});

/* ---- 14. handler: Keep needs the file list, heavy work in a child; updateJob races ---- */
test('#14 handler: Keep is refused until the changes were opened; Keep, files and drop run through the rpc child', async () => {
	const home = tmpHome(), proj = makeProject(home);
	const d = path.join(home, '.claude', 'projects', 'p1'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 's.jsonl'), JSON.stringify({ cwd: proj }) + '\n');
	const j = startJob(home, proj); fs.writeFileSync(path.join(A.worktreeDir(home, j.id), 'n.txt'), 'n\n'); R.commitWorktree(home, A.readJob(home, j.id), 'w'); A.updateJob(home, j.id, { status: 'done', endedAt: NOW() });
	const h = createHandler({ home, now: NOW, kick: () => { }, locked: () => false, timerActive: () => true, usageText: goodUsage, meminfoText: () => GOOD_MEM, isAlive: () => true, noScope: true });
	await h.message({ type: 'ready' });
	const r1 = await h.message({ type: 'keep', id: j.id }); assert.strictEqual(r1.reply.ok, false); assert.match(r1.reply.text, /Open the changes first/); assert.ok(!fs.existsSync(path.join(proj, 'n.txt')));
	const f = (await h.message({ type: 'files', id: j.id })).reply; assert.strictEqual(f.files[0].path, 'n.txt'); assert.strictEqual(f.keepInto, 'main');
	const k = await h.message({ type: 'keep', id: j.id }); assert.ok(k.reply.ok, k.reply.text); assert.ok(fs.existsSync(path.join(proj, 'n.txt')));
	h.dispose();
});
test('#14 updateJob: many processes updating one job at once lose no field', async () => {
	const home = tmpHome(); const j = A.createJob(home, { title: 'race', prompt: 'x' }, 1);
	const code = `const A=require(${JSON.stringify(path.join(__dirname, '..', 'src', 'data', 'away.js'))});const [h,id,k]=process.argv.slice(1);for(let i=0;i<15;i++){A.updateJob(h,id,{['f'+k+'_'+i]:i});}`;
	await Promise.all([0, 1, 2, 3, 4, 5].map(k => new Promise(res => spawn(process.execPath, ['-e', code, home, j.id, String(k)], { stdio: 'inherit' }).on('close', res))));
	const out = A.readJob(home, j.id); let n = 0; for (const k of Object.keys(out)) { if (/^f\d_\d+$/.test(k)) { n++; } }
	assert.strictEqual(n, 90);
});

/* ---- Framer is off ---- */
test('Framer jobs are switched off: not offered, refused when asked for', () => {
	assert.ok(!A.templateList().some(t => t.id === 'framer')); const home = tmpHome();
	assert.throws(() => A.createJob(home, { template: 'framer', blank: 'x' }, 1), /switched off/); assert.throws(() => A.createJob(home, { title: 'a', prompt: 'b', framer: true }, 1), /switched off/);
});

test.after(() => { try { fs.rmSync(SOCKROOT, { recursive: true, force: true }); } catch { /* temp only */ } });
