'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { indexAll, indexFile, buildSessionsModel, maskSecrets, planResume, isSessionId, formatDuration, timeRange, shortPath, dayGroup } = require('../src/data/sessionIndex');
const { renderSessionsHtml, JS } = require('../src/sessions/sessionsHtml');
const { renderHomeHtml } = require('../src/home/homeHtml');

const FX = path.join(__dirname, 'fixtures', 'claude', 'projects');
const tmp = () => fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'sessions-'));
const NOW = new Date(2026, 11, 4, 16, 0).getTime();
const at = (d, h, m) => new Date(2026, 11, d, h, m).toISOString();
const jl = recs => recs.map(r => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n') + '\n';
const user = (ts, text, extra) => ({ type: 'user', cwd: '/home/u/proj', timestamp: ts, message: { role: 'user', content: text }, ...extra });
const asst = (ts, id, tools = []) => ({ type: 'assistant', timestamp: ts, message: { id, role: 'assistant', content: tools.map((name, i) => ({ type: 'tool_use', id: `t${i}`, name, input: {} })) } });

function project(root, dirName, files) {
	const dir = path.join(root, dirName);
	fs.mkdirSync(dir, { recursive: true });
	for (const [name, content] of Object.entries(files)) { fs.writeFileSync(path.join(dir, name + '.jsonl'), content); }
	return dir;
}

test('indexFile: the fixture session (latest title, user texts only, bad line skipped)', async () => {
	const e = await indexFile(path.join(FX, '-home-u-proj-one', 'aaaa1111.jsonl'), '-home-u-proj-one');
	assert.strictEqual(e.aiTitle, 'Latest synthetic title');
	assert.strictEqual(e.cwd, '/home/u/proj one');
	assert.strictEqual(e.users, 2);
	assert.deepStrictEqual(e.messages.map(m => m.text), ['first synthetic question', 'second question as plain string']);
	assert.strictEqual(e.firstUser, 'first synthetic question');
	assert.strictEqual(e.firstTs, Date.parse('2026-12-03T10:00:00.000Z'));
	assert.strictEqual(e.lastTs, Date.parse('2026-12-03T10:04:00.000Z'));
});

test('indexFile: counts, tools, duplicate assistant records, sidechains, long text, tool results', async () => {
	const d = tmp();
	const lines = [
		user(at(4, 9, 0), 'x'.repeat(500)),
		asst(at(4, 9, 1), 'msg_1', ['Bash', 'Read']),
		asst(at(4, 9, 1), 'msg_1', ['Bash']),                       // same message written again: counted once
		asst(at(4, 9, 2), 'msg_2', ['Bash', 'Edit']),
		{ ...asst(at(4, 9, 3), 'msg_3', ['Agent']), isSidechain: true },
		{ type: 'user', timestamp: at(4, 9, 4), message: { role: 'user', content: [{ type: 'tool_result', content: 'SECRET FILE CONTENT sk-abcdefghijklmnop' }] } },
		user(at(4, 9, 5), 'second', { isSidechain: true }),
		user(at(4, 9, 6), 'third message'),
		'{"type":"ai-title","aiTitle":"A title"}',
		'garbage {',
	];
	project(d, '-home-u-proj', { 'c0000000-0000-4000-8000-000000000001': jl(lines) });
	const [e] = await indexAll(d);
	assert.strictEqual(e.users, 2);
	assert.strictEqual(e.assistants, 2);
	assert.deepStrictEqual(e.tools, { Bash: 2, Read: 1, Edit: 1 });
	assert.ok(e.messages[0].text.length <= 200);
	assert.strictEqual(e.messages[1].text, 'third message');
	assert.strictEqual(e.lastTs, new Date(2026, 11, 4, 9, 6).getTime());
	assert.ok(!JSON.stringify(e).includes('SECRET FILE CONTENT'));
});

test('indexAll: missing folder, empty folder, cache reuse and refresh on change, vanished file', async () => {
	assert.deepStrictEqual(await indexAll('/nonexistent/projects'), []);
	const d = tmp();
	const dir = project(d, '-home-u-a', { aaaa: jl([user(at(4, 9, 0), 'one')]) });
	const cache = new Map();
	const calls = [];
	const first = await indexAll(d, cache, (done, total) => calls.push([done, total]));
	assert.deepStrictEqual(calls, [[1, 1]]);
	const second = await indexAll(d, cache);
	assert.strictEqual(second[0], first[0], 'same entry object means the file was not read again');
	fs.appendFileSync(path.join(dir, 'aaaa.jsonl'), jl([user(at(4, 9, 5), 'two')]));
	const third = await indexAll(d, cache);
	assert.strictEqual(third[0].users, 2);
	fs.unlinkSync(path.join(dir, 'aaaa.jsonl'));
	assert.deepStrictEqual(await indexAll(d, cache), []);
	assert.strictEqual(cache.size, 0);
});

test('maskSecrets: key-like tokens become bullets, ordinary text stays', () => {
	const M = '•••';
	assert.strictEqual(maskSecrets('use sk-ant-api03-AbCdEfGh12345 now'), `use ${M} now`);
	assert.strictEqual(maskSecrets('token ghp_abcdefghijklmnop1234'), `token ${M}`);
	assert.strictEqual(maskSecrets('key AKIAIOSFODNN7EXAMPLE here'), `key ${M} here`);
	assert.strictEqual(maskSecrets('a -----BEGIN RSA PRIVATE KEY-----\nMIIE...'), `a ${M}`);
	assert.strictEqual(maskSecrets('blob QWxhZGRpbjpvcGVuIHNlc2FtZTEyMzQ1Njc4OTBBYmNkZWY= end'), `blob ${M} end`);
	assert.strictEqual(maskSecrets('password: hunter2 ok'), `password: ${M} ok`);
	assert.strictEqual(maskSecrets('Authorization: Bearer abcdefghijklmnopqrstuv'), `Authorization: ${M}`);
	for (const ok of ['the task is done', 'desk-lamp and sk-learn', 'see ~/Projects/vs-claude/extensions/vs-claude-cockpit/src/data/sessions.js',
		'session 0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d resumed', 'git 3f786850e387550fdab836ed7e6dc881de23001b']) {
		assert.strictEqual(maskSecrets(ok), ok, ok);
	}
});

test('secrets in his messages and titles are masked in the index and the model', async () => {
	const d = tmp();
	project(d, '-home-u-proj', { 'c0000000-0000-4000-8000-000000000002': jl([
		user(at(4, 9, 0), 'my key is sk-live-0123456789abcdef please fix'),
		'{"type":"ai-title","aiTitle":"Fix ghp_abcdefghijklmnop1234 leak"}',
	]) });
	const m = buildSessionsModel(await indexAll(d), { now: NOW });
	const s = m.sessions[0];
	assert.ok(!JSON.stringify(m).includes('sk-live'));
	assert.ok(!JSON.stringify(m).includes('ghp_abc'));
	assert.match(s.msgs[0].text, /•••/);
	assert.match(s.title, /•••/);
});

test('planResume: only a UUID id and an existing folder get through', () => {
	const id = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
	assert.ok(isSessionId(id));
	for (const bad of ['aaaa1111', '', undefined, `${id}; rm -rf ~`, `${id}\n`, '$(id)', 5]) { assert.ok(!isSessionId(bad), String(bad)); }
	const ok = planResume({ id, cwd: '/home/u/proj', title: 'My\nsession' }, () => true);
	assert.deepStrictEqual(ok, { ok: true, name: 'Claude: My session', cwd: '/home/u/proj', text: `claude --resume ${id}` });
	assert.strictEqual(planResume({ id, cwd: '/home/u/gone' }, () => false).ok, false);
	assert.match(planResume({ id, cwd: '/home/u/gone' }, () => false).message, /project folder is gone/);
	assert.strictEqual(planResume({ id: 'nope', cwd: '/x' }, () => true).ok, false);
	assert.strictEqual(planResume({ id, cwd: 'relative/dir' }, () => true).ok, false);
	assert.strictEqual(planResume({ id, cwd: os.tmpdir() }).ok, true);            // real folder check
	assert.strictEqual(planResume({ id, cwd: '/definitely/not/here' }).ok, false);
	assert.strictEqual(planResume(null).ok, false);
});

test('formatting helpers', () => {
	assert.strictEqual(formatDuration(20000), '< 1 min');
	assert.strictEqual(formatDuration(8 * 60000), '8 min');
	assert.strictEqual(formatDuration(90 * 60000), '1 h 30 min');
	assert.strictEqual(formatDuration(120 * 60000), '2 h');
	assert.strictEqual(formatDuration(52 * 3600000), '2 d 4 h');
	const t = (d, h, m) => new Date(2026, 11, d, h, m).getTime();
	assert.strictEqual(timeRange(t(4, 14, 2), t(4, 15, 30), 'today'), '14:02 – 15:30');
	assert.strictEqual(timeRange(t(4, 14, 2), t(4, 14, 2), 'today'), '14:02');
	assert.strictEqual(timeRange(t(1, 14, 2), t(1, 15, 30), 'week'), 'Dec 1, 14:02 – 15:30');
	assert.strictEqual(timeRange(t(2, 22, 10), t(3, 1, 0), 'yesterday'), 'Dec 2 22:10 – Dec 3 01:00');
	assert.strictEqual(shortPath(os.homedir()), '~');
	assert.strictEqual(shortPath(path.join(os.homedir(), 'Projects/x')), '~/Projects/x');
	assert.strictEqual(shortPath('/tmp/claude-1000/-home-u-demo-scratch-696f/scratchpad'), '…/-home-u-demo-scratch-696f/scratchpad');
	assert.deepStrictEqual([t(4, 0, 5), t(3, 23, 0), t(1, 12, 0), t(11 - 11 + 0, 12, 0) - 3 * 86400000].map(x => dayGroup(x, NOW)), ['today', 'yesterday', 'week', 'earlier']);
});

test('buildSessionsModel: groups, meta, projects merged by folder, empty sessions apart, top tools', () => {
	const e = (id, cwd, last, users, extra = {}) => ({ file: `/x/${id}.jsonl`, id, dirName: '-d', cwd, aiTitle: undefined, firstUser: users ? `first of ${id}` : undefined,
		firstTs: last - 30 * 60000, lastTs: last, users, assistants: users * 2, messages: Array.from({ length: users }, (_, i) => ({ ts: last - 20 * 60000, text: `msg ${i} of ${id}` })), tools: {}, ...extra });
	const home = os.homedir();
	const entries = [
		e('s1', `${home}/Projects/a`, new Date(2026, 11, 4, 15, 30).getTime(), 3, { aiTitle: 'Newest', tools: { Bash: 9, Read: 7, Edit: 5, Write: 4, Grep: 3, Glob: 1 } }),
		e('s2', `${home}/Projects/a`, new Date(2026, 11, 3, 10, 0).getTime(), 2),
		e('s3', home, new Date(2026, 11, 1, 10, 0).getTime(), 1),
		e('s4', `${home}/Projects/b`, new Date(2026, 10, 20, 10, 0).getTime(), 4),
		e('s5', `${home}/Projects/b`, new Date(2026, 11, 4, 12, 0).getTime(), 0),
	];
	const m = buildSessionsModel(entries, { now: NOW });
	assert.deepStrictEqual(m.meta, { sessions: 4, projects: 3, thisWeek: 3, empty: 1 });
	assert.deepStrictEqual(m.sessions.map(s => s.id), ['s1', 's5', 's2', 's3', 's4']);
	assert.deepStrictEqual(m.sessions.map(s => s.group), ['today', 'today', 'yesterday', 'week', 'earlier']);
	assert.deepStrictEqual(m.projects.map(p => [p.label, p.count, p.emptyCount]), [['~/Projects/a', 2, 0], ['~/Projects/b', 1, 1], ['~', 1, 0]]);
	const s1 = m.sessions[0];
	assert.strictEqual(s1.title, 'Newest');
	assert.strictEqual(s1.time, '15:00 – 15:30');
	assert.strictEqual(s1.duration, '30 min');
	assert.strictEqual(s1.messages, 9);
	assert.deepStrictEqual(s1.tools.map(t => t.name), ['Bash', 'Read', 'Edit', 'Write', 'Grep']);
	assert.strictEqual(m.sessions[2].title, 'first of s2');                    // fallback: first message
	assert.strictEqual(m.sessions[1].empty, true);
	assert.strictEqual(m.sessions[1].title, '(no messages)');
	assert.strictEqual(m.sessions[1].preview, '');
	assert.strictEqual(buildSessionsModel([], { now: NOW }).sessions.length, 0);
	assert.strictEqual(buildSessionsModel([], { now: NOW, progress: { done: 1, total: 3 } }).loading, true);
});

test('the page script parses, uses text nodes only, and sends ids not paths', () => {
	new vm.Script(JS);
	assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(JS));
	const posts = JS.match(/api\.postMessage\(\{[^}]*\}\)/g);
	assert.ok(posts.length >= 4);
	for (const p of posts) { assert.match(p, /^api\.postMessage\(\{ type: '\w+'(, id: id)? \}\)$/, p); }
	const html = renderSessionsHtml({ nonce: 'N0NCE' });
	assert.match(html, /script-src 'nonce-N0NCE'/);
	assert.match(html, /default-src 'none'/);
	assert.ok(!/<script(?![^>]*nonce)/.test(html));
	for (const t of ['ready', 'resume', 'copyResume', 'openSummary']) { assert.ok(JS.includes(`'${t}'`), t); }
	assert.match(JS, /Resume in terminal/);
	assert.match(JS, /Show empty sessions/);
});

test('home links to the Sessions browser', () => {
	assert.match(renderHomeHtml({ nonce: 'n' }), /All sessions/);
	assert.match(renderHomeHtml({ nonce: 'n' }), /type: 'openSessions'/);
});
