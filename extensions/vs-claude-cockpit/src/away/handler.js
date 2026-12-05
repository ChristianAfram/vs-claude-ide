'use strict';
// Away inbox handler: pure message handler (no vscode import), used by the extension and by the core shared process.
//   createHandler(env) -> { model(), message(msg), dispose() }   env = { home, vaultPath, now(), log(msg) } plus optional test hooks:
//   { isAlive, timerActive(), stopScope(name), meminfoText(), usageText(), credsText() }
// The page sends ids only. A job id, a project id or a file number is accepted only when it was in the last model sent.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, spawn } = require('child_process');
const A = require('../data/away');
const R = require('../data/awayRun');
const { awaySupport } = require('../data/awaySupport');
const { safeRead, truncate } = require('../data/util');

const pad = n => String(n).padStart(2, '0');
function whenText(ms, now) {
	if (!ms) { return ''; }
	const d = new Date(ms), n = new Date(now);
	const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
	if (d.toDateString() === n.toDateString()) { return `today ${hm}`; }
	const y = new Date(n); y.setDate(n.getDate() - 1);
	if (d.toDateString() === y.toDateString()) { return `yesterday ${hm}`; }
	return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]} ${d.getDate()}`;
}
function tookText(a, b) {
	if (!a || !b || b < a) { return ''; }
	const m = Math.round((b - a) / 60000);
	return m < 1 ? 'under a minute' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** How long the memory-capped helper may run per operation: Keep gets much more than the merge's own limit (awayRun.MERGE_TIMEOUT_MS) so a slow merge is never cut off by the helper. */
const HELPER_MS = { keep: 300000, default: 120000 };

function createHandler(env) {
	const home = env.home || os.homedir();
	const now = env.now || Date.now;
	const log = env.log || (() => { });
	let lastIds = new Set(), projectMap = new Map(), fileCache = new Map(), statusSeen = new Map();
	// the cached list of a job counts only while the job is in the status it had when the list was made (any change of status drops it)
	const cacheEntry = j => { const e = fileCache.get(j.id); if (e && e.status === j.status && e.tip) { return e; } if (e) { fileCache.delete(j.id); } return undefined; };
	const cachedFiles = j => { const e = cacheEntry(j); return e ? e.files : undefined; };
	let summary, timerAt = 0, timerOk = false, lockAt = 0, lockVal;
	const isLocked = () => { if (env.locked) { return env.locked(); } if (now() - lockAt > 10000) { lockAt = now(); lockVal = R.detectLocked(); } return lockVal; };
	const kick = () => { if (env.kick) { return env.kick(); } try { const c = spawn(R.nodeBin(), [path.join(__dirname, '..', '..', 'bin', 'vsc-away.js'), 'tick'], { detached: true, stdio: 'ignore', env: Object.assign({}, process.env, { VSC_AWAY_HOME: home }) }); c.on('error', () => { }); c.unref(); } catch { /* the timer will do it */ } };

	// heavy git work runs in a child (memory-capped by a systemd scope) so the editor host never carries a big diff or a merge. env.inProcess: tests.
	const heavy = (op, args, limitMs = HELPER_MS.default) => {
		if (env.inProcess) { return Promise.resolve(R.rpcOp(home, op, args)); }
		return new Promise(resolve => {
			const bin = path.join(__dirname, '..', '..', 'bin', 'vsc-away.js');
			const cmd = env.noScope || !require('../data/hostCaps').hasSystemdRun() ? [R.nodeBin(), bin, 'rpc'] : ['systemd-run', '--user', '--scope', '-q', '-p', 'MemoryMax=1G', '-p', 'MemorySwapMax=0', '--', R.nodeBin(), bin, 'rpc'];
			let out = '', done = false;
			const fin = v => { if (!done) { done = true; clearTimeout(t); resolve(v); } };
			const c = spawn(cmd[0], cmd.slice(1), { stdio: ['pipe', 'pipe', 'ignore'], env: Object.assign({}, process.env, { VSC_AWAY_HOME: home }) });
			const t = setTimeout(() => { try { c.kill('SIGKILL'); } catch { /* gone */ } fin({ ok: false, text: 'That took too long and was cancelled' }); }, limitMs);
			c.stdout.on('data', d => { out += d; if (out.length > 4e6) { try { c.kill('SIGKILL'); } catch { /* gone */ } } });
			c.on('error', e => fin({ ok: false, text: e.message }));
			c.on('close', () => { try { fin(JSON.parse(out)); } catch { fin({ ok: false, text: 'The helper gave no answer' }); } });
			c.stdin.on('error', () => { }); c.stdin.end(JSON.stringify({ op, args }));
		});
	};

	const runnerActive = () => {
		if (env.timerActive) { return !!env.timerActive(); }
		if (now() - timerAt < 30000) { return timerOk; }
		timerAt = now();
		const r = spawnSync('systemctl', ['--user', 'is-active', 'vsc-away.timer'], { encoding: 'utf8', timeout: 2000 });
		timerOk = r.status === 0 && r.stdout.trim() === 'active';
		return timerOk;
	};

	function newSummary() {
		const st = A.readState(home);
		const s = A.summarySince(home, st.lastOpenedAt);
		s.show = st.lastOpenedAt > 0 && (s.done > 0 || s.needYou > 0);
		A.writeState(home, { lastOpenedAt: now() });
		return s;
	}

	const support = () => (env.support ? env.support() : awaySupport());

	async function model() {
		A.reapJobs(home, { isAlive: env.isAlive, now });
		if (!summary) { summary = newSummary(); }
		const t = now();
		const jobs = A.readJobs(home).map(j => ({
			id: j.id, title: j.title, template: j.template, project: j.project ? require('../data/util').tildify(j.project) : '', status: j.status, statusLabel: A.STATUS_LABEL[j.status] || j.status,
			created: whenText(j.createdAt, t), started: whenText(j.startedAt, t), ended: whenText(j.endedAt, t), took: j.status === 'running' ? tookText(j.startedAt, t) : tookText(j.startedAt, j.endedAt),
			error: j.error || '', reason: j.reason || '', unseen: (j.status === 'done' || j.status === 'failed') && !j.seen, web: !!j.web, staged: A.isStaged(j), startBranch: j.startBranch || '',
			halfMerge: j.merging ? ((R.mergeState(home, j) || {}).text || '') : '', branch: j.branch || '', prompt: truncate(j.prompt, 1500), endedAt: j.endedAt || 0, createdAt: j.createdAt || 0,
		}));
		const key = x => (x.status === 'running' ? 0 : x.unseen ? 1 : 2);
		jobs.sort((a, b) => key(a) - key(b) || (b.endedAt || b.createdAt) - (a.endedAt || a.createdAt));
		lastIds = new Set(jobs.map(j => j.id));
		for (const j of jobs) { if (statusSeen.has(j.id) && statusSeen.get(j.id) !== j.status) { fileCache.delete(j.id); } statusSeen.set(j.id, j.status); }
		const projs = A.knownProjects(home);
		projectMap = new Map(projs.map((p, i) => [`p${i}`, p.path]));
		const usage = env.usageText ? env.usageText() : safeRead(path.join(home, '.claude', 'usage', 'latest.json'));
		const b = A.budgetGate(usage, t);
		const m = A.memoryGate(env.meminfoText ? env.meminfoText() : safeRead('/proc/meminfo'));
		const runner = runnerActive();
		return {
			unsupported: support().supported ? '' : support().reason,
			at: t, summary, templates: A.templateList(), projects: projs.map((p, i) => ({ id: `p${i}`, label: p.label })),
			gates: { budget: { ok: b.ok, text: b.reason, pct: b.pct === undefined ? null : b.pct }, memory: { ok: m.ok, text: m.reason }, runner: { ok: runner, text: runner ? 'Runner checks every 5 min' : 'Runner is not installed: queued jobs will not start' } },
			counts: { running: jobs.filter(j => j.status === 'running').length, review: jobs.filter(j => j.status === 'done' || j.status === 'failed').length, waiting: jobs.filter(j => A.WAITING.includes(j.status)).length },
			badge: A.badgeCount(home), settings: { startOnLock: A.readState(home).startOnLock, locked: isLocked() === true, lockKnown: isLocked() !== undefined }, jobs,
		};
	}

	const bad = text => ({ reply: { type: 'result', ok: false, text } });
	const known = id => (typeof id === 'string' && A.validId(id) && lastIds.has(id) ? A.readJob(home, id) : undefined);
	const jdir = id => A.jobDir(home, id);

	async function message(msg) {
		if (!msg || typeof msg !== 'object') { return {}; }
		if (!support().supported && msg.type !== 'ready' && msg.type !== 'refresh') { return bad(support().reason); }   // nothing is queued, started, kept or dropped without the sandbox
		try {
			switch (msg.type) {
				case 'ready': summary = newSummary(); return { reply: { type: 'model', model: await model() } };
				case 'refresh': return { reply: { type: 'model', model: await model() } };
				case 'add': {
					let project = null;
					if (msg.project) {
						project = projectMap.get(String(msg.project));
						if (!project) { return bad('Unknown project, refresh and try again'); }
					}
					let job;
					try { job = A.createJob(home, { template: msg.template || undefined, title: String(msg.title || ''), blank: String(msg.blank || ''), prompt: String(msg.prompt || ''), project, vaultPath: env.vaultPath || undefined }, now()); }
					catch (e) { return bad(e.message); }
					log(`away: queued ${job.id}`);
					return { reply: { type: 'result', ok: true, text: 'Queued', added: job.id, model: await model() } };
				}
				case 'setting': {
					if (msg.key !== 'startOnLock' || typeof msg.value !== 'boolean') { return bad('Unknown setting'); }
					A.writeState(home, { startOnLock: msg.value });
					if (!msg.value) { kick(); }
					return { reply: { type: 'result', ok: true, text: msg.value ? 'Jobs will start when you lock the screen' : 'Jobs will start as soon as there is room', model: await model() } };
				}
				case 'runNow': {
					const j = known(msg.id); if (!j) { return bad('Unknown job, refresh and try again'); }
					if (!A.WAITING.includes(j.status)) { return bad('This job is not waiting'); }
					if (!A.updateJobIf(home, j.id, A.WAITING, { runNow: true })) { return bad('This job is not waiting any more, refresh and look again'); }
					kick();
					return { reply: { type: 'result', ok: true, text: 'Starting at the next check if there is room', id: j.id, model: await model() } };
				}
				case 'report': {
					const j = known(msg.id); if (!j) { return bad('Unknown job, refresh and try again'); }
					const text = R.readInside(jdir(j.id), 'report.md') || R.readInside(jdir(j.id), 'report.runner.md');
					if ((j.status === 'done' || j.status === 'failed') && !j.seen) { A.updateJob(home, j.id, { seen: true }); }
					return { reply: { type: 'report', id: j.id, text, badge: A.badgeCount(home) } };
				}
				case 'openReport': {
					const j = known(msg.id); if (!j) { return bad('Unknown job'); }
					// only a finished job's report: while a job runs it can still swap the file for a link. The path is checked link by link and must be a plain file.
					if (!['done', 'failed', 'kept'].includes(j.status)) { return bad('The report opens when the job has finished'); }
					// never the job's own file: a Markdown preview of it could load images from the web. The runner writes a plain-text copy with images and raw HTML neutralised and that is what opens.
					for (const name of ['report.md', 'report.runner.md']) {
						const text = R.readInside(jdir(j.id), name, 1024 * 1024);
						if (!text) { continue; }
						const view = R.writeInside(jdir(j.id), 'report.view.txt', R.safeReport(text));
						const p = view ? R.resolveInside(jdir(j.id), view) : '';
						if (p) { return { actions: [{ type: 'open', path: p }] }; }
					}
					return bad('No report yet');
				}
				case 'files': {
					const j = known(msg.id); if (!j) { return bad('Unknown job'); }
					if (j.project && j.branch && j.status !== 'done' && j.status !== 'dropped' && j.status !== 'queued') { fileCache.delete(j.id); return { reply: { type: 'files', id: j.id, files: [], note: 'The changes can be looked at when the job has finished' } }; }
					if (!j.project || !j.branch || j.status === 'dropped' || j.status === 'queued') { return { reply: { type: 'files', id: j.id, files: [], note: j.project ? 'No branch yet' : 'This job has no project, so no file changes' } }; }
					const fr = await heavy('files', { id: j.id });
					if (!fr.ok) { return bad(fr.text); }
					const files = fr.files;
					// the list is remembered together with the branch tip it was made from and the status it was made in; Keep hands the tip back and the runner refuses when the branch is somewhere else
					fileCache.set(j.id, { files, tip: String(fr.tip || ''), status: j.status });
					return { reply: { type: 'files', id: j.id, count: files.length, files: files.map((f, n) => ({ n, path: f.path, add: f.add, del: f.del, binary: f.binary, status: f.status, hidden: !!f.hidden, becameBinary: !!f.becameBinary, blocksKeep: !!f.blocksKeep, newImage: !!f.newImage, tooLong: !!f.tooLong, linkReason: f.linkReason || '', remoteMedia: !!f.remoteMedia, autoRun: !!f.autoRun })), keepInto: j.startBranch || '' } };
				}
				case 'file': {
					const j = known(msg.id); if (!j) { return bad('Unknown job'); }
					const files = cachedFiles(j) || [];
					const f = Number.isInteger(msg.n) ? files[msg.n] : undefined;
					if (!f) { return bad('Unknown file, reopen the changes'); }
					const dr = await heavy('file', { id: j.id, file: f, tip: (cacheEntry(j) || {}).tip || '' });
					if (!dr.ok) { return bad(dr.text); }
					const d = dr.d;
					return { reply: { type: 'file', id: j.id, n: msg.n, text: d.text, binary: d.binary, blocksKeep: !!d.blocksKeep, newImage: !!d.newImage, truncated: d.truncated, linkReason: d.linkReason || '' } };
				}
				case 'keep': {
					const j = known(msg.id); if (!j) { return bad('Unknown job, refresh and try again'); }
					const seen = j.project ? cacheEntry(j) : undefined;
					if (j.project && !seen) { return bad('Open the changes first, then press Keep'); }
					if (seen && seen.files.some(f => f.remoteMedia) && msg.ackMedia !== true) { return bad('Some files can load web content when opened in a preview. Tick the box to confirm you will read them as plain text, then press Yes.'); }
					if (seen && seen.files.some(f => f.autoRun) && msg.ackAutoRun !== true) { return bad('Some files run by themselves once kept (settings, tasks, hooks, workflows or package scripts). Read them, tick the box, then press Yes.'); }
					const r = await heavy('keep', { id: j.id, tip: seen ? seen.tip : '' }, HELPER_MS.keep);
					fileCache.delete(j.id);
					log(`away: keep ${j.id}: ${r.text}`);
					return { reply: { type: 'result', ok: r.ok, text: r.text, id: j.id, model: await model() }, actions: r.ok ? [{ type: 'notify', text: `Kept: ${j.title}` }] : [] };
				}
				case 'drop': {
					const j = known(msg.id); if (!j) { return bad('Unknown job, refresh and try again'); }
					const r = await heavy('drop', { id: j.id });
					fileCache.delete(j.id);
					log(`away: drop ${j.id}: ${r.text}`);
					return { reply: { type: 'result', ok: r.ok, text: r.text, id: j.id, model: await model() } };
				}
				case 'stop': {
					const j = known(msg.id); if (!j) { return bad('Unknown job'); }
					const r = R.stopJob(home, j.id, { stopScope: env.stopScope });
					return { reply: { type: 'result', ok: r.ok, text: r.text, id: j.id, model: await model() } };
				}
				default: return {};
			}
		} catch (e) {
			log(`away: ${msg.type} failed: ${e.message}`);
			return bad('Something went wrong: ' + String(e.message).slice(0, 160));
		}
	}

	return { model, message, dispose() { lastIds.clear(); projectMap.clear(); fileCache.clear(); } };
}

module.exports = { createHandler, HELPER_MS };
