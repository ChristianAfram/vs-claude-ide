'use strict';
// Renders the Memory & Soul screen from the invented sample in test/fixtures/memory-claude, with fixed dark Claude colours, for screenshots.
// Usage: node scripts/preview-memory.js [out.html] [--tab about|how|projects] [--sort time] [--open <id>] [--q <text>] [--loading] [--empty]
const fs = require('fs');
const path = require('path');
const { renderMemoryHtml } = require('../src/memory/memoryHtml');
const { makeNonce } = require('../src/home/homeHtml');
const { buildMemory } = require('../src/data/memory');

const args = process.argv.slice(2);
const T = require('./previewTheme')(args);
const SCRATCH = process.env.VSC_PREVIEW_DIR || require('os').tmpdir();
const val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : ''; };
const out = args.find((a, i) => !a.startsWith('--') && !['--tab', '--sort', '--open', '--q'].includes(args[i - 1])) || path.join(SCRATCH, 'memory-preview.html');

const FX = path.join(__dirname, '..', 'test', 'fixtures', 'memory-claude');
const now = new Date(2026, 11, 4, 15, 0).getTime();
// Project folders for the sample, so the folder names decode like real ones ("~" is the sample home).
const ROOT = path.join(SCRATCH, 'memory-root');
for (const d of ['home/sam/Sites/bakery', 'home/sam/notes/garden']) { fs.mkdirSync(path.join(ROOT, d), { recursive: true }); }
const model = args.includes('--loading') ? null : buildMemory({ claudeDir: args.includes('--empty') ? path.join(FX, 'nowhere') : FX, now, root: ROOT, home: path.join(ROOT, 'home/sam') }).model;

const vars = `:root { --vscode-editor-background:#1b1b1a; --vscode-sideBar-background:#21211f; --vscode-foreground:#e8e6e3;
 --vscode-descriptionForeground:#9a9792; --vscode-button-background:#d97757; --vscode-widget-border:#2e2d2b; --vscode-focusBorder:#d97757;
 --vscode-list-hoverBackground:#2a2927; --vscode-errorForeground:#f48771; --vscode-editorWarning-foreground:#cca700;
 --vscode-button-secondaryBackground:#2f2e2c; --vscode-button-secondaryForeground:#e8e6e3; --vscode-button-secondaryHoverBackground:#3a3936;
 --vscode-font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }\n`;
const initial = { tab: val('--tab'), sort: val('--sort'), q: val('--q'), open: val('--open') };
const preamble = `window.__memoryInitial = ${JSON.stringify(initial)};
window.acquireVsCodeApi = function () { return { postMessage: function (m) { if (m.type === 'ready') { ${model ? `window.postMessage({ type: 'model', model: ${JSON.stringify(model).replace(/</g, '\\u003c')} }, '*');` : ''} } } }; };`;
fs.writeFileSync(out, renderMemoryHtml({ nonce: makeNonce(), extraCss: T.css(vars), preamble: T.pre + preamble, motion: T.motion }));
console.log('wrote', out);
