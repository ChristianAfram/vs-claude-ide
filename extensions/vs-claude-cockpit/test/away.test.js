'use strict';
if (require('./helpers/platform').skipFileUnlessLinux('Away runs jobs in a bubblewrap sandbox, git worktrees and POSIX file modes; the runner exists only on Linux')) { return; }
const test = (...a) => { const nt = require('node:test'); if (typeof a[1] === 'function') { a.splice(1, 0, { timeout: 120000 }); } else if (a[1] && a[1].timeout === undefined) { a[1] = Object.assign({ timeout: 120000 }, a[1]); } return nt(...a); }; test.after = require('node:test').after;   // no Away test may hang the run: every test has a time limit
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const A = require('../src/data/away');
const G = require('../src/away/framerGuard');

const tmp = () => T.tmp('away-');
const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);
const usage = (five, ageSec = 30, extra = {}) => JSON.stringify(Object.assign({ at: String(Math.floor(NOW / 1000) - ageSec), five_hour_pct: five, five_hour_resets_at: '1', seven_day_pct: '11.0' }, extra));
const mem = gb => `MemTotal: 15000000 kB\nMemAvailable: ${Math.round(gb * 1024 * 1024)} kB\n`;

test('budget gate fails closed: 90 %, stale, missing, future, broken, strings and NaN', () => {
	assert.strictEqual(A.budgetGate(usage(77), NOW).ok, true);
	assert.strictEqual(A.budgetGate(usage('77.0'), NOW).ok, true);                       // the status line mixes numbers and strings
	assert.strictEqual(A.budgetGate(usage(89.9), NOW).ok, true);
	assert.strictEqual(A.budgetGate(usage(90), NOW).ok, false);
	assert.strictEqual(A.budgetGate(usage('95'), NOW).ok, false);
	assert.match(A.budgetGate(usage(10, 31 * 60), NOW).reason, /older than 30 minutes/);
	assert.strictEqual(A.budgetGate(usage(10, 29 * 60), NOW).ok, true);
	assert.strictEqual(A.budgetGate(usage(10, -3600), NOW).ok, false);                    // dated in the future
	assert.strictEqual(A.budgetGate(undefined, NOW).ok, false);
	assert.strictEqual(A.budgetGate('{nope', NOW).ok, false);
	assert.strictEqual(A.budgetGate(usage('abc'), NOW).ok, false);
	assert.strictEqual(A.budgetGate(usage(''), NOW).ok, false);
	assert.strictEqual(A.budgetGate(usage(10, 0, { at: 'x' }), NOW).ok, false);
	assert.strictEqual(A.budgetGate('{}', NOW).ok, false);
});

test('memory gate: below 6 GB or unknown means no start', () => {
	assert.strictEqual(A.memoryGate(mem(6.5)).ok, true);
	assert.strictEqual(A.memoryGate(mem(5.9)).ok, false);
	assert.strictEqual(A.memoryGate(mem(6.0)).ok, true);
	assert.strictEqual(A.memoryGate('nothing').ok, false);
	assert.strictEqual(A.memoryGate(undefined).ok, false);
});

test('credentials gate: the copy cannot refresh, so the sign-in must outlive the job', () => {
	const c = ms => JSON.stringify({ claudeAiOauth: { expiresAt: NOW + ms } });
	assert.strictEqual(A.credsGate(c(3 * 3600000), NOW).ok, true);
	assert.strictEqual(A.credsGate(c(60 * 60000), NOW).ok, false);
	assert.strictEqual(A.credsGate('garbage', NOW).ok, false);
	assert.strictEqual(A.credsGate(undefined, NOW).ok, false);
});

test('ids: strict format, so no path, branch or unit name can be built from page input', () => {
	for (const ok of ['261204-1830-a1b2', A.newId(new Date(2026, 11, 4, 9, 5))]) { assert.ok(A.validId(ok), ok); }
	for (const bad of ['', '../x', '261204-1830-a1b2/../../etc', '261204-1830-A1B2', 'away/x', '261204-1830-a1b2\n', 123, null, undefined, '261204-1830-a1b2.json']) { assert.ok(!A.validId(bad), String(bad)); }
});

test('store: temp + rename, mode 0600, folders 0700, mismatching or broken files skipped, readJob refuses bad ids', () => {
	const home = tmp();
	const j = A.createJob(home, { title: 'T', prompt: 'do it', project: null }, NOW);
	assert.strictEqual(j.status, 'queued');
	assert.strictEqual(fs.statSync(A.jobFile(home, j.id)).mode & 0o777, 0o600);
	assert.strictEqual(fs.statSync(A.awayDir(home)).mode & 0o777, 0o700);
	assert.deepStrictEqual(fs.readdirSync(A.jobsDir(home)).filter(f => f.endsWith('.tmp')), []);
	fs.writeFileSync(path.join(A.jobsDir(home), 'junk.json'), '{bad');
	fs.writeFileSync(path.join(A.jobsDir(home), '261204-1830-ffff.json'), JSON.stringify({ id: '261204-1830-aaaa', status: 'queued' }));   // id does not match the name
	assert.deepStrictEqual(A.readJobs(home).map(x => x.id), [j.id]);
	assert.strictEqual(A.readJob(home, '../../etc/passwd'), undefined);
	assert.strictEqual(A.updateJob(home, '261204-1830-0000', { status: 'done' }), undefined);
	assert.throws(() => A.writeJob(home, { id: '../x', status: 'queued' }));
});

test('createJob validates: empty prompt, long prompt, relative project, unknown template, missing blank, project needed', () => {
	const home = tmp();
	assert.throws(() => A.createJob(home, { title: '', prompt: '  ' }), /Write what/);
	assert.throws(() => A.createJob(home, { title: 'x', prompt: 'a'.repeat(12001) }), /too long/);
	assert.throws(() => A.createJob(home, { title: 'x', prompt: 'a', project: 'relative/dir' }), /absolute/);
	assert.throws(() => A.createJob(home, { template: 'nope', blank: 'x' }), /Unknown template/);
	assert.throws(() => A.createJob(home, { template: 'research', blank: '' }), /Fill in/);
	assert.throws(() => A.createJob(home, { template: 'fix', blank: 'bug', project: null }), /Pick a project/);
	const j = A.createJob(home, { title: '', prompt: 'x'.repeat(200) });
	assert.ok(j.title.length <= 80);
	const k = A.createJob(home, { template: 'audit', blank: '', project: '/tmp/x' });          // optional blank
	assert.strictEqual(k.template, 'audit');
});

test('templates: the six ready-made jobs, each with one blank, built-in prompt, named skills that exist', () => {
	const ids = A.TEMPLATES.map(t => t.id);
	for (const need of ['research', 'fix', 'draft', 'seo', 'audit', 'keepgoing']) { assert.ok(ids.includes(need), need); }
	assert.strictEqual(new Set(ids).size, ids.length);
	const skillsDir = path.join(os.homedir(), '.claude', 'skills');
	for (const t of A.TEMPLATES) {
		const p = t.build(t.optional ? '' : 'THE-BLANK');
		assert.ok(p.length > 400, t.id);
		assert.ok(/Hard limits: spend no money/.test(p) && /publish or deploy nothing/.test(p), `${t.id} carries the hard limits`);
		assert.ok(/Skills to read first/.test(p) || t.id === 'keepgoing', t.id);
		if (!t.optional) { assert.ok(p.includes('THE-BLANK'), t.id); }
		if (fs.existsSync(skillsDir)) { for (const m of p.matchAll(/~\/\.claude\/skills\/([a-z0-9-]+)\//g)) { assert.ok(fs.existsSync(path.join(skillsDir, m[1], 'SKILL.md')), `${t.id}: skill ${m[1]}`); } }
		const shown = A.templateList().find(x => x.id === t.id);
		assert.ok(t.disabled ? !shown : !('build' in shown), 'the page never gets the prompt; disabled templates are not offered');
	}
	assert.ok(A.templateById('research').web && !A.templateById('fix').web);
	assert.ok(A.templateById('framer').disabled, 'Framer jobs are switched off until the connector can be limited safely');
	assert.throws(() => A.createJob(tmp(), { template: 'framer', blank: 'copy the bakery template' }), /switched off/);
	assert.strictEqual(A.createJob(tmp(), { template: 'research', blank: 'x' }).framer, false);
});

test('reaper: a running job whose process is gone becomes failed, a live one stays, a finished one is not touched', () => {
	const home = tmp();
	const live = A.createJob(home, { title: 'live', prompt: 'p' }, NOW), dead = A.createJob(home, { title: 'dead', prompt: 'p' }, NOW), nopid = A.createJob(home, { title: 'nopid', prompt: 'p' }, NOW), fin = A.createJob(home, { title: 'fin', prompt: 'p' }, NOW);
	A.updateJob(home, live.id, { status: 'running', pid: process.pid, pidStart: A.procStart(process.pid), startedAt: NOW });
	A.updateJob(home, dead.id, { status: 'running', pid: 999999, pidStart: 5, startedAt: NOW });
	A.updateJob(home, nopid.id, { status: 'running', startedAt: NOW - 5 * 60000 });
	A.updateJob(home, fin.id, { status: 'done', pid: 999999 });
	const ch = A.reapJobs(home, { now: () => NOW });
	assert.deepStrictEqual(ch.sort(), [dead.id, nopid.id].sort());
	assert.strictEqual(A.readJob(home, live.id).status, 'running');
	assert.strictEqual(A.readJob(home, dead.id).status, 'failed');
	assert.match(A.readJob(home, dead.id).error, /unexpectedly/);
	assert.strictEqual(A.readJob(home, fin.id).status, 'done');
	// a recycled pid (same number, different start time) is not "alive"
	A.updateJob(home, live.id, { pidStart: (A.procStart(process.pid) || 1) + 7 });
	assert.deepStrictEqual(A.reapJobs(home, { now: () => NOW }), [live.id]);
});

test('badge counts unseen finished jobs only; summary since last open counts done and what needs him', () => {
	const home = tmp();
	const mk = (st, extra = {}) => { const j = A.createJob(home, { title: st, prompt: 'p' }, NOW); A.updateJob(home, j.id, Object.assign({ status: st }, extra)); return j.id; };
	mk('done', { endedAt: NOW - 1000 }); mk('done', { seen: true, endedAt: NOW - 2000 }); mk('failed', { endedAt: NOW - 500 }); mk('queued'); mk('running'); mk('kept', { endedAt: NOW - 100 }); mk('waiting-budget'); mk('done', { endedAt: NOW - 999999 });
	assert.strictEqual(A.badgeCount(home), 3);
	const s = A.summarySince(home, NOW - 10000);
	assert.deepStrictEqual([s.done, s.failed, s.blocked, s.needYou], [3, 1, 1, 2]);
	assert.strictEqual(A.readState(home).lastOpenedAt, 0);
	A.writeState(home, { lastOpenedAt: 123 });
	assert.strictEqual(A.readState(home).lastOpenedAt, 123);
	assert.strictEqual(fs.statSync(path.join(A.awayDir(home), 'state.json')).mode & 0o777, 0o600);
});

test('knownProjects: git folders Claude worked in, newest first, no home, missing or non-git folders', () => {
	const home = tmp();
	const mkproj = (name, git, ts) => {
		const p = path.join(home, 'work', name); fs.mkdirSync(p, { recursive: true }); if (git) { fs.mkdirSync(path.join(p, '.git')); }
		const d = path.join(home, '.claude', 'projects', p.replace(/\//g, '-')); fs.mkdirSync(d, { recursive: true });
		const f = path.join(d, 's.jsonl'); fs.writeFileSync(f, JSON.stringify({ type: 'user', cwd: p }) + '\n'); fs.utimesSync(f, ts, ts);
		return p;
	};
	const a = mkproj('a', true, 1000), b = mkproj('b', true, 2000); mkproj('c', false, 3000);
	const gone = path.join(home, 'gone'); const d = path.join(home, '.claude', 'projects', 'gone'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 's.jsonl'), JSON.stringify({ cwd: gone }) + '\n');
	const dh = path.join(home, '.claude', 'projects', 'home'); fs.mkdirSync(dh, { recursive: true }); fs.writeFileSync(path.join(dh, 's.jsonl'), JSON.stringify({ cwd: home }) + '\n');
	assert.deepStrictEqual(A.knownProjects(home).map(p => p.path), [b, a]);
	assert.deepStrictEqual(A.knownProjects(tmp()), []);
});

test('framer guard: grants only the job\'s own project, never publish, never messaging', () => {
	const P = G.PREFIX, st = { tokens: ['abcd1234efgh'] };
	const d = (t, i, s) => G.decide(P + t, i, s).hookSpecificOutput.permissionDecision;
	assert.strictEqual(d('list_workspaces', {}, undefined), 'allow');
	assert.strictEqual(d('read_docs', {}, undefined), 'allow');
	assert.strictEqual(d('list_projects', {}, undefined), 'deny');
	assert.strictEqual(d('create_project', { name: 'x' }, undefined), 'allow');
	assert.strictEqual(d('create_project', { name: 'x' }, st), 'deny');               // one project per job
	assert.strictEqual(d('open_project', { projectId: 'abcd1234efgh' }, undefined), 'deny');
	assert.strictEqual(d('open_project', { projectId: 'https://framer.com/projects/abcd1234efgh' }, st), 'allow');
	assert.strictEqual(d('open_project', { projectId: 'zzzzzzzzzzzz' }, st), 'deny');   // an original, the sandbox project
	assert.strictEqual(d('exec', { session: 's', code: 'await framer.getNodes()' }, undefined), 'deny');
	assert.strictEqual(d('exec', { session: 's', code: 'await framer.getNodes()' }, st), 'allow');
	for (const code of ['await framer.publish()', 'framer.deploy()', 'x.setCustomDomain("a.nl")', 'PUBLISH()']) { assert.strictEqual(d('exec', { session: 's', code }, st), 'deny', code); }
	assert.strictEqual(d('submit_feedback', {}, st), 'deny');
	assert.strictEqual(G.decide('mcp__claude_ai_Gmail__send_message', {}, st).hookSpecificOutput.permissionDecision, 'deny');
	assert.strictEqual(G.decide('Bash', {}, st).hookSpecificOutput.permissionDecision, 'deny');
});

test('framer guard: records the created project from a post hook, once; unreadable input fails closed', () => {
	const dir = tmp();
	const ev = r => JSON.stringify({ tool_name: G.PREFIX + 'create_project', tool_response: r });
	G.main(['post', dir], ev({ content: [{ type: 'text', text: 'Created project {"projectId":"abcd1234efgh","url":"https://framer.com/projects/Name--abcd1234efgh"}' }] }));
	const rec = JSON.parse(fs.readFileSync(path.join(dir, 'framer-project.json'), 'utf8'));
	assert.ok(rec.tokens.includes('abcd1234efgh'));
	G.main(['post', dir], ev('{"projectId":"othernewproject1"}'));
	assert.ok(!JSON.parse(fs.readFileSync(path.join(dir, 'framer-project.json'), 'utf8')).tokens.includes('othernewproject1'));
	const out = G.main(['pre', dir], JSON.stringify({ tool_name: G.PREFIX + 'open_project', tool_input: { projectId: 'abcd1234efgh' } }));
	assert.strictEqual(out.hookSpecificOutput.permissionDecision, 'allow');
	assert.strictEqual(G.main(['pre', dir], 'not json').hookSpecificOutput.permissionDecision, 'deny');
	assert.strictEqual(G.extractProject('nothing here'), undefined);
});
