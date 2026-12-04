'use strict';
// Renders the Focus screen with fixture data (a temp vault under the scratchpad, never the real one).
// Usage: node scripts/preview-focus.js [out.html] [--now HH:MM] [--loading] [--win] [--noplan] [--error] [--theme=glass|dark|light] [--backdrop] [--motion=off]
// Messages from the page are answered by a stub: done -> next task after 150 ms, skip -> next task, step -> a fixed first step after 700 ms.
const fs = require('fs');
const path = require('path');
const { renderFocusHtml } = require('../src/focus/focusHtml');
const { makeNonce } = require('../src/home/homeHtml');
const { buildFocus, skipKey } = require('../src/data/focus');

const args = process.argv.slice(2);
const T = require('./previewTheme')(args);
const SCRATCH = process.env.VSC_PREVIEW_DIR || require('os').tmpdir();
const val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : ''; };
const out = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--now') || path.join(SCRATCH, 'focus-preview.html');
const [hh, mm] = (val('--now') || '14:50').split(':').map(Number);
const now = new Date(2026, 11, 4, hh, mm).getTime();

const vault = fs.mkdtempSync(path.join(SCRATCH, 'focus-vault-'));
const put = (name, body) => { const f = path.join(vault, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
const box = (d, s) => `- [${d ? 'x' : ' '}] ${s}`;
const win = args.includes('--win'), noplan = args.includes('--noplan');
const plan = [
	[1, '**14:00 · 20 min** · Look at the website pictures, old next to new'], [1, '**14:30 · 15 min** · Three choices, by click'],
	[0, '**14:55 · 20 min** · Read the new article two, then send it to Lena for a Dutch check'], [0, '**15:15 · 30 min** · Call Lena about the three PDFs and their free hours'],
	[0, 'Pictures of the new home, packages, About and sample pages'], [0, 'Draft of the one-page deal, only if you say yes'],
];
if (!noplan) { put('Plan 2026-12-04.md', ['# Friday 4 December', '', ...plan.map(([d, s]) => box(win || d, s)), ''].join('\n')); }
put('Competitor review.md', ['# Competitor review', box(false, 'A page about the two of you, with photos'), box(false, 'Reviews block on the home page, three real quotes')].join('\n'));

const skipped = new Set();
const m0 = buildFocus({ vaultDir: vault, now }).model;
const first = buildFocus({ vaultDir: vault, now });
let m1 = m0;
if (m0.state === 'task') {
	// the model after Done: tick the first open line in a throwaway copy of the plan
	const f = path.join(vault, 'Plan 2026-12-04.md');
	const keep = fs.readFileSync(f, 'utf8');
	fs.writeFileSync(f, keep.replace('- [ ] **14:55', '- [x] **14:55'));
	m1 = buildFocus({ vaultDir: vault, now }).model;
	fs.writeFileSync(f, keep);
}
const failure = args.includes('--error') ? 'The vault could not be read (permission denied).' : '';
const initial = args.includes('--loading') ? null : failure ? { ok: false, state: 'error', error: 'failed', message: failure } : m0;
const j = o => JSON.stringify(o).replace(/</g, '\\u003c');
const preamble = `(function () {
  var state;
  window.acquireVsCodeApi = function () { return {
    getState: function () { return state; }, setState: function (s) { state = s; },
    postMessage: function (m) {
      window.__sent = (window.__sent || []).concat([m]);
      if (m.type === 'ready' && ${j(initial)}) { window.postMessage({ type: 'model', model: ${j(initial)} }, '*'); }
      if (m.type === 'done') { setTimeout(function () { window.postMessage({ type: 'doneResult', id: m.id, ok: true, model: ${j(m1)} }, '*'); }, 150); }
      if (m.type === 'skip') { setTimeout(function () { window.postMessage({ type: 'model', skipped: true, model: ${j(m1)} }, '*'); }, 50); }
      if (m.type === 'step') { setTimeout(function () { window.postMessage({ type: 'stepResult', id: m.id, ok: true, step: 'Open the draft email and write the greeting line to Lena.' }, '*'); }, 700); }
    } }; };
})();`;
fs.writeFileSync(out, renderFocusHtml({ nonce: makeNonce(), extraCss: T.css(), preamble: T.pre + preamble, motion: T.motion }));
console.log('wrote', out, initial && initial.ok ? initial.state : '');
