'use strict';
// Renders the Away inbox with fixture data (never the real ~/.claude/away). Usage: node scripts/preview-away.js [out.html] [--empty] [--error] [--loading] [--nosummary] [--lockoff] [--light] [--theme=glass|dark|light] [--backdrop]
const fs = require('fs');
const path = require('path');
const { renderAwayHtml } = require('../src/away/awayHtml');
const { makeNonce } = require('../src/home/homeHtml');
const { templateList, STATUS_LABEL } = require('../src/data/away');
const args = process.argv.slice(2);
const T = require('./previewTheme')(args);
const SCRATCH = process.env.VSC_PREVIEW_DIR || require('os').tmpdir();
const out = args.find(a => !a.startsWith('--')) || path.join(SCRATCH, 'away-preview.html');

const mk = (id, title, status, o = {}) => Object.assign({ id, title, template: null, project: '~/Projects/vs-claude', status, statusLabel: STATUS_LABEL[status], created: 'today 13:02', started: '', ended: '', took: '', error: '', reason: '', unseen: false, web: false, branch: '', prompt: 'Look at the failing contact form and fix it. Run the tests.', endedAt: 0, createdAt: 0 }, o);
const jobs = args.includes('--empty') ? [] : [
	mk('261204-1740-a1b2', 'Fix the contact form losing the phone number', 'done', { template: 'fix', project: '~/my-site/site', ended: 'today 17:40', started: 'today 17:12', took: '28 min', unseen: true, branch: 'away/261204-1740-a1b2' }),
	mk('261204-1705-c3d4', 'Research: how Dutch bakeries get found on Google Maps', 'done', { template: 'research', project: '', web: true, ended: 'today 17:05', started: 'today 16:50', took: '15 min', unseen: true }),
	mk('261204-1650-e5f6', 'Audit the demo project', 'failed', { project: '~/Projects/demo-project', error: 'Stopped: 5-hour usage reached 95 %', ended: 'today 16:50', started: 'today 16:20', took: '30 min', unseen: true }),
	mk('261204-1800-0a0b', 'Framer: copy the bakery template for a florist', 'running', { project: '', web: true, started: 'today 18:01', took: '7 min' }),
	mk('261204-1759-1c1d', 'SEO check of example.com', 'running', { project: '', web: true, started: 'today 17:59', took: '9 min' }),
	mk('261204-1810-2e2f', 'Draft: article on opening hours for a bakery site', 'waiting-budget', { project: '', reason: '5-hour usage is at 91 %', created: 'today 18:10' }),
	mk('261204-1812-3a3b', 'Keep going', 'queued', { project: '', created: 'today 18:12' }),
	mk('261203-0900-4c4d', 'Fix the footer on mobile', 'kept', { ended: 'yesterday 09:40' }),
	mk('261203-0800-5e5f', 'Research on invoice wording', 'dropped', { ended: 'yesterday 08:30' }),
];
const model = args.includes('--empty') ? null : {
	at: 0, summary: { show: !args.includes('--nosummary') && !args.includes('--empty'), done: 2, needYou: 2, failed: 1, blocked: 1 }, templates: templateList(),
	projects: [{ id: 'p0', label: '~/Projects/vs-claude' }, { id: 'p1', label: '~/my-site/site' }, { id: 'p2', label: '~/Projects/demo-project' }],
	gates: { budget: { ok: true, text: '5-hour usage 77 %', pct: 77 }, memory: { ok: true, text: '9.8 GB memory free' }, runner: { ok: true, text: 'Runner checks every 5 min' } },
	counts: { running: 2, review: 3, waiting: 2 }, badge: 3, settings: { startOnLock: !args.includes('--lockoff'), locked: false, lockKnown: true }, jobs,
};
const emptyModel = { at: 0, summary: { show: false, done: 0, needYou: 0 }, templates: templateList(), projects: [{ id: 'p0', label: '~/Projects/vs-claude' }], gates: { budget: { ok: false, text: 'Usage data is older than 30 minutes', pct: null }, memory: { ok: true, text: '9.8 GB memory free' }, runner: { ok: false, text: 'Runner is not installed: queued jobs will not start' } }, counts: { running: 0, review: 0, waiting: 0 }, badge: 0, settings: { startOnLock: true, locked: false, lockKnown: true }, jobs: [] };
const m = model || emptyModel;
const REPORT = '# Fix the contact form losing the phone number\n\n## What I did\nFound that the form reset handler cleared every field before the value was saved. Moved the save first and added a test.\n\n## What to check\nOpen the contact page, type a phone number, reload: the number should stay. Run npm test (12 passed).\n\n## Changes on the branch away/261204-1740-a1b2\n 3 files changed, 21 insertions(+), 4 deletions(-)\n';
const FILES = [{ n: 0, path: 'src/components/ContactForm.js', add: 14, del: 3, binary: false, status: 'M' }, { n: 1, path: 'test/contact.test.js', add: 6, del: 0, binary: false, status: 'A' }, { n: 2, path: 'src/old-form.js', add: 0, del: 1, binary: false, status: 'D' }];
const DIFF = '@@ -12,7 +12,9 @@ export function save(form) {\n   const data = new FormData(form);\n-  form.reset();\n   store.set("contact", Object.fromEntries(data));\n+  form.reset();\n+  restorePhone(form, data.get("phone"));\n   return data;\n }\n';
const failure = args.includes('--error') ? 'The away folder could not be read (permission denied).' : '';
const send = o => `window.postMessage(${JSON.stringify(o).replace(/</g, '\\u003c')}, '*');`;
const preamble = `(function () {
  var state;
  window.acquireVsCodeApi = function () { return {
    getState: function () { return state; }, setState: function (s) { state = s; },
    postMessage: function (m) {
      window.__sent = (window.__sent || []).concat([m]);
      if (m.type === 'ready' || m.type === 'refresh') { ${args.includes('--loading') ? '' : failure ? send({ type: 'error', message: failure }) : send({ type: 'model', model: m })} }
      if (m.type === 'report') { ${send({ type: 'report', id: '261204-1740-a1b2', text: REPORT, badge: 2 })} }
      if (m.type === 'files') { ${send({ type: 'files', id: '261204-1740-a1b2', files: FILES })} }
      if (m.type === 'file') { ${send({ type: 'file', id: '261204-1740-a1b2', n: 0, text: DIFF, binary: false, truncated: false })} }
    } }; };
})();`;
const dark = fs.readFileSync(path.join(__dirname, 'previewTheme.js'), 'utf8') ? '' : '';
fs.writeFileSync(out, renderAwayHtml({ nonce: makeNonce(), extraCss: T.css(undefined), preamble: T.pre + preamble, motion: T.motion }));
console.log('wrote', out, 'jobs', m.jobs.length);
