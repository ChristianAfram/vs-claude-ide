'use strict';
// Renders Ask my brain with real search results and fixed dark Claude colours, for screenshots.
// Usage: node scripts/preview-brain.js [out.html] [--q <text>] [--fixture] [--nores] [--partial] [--busy] [--empty] [--filter <group>]
// Results come from the real handler over the real ~/.claude and vault (or test/fixtures/brain with --fixture).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { renderBrainHtml } = require('../src/brain/brainHtml');
const { makeNonce } = require('../src/home/homeHtml');
const { createHandler } = require('../src/brain/handler');

const args = process.argv.slice(2);
const T = require('./previewTheme')(args);
const SCRATCH = process.env.VSC_PREVIEW_DIR || require('os').tmpdir();
const val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : ''; };
const out = args.find((a, i) => !a.startsWith('--') && !['--q', '--filter'].includes(args[i - 1])) || path.join(SCRATCH, 'brain-preview.html');

const fx = path.join(__dirname, '..', 'test', 'fixtures', 'brain');
const home = args.includes('--fixture') ? path.join(fx, 'home') : os.homedir();
const vaultPath = args.includes('--fixture') ? path.join(fx, 'vault') : path.join(os.homedir(), 'Notes');
const q = args.includes('--empty') ? '' : (val('--q') || 'graphify');

(async () => {
	const handler = createHandler({ home, vaultPath, now: () => Date.now(), log: () => { } });
	const model = (await handler.message({ type: 'ready' })).reply;
	let res = q ? (await handler.message({ type: 'search', q, seq: 1 })).reply : null;
	if (res && args.includes('--partial')) { res.partial = { done: 21, total: 51 }; }
	const vars = `:root { --vscode-editor-background:#1b1b1a; --vscode-sideBar-background:#21211f; --vscode-foreground:#e8e6e3;
 --vscode-descriptionForeground:#9a9792; --vscode-button-background:#d97757; --vscode-widget-border:#2e2d2b; --vscode-focusBorder:#d97757;
 --vscode-list-hoverBackground:#2a2927; --vscode-errorForeground:#f48771; --vscode-editorWarning-foreground:#cca700;
 --vscode-button-secondaryBackground:#2f2e2c; --vscode-button-secondaryForeground:#e8e6e3; --vscode-button-secondaryHoverBackground:#3a3936;
 --vscode-editorWidget-background:#2a2927; --vscode-button-foreground:#ffffff; --vscode-button-hoverBackground:#e08566;
 --vscode-font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }\n`;
	const j = o => JSON.stringify(o).replace(/</g, '\\u003c');
	const preamble = `window.__brainInitial = ${j({ q })};
window.acquireVsCodeApi = function () { return { postMessage: function (m) {
  if (m.type === 'ready') { window.postMessage(${j(model)}, '*'); }
  if (m.type === 'search') { ${args.includes('--busy') ? '' : `window.postMessage(${j(res)}, '*');`} }
} }; };`;
	fs.writeFileSync(out, renderBrainHtml({ nonce: makeNonce(), extraCss: T.css(vars), preamble: T.pre + preamble, motion: T.motion }));
	console.log('wrote', out, res ? `(${res.hits} hits, ${res.ms} ms)` : '(empty state)');
})();
