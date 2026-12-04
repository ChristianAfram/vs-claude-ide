'use strict';
// Renders the Tasks board with fixture data (a temp vault under the scratchpad, never the real one) and fixed dark Claude colours.
// Usage: node scripts/preview-tasks.js [out.html] [--now HH:MM] [--loading] [--empty] [--alldone] [--error] [--novault]
// The page's toggle and add messages are answered by a stub (ok after 150 ms), so clicking a box shows the real animation.
const fs = require('fs');
const path = require('path');
const { renderTasksHtml } = require('../src/tasks/tasksHtml');
const { makeNonce } = require('../src/home/homeHtml');
const { buildBoard } = require('../src/data/tasks');

const args = process.argv.slice(2);
const T = require('./previewTheme')(args);
const SCRATCH = process.env.VSC_PREVIEW_DIR || require('os').tmpdir();
const val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : ''; };
const out = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--now') || path.join(SCRATCH, 'tasks-preview.html');
const [hh, mm] = (val('--now') || '14:50').split(':').map(Number);
const now = new Date(2026, 11, 4, hh, mm).getTime();

const vault = fs.mkdtempSync(path.join(SCRATCH, 'tasks-vault-'));
const put = (name, body, ageMin = 0) => {
	const f = path.join(vault, name);
	fs.mkdirSync(path.dirname(f), { recursive: true });
	fs.writeFileSync(f, body);
	const t = new Date(now - ageMin * 60000);
	fs.utimesSync(f, t, t);
};
const box = (done, s) => `- [${done ? 'x' : ' '}] ${s}`;
const allDone = args.includes('--alldone');
if (!args.includes('--empty')) {
	const plan = [
		['**14:00 · 20 min** · Look at the website pictures, old next to new. Say yes or no per part', 1],
		['**14:20 · 10 min** · Look at Aegean, Aurelia and Sakura before and after. Say yes or no', 1],
		['**14:30 · 15 min** · Three choices, by click', 0],
		['**14:45 · 10 min** · Break', 0],
		['**14:55 · 20 min** · Read the new article two. Then Lena gets it for a Dutch check', 0],
		['**15:15 · 30 min** · Call Lena: the three PDFs, their free hours, and the sentence about their work', 0],
		['**15:45 · 30 min** · With Lena: write 10 names you both know who could need a website', 0],
		['**16:15 · 15 min** · Pick the first 3 and who speaks to them, and when', 0],
		['Finish and check the website fixes, then publish the truth and bug fixes', 1],
		['Pictures of the new home, packages, About and sample pages', 1],
		['Zena Malke: badge line out, checked live', 1],
		['Three coded demos ready to publish', 0],
		['Competitor comparison finished', 1],
		['One card list of all points, best first', 0],
		['Article two rewritten with the selling skill', 1],
		['Draft of the one-page deal, only if you say yes', 0],
		['**13:30 · 15 min** · Morning check of the live site', 1],
	];
	put('Plan 2026-12-04.md', ['# Friday 4 December', '', '## Your part', ...plan.map(([s, d]) => box(allDone || d, s)), '', '## Not tomorrow', '- Rebuilding the seven Framer demos', ''].join('\n'), 2);
	put('Competitor review.md', ['# Competitor review', ...[
		'1. Headline with a benefit and a place instead of the name · *small*',
		'2. A page about the two of you, with photos · *small to medium, needs you and Lena*',
		'3. Package table: what each price includes, and how many days · *medium*',
		'4. Reviews block on the home page, three real quotes · *small*',
	].map(s => box(false, s))].join('\n'), 40);
	put('Website rebuild plan.md', ['# Rebuild', box(false, '**1. Framer:** Home, Packages and one town page; light and dark; phone and desktop'), box(false, '**2. Base in code:** colours for light and dark, the switch, two fonts, menu, footer as a full list of pages'), box(false, '**3. Pages:** Home, Packages, four package pages, Free sample (+ form), About us with launch offer'), box(true, '**0. Decide:** coded or Framer first')].join('\n'), 300);
	put('Studio agency.md', ['# Studio agency', box(false, 'Sam: pick the password and put two values in Vercel'), box(true, 'Departments written'), box(true, 'Board built and tested (not online yet)')].join('\n'), 600);
	put('Home.md', ['# Home', '> ' + box(false, 'Friday 4 Dec, 14:00: [[Plan 2026-12-04]]'), '> ' + box(false, 'Bildora template is filled, open it in Framer and scroll through')].join('\n'), 20);
	put('Lead list.md', ['# Leads', box(false, 'Call the bakery in Harbourtown about the sample'), box(false, 'Send the offer sheet to the two garages')].join('\n'), 2000);
	put('SEO pass.md', ['# SEO', box(false, 'Connect Search Console through DNS'), box(false, 'Fill in the Google profile hours')].join('\n'), 3000);
	put('Decisions.md', ['# Decisions', box(true, 'Prices set, terms 1.7')].join('\n'), 4000);
	put('VS claude/Tasks.md', ['# VS claude tasks', '', '- [ ] Order business cards (added 2026-12-04)', '- [ ] Ask the accountant about the VAT form (added 2026-12-03)',
		'- [ ] Log in to Vercel and paste the two values (from Claude · added 2026-12-04) ^o-4b7e21', '- [ ] Pick the logo direction, A or B (from Claude · added 2026-12-04) ^o-9c02ad'].join('\n'), 5);
	// Claude's own log: tasks with ^id tails, as vsc-task writes them
	const cl = (done, text, session, hhmm, id) => `- [${done ? 'x' : ' '}] ${text} (claude · ${session} · added 2026-12-04 ${hhmm}) ^c-${id}`;
	put('VS claude/Claude.md', ['# Claude tasks', '',
		cl(false, 'Rebuild the Tasks screen with a Claude column', 'Tasks board integration', '14:05', '3f9a1b'),
		cl(false, 'Write the Dutch article on opening hours for the bakery site', 'Article two rewrite', '13:40', '7a1c9e'),
		cl(false, 'Check Zena Malke badge line on the live site', 'Morning check', '13:32', 'b20e44'),
		cl(false, 'Fix the Open column width at 1100 px', 'Tasks board integration', '14:22', '5d8830'),
		cl(true, 'Checked every price against the terms', 'Competitor review', '10:12', '0e6a12'),
		cl(true, 'Seven demo pictures edited and exported', 'Template pictures', '09:30', 'c41b77'), ''].join('\n'), 3);
}
let model = args.includes('--loading') ? null : buildBoard({ vaultDir: args.includes('--novault') ? path.join(vault, 'nope') : vault, now });
if (model && model.ok && !args.includes('--empty')) {
	// as if ticked through the board earlier today
	const t = buildBoard({ vaultDir: vault, now, ticks: [{ path: path.join(vault, 'Studio agency.md'), body: 'Board built and tested (not online yet)' }] });
	model = t;
}
// A second board for the live frame: Claude ticks one task and adds another (the page is told by the stub below, see window.__live)
let live = null;
if (model && model.ok && !args.includes('--empty')) {
	const f = path.join(vault, 'VS claude', 'Claude.md');
	const keep = fs.readFileSync(f, 'utf8');
	const next = keep.replace('- [ ] Write the Dutch article', '- [x] Write the Dutch article') + `- [ ] Publish the second article after the Dutch check (claude · Article two rewrite · added 2026-12-04 14:51) ^c-d3a0f5\n`;
	fs.writeFileSync(f, next);
	live = buildBoard({ vaultDir: vault, now: now + 60000, ticks: [{ path: path.join(vault, 'Studio agency.md'), body: 'Board built and tested (not online yet)' }] });
	fs.writeFileSync(f, keep);
}
const failure = args.includes('--error') ? 'The vault could not be read (permission denied).' : '';

const vars = `:root { --vscode-editor-background:#1b1b1a; --vscode-sideBar-background:#21211f; --vscode-foreground:#e8e6e3;
 --vscode-descriptionForeground:#9a9792; --vscode-button-background:#d97757; --vscode-widget-border:#2e2d2b; --vscode-focusBorder:#d97757;
 --vscode-list-hoverBackground:#2a2927; --vscode-errorForeground:#f48771; --vscode-editorWarning-foreground:#cca700;
 --vscode-button-secondaryBackground:#2f2e2c; --vscode-button-secondaryForeground:#e8e6e3; --vscode-button-secondaryHoverBackground:#3a3936;
 --vscode-editorWidget-background:#2a2927;
 --vscode-font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }\n`;
const preamble = `(function () {
  var state;
  window.acquireVsCodeApi = function () { return {
    getState: function () { return state; }, setState: function (s) { state = s; },
    postMessage: function (m) {
      window.__sent = (window.__sent || []).concat([m]);
      if (m.type === 'ready') { ${failure ? `window.postMessage({ type: 'error', message: ${JSON.stringify(failure)} }, '*');` : model ? `window.postMessage({ type: 'model', model: ${JSON.stringify(model).replace(/</g, '\\u003c')} }, '*');` : ''} }
      if (m.type === 'ready') { ${live ? `window.__live = function () { window.postMessage({ type: 'model', model: ${JSON.stringify(live).replace(/</g, '\\u003c')} }, '*'); };` : ''} }
      if (m.type === 'toggle') { setTimeout(function () { window.postMessage({ type: 'toggleResult', id: m.id, ok: ${args.includes('--refuse') ? 'false, message: "That line changed in the note. The board is up to date again."' : 'true'} }, '*'); }, 150); }
      if (m.type === 'add') { setTimeout(function () { window.postMessage({ type: 'addResult', ok: true }, '*'); }, 100); }
    } }; };
})();`;
fs.writeFileSync(out, renderTasksHtml({ nonce: makeNonce(), extraCss: T.css(vars), preamble: T.pre + preamble, motion: T.motion }));
console.log('wrote', out, model && model.ok ? JSON.stringify(model.counts) + ' progress ' + JSON.stringify(model.progress) : '');
