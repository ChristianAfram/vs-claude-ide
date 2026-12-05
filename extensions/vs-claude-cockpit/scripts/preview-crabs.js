#!/usr/bin/env node
'use strict';
// Renders the Crab army screen with DEMO data to an HTML file for screenshots (nothing real is read).
// Usage: node scripts/preview-crabs.js [out.html] [--empty] [--theme=glass|dark|light] [--motion=rich|subtle|off]
const fs = require('fs');
const path = require('path');
const { renderCrabHtml } = require('../src/crabs/crabHtml');
const { makeNonce } = require('../src/home/homeHtml');

const args = process.argv.slice(2);
const T = require('./previewTheme')(args);
const out = args.find(a => !a.startsWith('--')) || path.join(process.env.VSC_PREVIEW_DIR || require('os').tmpdir(), 'crab-army-preview.html');
const MIN = 60000;

const crab = (id, status, tool, runMin, used, extra) => Object.assign({
	id, kind: 'main', status, reason: status === 'done' ? 'Turn finished' : '', name: '', role: '', tool, model: 'claude-sonnet-5-5',
	runMs: runMin * MIN, idleMs: 4000, tokens: used ? used + 3200 : null, context: used ? { used, window: 200000, pct: Math.round(100 * used / 200000) } : null, toolCalls: 40, spawned: 0,
}, extra || {});
const sub = (id, name, role, status, tool, runMin, used, extra) => crab(id, status, tool, runMin, used, Object.assign({ kind: 'sub', name, role }, extra || {}));

function fixture() {
	const formations = [
		{ id: 's1', project: '~/Projects/demo-shop', title: 'Build the cart page and its tests', main: crab('s1', 'working', { name: 'Task', target: 'Write cart styles' }, 42, 118000, { reason: 'Waiting for its subagents' }), subs: [
			sub('a1', 'Write cart tests', 'builder', 'working', { name: 'Bash', target: 'node --test test/cart.test.js' }, 6.5, 41000),
			sub('a2', 'Write cart styles', 'builder', 'working', { name: 'Edit', target: 'src/cart.css' }, 5.2, 27000),
			sub('a3', 'Review the checkout flow', 'reviewer', 'done', { name: 'Grep', target: 'checkout' }, 3, 63000),
			sub('a4', 'Update the price table', 'builder', 'failed', { name: 'Bash', target: 'npm run build' }, 2.1, 19000, { reason: 'Last call failed' }),
		] },
		{ id: 's2', project: '~/Projects/notes-app', title: 'Fix the tag colours', main: crab('s2', 'waiting', { name: 'Write', target: 'src/tags.rs' }, 17, 76000, { reason: 'Waiting for permission' }), subs: [] },
		{ id: 's3', project: '~/my-site', title: 'Price sweep before the offer goes out', main: crab('s3', 'working', { name: 'Read', target: 'content/prices.md' }, 128, 171000), subs: [
			sub('b1', 'Check the terms page', 'researcher', 'working', { name: 'WebSearch', target: 'KvK terms template' }, 1.4, 12000),
		] },
		{ id: 's4', project: '~/Projects/vs-claude', title: 'Crab army prototype', main: crab('s4', 'done', { name: 'Bash', target: 'git push -u origin crab-army' }, 96, 142000), subs: [] },
		{ id: 's5', project: '~/Projects/demo-project', title: 'Hero spacing', main: crab('s5', 'failed', { name: 'Edit', target: 'hero.css' }, 8, 30000, { reason: 'API error' }), subs: [] },
	];
	return { at: Date.now(), formations, summary: { crabs: 10, sessions: 5, working: 5, waiting: 1, done: 2, failed: 2 } };
}

let model = fixture();
if (args.includes('--empty')) { model = { at: Date.now(), formations: [], summary: { crabs: 0, sessions: 0, working: 0, waiting: 0, done: 0, failed: 0 } }; }
const json = JSON.stringify(model).replace(/</g, '\\u003c');
const preamble = `(function () {
  var state, base = ${json};
  window.acquireVsCodeApi = function () { return {
    getState: function () { return state; }, setState: function (s) { state = s; },
    postMessage: function (m) { window.__sent = (window.__sent || []).concat([m]); if (m.type === 'ready' || m.type === 'refresh') { window.postMessage({ type: 'model', model: base }, '*'); } } }; };
})();`;
fs.writeFileSync(out, renderCrabHtml({ nonce: makeNonce(), extraCss: T.css(), preamble: T.pre + preamble, motion: T.motion }));
console.log('wrote', out, `crabs ${model.summary.crabs}`);
