'use strict';
// Renders the Skills screen with fixture data (about 54 skills, like the real folder) and fixed dark Claude colours, for screenshots.
// Usage: node scripts/preview-skills.js [out.html] [--open <skill-name>] [--q <text>] [--topic <id>] [--loading] [--empty]
const fs = require('fs');
const path = require('path');
const { renderSkillsHtml, makeNonce } = Object.assign({}, require('../src/skills/skillsHtml'), require('../src/home/homeHtml'));
const { buildSkillsModel } = require('../src/data/skills');

const args = process.argv.slice(2);
const T = require('./previewTheme')(args);
const SCRATCH = process.env.VSC_PREVIEW_DIR || require('os').tmpdir();
const val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : ''; };
const out = args.find((a, i) => !a.startsWith('--') && !['--open', '--q', '--topic'].includes(args[i - 1])) || path.join(SCRATCH, 'skills-preview.html');

// Real skills folder as the fixture: it is the realistic size and shape. Uses are made up, deterministic.
const claudeDir = path.join(require('os').homedir(), '.claude');
const fake = new Map([['selling-in-writing', 14], ['framer-mcp-design', 9], ['live-site-change-session', 6], ['graphify', 3], ['local-seo-pass', 2], ['photo-edit-and-grade', 1], ['article-writing', 22], ['system-review', 1], ['static-site-go-live', 12]]);
const model = args.includes('--loading') ? null : buildSkillsModel({ claudeDir: args.includes('--empty') ? '/nonexistent' : claudeDir, counts: args.includes('--no-uses') ? null : fake });

const vars = `:root { --vscode-editor-background:#1b1b1a; --vscode-sideBar-background:#21211f; --vscode-foreground:#e8e6e3;
 --vscode-descriptionForeground:#9a9792; --vscode-button-background:#d97757; --vscode-widget-border:#2e2d2b; --vscode-focusBorder:#d97757;
 --vscode-list-hoverBackground:#2a2927; --vscode-errorForeground:#f48771; --vscode-editorWarning-foreground:#cca700;
 --vscode-button-secondaryBackground:#2f2e2c; --vscode-button-secondaryForeground:#e8e6e3; --vscode-button-secondaryHoverBackground:#3a3936;
 --vscode-font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }\n`;
const initial = { open: val('--open'), q: val('--q'), topic: val('--topic') };
const preamble = `window.__skillsInitial = ${JSON.stringify(initial)};
window.acquireVsCodeApi = function () { return { postMessage: function (m) { if (m.type === 'ready') { ${model ? `window.postMessage({ type: 'model', model: ${JSON.stringify(model).replace(/</g, '\\u003c')} }, '*');` : ''} } } }; };`;
fs.writeFileSync(out, renderSkillsHtml({ nonce: makeNonce(), extraCss: T.css(vars), preamble: T.pre + preamble, motion: T.motion }));
console.log('wrote', out);
