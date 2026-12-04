'use strict';
if (require('./helpers/platform').skipFileUnlessLinux('the Radar screen reads /proc and cgroups (Linux only) and the fake process tree uses symlinks')) { return; }
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const vm = require('vm');
const radar = require('../src/data/radar');
const { createHandler } = require('../src/radar/handler');
const { renderRadarHtml, JS, POLL_JS } = require('../src/radar/radarHtml');

const tmp = p => T.tmp(p);
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const NOW = Date.parse('2026-12-04T18:00:00Z');

// stat line: pid (comm) S ppid pgrp session tty tpgid flags minflt cminflt majflt cmajflt utime stime ... starttime(22) vsize rss(24)
function statLine(pid, comm, ppid, { utime = 0, stime = 0, start = 1000, rssPages = 100 } = {}) {
	return `${pid} (${comm}) S ${ppid} 1 1 0 -1 0 0 0 0 0 ${utime} ${stime} 0 0 20 0 1 0 ${start} 1000000 ${rssPages} 0\n`;
}

/** A fake machine: /proc, /sys/fs/cgroup and a home with transcripts. */
function makeMachine() {
	const root = tmp('radar-');
	const proc = path.join(root, 'proc'), cg = path.join(root, 'cgroup'), home = path.join(root, 'home');
	write(path.join(proc, 'meminfo'), 'MemTotal: 16000000 kB\nMemAvailable: 9000000 kB\nSwapTotal: 8000000 kB\nSwapFree: 7500000 kB\n');
	write(path.join(proc, 'stat'), 'cpu  100 0 100 800 0 0 0 0 0 0\nbtime 1796000000\n');
	write(path.join(proc, 'loadavg'), '1.50 1.00 0.50 1/100 999\n');
	write(path.join(proc, 'uptime'), '5000.00 1000.00\n');
	write(path.join(proc, 'cpuinfo'), 'processor : 0\nprocessor : 1\n');
	fs.mkdirSync(home, { recursive: true });
	const addProc = (pid, comm, ppid, cmdline, cwd, extra) => {
		write(path.join(proc, String(pid), 'stat'), statLine(pid, comm, ppid, extra));
		write(path.join(proc, String(pid), 'cmdline'), cmdline.join('\0') + '\0');
		write(path.join(proc, String(pid), 'cgroup'), '0::/user.slice/x.service\n');
		if (cwd) { fs.symlinkSync(cwd, path.join(proc, String(pid), 'cwd')); }
	};
	return { root, proc, cg, home, addProc };
}
const sysctlFake = (scopes, shows) => async args => {
	if (args[0] === 'list-units') { return scopes.map(s => `${s.name} loaded active running ${s.desc}`).join('\n') + '\n'; }
	if (args[0] === 'show') { return shows.map(o => Object.entries(o).map(([k, v]) => `${k}=${v}`).join('\n')).join('\n\n') + '\n'; }
	return '';
};

test('parseStat handles odd command names; meminfo and scope list parse', () => {
	assert.deepStrictEqual(radar.parseStat(statLine(5, 'a) (b', 2, { utime: 7, stime: 3, start: 42, rssPages: 9 })), { comm: 'a) (b', ppid: 2, utime: 7, stime: 3, startTicks: 42, rssPages: 9 });
	assert.strictEqual(radar.parseStat('garbage'), null);
	assert.strictEqual(radar.parseMeminfo('MemTotal: 10 kB\n').MemTotal, 10240);
	assert.deepStrictEqual(radar.parseScopeList('vsc-a.scope loaded active running [systemd-run] node x\napp-x.scope loaded active abandoned y\n● run-1.scope loaded failed failed z\n'), [{ name: 'vsc-a.scope', description: '[systemd-run] node x' }]);
	assert.strictEqual(radar.encodeProjectDir('/home/u/Projects/demo_ai.x'), '-home-u-Projects-demo-ai-x');
});

test('which scopes are watched', () => {
	assert.ok(radar.isWatchedScope('vs-claude-dev.scope', ''));
	assert.ok(radar.isWatchedScope('vsc-test.scope', ''));
	assert.ok(radar.isWatchedScope('away-j1.scope', ''));
	assert.ok(radar.isWatchedScope('run-p1-i2.scope', '[systemd-run] /usr/bin/node build.js'));
	assert.ok(radar.isWatchedScope('run-p1-i2.scope', '[systemd-run] timeout 900 pnpm run x'));
	assert.ok(!radar.isWatchedScope('run-p1-i2.scope', '[systemd-run] /usr/bin/ls'));
	assert.ok(!radar.isWatchedScope('app-gnome-x.scope', ''));
});

test('only the claude binary itself is an agent, not its ugrep helpers that share the name', () => {
	assert.ok(radar.isClaudeProcess('claude', ['/x/native-binary/claude', '--verbose']));
	assert.ok(!radar.isClaudeProcess('claude', ['ugrep', '-G']));
	assert.ok(radar.isClaudeProcess('node', ['node', '/usr/lib/node_modules/@anthropic-ai/claude-code/cli.js']));
	assert.ok(!radar.isClaudeProcess('node', ['node', 'server.js']));
	assert.ok(!radar.isClaudeProcess('vs-claude', ['/x/vs-claude']));
});

test('tail read never reads more than 64 KB of a big transcript and still finds the last tool', () => {
	const m = makeMachine();
	const f = path.join(m.root, 'big.jsonl');
	const junk = JSON.stringify({ type: 'user', message: { role: 'user', content: 'x'.repeat(900) } }) + '\n';
	const tool = JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }, { type: 'tool_use', id: 't', name: 'Edit', input: { file_path: '/home/u/a.js' } }] } }) + '\n';
	fs.writeFileSync(f, junk.repeat(4000) + tool + JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result' }] } }) + '\n');
	assert.ok(fs.statSync(f).size > 3 * 1024 * 1024);
	const orig = fs.readSync; let max = 0, total = 0;
	fs.readSync = function (fd, buf, off, len, pos) { max = Math.max(max, len); total += len; return orig.apply(this, arguments); };
	let got;
	try { got = radar.lastToolFromFile(f); } finally { fs.readSync = orig; }
	assert.deepStrictEqual(got, { name: 'Edit', file: '/home/u/a.js' });
	assert.ok(max <= 64 * 1024 && total <= 64 * 1024, `read ${total} bytes`);
});

function agentMachine() {
	const m = makeMachine();
	const projDir = path.join(m.home, '.claude', 'projects', radar.encodeProjectDir(path.join(m.home, 'proj')));
	fs.mkdirSync(path.join(m.home, 'proj'), { recursive: true });
	const sid = 'sess-1';
	const ev = (name, input) => JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'a', name, input }] } }) + '\n';
	write(path.join(projDir, sid + '.jsonl'), JSON.stringify({ type: 'ai-title', aiTitle: 'Fix the footer' }) + '\n' + ev('Edit', { file_path: path.join(m.home, 'proj', 'a.js') }));
	fs.utimesSync(path.join(projDir, sid + '.jsonl'), new Date(NOW - 3000), new Date(NOW - 3000));
	// subagents: one fresh, one old, one finished
	const sub = path.join(projDir, sid, 'subagents');
	write(path.join(sub, 'agent-new.jsonl'), ev('Bash', { command: 'node --test' }));
	write(path.join(sub, 'agent-new.meta.json'), JSON.stringify({ description: 'Write the tests', agentType: 'builder', finished: false }));
	write(path.join(sub, 'agent-old.jsonl'), ev('Read', { file_path: '/x' }));
	fs.utimesSync(path.join(sub, 'agent-old.jsonl'), new Date(NOW - 10 * 60000), new Date(NOW - 10 * 60000));
	write(path.join(sub, 'agent-done.jsonl'), ev('Read', { file_path: '/x' }));
	write(path.join(sub, 'agent-done.meta.json'), JSON.stringify({ description: 'Finished one', finished: true }));
	for (const n of ['agent-new', 'agent-done']) { fs.utimesSync(path.join(sub, n + '.jsonl'), new Date(NOW - 5000), new Date(NOW - 5000)); }
	m.addProc(100, 'claude', 1, ['/opt/claude', '--verbose'], path.join(m.home, 'proj'), { start: 2000, rssPages: 1000 });
	m.addProc(101, 'node', 100, ['node', 'mcp.js'], null, { rssPages: 500 });
	m.addProc(102, 'claude', 100, ['ugrep', '-r', 'x'], null, { rssPages: 10 });
	m.addProc(200, 'vs-claude', 1, ['/x/vs-claude'], null, { rssPages: 5000 });
	m.addProc(201, 'gnome-shell', 1, ['/usr/bin/gnome-shell'], null);
	return { m, sid, projDir };
}
const mkEnv = (m, extra) => Object.assign({ home: m.home, now: () => NOW, procRoot: m.proc, cgroupRoot: m.cg, selfPid: 9999, systemctl: sysctlFake([], []), sleep: async () => { /* no wait */ } }, extra);

test('model: one card per claude agent with title, memory of the whole tree, last tool and live subagents only', async () => {
	const { m } = agentMachine();
	const h = createHandler(mkEnv(m));
	const model = await h.model();
	assert.strictEqual(model.cards.length, 1);
	const c = model.cards[0];
	assert.strictEqual(c.id, 'p100');
	assert.strictEqual(c.title, 'Fix the footer');
	assert.strictEqual(c.rss, (1000 + 500 + 10) * 4096, 'tree sum: node child and the ugrep helper count towards the agent');
	assert.strictEqual(c.state, 'working');
	assert.deepStrictEqual(c.tool.name, 'Edit');
	assert.strictEqual(c.subagents.length, 1);
	assert.strictEqual(c.subagents[0].desc, 'Write the tests');
	assert.strictEqual(c.canStop, true);
	assert.strictEqual(model.host.level, 'ok');
	assert.strictEqual(model.host.avail, 9000000 * 1024);
	assert.strictEqual(c.project, '~/proj');
	assert.strictEqual(c.tool.file, '~/proj/a.js');
});

test('the page model never contains absolute file paths or private fields', async () => {
	const { m } = agentMachine();
	const model = await createHandler(mkEnv(m)).model();
	const json = JSON.stringify(model);
	assert.ok(!json.includes(path.join(m.home, 'proj', 'a.js')), 'full path must not be sent');
	assert.ok(!json.includes('_toolPath'));
});

test('memory levels: amber under 4 GB, red under 2 GB', async () => {
	for (const [kb, level] of [[3900000, 'warn'], [1900000, 'crit'], [8000000, 'ok']]) {
		const m = makeMachine();
		write(path.join(m.proc, 'meminfo'), `MemTotal: 16000000 kB\nMemAvailable: ${kb} kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n`);
		assert.strictEqual((await createHandler(mkEnv(m)).model()).host.level, level);
	}
});

test('Stop only acts on ids from the last model', async () => {
	const { m } = agentMachine();
	const kills = [];
	const h = createHandler(mkEnv(m, { kill: (p, s) => kills.push([p, s]) }));
	let r = await h.message({ type: 'stop', id: 'p100' });
	assert.strictEqual(r.reply.ok, false, 'before any model: refused');
	await h.model();
	for (const bad of ['p101', 'p9999', 'p200', '100', '', undefined, null, { a: 1 }, 'svsc-x.scope']) {
		r = await h.message({ type: 'stop', id: bad });
		assert.strictEqual(r.reply.ok, false, `refused ${JSON.stringify(bad)}`);
	}
	assert.deepStrictEqual(kills, []);
	r = await h.message({ type: 'stop', id: 'p100' });
	assert.strictEqual(r.reply.ok, true);
	assert.deepStrictEqual(kills, [[100, 'SIGTERM']]);
});

test('Stop: SIGKILL only after the grace time and only if the same process is still alive', async () => {
	const { m } = agentMachine();
	const kills = [];
	const h = createHandler(mkEnv(m, { kill: (p, s) => kills.push([p, s]), killGraceMs: 30 }));
	await h.model();
	await h.message({ type: 'stop', id: 'p100' });
	await new Promise(r => setTimeout(r, 80));
	assert.deepStrictEqual(kills, [[100, 'SIGTERM'], [100, 'SIGKILL']]);
	// process gone after SIGTERM: no SIGKILL
	const k2 = [];
	const h2 = createHandler(mkEnv(m, { kill: (p, s) => { k2.push([p, s]); fs.rmSync(path.join(m.proc, '100'), { recursive: true }); }, killGraceMs: 30 }));
	await h2.model();
	await h2.message({ type: 'stop', id: 'p100' });
	await new Promise(r => setTimeout(r, 80));
	assert.deepStrictEqual(k2, [[100, 'SIGTERM']]);
});

test('Stop refuses when the pid was reused by another process since the last model', async () => {
	const { m } = agentMachine();
	const kills = [];
	const h = createHandler(mkEnv(m, { kill: (p, s) => kills.push([p, s]) }));
	await h.model();
	write(path.join(m.proc, '100', 'stat'), statLine(100, 'claude', 1, { start: 99999 }));
	const r = await h.message({ type: 'stop', id: 'p100' });
	assert.deepStrictEqual(kills, []);
	assert.ok(/already finished/.test(r.reply.message));
});

test('the app itself, gnome-shell and the process running this code never get a Stop', async () => {
	const m = makeMachine();
	m.addProc(300, 'claude', 1, ['/x/claude'], m.home, {});         // this is "us": selfPid is its child
	m.addProc(301, 'node', 300, ['node', 'ext-host'], null, {});
	const kills = [];
	const h = createHandler(mkEnv(m, { selfPid: 301, kill: (p, s) => kills.push([p, s]) }));
	const model = await h.model();
	assert.strictEqual(model.cards[0].canStop, false);
	const r = await h.message({ type: 'stop', id: 'p300' });
	assert.strictEqual(r.reply.ok, false);
	assert.deepStrictEqual(kills, []);
	// the list of never-stop names covers the app and the desktop
	for (const n of ['vs-claude', 'gnome-shell', 'systemd', 'mutter']) { assert.ok(radar.NEVER_STOP_COMM.test(n), n); }
	// ... and neither is ever on the radar as an agent
	const { m: m2 } = agentMachine();
	const ids = (await createHandler(mkEnv(m2)).model()).cards.map(c => c.id);
	assert.ok(!ids.includes('p200') && !ids.includes('p201'));
});

function scopeMachine() {
	const m = makeMachine();
	m.addProc(400, 'node', 1, ['node', 'build.js'], null, {});
	m.addProc(401, 'vs-claude', 1, ['/x/vs-claude'], null, {});
	write(path.join(m.cg, 'g', 'vsc-build.scope', 'cgroup.procs'), '400\n');
	write(path.join(m.cg, 'g', 'vs-claude-app.scope', 'cgroup.procs'), '401\n');
	write(path.join(m.cg, 'g', 'vsc-blind.scope', 'x'), '');            // no cgroup.procs: cannot verify
	const scopes = [
		{ name: 'vsc-build.scope', desc: '[systemd-run] node build.js' },
		{ name: 'vs-claude-app.scope', desc: '[systemd-run] /x/vs-claude' },
		{ name: 'vsc-blind.scope', desc: '[systemd-run] node y' },
		{ name: 'app-gnome-thing.scope', desc: 'Application' },
		{ name: 'run-p1-i1.scope', desc: '[systemd-run] /usr/bin/ls' },
	];
	const shows = scopes.slice(0, 3).map(s => ({ Id: s.name, Description: s.desc, MemoryCurrent: '1073741824', MemoryMax: '3221225472', CPUUsageNSec: '5000000000', ControlGroup: '/g/' + s.name, ActiveEnterTimestampMonotonic: '4000000000' }));
	return { m, scopes, shows };
}

test('scopes: watched ones become cards with memory vs cap; the app scope and unverifiable scopes are protected', async () => {
	const { m, scopes, shows } = scopeMachine();
	const calls = [];
	const sc = sysctlFake(scopes, shows);
	const h = createHandler(mkEnv(m, { systemctl: async a => { calls.push(a); return sc(a); } }));
	const model = await h.model();
	const by = Object.fromEntries(model.cards.map(c => [c.id, c]));
	assert.deepStrictEqual(Object.keys(by).sort(), ['svs-claude-app.scope', 'svsc-blind.scope', 'svsc-build.scope']);
	assert.strictEqual(by['svsc-build.scope'].rss, 1073741824);
	assert.strictEqual(by['svsc-build.scope'].memMax, 3221225472);
	assert.strictEqual(by['svsc-build.scope'].ageSec, 1000);
	assert.strictEqual(by['svsc-build.scope'].canStop, true);
	assert.strictEqual(by['svs-claude-app.scope'].canStop, false, 'the VS claude app itself');
	assert.strictEqual(by['svsc-blind.scope'].canStop, false, 'cannot verify = no Stop');
	assert.ok(by['svs-claude-app.scope'].protectedReason);
});

test('scope Stop runs exactly systemctl --user stop <name from the model>, never anything pattern based', async () => {
	const { m, scopes, shows } = scopeMachine();
	const calls = [];
	const sc = sysctlFake(scopes, shows);
	const h = createHandler(mkEnv(m, { systemctl: async a => { calls.push(a); return sc(a); } }));
	await h.model();
	calls.length = 0;
	let r = await h.message({ type: 'stop', id: 'svs-claude-app.scope' });
	assert.strictEqual(r.reply.ok, false);
	r = await h.message({ type: 'stop', id: 'svsc-other.scope' });
	assert.strictEqual(r.reply.ok, false);
	assert.deepStrictEqual(calls, []);
	r = await h.message({ type: 'stop', id: 'svsc-build.scope' });
	assert.strictEqual(r.reply.ok, true);
	assert.deepStrictEqual(calls, [['stop', 'vsc-build.scope']]);
});

test('away jobs become cards and absorb their own scope; finished jobs do not appear', async () => {
	const { m, scopes } = scopeMachine();
	write(path.join(m.home, '.claude/away/jobs/j1.json'), JSON.stringify({ id: 'j1', title: 'Tidy leads', project: path.join(m.home, 'x'), status: 'running', branch: 'away/j1', startedAt: new Date(NOW - 60000).toISOString() }));
	write(path.join(m.home, '.claude/away/jobs/j2.json'), JSON.stringify({ id: 'j2', title: 'Report', project: null, status: 'waiting-memory' }));
	write(path.join(m.home, '.claude/away/jobs/j3.json'), JSON.stringify({ id: 'j3', title: 'Old', status: 'done' }));
	write(path.join(m.home, '.claude/away/jobs/bad.json'), '{nope');
	write(path.join(m.cg, 'g', 'away-j1.scope', 'cgroup.procs'), '400\n');
	const all = scopes.concat([{ name: 'away-j1.scope', desc: '[systemd-run] claude -p' }]);
	const shows = all.slice(0, 3).concat([all[5]]).map(s => ({ Id: s.name, MemoryCurrent: '2147483648', MemoryMax: '3221225472', CPUUsageNSec: '1', ControlGroup: '/g/' + s.name, ActiveEnterTimestampMonotonic: '1000000' }));
	const model = await createHandler(mkEnv(m, { systemctl: sysctlFake(all, shows) })).model();
	const ids = model.cards.map(c => c.id);
	assert.ok(ids.includes('aj1') && ids.includes('aj2'));
	assert.ok(!ids.includes('aj3'));
	assert.ok(!ids.includes('say-j1.scope'), 'its scope is folded into the job card');
	const j1 = model.cards.find(c => c.id === 'aj1');
	assert.strictEqual(j1.rss, 2147483648);
	assert.strictEqual(j1.canStop, true);
	assert.strictEqual(model.cards.find(c => c.id === 'aj2').canStop, false);
});

test('missing folders and no systemctl do not crash', async () => {
	const m = makeMachine();
	const h = createHandler(mkEnv(m, { systemctl: async () => { throw new Error('no bus'); } }));
	const model = await h.model();
	assert.deepStrictEqual(model.cards, []);
	assert.deepStrictEqual((await h.message({ type: 'nope' })), {});
	assert.deepStrictEqual((await h.message(null)), {});
});

test('openFile and openSession only work for ids in the last model; secret-named files are never offered', async () => {
	const { m, sid, projDir } = agentMachine();
	const h = createHandler(mkEnv(m));
	assert.deepStrictEqual(await h.message({ type: 'openFile', id: 'p100' }), {});
	await h.model();
	const r = await h.message({ type: 'openFile', id: 'p100' });
	assert.deepStrictEqual(r.actions, [{ type: 'open', path: path.join(m.home, 'proj', 'a.js') }]);
	assert.deepStrictEqual((await h.message({ type: 'openFile', id: 'p5' })), {});
	const s = await h.message({ type: 'openSession', id: 'p100' });
	assert.deepStrictEqual(s.actions, [{ type: 'session', projectDir: path.basename(projDir), sessionId: sid }]);
	// a transcript whose last tool touches a secret file
	write(path.join(projDir, sid + '.jsonl'), JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/home/u/.claude/.credentials.json' } }] } }) + '\n');
	const h2 = createHandler(mkEnv(m));
	const model = await h2.model();
	assert.strictEqual(model.cards[0].tool.file, '');
	assert.strictEqual(model.cards[0].tool.hidden, true);
	assert.deepStrictEqual(await h2.message({ type: 'openFile', id: 'p100' }), {});
	assert.ok(!JSON.stringify(model).includes('credentials'));
});

test('nothing runs on its own: the handler schedules no timers and two quick polls share one answer', async () => {
	const { m } = agentMachine();
	const origI = global.setInterval; let intervals = 0;
	global.setInterval = function () { intervals++; return origI.apply(this, arguments); };
	let t = NOW, n = 0;
	try {
		const h = createHandler(mkEnv(m, { now: () => t, systemctl: async () => { n++; return ''; } }));
		await h.model(); const first = n; t += 100;
		await h.model();
		assert.strictEqual(n, first, 'second poll within 400 ms reuses the model');
		h.dispose();
	} finally { global.setInterval = origI; }
	assert.strictEqual(intervals, 0);
	const src = fs.readFileSync(path.join(__dirname, '../src/radar/handler.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '../src/data/radar.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '../src/radar/register.js'), 'utf8');
	assert.ok(!/setInterval/.test(src), 'host side has no interval at all');
	assert.ok(!/pkill|killall|pgrep|kill -|execSync|shell:\s*true/.test(src), 'no pattern kills, no shell');
});

test('page: polls only while visible (the gate) and the script is valid', () => {
	const ctx = {}; vm.runInNewContext(POLL_JS, ctx);
	assert.strictEqual(ctx.pollAllowed(true, 'visible'), true);
	assert.strictEqual(ctx.pollAllowed(false, 'visible'), false, 'host says hidden');
	assert.strictEqual(ctx.pollAllowed(true, 'hidden'), false, 'document hidden');
	assert.strictEqual(ctx.pollAllowed(undefined, 'visible'), true);
	new vm.Script(JS);
	// the only periodic call is behind the gate
	assert.ok(/function tick\(\) \{ if \(pollAllowed\(/.test(JS));
	assert.strictEqual((JS.match(/setInterval/g) || []).length, 1);
});

test('page html: strict CSP with nonce, no innerHTML, no eval, no network', () => {
	const html = renderRadarHtml({ nonce: 'abc123', cspSource: 'vscode-webview://x' });
	assert.ok(html.includes("script-src 'nonce-abc123'") && html.includes("default-src 'none'"));
	assert.ok(html.includes('<script nonce="abc123">'));
	assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|eval\(|new Function|fetch\(|XMLHttpRequest|WebSocket/.test(JS));
	// the page sends ids only
	const sends = JS.match(/post\(\{[^}]*\}\)/g) || [];
	for (const s of sends) { assert.ok(!/path|command|pid|signal|kill/i.test(s), s); }
});

test('page: Stop asks once inline before it sends (the stop message sits behind the Yes button)', () => {
	const i = JS.indexOf("post({ type: 'stop'");
	assert.ok(i > 0);
	assert.strictEqual(JS.split("type: 'stop'").length - 1, 1, 'one send site');
	const before = JS.slice(Math.max(0, i - 220), i);
	assert.ok(/Yes, stop/.test(before));
});
