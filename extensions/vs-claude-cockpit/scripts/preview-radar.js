'use strict';
// Renders the Agent radar screen to an HTML file for screenshots.
// Usage: node scripts/preview-radar.js [out.html] [--real] [--empty] [--low] [--crit] [--theme=glass|dark|light] [--backdrop] [--motion=rich|subtle|off]
//   default: a fixture model (a busy PC); --real: one real snapshot of this PC through the real handler (reads /proc and ~/.claude, writes nothing).
// The preview replies to `ready` and `refresh` with the same model and fakes the answer to `stop` (nothing is ever stopped here).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { renderRadarHtml } = require('../src/radar/radarHtml');
const { makeNonce } = require('../src/home/homeHtml');

const args = process.argv.slice(2);
const T = require('./previewTheme')(args);
const SCRATCH = process.env.VSC_PREVIEW_DIR || require('os').tmpdir();
const out = args.find(a => !a.startsWith('--')) || path.join(SCRATCH, 'radar-preview.html');
const GB = 1024 ** 3, MB = 1024 ** 2;

function fixture() {
	const total = 15.5 * GB;
	const claude = [
		{ id: 'p7284', kind: 'claude', pid: 7284, title: 'Build the Agent radar screen', project: '~/Projects/vs-claude', state: 'working', stateLabel: 'Working', rss: 1.31 * GB, helpers: 6, cpu: 38, ageSec: 3 * 3600 + 14 * 60, idleSec: 2,
			tool: { name: 'Edit', file: '~/Projects/vs-claude/extensions/vs-claude-cockpit/src/radar/radarHtml.js', hint: '', hidden: false }, session: { projectDir: 'x', sessionId: 'y' },
			subagents: [
				{ id: 'a1', desc: 'Away inbox screen', kind: 'builder', ageSec: 4, working: true, tool: { name: 'Bash', file: '', hint: 'node --test test/away.test.js' } },
				{ id: 'a2', desc: 'Focus screen', kind: 'builder', ageSec: 9, working: true, tool: { name: 'Write', file: '~/Projects/vs-claude/extensions/vs-claude-cockpit/src/focus/focusHtml.js', hint: '' } },
				{ id: 'a3', desc: 'Ask my brain screen', kind: 'builder', ageSec: 71, working: false, tool: { name: 'Grep', file: '', hint: 'scanSession' } },
			], canStop: false, protectedReason: 'This is the window you are using' },
		{ id: 'p32685', kind: 'claude', pid: 32685, title: 'Notes App: fix the tag colours', project: '~/Projects/notes-app', state: 'working', stateLabel: 'Working', rss: 640 * MB, helpers: 2, cpu: 12, ageSec: 52 * 60, idleSec: 6,
			tool: { name: 'Read', file: '~/Projects/notes-app/src/tags.rs', hint: '', hidden: false }, session: { projectDir: 'x', sessionId: 'z' }, subagents: [], canStop: true, protectedReason: '' },
		{ id: 'p41002', kind: 'claude', pid: 41002, title: 'my-site: price sweep before the offer goes out', project: '~/my-site', state: 'active', stateLabel: 'Active', rss: 505 * MB, helpers: 1, cpu: 1, ageSec: 5 * 3600 + 8 * 60, idleSec: 74,
			tool: { name: 'Grep', file: '', hint: 'Start from €', hidden: false }, session: { projectDir: 'x', sessionId: 'w' }, subagents: [], canStop: true, protectedReason: '' },
		{ id: 'p29110', kind: 'claude', pid: 29110, title: 'Framer practice: hero spacing', project: '~/Projects/demo-project', state: 'idle', stateLabel: 'Idle', rss: 412 * MB, helpers: 0, cpu: 0, ageSec: 26 * 3600, idleSec: 41 * 60,
			tool: { name: 'AskUserQuestion', file: '', hint: 'Which spacing do you like?', hidden: false }, session: { projectDir: 'x', sessionId: 'v' }, subagents: [], canStop: true, protectedReason: '' },
	];
	const away = [
		{ id: 'aj1', kind: 'away', title: 'Tidy the lead list and fix duplicates', project: '~/my-site', state: 'working', stateLabel: 'Running', rss: 1.12 * GB, memMax: 3 * GB, cpu: 64, ageSec: 18 * 60, branch: 'away/aj1', scope: 'away-aj1.scope', tool: null, subagents: [], canStop: true, protectedReason: '' },
		{ id: 'aj2', kind: 'away', title: 'Write the monthly SEO report for the bakery', project: 'No project', state: 'waiting', stateLabel: 'Waiting for memory', rss: null, memMax: null, cpu: null, ageSec: null, branch: '', scope: '', tool: null, subagents: [], canStop: false, protectedReason: '' },
	];
	const scopes = [
		{ id: 'svs-claude-typecheck.scope', kind: 'scope', scope: 'vs-claude-typecheck.scope', title: 'vs-claude-typecheck', project: 'pnpm run typecheck-client', state: 'working', stateLabel: 'Running', rss: 4.1 * GB, memMax: 5 * GB, cpu: 310, ageSec: 94, tool: null, subagents: [], canStop: true, protectedReason: '' },
		{ id: 'svsc-test-app.scope', kind: 'scope', scope: 'vsc-test-app.scope', title: 'vsc-test-app', project: 'electron --disable-gpu --user-data-dir /tmp/t1', state: 'working', stateLabel: 'Running', rss: 880 * MB, memMax: 2 * GB, cpu: 9, ageSec: 400, tool: null, subagents: [], canStop: false, protectedReason: 'This is the VS claude app: close it from its own window' },
	];
	const cards = [...claude, ...away, ...scopes];
	const agentsRss = claude.reduce((s, c) => s + c.rss, 0), jobsRss = [...away, ...scopes].reduce((s, c) => s + (c.rss || 0), 0);
	const avail = args.includes('--crit') ? 1.4 * GB : args.includes('--low') ? 3.2 * GB : 5.6 * GB;
	const used = total - avail;
	return {
		at: Date.now(),
		host: { total, avail, used, usedPct: Math.round(100 * used / total), agentsRss, jobsRss, otherRss: used - agentsRss - jobsRss, swapTotal: 8 * GB, swapUsed: 0.5 * GB, load1: 3.42, load5: 2.9, cores: 12, cpuPct: 41, cpuHistory: Array.from({ length: 60 }, (_, i) => Math.round(Math.max(4, Math.min(96, 38 + 26 * Math.sin(i / 5) + 14 * Math.sin(i / 1.7) + (i > 50 ? 12 : 0))))), level: args.includes('--crit') ? 'crit' : args.includes('--low') ? 'warn' : 'ok' },
		cards, summary: { agents: 4, working: 2, subagents: 3, jobs: 2, scopes: 2 },
	};
}

async function realModel() {
	const { createHandler } = require('../src/radar/handler');
	const h = createHandler({ home: os.homedir(), now: Date.now });
	const m = await h.model();
	return m;
}

(async () => {
	let model = args.includes('--real') ? await realModel() : fixture();
	if (args.includes('--empty')) { model = Object.assign({}, model, { cards: [], summary: { agents: 0, working: 0, subagents: 0, jobs: 0, scopes: 0 }, host: Object.assign({}, model.host, { agentsRss: 0, jobsRss: 0, otherRss: model.host.used }) }); }
	const json = JSON.stringify(model).replace(/</g, '\\u003c');
	const preamble = `(function () {
  var state, jitter = 0;
  var base = ${json};
  window.acquireVsCodeApi = function () { return {
    getState: function () { return state; }, setState: function (s) { state = s; },
    postMessage: function (m) {
      window.__sent = (window.__sent || []).concat([m]);
      if (m.type === 'ready' || m.type === 'refresh') { window.postMessage({ type: 'model', model: base }, '*'); }
      if (m.type === 'stop') { setTimeout(function () { window.postMessage({ type: 'stopResult', id: m.id, ok: true, message: 'Stop sent (preview: nothing was stopped).' }, '*'); }, 400); }
    } }; };
})();`;
	fs.writeFileSync(out, renderRadarHtml({ nonce: makeNonce(), extraCss: T.css(), preamble: T.pre + preamble, motion: T.motion }));
	console.log('wrote', out, `cards ${model.cards.length}`);
})();
