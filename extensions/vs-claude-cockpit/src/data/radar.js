'use strict';
// Agent radar data: what runs on this PC right now (Claude Code processes with their subagents, capped systemd scopes,
// away jobs) and how much memory and CPU each one takes. Pure Node, no vscode import.
// Reads /proc, transcript tails (last 64 KB only), ~/.claude/away/jobs and `systemctl --user` output. Writes nothing.
// Everything outside the home folder is injectable (procRoot, cgroupRoot, systemctl, now) so the tests run on fixtures.
const fs = require('fs');
const path = require('path');
const { safeReaddir, safeRead, truncate, isSecretName } = require('./util');
const { scanSession } = require('./sessions');

const TAIL_BYTES = 64 * 1024;
const SUBAGENT_WINDOW_MS = 2 * 60 * 1000;
const WORKING_MS = 15 * 1000;          // transcript written this recently: the agent is working
const ACTIVE_MS = 2 * 60 * 1000;       // ... or within two minutes: still in the conversation
const TITLE_TTL_MS = 60 * 1000;
const CLK_TCK = 100;
const PAGE = 4096;
const MAX_SUBAGENTS = 8;
const GB = 1024 * 1024 * 1024;
const WARN_AVAIL = 4 * GB;
const CRIT_AVAIL = 2 * GB;

// Names the radar must never offer Stop for, whatever else is true.
const NEVER_STOP_COMM = /^(vs-claude|gnome-shell|gnome-session.*|systemd|Xwayland|mutter|code|code-oss)$/;
const SCOPE_NAME_OK = /^[A-Za-z0-9][A-Za-z0-9:_.\\@-]*\.scope$/;
const WATCHED_SCOPE = /^(vs-claude|vsc-|away-)/;
const WATCHED_RUN_CMD = /(^|[\s/])(node|tsc|mutter|pnpm|npm|gulp|electron)(\s|$)/;

// ---------------------------------------------------------------- parsing helpers

/** /proc/<pid>/stat -> { comm, ppid, utime, stime, startTicks, rssPages } or null. comm may contain spaces and parentheses. */
function parseStat(text) {
	if (!text) { return null; }
	const a = text.indexOf('('), b = text.lastIndexOf(')');
	if (a < 0 || b < a) { return null; }
	const f = text.slice(b + 2).split(' ');
	// f[0] is field 3 (state); field n is f[n - 3]
	const num = n => Number(f[n - 3]);
	const r = { comm: text.slice(a + 1, b), ppid: num(4), utime: num(14), stime: num(15), startTicks: num(22), rssPages: num(24) };
	return [r.ppid, r.utime, r.stime, r.startTicks, r.rssPages].every(Number.isFinite) ? r : null;
}

function parseMeminfo(text) {
	const m = {};
	for (const line of String(text || '').split('\n')) {
		const x = /^(\w+):\s+(\d+)\s*kB/.exec(line);
		if (x) { m[x[1]] = Number(x[2]) * 1024; }
	}
	return m;
}

/** First line of /proc/stat -> { total, idle } jiffies, and btime in seconds. */
function parseProcStat(text) {
	const out = { total: 0, idle: 0, btime: 0 };
	for (const line of String(text || '').split('\n')) {
		if (line.startsWith('cpu ')) {
			const v = line.trim().split(/\s+/).slice(1).map(Number);
			out.total = v.reduce((s, n) => s + (Number.isFinite(n) ? n : 0), 0);
			out.idle = (v[3] || 0) + (v[4] || 0);
		}
		if (line.startsWith('btime ')) { out.btime = Number(line.split(/\s+/)[1]) || 0; }
	}
	return out;
}

/** Claude Code encodes a project folder as its path with every character outside [A-Za-z0-9-] turned into "-". */
function encodeProjectDir(cwd) { return String(cwd || '').replace(/[^A-Za-z0-9-]/g, '-'); }

/** `systemctl --user list-units --type=scope --no-legend --plain` -> [{ name, description }] (running only). */
function parseScopeList(text) {
	const out = [];
	for (const line of String(text || '').split('\n')) {
		const m = /^\s*[●*]?\s*(\S+\.scope)\s+loaded\s+(\S+)\s+(\S+)\s*(.*)$/.exec(line);
		if (m && m[2] === 'active' && m[3] === 'running') { out.push({ name: m[1], description: m[4].trim() }); }
	}
	return out;
}

/** `systemctl --user show ...` with several units: blocks of Key=Value separated by blank lines. */
function parseShow(text) {
	const out = [];
	for (const block of String(text || '').split(/\n\s*\n/)) {
		const o = {};
		for (const line of block.split('\n')) { const i = line.indexOf('='); if (i > 0) { o[line.slice(0, i)] = line.slice(i + 1); } }
		if (o.Id) { out.push(o); }
	}
	return out;
}

const bytesOrNull = v => { const n = Number(v); return v !== undefined && /^\d+$/.test(String(v)) && Number.isFinite(n) && n < 2 ** 62 ? n : null; };

/** Does this scope belong on the radar? Name prefixes vs-claude, vsc-, away-, or a run-*.scope whose command is node/tsc/mutter and friends. */
function isWatchedScope(name, description) {
	if (WATCHED_SCOPE.test(name)) { return true; }
	return /^run-.*\.scope$/.test(name) && WATCHED_RUN_CMD.test(description || '');
}

// ---------------------------------------------------------------- transcript tail

/** Last <= maxBytes of a file as text. Drops the first line when the read starts mid-file. Never reads more than maxBytes. */
function readTail(file, maxBytes = TAIL_BYTES) {
	const fd = fs.openSync(file, 'r');
	try {
		const size = fs.fstatSync(fd).size;
		const start = Math.max(0, size - maxBytes), len = size - start;
		const buf = Buffer.alloc(len);
		const n = fs.readSync(fd, buf, 0, len, start);
		const lines = buf.toString('utf8', 0, n).split('\n');
		if (start > 0) { lines.shift(); }
		return lines;
	} finally { fs.closeSync(fd); }
}

function toolTarget(name, input) {
	input = input || {};
	const file = input.file_path || input.notebook_path || (typeof input.path === 'string' ? input.path : '');
	if (file) { return { file: String(file) }; }
	if (input.command) { return { hint: truncate(String(input.command), 70) }; }
	if (input.pattern) { return { hint: truncate(String(input.pattern), 70) }; }
	if (input.description) { return { hint: truncate(String(input.description), 70) }; }
	if (input.url) { return { hint: truncate(String(input.url), 70) }; }
	if (input.query) { return { hint: truncate(String(input.query), 70) }; }
	return {};
}

/** The newest tool call in the tail of a transcript: { name, file?, hint? } or null. */
function lastToolFromFile(file) {
	let lines;
	try { lines = readTail(file); } catch { return null; }
	for (let i = lines.length - 1; i >= 0; i--) {
		const line = lines[i];
		if (!line || line.indexOf('"tool_use"') < 0) { continue; }
		let r; try { r = JSON.parse(line); } catch { continue; }
		const c = r && r.message && r.message.content;
		if (r.type !== 'assistant' || !Array.isArray(c)) { continue; }
		for (let j = c.length - 1; j >= 0; j--) {
			if (c[j] && c[j].type === 'tool_use' && c[j].name) { return Object.assign({ name: String(c[j].name) }, toolTarget(c[j].name, c[j].input)); }
		}
	}
	return null;
}

// ---------------------------------------------------------------- the collector

function pidDirs(procRoot) {
	return safeReaddir(procRoot).filter(e => /^\d+$/.test(e.name)).map(e => Number(e.name));
}
const readProc = (procRoot, pid, file) => safeRead(path.join(procRoot, String(pid), file));
function cwdOf(procRoot, pid) { try { return fs.readlinkSync(path.join(procRoot, String(pid), 'cwd')); } catch { return ''; } }
function cmdlineOf(procRoot, pid) { return String(readProc(procRoot, pid, 'cmdline') || '').split('\0').filter(Boolean); }

function isClaudeProcess(comm, args) {
	// The native binary re-runs itself as helpers (ugrep, bfs) that keep comm "claude": only argv[0] "claude" is an agent.
	if (comm === 'claude') { return path.basename(args[0] || '') === 'claude'; }
	return comm === 'node' && args.some(a => /@anthropic-ai[/\\]claude-code|claude-code[/\\](cli|bin)/.test(a));
}

/** Pids from selfPid up to the root: never stoppable. */
function ancestry(table, pid) {
	const s = new Set();
	for (let p = pid, n = 0; p > 0 && !s.has(p) && n < 64; n++) { s.add(p); const e = table.get(p); if (!e) { break; } p = e.ppid; }
	return s;
}

function cgroupProcs(cgroupRoot, controlGroup) {
	if (!controlGroup || !controlGroup.startsWith('/') || controlGroup.includes('..')) { return null; }
	const t = safeRead(path.join(cgroupRoot, controlGroup, 'cgroup.procs'));
	return t === undefined ? null : t.split('\n').filter(Boolean).map(Number).filter(Number.isFinite);
}

/**
 * Holds what must survive between two polls (CPU needs two samples) and the transcript title cache.
 * collect(env) -> Promise<Model>. env: { home, now, procRoot, cgroupRoot, systemctl(args)->Promise<string>, selfPid, hz }.
 */
function createRadar() {
	let prev = null;                 // { t, cpu:{total,idle}, ticks: Map pid -> utime+stime }
	const titles = new Map();        // transcript file -> { at, title }
	const tails = new Map();         // transcript file -> { key, tool }
	const cpuHist = [];              // last 60 host CPU samples, for the sparkline

	function titleOf(file, now) {
		const hit = titles.get(file);
		if (hit && now - hit.at < TITLE_TTL_MS) { return hit.title; }
		let title = '';
		try { title = scanSession(file).title; } catch { title = ''; }
		titles.set(file, { at: now, title });
		return title;
	}
	function toolOf(file) {
		let st; try { st = fs.statSync(file); } catch { return null; }
		const key = `${st.mtimeMs}:${st.size}`;
		const hit = tails.get(file);
		if (hit && hit.key === key) { return hit.tool; }
		const tool = lastToolFromFile(file);
		tails.set(file, { key, tool });
		return tool;
	}

	function sessionFor(home, cwd, taken, now) {
		const dir = path.join(home, '.claude', 'projects', encodeProjectDir(cwd));
		const files = [];
		for (const e of safeReaddir(dir)) {
			if (!e.isFile() || !e.name.endsWith('.jsonl')) { continue; }
			try { files.push({ file: path.join(dir, e.name), id: e.name.slice(0, -6), mtime: fs.statSync(path.join(dir, e.name)).mtimeMs }); } catch { /* gone */ }
		}
		files.sort((a, b) => b.mtime - a.mtime);
		const pick = files.find(f => !taken.has(f.file));
		if (!pick) { return null; }
		taken.add(pick.file);
		return { dir, file: pick.file, id: pick.id, mtime: pick.mtime, title: titleOf(pick.file, now), ageMs: Math.max(0, now - pick.mtime) };
	}

	function subagentsOf(sess, now) {
		const dir = path.join(sess.dir, sess.id, 'subagents');
		const out = [];
		for (const e of safeReaddir(dir)) {
			if (!e.isFile() || !/^agent-.+\.jsonl$/.test(e.name)) { continue; }
			const file = path.join(dir, e.name);
			let st; try { st = fs.statSync(file); } catch { continue; }
			const ageMs = Math.max(0, now - st.mtimeMs);
			if (ageMs > SUBAGENT_WINDOW_MS) { continue; }
			let meta = {}; try { meta = JSON.parse(safeRead(file.replace(/\.jsonl$/, '.meta.json')) || '{}'); } catch { /* no meta */ }
			if (meta.finished === true) { continue; }
			out.push({ id: e.name.slice(6, -6), file, desc: truncate(meta.description || meta.agentType || 'Subagent', 60), kind: meta.agentType ? String(meta.agentType) : '', ageMs, tool: toolOf(file) });
		}
		return out.sort((a, b) => a.ageMs - b.ageMs).slice(0, MAX_SUBAGENTS);
	}

	async function collect(env) {
		const home = env.home, now = env.now ? env.now() : Date.now();
		const procRoot = env.procRoot || '/proc', cgroupRoot = env.cgroupRoot || '/sys/fs/cgroup';
		const selfPid = env.selfPid || process.pid, hz = env.hz || CLK_TCK;
		const tildify = p => (p === home ? '~' : p.startsWith(home + '/') ? '~' + p.slice(home.length) : p);
		const sysctl = env.systemctl || (async () => '');
		const uptime = parseFloat(safeRead(path.join(procRoot, 'uptime')) || '0') || 0;

		// 1. one pass over /proc: a table of every process
		const table = new Map();
		for (const pid of pidDirs(procRoot)) {
			const st = parseStat(readProc(procRoot, pid, 'stat'));
			if (st) { table.set(pid, st); }
		}
		const children = new Map();
		for (const [pid, e] of table) { if (!children.has(e.ppid)) { children.set(e.ppid, []); } children.get(e.ppid).push(pid); }
		const treeOf = pid => { const out = []; const q = [pid]; const seen = new Set(); while (q.length) { const p = q.pop(); if (seen.has(p)) { continue; } seen.add(p); out.push(p); for (const c of children.get(p) || []) { q.push(c); } } return out; };
		const self = ancestry(table, selfPid);

		// 2. host numbers
		const mem = parseMeminfo(safeRead(path.join(procRoot, 'meminfo')));
		const ps = parseProcStat(safeRead(path.join(procRoot, 'stat')));
		const loads = String(safeRead(path.join(procRoot, 'loadavg')) || '').split(' ').map(Number);
		const cores = Math.max(1, (safeRead(path.join(procRoot, 'cpuinfo')) || '').split('\n').filter(l => /^processor\s*:/.test(l)).length || (env.cores || 1));
		const ticksNow = new Map();
		for (const [pid, e] of table) { ticksNow.set(pid, e.utime + e.stime); }
		const dt = prev ? (now - prev.t) / 1000 : 0;
		const cpuPct = prev && ps.total > prev.cpu.total ? Math.round(100 * (1 - (ps.idle - prev.cpu.idle) / (ps.total - prev.cpu.total))) : null;
		const pctOf = pids => {
			if (!prev || dt <= 0) { return null; }
			let d = 0;
			for (const p of pids) { if (ticksNow.has(p) && prev.ticks.has(p)) { d += Math.max(0, ticksNow.get(p) - prev.ticks.get(p)); } }
			return Math.round((d / hz / dt) * 100);
		};

		// 3. scopes (capped jobs and builds)
		let scopeInfo = [];
		try {
			const listed = parseScopeList(await sysctl(['list-units', '--type=scope', '--state=running', '--no-legend', '--plain', '--no-pager'])).filter(s => SCOPE_NAME_OK.test(s.name) && isWatchedScope(s.name, s.description));
			if (listed.length) {
				const shown = parseShow(await sysctl(['show', '-p', 'Id', '-p', 'Description', '-p', 'MemoryCurrent', '-p', 'MemoryMax', '-p', 'CPUUsageNSec', '-p', 'ControlGroup', '-p', 'ActiveEnterTimestampMonotonic', ...listed.map(s => s.name)]));
				const byId = new Map(shown.map(o => [o.Id, o]));
				scopeInfo = listed.map(s => ({ name: s.name, description: s.description, show: byId.get(s.name) || {} }));
			}
		} catch { scopeInfo = []; }
		const scopeCpuNow = new Map();
		const scopes = scopeInfo.map(s => {
			const o = s.show;
			const procs = cgroupProcs(cgroupRoot, o.ControlGroup);
			let protectedReason = '';
			if (procs === null) { protectedReason = 'Could not check what runs in it'; }
			else {
				for (const p of procs) {
					const comm = (table.get(p) || {}).comm || '';
					if (self.has(p)) { protectedReason = 'This is the VS claude window you are using'; break; }
					if (NEVER_STOP_COMM.test(comm)) { protectedReason = comm === 'gnome-shell' ? 'This is the desktop' : 'This is the VS claude app: close it from its own window'; break; }
				}
			}
			const cpuNs = bytesOrNull(o.CPUUsageNSec);
			if (cpuNs !== null) { scopeCpuNow.set(s.name, cpuNs); }
			let cpu = null;
			if (prev && prev.scopeCpu && prev.scopeCpu.has(s.name) && cpuNs !== null && dt > 0) { cpu = Math.round(Math.max(0, cpuNs - prev.scopeCpu.get(s.name)) / 1e9 / dt * 100); }
			const mono = bytesOrNull(o.ActiveEnterTimestampMonotonic);
			return {
				name: s.name, command: truncate(s.description.replace(/^\[systemd-run\]\s*/, ''), 90), memory: bytesOrNull(o.MemoryCurrent), memMax: bytesOrNull(o.MemoryMax), cpuPct: cpu,
				ageSec: mono !== null && uptime ? Math.max(0, Math.round(uptime - mono / 1e6)) : null, protectedReason,
			};
		});
		const scopeByName = new Map(scopes.map(s => [s.name, s]));

		// 4. away jobs (jobs/*.json): queued, running and waiting ones become cards
		const awayJobs = [];
		for (const e of safeReaddir(path.join(home, '.claude', 'away', 'jobs'))) {
			if (!e.isFile() || !/^[\w.-]+\.json$/.test(e.name)) { continue; }
			let j; try { j = JSON.parse(safeRead(path.join(home, '.claude', 'away', 'jobs', e.name)) || ''); } catch { continue; }
			if (!j || typeof j !== 'object' || !/^[\w.-]+$/.test(String(j.id || ''))) { continue; }
			if (!['queued', 'running', 'waiting-budget', 'waiting-memory'].includes(j.status)) { continue; }
			awayJobs.push(j);
		}
		const awayScopeNames = new Set();

		// 5. Claude Code processes
		const takenFiles = new Set();
		const cards = [];
		const claudePids = [];
		for (const [pid, e] of table) {
			if (e.comm !== 'claude' && e.comm !== 'node') { continue; }
			const args = cmdlineOf(procRoot, pid);
			if (!isClaudeProcess(e.comm, args)) { continue; }
			// a claude -p run inside an away-* scope belongs to its away card
			const cg = String(readProc(procRoot, pid, 'cgroup') || '');
			if (/away-[\w.-]+\.scope/.test(cg)) { continue; }
			claudePids.push(pid);
		}
		claudePids.sort((a, b) => a - b);
		const btime = ps.btime;
		for (const pid of claudePids) {
			const e = table.get(pid), tree = treeOf(pid);
			const cwd = cwdOf(procRoot, pid) || home;
			const sess = sessionFor(home, cwd, takenFiles, now);
			const rss = tree.reduce((s, p) => s + ((table.get(p) || {}).rssPages || 0) * PAGE, 0);
			const cpu = pctOf(tree);
			const startMs = btime ? (btime + e.startTicks / hz) * 1000 : null;
			const ageSec = startMs ? Math.max(0, Math.round((now - startMs) / 1000)) : null;
			let state = 'idle', stateLabel = 'Idle';
			if (sess && sess.ageMs < WORKING_MS || (cpu !== null && cpu >= 25)) { state = 'working'; stateLabel = 'Working'; }
			else if (sess && sess.ageMs < ACTIVE_MS) { state = 'active'; stateLabel = 'Active'; }
			const tool = sess ? toolOf(sess.file) : null;
			const subs = sess ? subagentsOf(sess, now) : [];
			cards.push({
				id: 'p' + pid, kind: 'claude', pid, startTicks: e.startTicks, comm: e.comm,
				title: (sess && sess.title) || 'Claude session', project: tildify(cwd), state, stateLabel,
				rss, own: e.rssPages * PAGE, helpers: tree.length - 1, cpu, ageSec, idleSec: sess ? Math.round(sess.ageMs / 1000) : null,
				tool: tool ? { name: tool.name, file: tool.file ? (isSecretName(path.basename(tool.file)) ? '' : tildify(tool.file)) : '', hint: tool.hint || '', hidden: !!(tool.file && isSecretName(path.basename(tool.file))) } : null,
				_toolPath: tool && tool.file && !isSecretName(path.basename(tool.file)) ? tool.file : '',
				session: sess ? { projectDir: path.basename(sess.dir), sessionId: sess.id } : null,
				subagents: subs.map(s => ({ id: s.id, desc: s.desc, kind: s.kind, ageSec: Math.round(s.ageMs / 1000), working: s.ageMs < WORKING_MS, tool: s.tool ? { name: s.tool.name, file: s.tool.file ? (isSecretName(path.basename(s.tool.file)) ? '' : tildify(s.tool.file)) : '', hint: s.tool.hint || '' } : null })),
				canStop: !self.has(pid) && !NEVER_STOP_COMM.test(e.comm) && pid > 1, protectedReason: self.has(pid) ? 'This is the window you are using' : '',
			});
		}

		// 6. away cards, then scope cards for the rest
		for (const j of awayJobs) {
			const sc = scopeByName.get('away-' + j.id + '.scope');
			if (sc) { awayScopeNames.add(sc.name); }
			const running = j.status === 'running';
			cards.push({
				id: 'a' + j.id, kind: 'away', title: truncate(j.title || j.id, 80), project: j.project ? tildify(String(j.project)) : 'No project',
				state: running ? 'working' : 'waiting', stateLabel: running ? 'Running' : j.status === 'queued' ? 'Queued' : j.status === 'waiting-budget' ? 'Waiting for budget' : 'Waiting for memory',
				rss: sc && sc.memory !== null ? sc.memory : null, memMax: sc ? sc.memMax : null, cpu: sc ? sc.cpuPct : null,
				ageSec: j.startedAt ? Math.max(0, Math.round((now - Date.parse(j.startedAt)) / 1000)) || null : null,
				branch: j.branch ? String(j.branch) : '', scope: sc ? sc.name : '', tool: null, subagents: [],
				canStop: !!(sc && !sc.protectedReason && running), protectedReason: sc ? sc.protectedReason : '',
			});
		}
		for (const s of scopes) {
			if (awayScopeNames.has(s.name)) { continue; }
			cards.push({
				id: 's' + s.name, kind: 'scope', scope: s.name, title: s.name.replace(/\.scope$/, ''), project: s.command, state: 'working', stateLabel: 'Running',
				rss: s.memory, memMax: s.memMax, cpu: s.cpuPct, ageSec: s.ageSec, tool: null, subagents: [], canStop: !s.protectedReason, protectedReason: s.protectedReason,
			});
		}

		// 7. the host
		const total = mem.MemTotal || 0, avail = mem.MemAvailable || 0;
		const agentsRss = cards.filter(c => c.kind === 'claude').reduce((s, c) => s + (c.rss || 0), 0);
		const jobsRss = cards.filter(c => c.kind !== 'claude').reduce((s, c) => s + (c.rss || 0), 0);
		const usedAll = Math.max(0, total - avail);
		if (cpuPct !== null) { cpuHist.push(cpuPct); if (cpuHist.length > 60) { cpuHist.shift(); } }
		const host = {
			cpuHistory: cpuHist.slice(),
			total, avail, used: usedAll, usedPct: total ? Math.round(100 * usedAll / total) : 0,
			agentsRss, jobsRss, otherRss: Math.max(0, usedAll - agentsRss - jobsRss),
			swapTotal: mem.SwapTotal || 0, swapUsed: Math.max(0, (mem.SwapTotal || 0) - (mem.SwapFree || 0)),
			load1: Number.isFinite(loads[0]) ? loads[0] : null, load5: Number.isFinite(loads[1]) ? loads[1] : null, cores, cpuPct,
			level: !total ? 'ok' : avail < CRIT_AVAIL ? 'crit' : avail < WARN_AVAIL ? 'warn' : 'ok',
		};
		// order: working first, then by memory
		const rank = { working: 0, active: 1, waiting: 2, idle: 3 };
		const kindRank = { claude: 0, away: 1, scope: 2 };
		cards.sort((a, b) => (kindRank[a.kind] - kindRank[b.kind]) || (rank[a.state] - rank[b.state]) || ((b.rss || 0) - (a.rss || 0)) || a.id.localeCompare(b.id));

		prev = { t: now, cpu: { total: ps.total, idle: ps.idle }, ticks: ticksNow, scopeCpu: scopeCpuNow };
		return {
			at: now, host, cards,
			summary: {
				agents: cards.filter(c => c.kind === 'claude').length,
				working: cards.filter(c => c.kind === 'claude' && c.state === 'working').length,
				subagents: cards.reduce((s, c) => s + c.subagents.length, 0),
				jobs: cards.filter(c => c.kind === 'away').length, scopes: cards.filter(c => c.kind === 'scope').length,
			},
		};
	}
	return { collect, hasSample: () => prev !== null };
}

module.exports = {
	createRadar, parseStat, parseMeminfo, parseProcStat, parseScopeList, parseShow, encodeProjectDir, readTail, lastToolFromFile, isWatchedScope, isClaudeProcess, ancestry,
	NEVER_STOP_COMM, SCOPE_NAME_OK, TAIL_BYTES, SUBAGENT_WINDOW_MS, PAGE, CLK_TCK,
};
