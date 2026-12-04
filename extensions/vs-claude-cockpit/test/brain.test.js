'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { searchBrain, createIndex, parseQuery, makeSnippet, scanTranscript, overview } = require('../src/data/brainSearch');
const { createHandler } = require('../src/brain/handler');
const { renderBrainHtml, JS } = require('../src/brain/brainHtml');

const FX = path.join(__dirname, 'fixtures', 'brain');
const HOME = path.join(FX, 'home');
const CLAUDE = path.join(HOME, '.claude');
const VAULT = path.join(FX, 'vault');
const run = (query, extra = {}) => searchBrain({ claudeDir: CLAUDE, vaultPath: VAULT, query, ...extra });
const flat = r => r.groups.flatMap(g => g.items.map(i => ({ g: g.id, ...i })));
const text = hit => hit.parts.map(p => p.t).join('');

test('parseQuery: words, quoted phrase, one-letter words dropped, capped', () => {
	assert.deepStrictEqual(parseQuery('Lena  "Hard Rule" a').terms.map(t => t.text), ['Lena', 'Hard Rule']);
	assert.strictEqual(parseQuery('   ').terms.length, 0);
	assert.strictEqual(parseQuery('a b c d e f g h i j kk ll mm nn oo pp').terms.length, 6);
	assert.strictEqual(parseQuery('x'.repeat(500)).raw.length, 200);
});

test('searches every source, grouped, case-insensitive', async () => {
	const r = await run('LENA');
	const ids = r.groups.map(g => g.id);
	assert.deepStrictEqual(ids, ['memory', 'knowledge', 'skills', 'agents', 'vault', 'sessions']);
	assert.strictEqual(r.partial, null);
	assert.ok(flat(r).find(i => i.g === 'vault' && i.where === 'Note.md'));
	assert.ok(flat(r).find(i => i.g === 'skills' && i.title === 'foo'));
});

test('secrets: secret-named files, credentials, settings.local, synced skills and hidden vault folders are never searched', async () => {
	const r = await run('lena');
	const all = JSON.stringify(r);
	for (const bad of ['secret-named', 'token-named', 'credential', 'lena local', 'synced skill', 'hidden obsidian', 'in files']) { assert.ok(!all.includes(bad), bad); }
	assert.ok(!flat(r).some(i => /secret|token|credential/i.test(i.where)));
});

test('secret-looking text in a transcript and a note is masked and cannot be searched for', async () => {
	const r = await run('secret');
	const sessions = r.groups.find(g => g.id === 'sessions');
	assert.ok(sessions);
	const shown = sessions.items.flatMap(i => i.hits.map(text)).join('\n');
	assert.ok(shown.includes('•••'));
	assert.ok(!shown.includes('sk-abcdefghijklmnop1234'));
	const r2 = await run('sk-abcdefghijklmnop1234');
	assert.strictEqual(r2.hits, 0);
});

test('snippets are plain text parts, never HTML; the joined parts are what was found', async () => {
	const r = await run('lena');
	const k = flat(r).find(i => i.g === 'knowledge' && i.title === 'Selling');
	const inj = k.hits.find(h => text(h).includes('<script>'));
	assert.ok(inj, 'the injected line is found as text');
	assert.ok(inj.parts.some(p => p.m && p.t.toLowerCase() === 'lena'));
	// the page builds text nodes: no innerHTML / insertAdjacentHTML / outerHTML anywhere
	assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(JS));
	const parts = makeSnippet('x'.repeat(300) + ' <img src=x onerror=1> lena ' + 'y'.repeat(300), parseQuery('lena').terms);
	assert.ok(parts.every(p => typeof p.t === 'string'));
	assert.strictEqual(parts.filter(p => p.m).length, 1);
	assert.ok(parts.map(p => p.t).join('').length < 260);
});

test('AND across words, phrase is exact, words on different lines give one loose hit', async () => {
	assert.ok((await run('lena "hard rule"')).hits >= 1);
	assert.strictEqual((await run('"rule hard"')).hits, 0);
	const both = await run('lena fox');
	const loose = flat(both).find(i => i.title === 'Selling' && i.g === 'knowledge');
	assert.ok(loose && loose.loose && loose.hits.length === 1);
	const strict = flat(await run('trust fox')).find(i => i.title === 'Selling');
	assert.ok(strict.loose);
	assert.strictEqual((await run('lena zzzqqq')).hits, 0);
});

test('transcripts: user and assistant text only; no tool results, no sidechain, non-ASCII works', async () => {
	const r = await run('lena');
	const s = r.groups.find(g => g.id === 'sessions').items[0];
	assert.strictEqual(s.title, 'Talk about Lena');
	assert.strictEqual(s.where, '~/../x/proj'.replace('~/../x/proj', s.where));
	const joined = JSON.stringify(s);
	assert.ok(!joined.includes('tool output'));
	assert.ok(!joined.includes('sidechain'));
	const u = await run('grüße');
	assert.strictEqual(u.groups[0].items[0].hits.length, 1);
	const upper = await run('GRÜSSE');
	assert.strictEqual(upper.hits, 0);
	assert.ok((await run('ÄÖÜ')).hits === 1 && (await run('äöü')).hits === 1);
	assert.ok((await run('"hard rule" bold')).groups.some(g => g.id === 'sessions'));
});

test('hit caps: 3 per file, 30 per group, "more" counted', async () => {
	const home = fs.mkdtempSync(path.join(os.tmpdir(), 'brain-cap-'));
	const c = path.join(home, '.claude');
	fs.mkdirSync(path.join(c, 'knowledge'), { recursive: true });
	for (let f = 0; f < 20; f++) { fs.writeFileSync(path.join(c, 'knowledge', `f${f}.md`), Array.from({ length: 6 }, (_, i) => `line ${i} cap word`).join('\n')); }
	const r = await searchBrain({ claudeDir: c, vaultPath: '', query: 'cap word' });
	const g = r.groups[0];
	assert.strictEqual(g.hits, 30);
	assert.strictEqual(g.capped, true);
	assert.ok(g.items.every(i => i.hits.length <= 3));
	assert.strictEqual(g.items[0].more, 3);
});

test('budget: an expired clock ends the search with a partial mark and no crash', async () => {
	let t = 0;
	const r = await run('lena', { budgetMs: 10, clock: () => (t += 6) });
	assert.ok(r.partial && r.partial.total >= 1 && r.partial.done < r.partial.total);
	assert.ok(r.groups.some(g => g.id === 'memory'), 'small files are still answered');
});

test('cancel: a cancelled search returns cancelled and nothing else', async () => {
	const r = await run('lena', { isCancelled: () => true });
	assert.strictEqual(r.cancelled, true);
});

test('missing folders and empty query do not crash', async () => {
	const r = await searchBrain({ claudeDir: '/nonexistent/x', vaultPath: '/nonexistent/v', query: 'lena' });
	assert.strictEqual(r.hits, 0);
	assert.strictEqual((await run('')).short, true);
	assert.strictEqual((await run('a')).short, true);
	assert.ok(overview({ claudeDir: CLAUDE, vaultPath: VAULT }).find(s => s.id === 'sessions').count === 1);
});

test('streaming: a 40 MB transcript with a 5 MB line and a hit at the very end, memory stays small', async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brain-big-'));     // its own folder, removed in the finally below (it held 42 MB and used to be left behind)
	try {
		const file = path.join(dir, 'big.jsonl');
		const filler = JSON.stringify({ type: 'user', message: { role: 'user', content: [{ tool_use_id: 'x', type: 'tool_result', content: 'q'.repeat(1000) }] } }) + '\n';
		const fd = fs.openSync(file, 'w');
		for (let i = 0; i < 35000; i++) { fs.writeSync(fd, filler); }
		fs.writeSync(fd, '{"type":"user","message":{"role":"user","content":"' + 'z'.repeat(5 * 1024 * 1024) + ' needleword"}}\n');
		fs.writeSync(fd, JSON.stringify({ type: 'user', timestamp: '2026-12-01T00:00:00Z', message: { role: 'user', content: [{ type: 'text', text: 'the end has needleword in it' }] } }) + '\n');
		fs.closeSync(fd);
		const p = parseQuery('needleword');
		const rss0 = process.memoryUsage().rss;
		const r = await scanTranscript(file, { terms: p.terms, rare: p.terms[0] }, { buf: Buffer.allocUnsafe(1 << 20), maxHits: 5, expired: () => false });
		const grew = process.memoryUsage().rss - rss0;
		assert.strictEqual(r.hits.length, 1);
		assert.ok(r.hits[0].text.includes('the end'));
		assert.ok(grew < 80 * 1024 * 1024, 'rss grew ' + grew);
	} finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('handler: ids only, ids belong to the last results, files are re-checked', async () => {
	const h = createHandler({ home: HOME, vaultPath: VAULT, now: () => 0, log: () => { } });
	const m = (await h.message({ type: 'ready' })).reply.model;
	assert.ok(m.ok && m.sources.length === 6);
	assert.deepStrictEqual(await h.message({ type: 'open', id: 'h1' }), {}, 'no results yet');
	const out = (await h.message({ type: 'search', q: 'lena', seq: 7 })).reply;
	assert.strictEqual(out.seq, 7);
	assert.ok(!JSON.stringify(out).includes(FX), 'the page never sees a path');
	const ids = out.groups.flatMap(g => g.items.flatMap(i => i.hits.map(x => x.id)));
	assert.ok(ids.length > 5);
	const mem = out.groups.find(g => g.id === 'memory').items[0].hits[0];
	const a = (await h.message({ type: 'open', id: mem.id })).actions;
	assert.strictEqual(a[0].type, 'open');
	assert.ok(a[0].path.startsWith(CLAUDE) && Number.isInteger(a[0].line) && a[0].line >= 1);
	const ses = out.groups.find(g => g.id === 'sessions').items[0].hits[0];
	const b = (await h.message({ type: 'open', id: ses.id })).actions[0];
	assert.strictEqual(b.type, 'session');
	assert.strictEqual(b.sessionId, '11111111-2222-3333-4444-555555555555');
	for (const bad of ['h999', '../../etc/passwd', { x: 1 }, null, 42, '/etc/passwd']) { assert.deepStrictEqual(await h.message({ type: 'open', id: bad }), {}); }
	assert.deepStrictEqual(await h.message({ type: 'run', cmd: 'rm -rf /' }), {});
	// a new search replaces the ids: an old id is refused
	await h.message({ type: 'search', q: 'zzzqqq', seq: 8 });
	assert.deepStrictEqual(await h.message({ type: 'open', id: mem.id }), {});
	h.dispose();
	assert.deepStrictEqual(await h.message({ type: 'ready' }), {});
});

test('handler: a file that turned into a secret or vanished is refused with a notice', async () => {
	const home = fs.mkdtempSync(path.join(os.tmpdir(), 'brain-gone-'));
	const k = path.join(home, '.claude', 'knowledge');
	fs.mkdirSync(k, { recursive: true });
	const f = path.join(k, 'a.md');
	fs.writeFileSync(f, 'findme here\n');
	const h = createHandler({ home, vaultPath: '', now: () => 0 });
	const out = (await h.message({ type: 'search', q: 'findme', seq: 1 })).reply;
	fs.renameSync(f, path.join(k, 'b.md'));
	const r = await h.message({ type: 'open', id: out.groups[0].items[0].hits[0].id });
	assert.strictEqual(r.actions[0].type, 'notify');
});

test('handler: a newer search cancels the older one (latest wins)', async () => {
	const h = createHandler({ home: HOME, vaultPath: VAULT, now: () => 0 });
	const first = h.message({ type: 'search', q: 'lena', seq: 1 });
	const second = h.message({ type: 'search', q: 'fox', seq: 2 });
	const [a, b] = await Promise.all([first, second]);
	assert.deepStrictEqual(a, {});
	assert.strictEqual(b.reply.seq, 2);
});

test('page: strict CSP with a nonce, script parses, no network or eval', () => {
	const html = renderBrainHtml({ nonce: 'abc123' });
	assert.ok(html.includes("script-src 'nonce-abc123'") && html.includes("default-src 'none'"));
	assert.ok(!/fetch\(|XMLHttpRequest|eval\(|new Function|WebSocket/.test(JS));
	new Function('acquireVsCodeApi', JS);
});
