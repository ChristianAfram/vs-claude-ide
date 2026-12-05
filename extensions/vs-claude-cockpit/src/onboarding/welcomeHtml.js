'use strict';
// The welcome page: Clawd (the crab) walks the owner through five short steps. Pure markup and page script, no vscode.
// Messages from the page: ready, recheck, install, openExtensions, openVsx, openClaude, signedIn {value}, saveProfile {name, notes}, pickFolder, pickTheme {label}, installThemes, goto {step}, next, back, sendPrompt, copyPrompt, getPrompt, finish, skip.
// Messages to the page: model {model}, folder {path}, promptResult {mode: 'prefilled' | 'clipboard' | 'failed'}, promptCopied {ok}, promptText {text}.
const { renderShell } = require('../ui/glassStyles');

// The VS Claude mark (same artwork as src/vs/workbench/browser/media/code-icon.svg), inlined so the page needs no file access.
const LOGO = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjEwMiAxMDIgODIwIDgyMCI+CiAgPGRlZnM+PGxpbmVhckdyYWRpZW50IGlkPSJ2c2MiIHgxPSIwIiB5MT0iMCIgeDI9IjAiIHkyPSIxIj48c3RvcCBvZmZzZXQ9IjAiIHN0b3AtY29sb3I9IiMzMjMyMzUiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMyMzIzMjUiLz48L2xpbmVhckdyYWRpZW50PjwvZGVmcz4KICA8cmVjdCB4PSIxMDIiIHk9IjEwMiIgd2lkdGg9IjgyMCIgaGVpZ2h0PSI4MjAiIHJ4PSIxODQuNTAwIiBmaWxsPSJ1cmwoI3ZzYykiLz4KICA8cGF0aCB0cmFuc2Zvcm09InRyYW5zbGF0ZSgyMzYgMjQ0KSBzY2FsZSgyMi4zKSIgZD0iTTQuNzA5IDE1Ljk1NWw0LjcyLTIuNjQ3LjA4LS4yMy0uMDgtLjEyOEg5LjJsLS43OS0uMDQ4LTIuNjk4LS4wNzMtMi4zMzktLjA5Ny0yLjI2Ni0uMTIyLS41NzEtLjEyMUwwIDExLjc4NGwuMDU1LS4zNTIuNDgtLjMyMS42ODYuMDYgMS41Mi4xMDMgMi4yNzguMTU4IDEuNjUyLjA5NyAyLjQ0OS4yNTVoLjM4OWwuMDU1LS4xNTctLjEzNC0uMDk4LS4xMDMtLjA5Ny0yLjM1OC0xLjU5Ni0yLjU1Mi0xLjY4OC0xLjMzNi0uOTcyLS43MjQtLjQ5MS0uMzY0LS40NjItLjE1OC0xLjAwOC42NTYtLjcyMi44ODEuMDYuMjI1LjA2MS44OTMuNjg2IDEuOTA4IDEuNDc2IDIuNDkxIDEuODMzLjM2NS4zMDQuMTQ1LS4xMDMuMDE5LS4wNzMtLjE2NC0uMjc0LTEuMzU1LTIuNDQ2LTEuNDQ2LTIuNDktLjY0NC0xLjAzMi0uMTctLjYxOWEyLjk3IDIuOTcgMCAwMS0uMTA0LS43MjlMNi4yODMuMTM0IDYuNjk2IDBsLjk5Ni4xMzQuNDIuMzY0LjYyIDEuNDE0IDEuMDAyIDIuMjI5IDEuNTU1IDMuMDMuNDU2Ljg5OC4yNDMuODMyLjA5MS4yNTVoLjE1OFY5LjAxbC4xMjgtMS43MDYuMjM3LTIuMDk1LjIzLTIuNjk1LjA4LS43Ni4zNzYtLjkxLjc0Ny0uNDkyLjU4NC4yOC40OC42ODUtLjA2Ny40NDQtLjI4NiAxLjg1MS0uNTU5IDIuOTAzLS4zNjQgMS45NDJoLjIxMmwuMjQzLS4yNDIuOTg1LTEuMzA2IDEuNjUyLTIuMDY0LjczLS44Mi44NS0uOTA0LjU0Ny0uNDMxaDEuMDMzbC43NiAxLjEyOS0uMzQgMS4xNjYtMS4wNjQgMS4zNDctLjg4MSAxLjE0Mi0xLjI2NCAxLjctLjc5IDEuMzYuMDczLjExLjE4OC0uMDIgMi44NTYtLjYwNiAxLjU0My0uMjggMS44NDEtLjMxNS44MzMuMzg4LjA5MS4zOTUtLjMyOC44MDctMS45NjkuNDg2LTIuMzA5LjQ2Mi0zLjQzOS44MTMtLjA0Mi4wMy4wNDkuMDYxIDEuNTQ5LjE0Ni42NjIuMDM2aDEuNjIybDMuMDIuMjI1Ljc5LjUyMi40NzQuNjM4LS4wNzkuNDg1LTEuMjE1LjYyLTEuNjQtLjM4OS0zLjgyOS0uOTEtMS4zMTItLjMyOWgtLjE4MnYuMTFsMS4wOTMgMS4wNjggMi4wMDYgMS44MSAyLjUwOSAyLjMzLjEyNy41NzgtLjMyMi40NTUtLjM0LS4wNDktMi4yMDUtMS42NTctLjg1MS0uNzQ3LTEuOTI2LTEuNjJoLS4xMjh2LjE3bC40NDQuNjQ5IDIuMzQ1IDMuNTIxLjEyMiAxLjA4LS4xNy4zNTMtLjYwOC4yMTMtLjY2OC0uMTIyLTEuMzc0LTEuOTI1LTEuNDE1LTIuMTY3LTEuMTQzLTEuOTQzLS4xNC4wOC0uNjc0IDcuMjU0LS4zMTYuMzctLjcyOS4yOC0uNjA3LS40NjEtLjMyMi0uNzQ3LjMyMi0xLjQ3Ni4zODktMS45MjQuMzE1LTEuNTMuMjg2LTEuOS4xNy0uNjMyLS4wMTItLjA0Mi0uMTQuMDE4LTEuNDM0IDEuOTY3LTIuMTggMi45NDUtMS43MjYgMS44NDUtLjQxNC4xNjQtLjcxNy0uMzcuMDY3LS42NjIuNDAxLS41ODkgMi4zODgtMy4wMzYgMS40NC0xLjg4Mi45My0xLjA4Ni0uMDA2LS4xNThoLS4wNTVMNC4xMzIgMTguNTZsLTEuMTMuMTQ2LS40ODctLjQ1Ni4wNjEtLjc0Ni4yMzEtLjI0MyAxLjkwOC0xLjMxMi0uMDA2LjAwNnoiIGZpbGw9IiNEOTc3NTciIHN0cm9rZT0iI0Q5Nzc1NyIgc3Ryb2tlLXdpZHRoPSIxLjYiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz4KPC9zdmc+Cg==';

const CSS = `
.wel { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 32px 16px; }
.wel .box { width: min(720px, 100%); }
.wel .top { display: flex; align-items: flex-end; gap: 20px; margin-bottom: 18px; }
.wel .bubble { position: relative; flex: 1; padding: 14px 18px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); font-size: 15px; line-height: 1.45; }
.wel .bubble::before { content: ""; position: absolute; left: -7px; bottom: 18px; width: 12px; height: 12px; background: var(--card); border-left: 1px solid var(--line); border-bottom: 1px solid var(--line); transform: rotate(45deg); }
.wel .logo { width: 48px; height: 48px; flex: none; align-self: flex-start; }
.wel .dots { display: flex; gap: 8px; margin: 0 0 16px; }
.wel .dot { flex: 1; height: 6px; border-radius: 3px; background: var(--line); border: 0; padding: 0; cursor: pointer; }
.wel .dot.done { background: color-mix(in srgb, var(--accent) 60%, var(--line)); } .wel .dot.current { background: var(--accent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 35%, transparent); }
.wel .panel { padding: 22px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); display: flex; flex-direction: column; gap: 14px; }
.wel h1 { margin: 0; font-size: 22px; } .wel p { margin: 0; color: var(--dim); line-height: 1.5; }
.wel label { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--dim); }
.wel input[type=text] { height: 36px; padding: 0 12px; border-radius: var(--r-ctl); border: 1px solid var(--line); background: transparent; color: var(--text); }
.wel .row2 { display: flex; gap: 8px; } .wel .row2 input[type=text] { flex: 1; } .wel .row2 input[type=checkbox] { flex: none; margin: 0; }
.wel .nav { display: flex; gap: 10px; justify-content: space-between; align-items: center; margin-top: 4px; }
.wel .nav .l, .wel .nav .r { display: flex; gap: 10px; align-items: center; }
.wel .btn.primary { flex: none; }
.wel .link { background: none; border: 0; color: var(--dim); text-decoration: underline; cursor: pointer; padding: 4px; }
.wel .ok { color: var(--accent-fg); font-weight: 600; } .wel .warn { color: var(--dim); }
.wel code { padding: 1px 6px; border-radius: 6px; background: color-mix(in srgb, var(--text) 8%, transparent); }
.wel .bar { height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; }
.wel .bar span { display: block; width: 35%; height: 100%; border-radius: 3px; background: var(--accent); animation: welslide 1.2s ease-in-out infinite; }
@keyframes welslide { 0% { transform: translateX(-100%); } 100% { transform: translateX(300%); } }
@media (prefers-reduced-motion: reduce) { .wel .bar span { animation: none; width: 100%; opacity: .6; } }
.wel .promptbox summary { cursor: pointer; color: var(--dim); font-size: 13px; padding: 4px 0; width: max-content; }
.wel .promptbox summary:hover { color: var(--text); }
.wel .promptbox .peek { margin-top: 8px; max-height: 220px; user-select: text; }
.wel .btn:focus-visible, .wel .promptbox summary:focus-visible, .wel .peek:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.wel .swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.wel .sw { display: flex; flex-direction: column; gap: 8px; padding: 8px; border-radius: 12px; border: 2px solid var(--line); background: transparent; color: var(--text); cursor: pointer; text-align: left; font: inherit; font-size: 12px; }
.wel .sw:hover { border-color: color-mix(in srgb, var(--accent) 50%, var(--line)); }
.wel .sw[aria-checked=true] { border-color: var(--accent); }
.wel .sw .chip { display: flex; flex-direction: column; justify-content: space-between; height: 54px; padding: 8px; border-radius: 8px; border: 1px solid var(--line); }
.wel .sw .chip i { display: block; height: 4px; width: 55%; border-radius: 2px; opacity: .85; }
.wel .sw .chip b { display: block; height: 14px; width: 38%; border-radius: 4px; }
.wel .sw:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.wel .sublabel { font-size: 12px; color: var(--dim); margin: 2px 0 -6px; }
.wel .peek { max-height: 120px; overflow: auto; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); font-size: 12px; white-space: pre-wrap; color: var(--dim); }`;

const JS = `(function () {
  var api = acquireVsCodeApi(); var root = document.getElementById('root');
  var TITLES = ['Claude Code', 'Sign in', 'About you', 'Theme', 'Your Claude brain'];
  var m = null, pet = null, bubble = null, saying = '', result = null, promptText = null, copyBtn = null, copyTimer = null, peekEl = null;
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined) { e.textContent = text; } return e; }
  function add(p) { for (var i = 1; i < arguments.length; i++) { if (arguments[i]) { p.appendChild(arguments[i]); } } return p; }
  function btn(text, cls, fn) { var b = h('button', 'btn ' + (cls || ''), text); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function link(text, fn) { var b = h('button', 'link', text); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function say(text, pose) { saying = text; if (bubble) { bubble.textContent = text; } if (pet && pose) { VSC_CRAB.pose(pet, pose); } }
  function send(type, extra) { var o = extra || {}; o.type = type; api.postMessage(o); }

  var LEAD = "Let's make Claude yours. ";
  function step0(p) {
    add(p, h('h1', '', 'Step 1: Claude Code'));
    var st = (m.install && m.install.status) || 'idle';
    if (m.claudeCodeInstalled) {
      add(p, h('p', 'ok', 'Claude Code is installed.'), h('p', '', 'It is the chat that does the work. VS Claude shows what it knows and does.'));
      say(LEAD + 'Found Claude Code. We are good.', 'dance');
    } else if (st === 'installing') {
      add(p, h('p', '', 'Installing Claude Code from Open VSX. This takes a moment and needs an internet connection.'));
      var bar = h('div', 'bar'); bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-label', 'Installing Claude Code'); add(bar, h('span')); add(p, bar);
      add(p, h('p', 'warn', m.install.message || 'Downloading...'));
      say(LEAD + 'Fetching Claude Code for you. One moment.', 'chill');
    } else if (st === 'failed') {
      add(p, h('p', 'warn', 'Claude Code could not be installed automatically.'), h('p', '', m.install.message || 'The install did not finish.'));
      var fb = h('div', 'row2'); add(fb, btn('Try again', 'primary', function () { send('install'); }), btn('Open in Extensions view', '', function () { send('openExtensions'); }), btn('Open VSX page', '', function () { send('openVsx'); }));
      add(p, fb, btn('Check again', '', function () { send('recheck'); }));
      say(LEAD + 'The download failed. Try again, or install it by hand.', 'ask');
    } else {
      add(p, h('p', 'warn', 'Claude Code is not installed yet.'), h('p', '', 'VS Claude installs it for you from Open VSX (it is Anthropic software and is not bundled).'));
      add(p, btn('Install Claude Code', 'primary', function () { send('install'); }), btn('Check again', '', function () { send('recheck'); }));
      say(LEAD + 'I can fetch Claude Code for you. Press the button.', 'ask');
    }
  }
  function step1(p) {
    add(p, h('h1', '', 'Step 2: Sign in'));
    add(p, h('p', '', 'Open Claude Code and sign in with your Claude account (or an API key). It asks once. You can come back to this screen at any time.'));
    var row = h('div', 'row2'); add(row, btn('Open Claude Code', 'primary', function () { send('openClaude'); }));
    add(p, row);
    var lab = h('label'); var cb = h('input'); cb.type = 'checkbox'; cb.checked = m.signedIn; cb.addEventListener('change', function () { send('signedIn', { value: cb.checked }); });
    var line = h('div', 'row2'); line.style.alignItems = 'center'; add(line, cb, h('span', '', 'I am signed in')); add(p, line);
    say(m.signedIn ? 'Signed in. Nice.' : 'Open Claude Code and sign in. I will wait here.', m.signedIn ? 'done' : 'wave');
  }
  function step2(p) {
    add(p, h('h1', '', 'Step 3: About you'));
    add(p, h('p', '', 'Two small things. Both are optional and both stay on this computer.'));
    var l1 = h('label', '', 'Your name (for the Home greeting)'); var n = h('input'); n.type = 'text'; n.maxLength = 40; n.value = m.userName; n.placeholder = 'for example Sam'; n.setAttribute('aria-label', 'Your name'); add(l1, n);
    var l2 = h('label', '', 'Notes folder (Markdown notes with plans and tasks, for example an Obsidian vault)'); var row = h('div', 'row2'); var f = h('input'); f.type = 'text'; f.value = m.notesDir; f.placeholder = 'leave empty if you keep none'; f.setAttribute('aria-label', 'Notes folder');
    add(row, f, btn('Choose...', '', function () { send('pickFolder'); })); add(l2, row);
    add(p, l1, l2);
    p._save = function () { send('saveProfile', { name: n.value, notes: f.value }); };
    p._folder = function (v) { f.value = v; };
    say('What do I call you? You can skip this.', 'wave');
  }
  function swatch(t, on) {
    var b = h('button', 'sw'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on ? 'true' : 'false'); b.setAttribute('aria-label', t.label); b.title = t.label; b.dataset.label = t.label;
    var chip = h('span', 'chip'); chip.style.background = t.bg; chip.style.color = t.fg;
    var l1 = h('i'); l1.style.background = t.fg; var l2 = h('b'); l2.style.background = t.accent; add(chip, l1, l2);
    add(b, chip, h('span', '', t.name)); b.addEventListener('click', function () { send('pickTheme', { label: t.label }); }); return b;
  }
  function step3(p) {
    add(p, h('h1', '', 'Step 4: Pick a theme'));
    add(p, h('p', '', 'The Claude themes come with VS Claude. Click one to try it, change it any time in the Command Palette (Preferences: Color Theme).'));
    var ti = m.themeInstall || { status: 'idle', message: '' };
    if (!m.themePackInstalled) {
      if (ti.status === 'installing') { var bar = h('div', 'bar'); bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-label', 'Installing the Claude themes'); add(bar, h('span')); add(p, h('p', 'warn', 'Installing the Claude themes from Open VSX...'), bar); }
      else { add(p, h('p', 'warn', ti.status === 'failed' ? 'The themes could not be installed yet. ' + (ti.message || '') : 'The themes are not installed yet.'), btn('Install the themes', '', function () { send('installThemes'); })); }
    }
    var grid = h('div', 'swatches'); grid.setAttribute('role', 'radiogroup'); grid.setAttribute('aria-label', 'Claude theme');
    m.themes.forEach(function (t) { add(grid, swatch(t, t.label === m.theme)); }); add(p, grid);
    add(p, h('div', 'sublabel', 'Selected: ' + m.theme + (m.themePicked ? '' : ' (default)')));
    say(m.themePicked ? 'Looks good on you.' : 'Pick the look you like. Classic Dark is the default.', m.themePicked ? 'dance' : 'ask');
  }
  function step4(p) {
    add(p, h('h1', '', 'Step 5: Set up my Claude brain'));
    add(p, h('p', '', 'This puts a ready prompt into the Claude Code chat. Claude asks you a few multiple-choice questions, then creates your own CLAUDE.md, SOUL.md, MEMORY.md and the knowledge, skills and agents folders in your Claude folder. It never overwrites what exists without asking, and it keeps the folder in a local git history.'));
    if (!m.templatesOk) { add(p, h('p', 'warn', 'The templates folder was not found in this install. Reinstall VS Claude.')); }
    if (result === 'prefilled') { add(p, h('p', 'ok', 'The prompt is in the chat. Read it and press Enter.')); say('The prompt is in the chat. Press Enter and answer a few questions.', 'dance'); }
    else if (result === 'clipboard') { add(p, h('p', 'ok', 'The prompt is copied. Click the chat box, press Ctrl+V (Mac: Cmd+V), then Enter.')); say('Press Ctrl+V in the chat, then Enter.', 'wave'); }
    else if (result === 'failed') { add(p, h('p', 'warn', 'Could not reach Claude Code. Is it installed and signed in?')); say('Something is off. Check steps 1 and 2.', 'ask'); }
    else { say('Ready when you are. One click.', 'chill'); }
    var row = h('div', 'row2'); copyBtn = btn('Copy prompt', '', function () { send('copyPrompt'); });
    copyBtn.setAttribute('aria-label', 'Copy the setup prompt to the clipboard');
    add(row, btn(result ? 'Send it again' : 'Set up my Claude brain', 'primary', function () { send('sendPrompt'); }), copyBtn);
    add(p, row);
    var det = h('details', 'promptbox'); var sum = h('summary', '', 'Show prompt'); peekEl = h('div', 'peek', promptText === null ? 'Loading...' : promptText); peekEl.tabIndex = 0; peekEl.setAttribute('aria-label', 'The setup prompt');
    det.addEventListener('toggle', function () { if (det.open && promptText === null) { send('getPrompt'); } });
    add(det, sum, peekEl); add(p, det);
    if (result) { add(p, btn('All done', '', function () { send('finish'); })); }
  }
  var BUILD = [step0, step1, step2, step3, step4];

  function render() {
    root.textContent = '';
    var wel = h('div', 'wel'), box = h('div', 'box'), top = h('div', 'top');
    pet = VSC_CRAB.make('wave', 96); bubble = h('div', 'bubble', saying || "Let's make Claude yours."); bubble.setAttribute('role', 'status');
    var logo = h('img', 'logo'); logo.src = window.__logo; logo.alt = 'VS Claude'; add(top, logo, pet, bubble);
    var dots = h('div', 'dots'); dots.setAttribute('role', 'tablist');
    m.steps.forEach(function (s, i) { var d = h('button', 'dot ' + (s.seg === 'current' || s.seg === 'done' ? s.seg : '')); d.type = 'button'; d.title = TITLES[i]; d.setAttribute('aria-label', 'Step ' + (i + 1) + ': ' + TITLES[i] + (s.seg === 'done' ? ' (done)' : s.seg === 'current' ? ' (current)' : '')); d.addEventListener('click', function () { send('goto', { step: i }); }); dots.appendChild(d); });
    var p = h('div', 'panel'); BUILD[m.step](p);
    var nav = h('div', 'nav'), l = h('div', 'l'), r = h('div', 'r');
    add(l, link('Skip, do not show again', function () { send('skip'); }));
    if (m.step > 0) { add(r, btn('Back', '', function () { if (p._save) { p._save(); } send('back'); })); }
    if (m.step < 4) { add(r, btn('Next', 'primary', function () { if (p._save) { p._save(); } send('next'); })); }
    add(nav, l, r); add(p, nav);
    add(box, top, dots, p); wel.appendChild(box); root.appendChild(wel);
    wel._p = p; root._p = p;
  }
  function copied(ok) {
    if (!copyBtn) { return; }
    var b = copyBtn; b.textContent = ok ? 'Copied' : 'Copy failed'; clearTimeout(copyTimer);
    copyTimer = setTimeout(function () { b.textContent = 'Copy prompt'; }, 2000);
  }
  window.addEventListener('message', function (ev) {
    var d = ev.data || {};
    if (d.type === 'model') { m = d.model; render(); }
    else if (d.type === 'folder' && root._p && root._p._folder) { root._p._folder(String(d.path || '')); }
    else if (d.type === 'promptCopied') { copied(d.ok !== false); }
    else if (d.type === 'promptText') { promptText = String(d.text || ''); if (peekEl) { peekEl.textContent = promptText; } }
    else if (d.type === 'promptResult') { result = d.mode; if (m) { render(); } }
  });
  send('ready');
})();`;

function renderWelcomeHtml({ nonce, cspSource = "'self'", motion = 'rich', glass } = {}) {
	return renderShell({ nonce, cspSource, title: 'Set up VS Claude', css: CSS, js: JS, preamble: `window.__logo = ${JSON.stringify(LOGO)};`, motion, glass });
}

module.exports = { renderWelcomeHtml, CSS, JS };
