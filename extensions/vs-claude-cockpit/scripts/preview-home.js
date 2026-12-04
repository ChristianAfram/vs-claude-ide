'use strict';
// Renders the Home page with fixture data and fixed dark Claude colours, for a screenshot in a plain browser.
// Usage: node scripts/preview-home.js [out.html] [--stale] [--black] [--celebrate] [--now HH:MM]   (default now 14:50)
const fs = require('fs');
const path = require('path');
const { renderHomeHtml, makeNonce } = require('../src/home/homeHtml');
const { buildHome } = require('../src/data/home');

const args = process.argv.slice(2);
if (args.includes('--black') && !args.some(a => a.startsWith('--theme='))) { args.push('--theme=dark'); }
const T = require('./previewTheme')(args);
const SCRATCH = process.env.VSC_PREVIEW_DIR || require('os').tmpdir();
const out = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--now') || path.join(SCRATCH, 'home-preview.html');
const stale = args.includes('--stale');
const nowArg = args.indexOf('--now');
const [hh, mm] = (nowArg >= 0 ? args[nowArg + 1] : '14:50').split(':').map(Number);

const FX = path.join(__dirname, '..', 'test', 'fixtures');
const now = new Date(2026, 11, 4, hh, mm).getTime();

// Fresh usage file (3 min old, 5 h window resets in 2 h 10 min) unless --stale; the fixture file is old on purpose.
let usagePath;
if (!stale) {
	usagePath = path.join(SCRATCH, 'preview-usage.json');
	fs.writeFileSync(usagePath, JSON.stringify({
		at: Math.floor(now / 1000) - 180, five_hour_pct: 42, five_hour_resets_at: String(Math.floor(now / 1000) + 130 * 60),
		seven_day_pct: '78', seven_day_resets_at: String(Math.floor(now / 1000) + 26 * 3600),
	}));
}
const model = buildHome({ claudeDir: path.join(FX, 'claude'), vaultDir: path.join(FX, 'vault-home'), usagePath, now });
if (args.includes('--claude')) { model.claudeRunning = 3; }   // the "Claude: N running" chip on the Today card
// Pad sessions to seven so the card list looks real.
const base = model.sessions[0];
while (model.sessions.length < 7) {
	const i = model.sessions.length;
	model.sessions.push({
		...base, id: `fixture-${i}`, projectName: ['my-site', 'demo-project', '~'][i % 3],
		title: ['Plan the week with the vault', 'Fix the label spacing on the offer page', 'Review the new article draft', 'Check the usage numbers'][i % 4],
		when: ['2 h ago', 'yesterday', 'Dec 2'][i % 3],
	});
}

const vars = `:root { --vscode-editor-background:#1b1b1a; --vscode-sideBar-background:#21211f; --vscode-foreground:#e8e6e3;
 --vscode-descriptionForeground:#9a9792; --vscode-button-background:#d97757; --vscode-widget-border:#2e2d2b; --vscode-focusBorder:#d97757;
 --vscode-list-hoverBackground:#2a2927; --vscode-errorForeground:#f48771; --vscode-editorWarning-foreground:#cca700;
 --vscode-button-secondaryBackground:#2f2e2c; --vscode-button-secondaryForeground:#e8e6e3; --vscode-button-secondaryHoverBackground:#3a3936;
 --vscode-font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }\n`;
// --celebrate: a second model arrives 1.2 s later with one task fewer (a task was ticked), so Clawd shows its happy mood.
const second = Object.assign({}, model, { tasks: model.tasks.slice(1) });
const again = args.includes('--celebrate') ? `setTimeout(function () { window.postMessage({ type: 'model', model: ${JSON.stringify(second).replace(/</g, '\\u003c')} }, '*'); }, 1200);` : '';
const preamble = `window.__homeNow = ${now}; window.acquireVsCodeApi = function () { return { postMessage: function (m) { if (m.type === 'ready') { ${again} window.postMessage({ type: 'model', model: ${JSON.stringify(model).replace(/</g, '\\u003c')} }, '*'); } } }; };`;
const black = vars.replace('#1b1b1a', '#000000').replace('#21211f', '#0b0b0b').replace('#2e2d2b', '#1f1f1e').replace('#2a2927', '#141414') + ':root { --vscode-descriptionForeground:#8a8782; }\n';
fs.writeFileSync(out, renderHomeHtml({ nonce: makeNonce(), extraCss: T.css(args.includes('--black') ? black : vars), preamble: T.pre + preamble, motion: T.motion }));
console.log('wrote', out);
