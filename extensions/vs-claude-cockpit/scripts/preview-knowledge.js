'use strict';
// Renders the Knowledge screen from the real ~/.claude/knowledge with fixed dark Claude colours, for screenshots.
// Usage: node scripts/preview-knowledge.js [out.html] [--open <file id>] [--q <text>] [--topic <id>] [--loading] [--empty]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { renderKnowledgeHtml } = require('../src/knowledge/knowledgeHtml');
const { makeNonce } = require('../src/home/homeHtml');
const { buildKnowledgeModel } = require('../src/data/knowledge');

const args = process.argv.slice(2);
const T = require('./previewTheme')(args);
const SCRATCH = process.env.VSC_PREVIEW_DIR || require('os').tmpdir();
const val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : ''; };
const out = args.find((a, i) => !a.startsWith('--') && !['--open', '--q', '--topic'].includes(args[i - 1])) || path.join(SCRATCH, 'knowledge-preview.html');

const claudeDir = args.includes('--empty') ? '/nonexistent' : path.join(os.homedir(), '.claude');
const model = args.includes('--loading') ? null : buildKnowledgeModel({ claudeDir });

const vars = `:root { --vscode-editor-background:#1b1b1a; --vscode-sideBar-background:#21211f; --vscode-foreground:#e8e6e3;
 --vscode-descriptionForeground:#9a9792; --vscode-button-background:#d97757; --vscode-widget-border:#2e2d2b; --vscode-focusBorder:#d97757;
 --vscode-list-hoverBackground:#2a2927; --vscode-errorForeground:#f48771; --vscode-editorWarning-foreground:#cca700;
 --vscode-button-secondaryBackground:#2f2e2c; --vscode-button-secondaryForeground:#e8e6e3; --vscode-button-secondaryHoverBackground:#3a3936;
 --vscode-font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }\n`;
const initial = { open: val('--open'), q: val('--q'), topic: val('--topic') };
const preamble = `window.__knowledgeInitial = ${JSON.stringify(initial)};
window.acquireVsCodeApi = function () { return { postMessage: function (m) { if (m.type === 'ready') { ${model ? `window.postMessage({ type: 'model', model: ${JSON.stringify(model).replace(/</g, '\\u003c')} }, '*');` : ''} } } }; };`;
fs.writeFileSync(out, renderKnowledgeHtml({ nonce: makeNonce(), extraCss: T.css(vars), preamble: T.pre + preamble, motion: T.motion }));
console.log('wrote', out);
