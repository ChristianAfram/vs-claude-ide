'use strict';
// Agent radar handler: PURE (no vscode import), so the extension and the core shared process use the same code.
// createHandler(env) -> { model(), message(msg), dispose() }. env: { home, vaultPath, now(), log(msg) } plus optional test hooks:
//   env.procRoot, env.cgroupRoot, env.systemctl(args), env.kill(pid, signal), env.sleep(ms), env.selfPid.
// The page sends ids only. The handler remembers the last model it sent and refuses every id that is not in it.
// Stop never searches by name: SIGTERM to one recorded pid (re-checked against its start time), or `systemctl --user stop <exact scope name from the last model>`.
const fs = require('fs');
const { execFile } = require('child_process');
const { createRadar, parseStat, NEVER_STOP_COMM, SCOPE_NAME_OK } = require('../data/radar');

const KILL_GRACE_MS = 5000;
const MIN_GAP_MS = 400;    // two polls closer than this share one answer
const FIRST_SAMPLE_MS = 250;

function defaultSystemctl(args) {
	return new Promise((resolve, reject) => {
		execFile('systemctl', ['--user', ...args], { timeout: 4000, maxBuffer: 1024 * 1024, env: Object.assign({}, process.env, { LC_ALL: 'C' }) }, (err, stdout) => (err && !stdout ? reject(err) : resolve(String(stdout))));
	});
}
const defaultSleep = ms => new Promise(r => setTimeout(r, ms));

function createHandler(env) {
	const radar = createRadar();
	const procRoot = env.procRoot || '/proc';
	const systemctl = env.systemctl || defaultSystemctl;
	const kill = env.kill || ((pid, sig) => process.kill(pid, sig));
	const sleep = env.sleep || defaultSleep;
	const now = env.now || Date.now;
	const log = env.log || (() => { /* silent */ });
	const collectEnv = () => ({ home: env.home, now, procRoot, cgroupRoot: env.cgroupRoot, systemctl, selfPid: env.selfPid || process.pid });

	let last = null;               // { cards: Map id -> card (with private fields) }
	let lastModel = null, lastAt = 0, inflight = null;
	const escalations = new Set(); // pending SIGKILL timers are one-shot and survive dispose on purpose: a half-stopped agent must not linger

	function publish(m) {
		const map = new Map();
		const cards = m.cards.map(c => {
			map.set(c.id, c);
			const pub = {};
			for (const k of Object.keys(c)) { if (!k.startsWith('_')) { pub[k] = c[k]; } }
			return pub;
		});
		last = { cards: map };
		return Object.assign({}, m, { cards });
	}

	async function model() {
		if (inflight) { return inflight; }
		if (lastModel && now() - lastAt < MIN_GAP_MS) { return lastModel; }
		inflight = (async () => {
			try {
				const first = !radar.hasSample();
				let m = await radar.collect(collectEnv());
				if (first) {
					await sleep(FIRST_SAMPLE_MS);          // CPU needs two samples: take the second one right away on the first call only
					m = await radar.collect(collectEnv());
				}
				lastModel = publish(m); lastAt = now();
				return lastModel;
			} finally { inflight = null; }
		})();
		return inflight;
	}

	function alive(pid, startTicks) {
		const st = parseStat(fs.readFileSync(`${procRoot}/${pid}/stat`, 'utf8'));
		return !!st && st.startTicks === startTicks;
	}

	async function stop(id) {
		const card = last && typeof id === 'string' ? last.cards.get(id) : undefined;
		if (!card) { return { reply: { type: 'stopResult', id, ok: false, message: 'That agent is no longer on the radar. Refreshing.' }, actions: [{ type: 'refresh' }] }; }
		if (!card.canStop) { return { reply: { type: 'stopResult', id, ok: false, message: card.protectedReason || 'This one cannot be stopped from here.' } }; }
		try {
			if (card.kind === 'claude') {
				const pid = card.pid;
				// the pid may have been reused since the last model: same start time and same name, or nothing happens
				let st; try { st = parseStat(fs.readFileSync(`${procRoot}/${pid}/stat`, 'utf8')); } catch { st = null; }
				if (!st || st.startTicks !== card.startTicks || st.comm !== card.comm) { return { reply: { type: 'stopResult', id, ok: true, message: 'It had already finished.' }, actions: [{ type: 'refresh' }] }; }
				if (NEVER_STOP_COMM.test(st.comm) || pid === (env.selfPid || process.pid) || pid <= 1) { return { reply: { type: 'stopResult', id, ok: false, message: 'This one cannot be stopped from here.' } }; }
				kill(pid, 'SIGTERM');
				log(`radar: SIGTERM ${pid}`);
				const t = setTimeout(() => {
					escalations.delete(t);
					try { if (alive(pid, card.startTicks)) { kill(pid, 'SIGKILL'); log(`radar: SIGKILL ${pid}`); } } catch { /* gone */ }
				}, env.killGraceMs === undefined ? KILL_GRACE_MS : env.killGraceMs);
				if (t.unref) { t.unref(); }
				escalations.add(t);
			} else {
				const name = card.scope;
				if (!SCOPE_NAME_OK.test(name || '') || card.protectedReason) { return { reply: { type: 'stopResult', id, ok: false, message: 'This one cannot be stopped from here.' } }; }
				await systemctl(['stop', name]);
				log(`radar: systemctl --user stop ${name}`);
			}
			return { reply: { type: 'stopResult', id, ok: true, message: 'Stop sent.' }, actions: [{ type: 'refresh' }] };
		} catch (err) {
			return { reply: { type: 'stopResult', id, ok: false, message: 'Could not stop it: ' + (err && err.message ? err.message : String(err)) } };
		}
	}

	async function message(msg) {
		if (!msg || typeof msg !== 'object') { return {}; }
		switch (msg.type) {
			case 'ready': case 'refresh': return { reply: { type: 'model', model: await model() } };
			case 'stop': return stop(msg.id);
			case 'openFile': {
				const c = last && typeof msg.id === 'string' ? last.cards.get(msg.id) : undefined;
				if (c && c._toolPath && c._toolPath.startsWith('/')) { return { actions: [{ type: 'open', path: c._toolPath }] }; }
				return {};
			}
			case 'openSession': {
				const c = last && typeof msg.id === 'string' ? last.cards.get(msg.id) : undefined;
				if (c && c.session) { return { actions: [{ type: 'session', projectDir: c.session.projectDir, sessionId: c.session.sessionId }] }; }
				return {};
			}
			default: return {};
		}
	}

	return { model, message, dispose() { last = null; lastModel = null; } };
}

module.exports = { createHandler };
