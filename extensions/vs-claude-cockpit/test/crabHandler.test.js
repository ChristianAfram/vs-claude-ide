'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const T = require('./helpers/tmp');
const { createHandler } = require('../src/crabs/handler');
const { renderCrabHtml, JS, CSS } = require('../src/crabs/crabHtml');

const FX = path.join(__dirname, 'fixtures', 'crab-army');
const NOW = Date.parse('2026-12-05T10:00:00Z');

function home() {
	const h = T.tmp('crab-h-');
	const dir = path.join(h, '.claude', 'projects', '-home-dev-Projects-demo-shop');
	fs.mkdirSync(dir, { recursive: true });
	const f = path.join(dir, 'sess-1.jsonl');
	fs.copyFileSync(path.join(FX, 'main-waiting.jsonl'), f);
	const t = (NOW - 20000) / 1000; fs.utimesSync(f, t, t);
	return h;
}

test('handler: model has no file paths; ready and refresh reply with it', () => {
	const h = createHandler({ home: home(), now: () => NOW });
	const r = h.message({ type: 'ready' });
	assert.strictEqual(r.reply.type, 'model');
	const f = r.reply.model.formations[0];
	assert.deepStrictEqual({ id: f.id, status: f.main.status, file: f.main.file, summary: r.reply.model.summary.waiting }, { id: 'sess-1', status: 'waiting', file: undefined, summary: 1 });
});

test('handler: openSession only for ids from the last model, and only gives names', () => {
	const h = createHandler({ home: home(), now: () => NOW });
	assert.deepStrictEqual(h.message({ type: 'openSession', id: 'sess-1' }), {});
	h.message({ type: 'refresh' });
	assert.deepStrictEqual(h.message({ type: 'openSession', id: 'sess-1' }), { actions: [{ type: 'session', projectDir: '-home-dev-Projects-demo-shop', sessionId: 'sess-1' }] });
	assert.deepStrictEqual(h.message({ type: 'openSession', id: '../../etc/passwd' }), {});
	assert.deepStrictEqual(h.message(null), {});
});

test('page: script and style compile, CSP allows only the nonce, no inline handlers', () => {
	assert.doesNotThrow(() => new vm.Script(JS));
	const html = renderCrabHtml({ nonce: 'abc123' });
	assert.ok(html.includes("script-src 'nonce-abc123'") && !/ on\w+=/.test(html));
	assert.ok(CSS.includes('.s-working .px .whole'));
});
