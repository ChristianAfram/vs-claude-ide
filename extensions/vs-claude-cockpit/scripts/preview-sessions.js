'use strict';
// Renders the Sessions screen with made-up sessions and fixed dark Claude colours, for screenshots in a plain browser.
// Usage: node scripts/preview-sessions.js [out.html] [--now HH:MM] [--open <id>] [--q <text>] [--project <label part>]
//        [--show-empty] [--all-chips] [--loading] [--empty] [--error]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { renderSessionsHtml } = require('../src/sessions/sessionsHtml');
const { makeNonce } = require('../src/home/homeHtml');
const { buildSessionsModel, safeText } = require('../src/data/sessionIndex');

const args = process.argv.slice(2);
const T = require('./previewTheme')(args);
const SCRATCH = process.env.VSC_PREVIEW_DIR || require('os').tmpdir();
const val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : ''; };
const out = args.find((a, i) => !a.startsWith('--') && !['--now', '--open', '--q', '--project'].includes(args[i - 1])) || path.join(SCRATCH, 'sessions-preview.html');
const [hh, mm] = (val('--now') || '14:50').split(':').map(Number);
const now = new Date(2026, 11, 4, hh, mm).getTime();
const home = os.homedir();
const ago = (days, h, m) => new Date(2026, 11, 4 - days, h, m).getTime();

const P = { cockpit: `${home}/Projects/vs-claude`, alpha: `${home}/Projects/demo-project`, beta: `${home}/my-site`, home, scratch: '/tmp/claude-1000/-home-demo-session-696f839f-4f18-4634-971d-26dbea46a60e/scratchpad', ctf: `${home}/ctf-test`, notes: `${home}/Projects/notes-app`, tmp: `${home}/scratch`, theme: `${home}/WhiteSur-gtk-theme` };
const TOOLS = { Bash: 41, Read: 28, Edit: 17, Write: 6, Grep: 12, Agent: 5, Glob: 3 };
// [project, title or '', start, end, messages[], tools]
const RAW = [
	['cockpit', 'Build the Sessions browser screen', ago(0, 13, 40), ago(0, 14, 44), ['Build the next designed screen of VS claude: the Sessions browser. Read the rules file first.', 'the search should also look in my own messages', 'also make the project chips shorter', 'my key is sk-live-0123456789abcdef, do not show it', 'looks good, ship it'], TOOLS],
	['cockpit', 'Skills screen: detail drawer polish', ago(0, 9, 5), ago(0, 10, 12), ['The drawer feels cramped, give it more air', 'make the primary button the same height as the others', 'yes like that'], { Edit: 11, Read: 9, Bash: 6 }],
	['alpha', 'Graph memory with progressive retrieval', ago(0, 8, 0), ago(0, 8, 41), ['What did we decide about the graph memory last week?', 'ok write that into the plan'], { Read: 14, Grep: 8, Write: 2 }],
	['beta', 'Review the offer page copy', ago(1, 21, 10), ago(1, 22, 5), ['Check the new offer page against the price list', 'the second package says 450 but it should be 490', 'and the footer year'], { Read: 12, Edit: 6, Grep: 5 }],
	['cockpit', 'Tasks board: tick and untick in place', ago(1, 15, 0), ago(1, 17, 25), ['Make the task board write back to Obsidian', 'only change the one box byte', 'test it on a temp vault', 'ship'], { Edit: 24, Bash: 18, Read: 10, Write: 4 }],
	['beta', 'Write the article about site speed', ago(2, 10, 0), ago(2, 11, 40), ['Draft an article on why site speed matters for a bakery', 'less like a warning, more like help', 'use Opus for it'], { Write: 4, Read: 6 }],
	['home', 'Fix the Fedora suspend bug', ago(2, 19, 30), ago(2, 19, 52), ['The laptop does not wake after suspend', 'try the kernel parameter first'], { Bash: 19, Read: 3 }],
	['alpha', 'Research: VS Code fork build', ago(3, 11, 0), ago(3, 13, 10), ['Research how to fork VS Code and keep Claude Code in the side bar', 'what is the memory use of a full compile?', 'write it down in research/'], { Bash: 33, Read: 21, Write: 3, Agent: 4 }],
	['notesapp', 'Notes App: one font family', ago(3, 16, 0), ago(3, 16, 35), ['Use only one typeface in Notes App', 'and fewer sizes'], { Edit: 8, Read: 5 }],
	['theme', 'Install the WhiteSur theme', ago(4, 9, 0), ago(4, 9, 28), ['Install WhiteSur for GNOME, no sudo'], { Bash: 12, Read: 2 }],
	['beta', 'Check lead list for Harbourtown', ago(4, 14, 0), ago(4, 15, 15), ['Find bakeries around Harbourtown with an outdated site', 'verify each one has a phone number'], { Bash: 27, Read: 9 }],
	['scratch', 'Scratch: test the CDP screenshot script', ago(5, 12, 0), ago(5, 12, 20), ['Take a full page screenshot at 900 wide'], { Bash: 9 }],
	['ctf', 'Capture the flag warm-up', ago(7, 20, 0), ago(7, 22, 30), ['Walk me through the first web challenge', 'what does this header mean?', 'ok next one'], { Bash: 22, Read: 8 }],
	['alpha', 'Plan the 4-week Rust course', ago(8, 10, 0), ago(8, 12, 0), ['Design a 4-week course on AI engineering in Rust', 'ADHD friendly, with tests and visuals'], { Write: 7, Read: 15 }],
	['beta', 'Contract and terms for new clients', ago(9, 11, 0), ago(9, 11, 55), ['Draft the terms with sources', 'mark what a lawyer should check'], { Read: 18, Write: 3 }],
	['cockpit', 'Home screen: the greeting and the hero', ago(10, 13, 0), ago(10, 14, 10), ['Home should greet me and show today’s plan', 'bigger ring please'], { Edit: 14, Bash: 8 }],
	['home', 'Set up the backup snapshots', ago(12, 9, 0), ago(12, 9, 40), ['Check that snapshots run every night'], { Bash: 15 }],
	['beta', 'Logo concepts, round three', ago(15, 18, 0), ago(15, 19, 20), ['Something more alive and fresh', 'no more black and white geometry'], { Write: 6, Bash: 10 }],
	['tmp', 'Probe: headless Chromium flags', ago(18, 10, 0), ago(18, 10, 12), ['Which flags still write a screenshot?'], { Bash: 7 }],
	['alpha', 'Graph report test', ago(20, 15, 0), ago(20, 15, 50), ['Run graphify on the trial folder'], { Bash: 12, Read: 4 }],
	['alpha', '', ago(0, 11, 0), ago(0, 11, 1), [], {}],
	['ctf', '', ago(6, 11, 0), ago(6, 11, 3), [], {}],
	['tmp', '', ago(9, 8, 0), ago(9, 8, 2), [], {}],
];
const entries = RAW.map((r, i) => {
	const [p, title, start, end, msgs, tools] = r;
	const id = `${(0x10000000 + i * 7919).toString(16)}-1111-4222-8333-${String(i).padStart(12, '0')}`;
	const step = msgs.length ? (end - start) / msgs.length : 0;
	const messages = msgs.map((t, k) => ({ ts: Math.round(start + step * k), text: safeText(t, 200) }));
	return { file: `/fixture/${id}.jsonl`, id, dirName: '-fixture', cwd: P[p], aiTitle: title || undefined, firstUser: messages[0] && messages[0].text, firstTs: start, lastTs: end,
		users: msgs.length === 0 ? 0 : msgs.length + (i % 3) * 8, assistants: msgs.length * 9 + 4, messages, tools };
});

const model = args.includes('--loading') ? { ok: true, loading: true, progress: { done: 17, total: 51 }, meta: { sessions: 0, projects: 0, thisWeek: 0, empty: 0 }, projects: [], sessions: [] }
	: args.includes('--empty') ? buildSessionsModel([], { now })
		: buildSessionsModel(entries, { now });
if (args.includes('--empty')) { model.message = 'No sessions found in ~/.claude/projects'; }
model.sessions.forEach(s => { if (s.users > s.msgs.length) { s.more = s.users - s.msgs.length; } });

const proj = val('--project') && (model.projects.find(p => p.label.includes(val('--project'))) || {}).id;
const vars = `:root { --vscode-editor-background:#1b1b1a; --vscode-sideBar-background:#21211f; --vscode-foreground:#e8e6e3;
 --vscode-descriptionForeground:#9a9792; --vscode-button-background:#d97757; --vscode-widget-border:#2e2d2b; --vscode-focusBorder:#d97757;
 --vscode-list-hoverBackground:#2a2927; --vscode-errorForeground:#f48771; --vscode-editorWarning-foreground:#cca700;
 --vscode-button-secondaryBackground:#2f2e2c; --vscode-button-secondaryForeground:#e8e6e3; --vscode-button-secondaryHoverBackground:#3a3936;
 --vscode-font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }\n`;
const open = val('--open') === '' ? '' : (model.sessions[Number(val('--open'))] || {}).id || val('--open');
const initial = { open, q: val('--q'), project: proj || '', showEmpty: args.includes('--show-empty'), allChips: args.includes('--all-chips') };
const post = args.includes('--error') ? `{ type: 'error', message: 'EACCES: permission denied, scandir' }` : `{ type: 'model', model: ${JSON.stringify(model).replace(/</g, '\\u003c')} }`;
const preamble = `window.__sessionsInitial = ${JSON.stringify(initial)};
window.acquireVsCodeApi = function () { return { postMessage: function (m) { if (m.type === 'ready') { window.postMessage(${post}, '*'); } } }; };`;
fs.writeFileSync(out, renderSessionsHtml({ nonce: makeNonce(), extraCss: T.css(vars), preamble: T.pre + preamble, motion: T.motion }));
console.log('wrote', out);
