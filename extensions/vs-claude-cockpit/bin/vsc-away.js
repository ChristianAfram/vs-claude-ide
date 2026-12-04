#!/usr/bin/env node
'use strict';
// vsc-away: the Away inbox runner. Run by a user systemd timer every 5 minutes (systemd/vsc-away.timer).
//   vsc-away tick [--dry-run]   one pass: reap dead jobs, check the gates, start at most one queued job. Never waits for a job.
//   vsc-away status             gates and jobs, as text
//   vsc-away watch-lock         long-running (systemd/vsc-away-lock.service): when the GNOME screen locks (start jobs) or unlocks (one notice), runs a tick at once
//   vsc-away run-job <id>       internal: the wrapper that systemd-run starts inside the job's scope
// Plain Node, no dependencies. Home: $VSC_AWAY_HOME or the real home (tests only).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, spawn } = require('child_process');
const A = require('../src/data/away');
const R = require('../src/data/awayRun');
const { isEnabled } = require('../src/data/awayEnable');

const home = () => process.env.VSC_AWAY_HOME || os.homedir();

function status(h) {
	const t = Date.now();
	const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return undefined; } };
	const g = { budget: A.budgetGate(read(path.join(h, '.claude', 'usage', 'latest.json')), t), memory: A.memoryGate(read('/proc/meminfo')), creds: A.credsGate(read(path.join(h, '.claude', '.credentials.json')), t) };
	const lines = [`away: ${isEnabled(h) ? 'ON (the editor setting vsClaude.away.enabled is true)' : 'OFF: nothing will start. It turns on with the editor setting vsClaude.away.enabled'}`, `budget: ${g.budget.ok ? 'ok' : 'CLOSED'} (${g.budget.reason})`, `memory: ${g.memory.ok ? 'ok' : 'CLOSED'} (${g.memory.reason})`, `sign-in: ${g.creds.ok ? 'ok' : 'CLOSED'} (${g.creds.reason})`];
	for (const j of A.readJobs(h)) { lines.push(`${j.id}  ${j.status.padEnd(14)} ${j.title}${j.error ? `  [${j.error}]` : ''}`); }
	if (A.readJobs(h).length === 0) { lines.push('no jobs'); }
	return lines.join('\n');
}

/** Signal-driven: gdbus monitor prints ActiveChanged (true,) when the screen locks. The 5-minute timer still catches a missed signal (it polls the lock state itself). */
function watchLock(h) {
	return new Promise(resolve => {
		let last = 0;
		const tickNow = () => {
			if (Date.now() - last < 5000) { return; }
			last = Date.now();
			const c = spawn(R.nodeBin(), [__filename, 'tick'], { detached: true, stdio: 'ignore', env: Object.assign({}, process.env, { VSC_AWAY_HOME: h }) });
			c.on('error', () => { }); c.unref();
		};
		const m = spawn('gdbus', ['monitor', '--session', '--dest', 'org.gnome.ScreenSaver', '--object-path', '/org/gnome/ScreenSaver'], { stdio: ['ignore', 'pipe', 'inherit'] });
		let buf = '';
		m.stdout.on('data', d => {
			buf += d; const lines = buf.split('\n'); buf = lines.pop();
			for (const l of lines) { if (/ActiveChanged \((true|false),?\)/.test(l)) { tickNow(); } }
		});
		m.on('error', e => { console.error(e.message); resolve(1); });
		m.on('close', code => resolve(code || 1));      // systemd restarts the service
		if (R.detectLocked() === true) { tickNow(); }
	});
}

async function main(argv) {
	const [cmd, ...rest] = argv;
	const h = home();
	if (cmd === 'status') { console.log(status(h)); return 0; }
	if (cmd === 'tick') {
		const lock = path.join(h, '.claude', 'away', 'tick.lock');
		A.ensureDirs(h);
		if (!rest.includes('--locked') && !rest.includes('--dry-run')) {
			// One tick at a time: the kernel drops the flock when the process dies, so there is no stale lock to clean.
			const r = spawnSync('flock', ['-n', '-E', '75', lock, R.nodeBin(), __filename, 'tick', '--locked'], { stdio: 'inherit' });
			if (r.status === 75) { console.log('another tick is running, skipping'); return 0; }
			return r.status === null ? 1 : r.status;
		}
		const r = R.tick(h, { dryRun: rest.includes('--dry-run') });
		console.log(JSON.stringify({ started: r.started, reaped: r.reaped, waiting: r.waiting, note: r.note, gates: { budget: r.gates.budget && r.gates.budget.reason, memory: r.gates.memory && r.gates.memory.reason, creds: r.gates.creds && r.gates.creds.reason } }));
		return 0;
	}
	if (cmd === 'run-job') {
		const res = await R.runJob(h, rest[0] || '', {});
		return res.ok ? 0 : 1;
	}
	if (cmd === 'rpc') {
		// one JSON request on stdin, one JSON answer on stdout (the page's heavy git work, run in a memory-capped child)
		let raw = ''; for await (const c of process.stdin) { raw += c; if (raw.length > 1e6) { break; } }
		let req = {}; try { req = JSON.parse(raw); } catch { /* empty */ }
		let out; try { out = R.rpcOp(h, String(req.op || ''), req.args || {}); } catch (e) { out = { ok: false, text: String(e.message).slice(0, 160) }; }
		process.stdout.write(JSON.stringify(out)); return 0;
	}
	if (cmd === 'watch-lock') { return watchLock(h); }
	console.log('usage: vsc-away tick [--dry-run] | status');
	return cmd ? 2 : 0;
}

if (require.main === module) { main(process.argv.slice(2)).then(c => process.exit(c), e => { console.error(e.message); process.exit(1); }); }
module.exports = { main, status };
