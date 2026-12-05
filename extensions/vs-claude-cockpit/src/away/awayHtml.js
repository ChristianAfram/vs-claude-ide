'use strict';
// Away inbox page: renders a model the host sends (see handler.js) and sends ids only. Same look as the reference screens (src/ui/glassStyles.js).
// The page never sees prompts of templates, paths or commands. No innerHTML: everything is built with createElement and textContent.
const { MOTION_JS, renderShell } = require('../ui/glassStyles');

const CSS = `
.page { max-width: 1100px; }
.sum { position: relative; margin-top: 24px; display: flex; align-items: center; gap: 16px; padding: 16px 24px; border-radius: var(--r-card); border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--line));
  background: linear-gradient(100deg, color-mix(in srgb, var(--accent) 16%, var(--card)), var(--card) 70%); box-shadow: var(--hl), var(--sh2); }
.sum .tile { width: 40px; height: 40px; border-radius: 10px; }
.sum .tile svg.ic { width: 20px; height: 20px; }
.sum .big { font-size: 18px; font-weight: 600; letter-spacing: -.005em; }
.sum .big b { color: var(--accent-fg); }
.sum .small { margin-top: 2px; color: var(--dim); font-size: 13px; }
.sum .x { margin-left: auto; }
.gates { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 24px; }
.gate { padding: 12px 16px; border: 1px solid var(--line); border-radius: var(--r-ctl); background: var(--fill); min-width: 0; }
.gate .k { display: flex; align-items: center; gap: 8px; color: var(--dim); font-size: 11px; letter-spacing: .04em; text-transform: uppercase; }
.gate .k svg.ic { width: 13px; height: 13px; color: var(--accent-fg); }
.gate .v { margin-top: 4px; font-size: 14px; font-weight: 600; }
.gate.bad .v { color: var(--vscode-editorWarning-foreground, #cca700); }
.gate .meter { margin-top: 8px; height: 4px; border-radius: 2px; background: var(--line); overflow: hidden; }
.gate .meter i { display: block; height: 100%; background: var(--accent); }
.gate.bad .meter i { background: var(--vscode-editorWarning-foreground, #cca700); }
.qbox { margin-top: 32px; padding: 24px; border: 1px solid var(--line); border-radius: var(--r-card); background: var(--card); box-shadow: var(--hl), var(--sh1); }
.qhead { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 16px; }
.qhead h2 { margin: 0 !important; }
.lock { display: flex; align-items: center; gap: 12px; }
.lock .lt { text-align: right; line-height: 1.3; }
.lock .lt b { font-size: 13px; font-weight: 600; display: block; }
.lock .lt small { color: var(--dim); font-size: 12px; }
.switch { position: relative; flex: none; width: 40px; height: 24px; border-radius: 999px; border: 1px solid var(--line); background: var(--fill); cursor: pointer; padding: 0; transition: background-color var(--motion-base) var(--ease), border-color var(--motion-base) var(--ease); }
.switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: var(--text); transition: transform var(--motion-base) var(--ease); }
.switch[aria-checked="true"] { background: var(--accent); border-color: transparent; }
.switch[aria-checked="true"]::after { transform: translateX(16px); background: var(--btn-on); }
.qbox h2, .sec h2 { margin: 0 0 16px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); }
.tpls { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px; }
.tpl { display: flex; align-items: flex-start; gap: 12px; padding: 12px; text-align: left; border: 1px solid var(--line); border-radius: var(--r-ctl); background: transparent; color: var(--text); cursor: pointer;
  transition: transform var(--motion-base) var(--ease), border-color var(--motion-base) var(--ease), background-color var(--motion-base) var(--ease); }
.tpl:hover { transform: translateY(var(--lift)); border-color: color-mix(in srgb, var(--accent) 50%, var(--line)); background: color-mix(in srgb, var(--accent) 5%, transparent); }
.tpl:active { transform: scale(var(--press)); }
.tpl[aria-pressed="true"] { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, transparent); box-shadow: inset 3px 0 0 var(--accent); }
.tpl .t { font-weight: 600; font-size: 13px; line-height: 1.3; }
.tpl .l { margin-top: 2px; color: var(--dim); font-size: 12px; line-height: 1.35; }
.qform { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--line); display: grid; gap: 12px; }
.qform label { display: grid; gap: 6px; font-size: 12px; color: var(--dim); }
.qform input[type=text], .qform select, .qform textarea { width: 100%; padding: 8px 12px; border-radius: var(--r-ctl); border: 1px solid var(--line); background: var(--field); color: var(--text); outline: none; box-shadow: var(--hl); font-size: 13px; }
.qform textarea { min-height: 96px; resize: vertical; line-height: 1.5; }
.qform input:focus, .qform select:focus, .qform textarea:focus { border-color: var(--accent); box-shadow: var(--hl), 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); }
.qform select option { background: var(--vscode-editorWidget-background, #2a2927); color: var(--text); }
.qform .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.qform .chk { display: flex; align-items: center; gap: 8px; color: var(--text); font-size: 13px; }
.qform .chk small { color: var(--dim); }
.qform .acts { display: flex; align-items: center; gap: 12px; }
.qform .acts .btn.primary { flex: none; min-width: 140px; }
.qform .hint { color: var(--dim); font-size: 12px; }
.qform .err { color: var(--vscode-errorForeground, #f48771); font-size: 12px; min-height: 16px; }
.jobs { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; }
.job { min-height: 112px; gap: 4px; }
.job .top { display: flex; align-items: flex-start; gap: 12px; }
.job .ttl { flex: 1; min-width: 0; font-weight: 600; font-size: 14px; line-height: 1.35; overflow-wrap: anywhere; }
.job .meta { color: var(--dim); font-size: 12px; margin-left: 44px; }
.job .note { margin-left: 44px; font-size: 12px; color: var(--dim); }
.job .note.err { color: color-mix(in srgb, var(--vscode-errorForeground, #f48771) 70%, var(--text)); }
.job .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); margin-right: 6px; }
.job.running .dot { animation: vsc-pulse 1.4s var(--ease) infinite; }
@keyframes vsc-pulse { 0%, 100% { opacity: .35; transform: scale(.8); } 50% { opacity: 1; transform: scale(1); } }
.chip.bad { background: color-mix(in srgb, var(--vscode-errorForeground, #f48771) 20%, transparent); color: var(--vscode-errorForeground, #f48771); }
.fin { display: grid; gap: 4px; }
.fin .row { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border: 1px solid var(--line); border-radius: var(--r-ctl); background: transparent; color: var(--dim); text-align: left; position: relative; }
.fin .row .ttl { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text); }
.drawer { width: min(640px, 96vw); }
.rep { margin: 0; padding: 16px; border-radius: var(--r-ctl); border: 1px solid var(--line); background: var(--fill); font-size: 13px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 340px; overflow-y: auto; }
.rep .h { display: block; margin-top: 8px; font-weight: 600; color: var(--accent-fg); }
.rep .h:first-child { margin-top: 0; }
.files { display: grid; gap: 4px; }
.file { border: 1px solid var(--line); border-radius: var(--r-ctl); overflow: hidden; }
.file > button { display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 12px; border: 0; background: transparent; color: var(--text); text-align: left; cursor: pointer; font-size: 12px; }
.file > button:hover { background: var(--hov); }
.file .p { flex: 1; min-width: 0; overflow-wrap: anywhere; font-family: var(--vscode-editor-font-family, ui-monospace, monospace); }
.file .a { color: #5fb878; } .file .d { color: var(--vscode-errorForeground, #f48771); }
.file .st { width: 16px; text-align: center; color: var(--accent-fg); font-weight: 600; }
.diff { margin: 0; padding: 8px 0; border-top: 1px solid var(--line); background: var(--fill); font: 12px/1.5 var(--vscode-editor-font-family, ui-monospace, monospace); max-height: 320px; overflow: auto; }
.diff span { display: block; padding: 0 12px; white-space: pre; }
.diff .add { background: color-mix(in srgb, #5fb878 16%, transparent); } .diff .del { background: color-mix(in srgb, var(--vscode-errorForeground, #f48771) 16%, transparent); } .diff .hk { color: var(--accent-fg); }
.ask { display: flex; align-items: center; gap: 8px; flex: 1; }
.ask span { flex: 1; font-weight: 600; }
.d-foot .btn { flex: none; }
.d-foot .btn.primary { flex: 1; }
.d-foot .grow { flex: 1; }
.d-sec details summary { cursor: pointer; color: var(--dim); font-size: 12px; }
.d-sec details p { margin-top: 8px; white-space: pre-wrap; font-size: 12px; color: var(--dim); }
.kdim { color: var(--dim); font-size: 12px; }
@media (max-width: 900px) { .gates { grid-template-columns: 1fr; } .qform .row2 { grid-template-columns: 1fr; } .sum { padding: 16px; } }
`;

const JS = MOTION_JS + `
(function () {
  var api = acquireVsCodeApi();
  var root = document.getElementById('root');
  var model = null, failure = '', sel = null, drawerId = null, ask = null, files = {}, openFile = {}, reports = {}, notes = {}, firstDraw = true;
  var SVG = 'http://www.w3.org/2000/svg';
  var P = {
    moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z', clock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', play: 'M8 5l11 7-11 7z', check: 'M5 12.5l4.5 4.5L19 7.5',
    alert: 'M12 8v5m0 3.5v.01M10.3 3.9L2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', branch: 'M6 3v12m0 0a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm12-6a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm0 0c0 4-6 3-12 6',
    trash: 'M4 7h16M9 7V4h6v3m-8 0l1 13h8l1-13', refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7', x: 'M6 6l12 12M18 6L6 18', file: 'M7 3h7l5 5v13H7zM14 3v5h5',
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm9 3l-4.5-4.5', wrench: 'M14.7 6.3a4 4 0 0 0-5 5L3 18l3 3 6.7-6.7a4 4 0 0 0 5-5l-2.7 2.7-2.3-.7-.7-2.3z',
    pen: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3', globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
    frame: 'M4 4h16v16H4zM4 9h16M9 9v11', plus: 'M12 5v14M5 12h14', mem: 'M5 8h14v8H5zM8 8V5m4 3V5m4 3V5M8 16v3m4-3v3m4-3v3', gauge: 'M4 16a8 8 0 1 1 16 0M12 16l4-5', sparkle: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z', custom: 'M4 6h16M4 12h10M4 18h14'
  };
  function ic(n) { var s = document.createElementNS(SVG, 'svg'); s.setAttribute('class', 'ic'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); var p = document.createElementNS(SVG, 'path'); p.setAttribute('d', P[n] || P.file); s.appendChild(p); return s; }
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined && text !== null) { e.textContent = text; } return e; }
  function add(p) { for (var i = 1; i < arguments.length; i++) { if (arguments[i]) { p.appendChild(arguments[i]); } } return p; }
  function tile(n) { var t = h('span', 'tile'); t.appendChild(ic(n)); return t; }
  function btn(text, cls, fn, icon) { var b = h('button', 'btn ' + (cls || '')); b.type = 'button'; if (icon) { b.appendChild(ic(icon)); } b.appendChild(document.createTextNode(text)); b.addEventListener('click', fn); return b; }
  function toast(t) { VSC.toast(toastEl, t); }
  var toastEl = h('div', 'toast'); toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl);

  var STATUS_ICON = { queued: 'clock', running: 'play', done: 'check', failed: 'alert', 'waiting-budget': 'gauge', 'waiting-memory': 'mem', kept: 'check', dropped: 'trash' };
  function chipFor(j) { var c = h('span', 'chip ' + (j.status === 'done' ? 'live' : j.status === 'failed' ? 'bad' : j.status === 'running' ? '' : 'dim'), j.statusLabel); return c; }

  /* ---------- skeleton ---------- */
  var head = h('div', 'head'), sumBox = h('div'), gates = h('div', 'gates'), qbox = h('div', 'qbox'), lists = h('div');
  var scrim = h('div', 'scrim'), drawer = h('aside', 'drawer'); drawer.tabIndex = -1; drawer.setAttribute('role', 'dialog'); drawer.setAttribute('aria-label', 'Job details');
  var page = h('div', 'page'); page.setAttribute('role', 'main'); add(page, head, sumBox, gates, qbox, lists); root.appendChild(page); add(document.body, scrim, drawer);
  var qformBox = h('div'), tplBox = h('div', 'tpls');
  var qhead = h('div', 'qhead'); add(qbox, qhead, tplBox, qformBox);

  function drawHead() {
    head.textContent = '';
    var l = h('div'); l.appendChild(h('h1', '', 'Away inbox'));
    var s = h('div', 'sub');
    if (model) {
      var c = model.counts; var parts = [];
      parts.push([c.running, 'running']); parts.push([c.review, 'to review']); parts.push([c.waiting, 'waiting']);
      parts.forEach(function (p, i) { if (i) { s.appendChild(document.createTextNode(' \\u00b7 ')); } var b = h('b', '', String(p[0])); s.appendChild(b); s.appendChild(document.createTextNode(' ' + p[1])); });
    } else { s.textContent = 'Loading\\u2026'; }
    l.appendChild(s); head.appendChild(l);
    var r = h('button', 'iconbtn'); r.type = 'button'; r.title = 'Refresh'; r.setAttribute('aria-label', 'Refresh'); r.appendChild(ic('refresh'));
    r.addEventListener('click', function () { r.classList.remove('spin'); void r.offsetWidth; r.classList.add('spin'); api.postMessage({ type: 'refresh' }); });
    head.appendChild(r);
  }

  function drawSummary() {
    sumBox.textContent = '';
    if (!model || !model.summary || !model.summary.show || sumBox.dataset.gone === '1') { return; }
    var s = model.summary;
    var c = h('div', 'sum rise'); c.appendChild(tile('moon'));
    var t = h('div'); var big = h('div', 'big');
    big.appendChild(document.createTextNode('While you were away: ')); big.appendChild(h('b', '', s.done + ' done')); big.appendChild(document.createTextNode(', ')); big.appendChild(h('b', '', s.needYou + ' need you'));
    t.appendChild(big);
    var bits = []; if (s.failed) { bits.push(s.failed + ' failed'); } if (s.blocked) { bits.push(s.blocked + ' waiting for usage or memory'); }
    t.appendChild(h('div', 'small', bits.length ? bits.join(' \\u00b7 ') : 'Everything that finished is below, ready to review.'));
    c.appendChild(t);
    var x = h('button', 'x'); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss'); x.appendChild(ic('x')); x.addEventListener('click', function () { sumBox.dataset.gone = '1'; sumBox.textContent = ''; });
    c.appendChild(x); sumBox.appendChild(c);
  }

  function gate(icon, label, value, bad, pct) {
    var g = h('div', 'gate' + (bad ? ' bad' : '')); var k = h('div', 'k'); k.appendChild(ic(icon)); k.appendChild(document.createTextNode(label)); g.appendChild(k); g.appendChild(h('div', 'v', value));
    if (pct !== undefined && pct !== null) { var m = h('div', 'meter'); var i = h('i'); i.style.width = Math.max(2, Math.min(100, pct)) + '%'; m.appendChild(i); g.appendChild(m); }
    return g;
  }
  function drawGates() {
    gates.textContent = '';
    if (!model) { return; }
    var g = model.gates;
    add(gates, gate('gauge', 'Usage (5 hours)', g.budget.text + (g.budget.ok ? '' : ': jobs wait'), !g.budget.ok, g.budget.pct),
      gate('mem', 'Memory', g.memory.text, !g.memory.ok), gate('play', 'Runner', g.runner.text, !g.runner.ok));
  }

  /* ---------- queue box ---------- */
  function drawLock() {
    qhead.textContent = '';
    qhead.appendChild(h('h2', '', 'Queue a job'));
    if (!model || !model.settings) { return; }
    var st = model.settings, w = h('div', 'lock'); var t = h('div', 'lt');
    t.appendChild(h('b', '', 'Start when I lock the screen'));
    t.appendChild(h('small', '', !st.startOnLock ? 'Off: jobs start as soon as there is room' : st.locked ? 'Screen is locked: jobs are running' : 'Lock it and go: queued jobs start, or Keep going if nothing is queued'));
    var sw = h('button', 'switch'); sw.type = 'button'; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', st.startOnLock ? 'true' : 'false'); sw.setAttribute('aria-label', 'Start when I lock the screen');
    sw.addEventListener('click', function () { api.postMessage({ type: 'setting', key: 'startOnLock', value: !st.startOnLock }); });
    w.appendChild(t); w.appendChild(sw); qhead.appendChild(w);
  }
  var fTitle, fBlank, fPrompt, fProject, fErr, fSubmit;
  function drawTemplates() {
    tplBox.textContent = '';
    var list = (model ? model.templates : []).concat([{ id: 'custom', icon: 'custom', title: 'Your own job', line: 'Write the whole prompt yourself' }]);
    list.forEach(function (t) {
      var b = h('button', 'tpl'); b.type = 'button'; b.setAttribute('aria-pressed', sel && sel.id === t.id ? 'true' : 'false');
      b.appendChild(tile(t.icon)); var d = h('div'); d.appendChild(h('div', 't', t.title)); d.appendChild(h('div', 'l', t.line)); b.appendChild(d);
      b.addEventListener('click', function () { sel = (sel && sel.id === t.id) ? null : t; drawTemplates(); drawForm(); if (sel) { setTimeout(function () { (fBlank || fPrompt || fTitle).focus(); }, 0); } });
      tplBox.appendChild(b);
    });
  }
  function projectSelect(required) {
    var s = h('select'); s.setAttribute('aria-label', 'Project');
    var o0 = h('option', '', required ? 'Pick a project\\u2026' : 'No project (works in its own folder)'); o0.value = ''; s.appendChild(o0);
    (model ? model.projects : []).forEach(function (p) { var o = h('option', '', p.label); o.value = p.id; s.appendChild(o); });
    return s;
  }
  function drawForm() {
    qformBox.textContent = ''; fBlank = fPrompt = fTitle = fProject = fErr = fSubmit = null;
    if (!sel) { return; }
    var f = h('form', 'qform'); f.noValidate = true;
    var custom = sel.id === 'custom';
    if (custom) {
      var l1 = h('label', '', 'Title'); fTitle = h('input'); fTitle.type = 'text'; fTitle.maxLength = 80; fTitle.placeholder = 'Short name for the card'; l1.appendChild(fTitle); f.appendChild(l1);
      var l2 = h('label', '', 'What should it do?'); fPrompt = h('textarea'); fPrompt.maxLength = 12000; fPrompt.placeholder = 'Write it like you would tell Claude'; l2.appendChild(fPrompt); f.appendChild(l2);
    } else {
      var lb = h('label', '', sel.blank + (sel.optional ? ' (optional)' : '')); fBlank = h('input'); fBlank.type = 'text'; fBlank.maxLength = 4000; fBlank.placeholder = sel.placeholder || ''; lb.appendChild(fBlank); f.appendChild(lb);
    }
    if (custom || sel.needsProject) {
      var lp = h('label', '', sel.needsProject ? 'Project (the job works on its own branch copy)' : 'Project (optional)'); fProject = projectSelect(!!sel.needsProject); lp.appendChild(fProject); f.appendChild(lp);
    }
    fErr = h('div', 'err'); fErr.setAttribute('role', 'alert'); f.appendChild(fErr);
    var acts = h('div', 'acts'); fSubmit = h('button', 'btn primary'); fSubmit.type = 'submit'; fSubmit.appendChild(ic('plus')); fSubmit.appendChild(document.createTextNode('Queue job')); acts.appendChild(fSubmit);
    acts.appendChild(h('span', 'hint', 'Runs on its own copy. Nothing touches your project until you press Keep.'));
    f.appendChild(acts);
    f.addEventListener('submit', function (e) { e.preventDefault(); submit(); });
    f.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submit(); } });
    qformBox.appendChild(f);
  }
  function submit() {
    if (!sel || !fSubmit) { return; }
    var m = { type: 'add' };
    if (sel.id === 'custom') { m.title = fTitle.value; m.prompt = fPrompt.value; if (!fPrompt.value.trim()) { fErr.textContent = 'Write what the job should do.'; fPrompt.focus(); return; } }
    else { m.template = sel.id; m.blank = fBlank.value; if (!sel.optional && !fBlank.value.trim()) { fErr.textContent = 'Fill in: ' + sel.blank; fBlank.focus(); return; } }
    if (fProject) { m.project = fProject.value; if (sel.needsProject && !m.project) { fErr.textContent = 'Pick a project for this job.'; fProject.focus(); return; } }
    fErr.textContent = ''; fSubmit.disabled = true; api.postMessage(m);
  }

  /* ---------- job lists ---------- */
  function jobCard(j, i) {
    var c = h('div', 'card job rise ' + j.status); c.setAttribute('role', 'button'); c.tabIndex = 0; c.dataset.id = j.id; c.style.setProperty('--i', String(Math.min(i, 8)));
    var top = h('div', 'top'); top.appendChild(tile(STATUS_ICON[j.status] || 'file')); top.appendChild(h('div', 'ttl', j.title)); top.appendChild(chipFor(j)); c.appendChild(top);
    var meta = h('div', 'meta');
    if (j.status === 'running') { meta.appendChild(h('span', 'dot')); }
    var bits = []; if (j.project) { bits.push(j.project); } else { bits.push('own folder'); }
    bits.push(j.status === 'running' ? 'started ' + j.started + (j.took ? ' \\u00b7 ' + j.took : '') : j.ended ? 'ended ' + j.ended + (j.took ? ' \\u00b7 took ' + j.took : '') : 'added ' + j.created);
    meta.appendChild(document.createTextNode(bits.join(' \\u00b7 '))); c.appendChild(meta);
    if (j.error && j.status === 'failed') { c.appendChild(h('div', 'note err', j.error)); }
    else if (j.reason && (j.status === 'waiting-budget' || j.status === 'waiting-memory')) { c.appendChild(h('div', 'note', j.reason)); }
    else if (j.halfMerge) { c.appendChild(h('div', 'note d', j.halfMerge)); } else if (j.status === 'done') { c.appendChild(h('div', 'note', j.unseen ? 'New: open it to see what changed' : 'Reviewed, waiting for Keep or Drop')); }
    function open() { openDrawer(j.id); }
    c.addEventListener('click', open); c.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    return c;
  }
  function section(title, icon, jobs, compact) {
    if (!jobs.length) { return null; }
    var s = h('section', 'sec'); var hd = h('h2'); var sg = h('span', 'sign'); sg.appendChild(ic(icon)); hd.appendChild(sg); hd.appendChild(document.createTextNode(title)); hd.appendChild(h('span', 'count', String(jobs.length))); s.appendChild(hd);
    var g = h('div', compact ? 'fin' : 'jobs');
    jobs.forEach(function (j, i) {
      if (!compact) { g.appendChild(jobCard(j, i)); return; }
      var r = h('button', 'row'); r.type = 'button'; r.appendChild(ic(STATUS_ICON[j.status])); r.appendChild(h('span', 'ttl', j.title)); r.appendChild(h('span', 'kdim', j.statusLabel + (j.ended ? ' \\u00b7 ' + j.ended : '')));
      r.addEventListener('click', function () { openDrawer(j.id); }); g.appendChild(r);
    });
    s.appendChild(g); return s;
  }
  function drawLists() {
    lists.textContent = '';
    if (!model) { return; }
    var js = model.jobs;
    var by = function (f) { return js.filter(f); };
    var secs = [section('Needs your review', 'check', by(function (j) { return j.status === 'done' || j.status === 'failed'; })),
      section('Running', 'play', by(function (j) { return j.status === 'running'; })),
      section('Waiting', 'clock', by(function (j) { return j.status === 'queued' || j.status === 'waiting-budget' || j.status === 'waiting-memory'; })),
      section('Finished', 'file', by(function (j) { return j.status === 'kept' || j.status === 'dropped'; }), true)];
    var any = false; secs.forEach(function (s) { if (s) { lists.appendChild(s); any = true; } });
    if (!any) {
      var st = h('div', 'state'); st.appendChild(h('div', 'big', 'Nothing queued yet')); st.appendChild(document.createTextNode('Pick a ready-made job above, press Queue, and go for a walk. The result waits here.')); lists.appendChild(st);
    }
    if (firstDraw) { firstDraw = false; VSC.stagger([].slice.call(page.querySelectorAll('.gate'))); }
  }

  /* ---------- drawer ---------- */
  function jobById(id) { return model && model.jobs.filter(function (j) { return j.id === id; })[0]; }
  function closeDrawer() { drawerId = null; ask = null; drawer.classList.remove('on'); scrim.classList.remove('on'); }
  scrim.addEventListener('click', closeDrawer);
  function openDrawer(id) {
    drawerId = id; ask = null; var j = jobById(id); if (!j) { return; }
    delete files[id]; delete notes[id]; delete reports[id]; openFile = {};
    drawer.classList.add('on'); scrim.classList.add('on');
    drawDrawer(); api.postMessage({ type: 'report', id: id }); api.postMessage({ type: 'files', id: id });
    setTimeout(function () { drawer.focus(); }, 0);
  }
  function stat(k, v) { var s = h('div', 'stat'); s.appendChild(h('div', 'k', k)); s.appendChild(h('div', 'v', v || '\\u2014')); return s; }
  function renderReport(text) {
    var p = h('div', 'rep'); p.setAttribute('tabindex', '0'); p.setAttribute('role', 'region'); p.setAttribute('aria-label', 'Report');
    if (!text) { p.textContent = 'No report yet.'; return p; }
    var prevBlank = true;
    String(text).split('\\n').forEach(function (line, i) {
      if (!line.trim()) { if (prevBlank) { return; } prevBlank = true; p.appendChild(document.createTextNode('\\n')); return; } prevBlank = false;
      var m = /^#{1,3}\\s+(.*)$/.exec(line);
      if (m) { p.appendChild(h('span', 'h', m[1])); } else { p.appendChild(document.createTextNode(line + '\\n')); }
    });
    return p;
  }
  function fileRow(id, f) {
    var w = h('div', 'file'); var b = h('button'); b.type = 'button'; b.setAttribute('aria-expanded', openFile[id + ':' + f.n] ? 'true' : 'false');
    b.appendChild(h('span', 'st', f.status)); b.appendChild(h('span', 'p', f.path)); if (f.tooLong) { b.appendChild(h('span', 'd', 'longer than 200 KB, blocks Keep')); } else if (f.linkReason) { b.appendChild(h('span', 'd', 'symbolic link, blocks Keep')); } else if (f.binary) { b.appendChild(h('span', f.blocksKeep ? 'd' : 'kdim', f.blocksKeep ? 'binary, blocks Keep' : f.newImage ? 'new image' : 'binary')); } else { b.appendChild(h('span', 'a', '+' + f.add)); b.appendChild(h('span', 'd', '\\u2212' + f.del)); } if (f.remoteMedia) { b.appendChild(h('span', 'd', 'can load web content (image or HTML)')); } if (f.autoRun) { b.appendChild(h('span', 'd', 'runs by itself once kept')); }
    var holder = h('div'); w.appendChild(b); w.appendChild(holder);
    function show(d) {
      holder.textContent = '';
      if (d.binary) { holder.appendChild(h('div', d.blocksKeep ? 'd' : 'kdim', d.blocksKeep ? 'Binary file changed. It cannot be reviewed here, so Keep is blocked: drop the job or look at it in git.' : d.newImage ? 'New image (the first bytes match its type). Not shown as text.' : 'Binary file, no text diff.')); holder.firstChild.style.padding = '8px 12px'; return; }
      var pre = h('pre', 'diff'); String(d.text).split('\\n').forEach(function (ln) { var cls = ln.charAt(0) === '+' && ln.slice(0, 3) !== '+++' ? 'add' : ln.charAt(0) === '-' && ln.slice(0, 3) !== '---' ? 'del' : ln.slice(0, 2) === '@@' ? 'hk' : ''; pre.appendChild(h('span', cls, ln || ' ')); });
      holder.appendChild(pre); if (d.truncated) { holder.appendChild(h('div', 'd', 'Cut: the diff is longer than 200 KB, so part of it cannot be seen here and Keep is blocked: drop the job or look at it in git.')); } if (d.linkReason) { holder.appendChild(h('div', 'd', 'Keep is blocked: ' + d.linkReason + '.')); }
    }
    b.addEventListener('click', function () {
      var key = id + ':' + f.n; if (openFile[key]) { openFile[key] = null; holder.textContent = ''; b.setAttribute('aria-expanded', 'false'); return; }
      openFile[key] = { show: show, f: f }; b.setAttribute('aria-expanded', 'true'); api.postMessage({ type: 'file', id: id, n: f.n });
    });
    return w;
  }
  function drawDrawer() {
    var j = jobById(drawerId); drawer.textContent = ''; if (!j) { return; }
    var hd = h('div', 'd-head'); hd.appendChild(tile(STATUS_ICON[j.status] || 'file'));
    var tt = h('div', 'd-title'); tt.appendChild(h('h2', '', j.title)); tt.appendChild(h('div', 'd-kick', j.statusLabel)); hd.appendChild(tt);
    var x = h('button', 'x'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.appendChild(ic('x')); x.addEventListener('click', closeDrawer); hd.appendChild(x); drawer.appendChild(hd);
    var body = h('div', 'd-body'); var st = h('div', 'stats');
    add(st, stat('Project', j.project || 'Own folder'), stat('Added', j.created), stat(j.status === 'running' ? 'Running for' : 'Took', j.took), stat('Branch', j.branch));
    body.appendChild(st);
    if (j.error && j.status === 'failed') { var w = h('div', 'd-sec'); w.appendChild(h('h3', '', 'What went wrong')); w.appendChild(h('div', 'when', j.error)); body.appendChild(w); }
    if (j.reason && j.status.indexOf('waiting') === 0) { var w2 = h('div', 'd-sec'); w2.appendChild(h('h3', '', 'Why it waits')); w2.appendChild(h('div', 'when', j.reason)); body.appendChild(w2); }
    if (j.staged) { var tg2 = h('div', 'd-sec'); tg2.appendChild(h('div', 'kdim', 'Two steps: first it reads the web (and none of your notes), then it writes the draft with your notes (and no web). ')); body.appendChild(tg2); }
    if (j.web) { var tg = h('div', 'd-sec'); tg.appendChild(h('div', 'kdim', 'Allowed to read the web. ')); body.appendChild(tg); }
    var rs = h('div', 'd-sec'); rs.appendChild(h('h3', '', 'Report')); var rb = h('div', 'repbox'); rb.appendChild(renderReport(reports[j.id] === undefined ? 'Loading\\u2026' : reports[j.id])); rs.appendChild(rb); body.appendChild(rs);
    if (j.project) { var cs = h('div', 'd-sec'); cs.appendChild(h('h3', '', 'Changes')); var fb = h('div', 'files'); fb.id = 'filebox';
      var fl = files[j.id]; if (fl === undefined && notes[j.id]) { fb.appendChild(h('div', 'kdim', notes[j.id])); } else if (fl === undefined) { fb.appendChild(h('div', 'kdim', 'Loading\\u2026')); } else if (!fl.length) { fb.appendChild(h('div', 'kdim', 'No file changes.')); } else { fl.forEach(function (f) { fb.appendChild(fileRow(j.id, f)); }); }
      cs.appendChild(fb); body.appendChild(cs); }
    var ps = h('div', 'd-sec'); var dt = h('details'); dt.appendChild(h('summary', '', 'What it was asked')); dt.appendChild(h('p', '', j.prompt)); ps.appendChild(dt); body.appendChild(ps);
    drawer.appendChild(body);
    var ft = h('div', 'd-foot');
    if (ask) {
      var a = h('div', 'ask'); var nf = (files[j.id] || []).length; var blocked = (files[j.id] || []).filter(function (f) { return f.blocksKeep; }).length; a.appendChild(h('span', '', ask === 'keep' ? 'Merge ' + nf + ' file' + (nf === 1 ? '' : 's') + (blocked ? ' (' + blocked + ' block Keep)' : '') + ' into ' + (j.startBranch || 'your branch') + '?' : ask === 'drop' ? 'Drop this job?' : 'Stop this job?'));
      var media = ask === 'keep' ? (files[j.id] || []).filter(function (f) { return f.remoteMedia; }) : []; var ackBox = null;
      if (media.length) { var lab = h('label', 'd'); ackBox = document.createElement('input'); ackBox.type = 'checkbox'; lab.appendChild(ackBox); lab.appendChild(document.createTextNode(' ' + media.length + ' file' + (media.length === 1 ? '' : 's') + ' (' + media.slice(0, 3).map(function (f) { return f.path; }).join(', ') + ') can load images or HTML from the web when opened in a preview. I will open them as plain text. ')); a.appendChild(lab); }
      var runs = ask === 'keep' ? (files[j.id] || []).filter(function (f) { return f.autoRun; }) : []; var runBox = null;
      if (runs.length) { var lab2 = h('label', 'd'); runBox = document.createElement('input'); runBox.type = 'checkbox'; lab2.appendChild(runBox); lab2.appendChild(document.createTextNode(' ' + runs.length + ' file' + (runs.length === 1 ? '' : 's') + ' (' + runs.slice(0, 3).map(function (f) { return f.path; }).join(', ') + ') run by themselves once kept (settings, tasks, hooks, workflows or package scripts). I have read them. ')); a.appendChild(lab2); }
      var ticked = function () { return (!media.length || (ackBox && ackBox.checked)) && (!runs.length || (runBox && runBox.checked)); };
      var yes = btn('Yes', 'primary', function () { var t = ask; if (t === 'keep' && !ticked()) { return; } ask = null; api.postMessage({ type: t, id: j.id, ackMedia: !!(ackBox && ackBox.checked), ackAutoRun: !!(runBox && runBox.checked) }); drawDrawer(); });
      if (media.length || runs.length) { yes.disabled = true; [ackBox, runBox].forEach(function (x) { if (x) { x.addEventListener('change', function () { yes.disabled = !ticked(); }); } }); }
      a.appendChild(yes);
      a.appendChild(btn('No', '', function () { ask = null; drawDrawer(); })); ft.appendChild(a);
    } else {
      if (j.status === 'done') { ft.appendChild(btn(j.project ? 'Keep changes' : 'Mark as done', 'primary', function () { if (j.project) { ask = 'keep'; drawDrawer(); } else { api.postMessage({ type: 'keep', id: j.id }); } }, 'check')); }
      if (j.status === 'queued' || j.status === 'waiting-budget' || j.status === 'waiting-memory') { ft.appendChild(btn('Start now', 'primary', function () { api.postMessage({ type: 'runNow', id: j.id }); }, 'play')); }
      if (j.status === 'running') { ft.appendChild(btn('Stop', '', function () { ask = 'stop'; drawDrawer(); }, 'x')); }
      if (j.status !== 'kept' && j.status !== 'dropped' && j.status !== 'running') { ft.appendChild(btn(j.status === 'done' ? 'Drop' : j.status === 'failed' ? 'Drop' : 'Cancel job', '', function () { ask = 'drop'; drawDrawer(); }, 'trash')); }
      ft.appendChild(h('span', 'grow')); if (j.status === 'done' || j.status === 'failed') { ft.appendChild(btn('Open report', '', function () { api.postMessage({ type: 'openReport', id: j.id }); }, 'file')); }
    }
    drawer.appendChild(ft);
  }

  /* ---------- state ---------- */
  function build() {
    if (model && model.unsupported) { page.textContent = ''; var u = h('div', 'state'); u.appendChild(h('div', 'big', 'Away needs Linux with bubblewrap')); u.appendChild(document.createTextNode(model.unsupported)); page.appendChild(u); return; }
    if (failure) { page.textContent = ''; var s = h('div', 'state err'); s.appendChild(h('div', 'big', 'Could not load the Away inbox')); s.appendChild(document.createTextNode(failure)); var r = h('button', 'retry btn', 'Try again'); r.addEventListener('click', function () { api.postMessage({ type: 'refresh' }); }); s.appendChild(r); page.appendChild(s); return; }
    if (!head.parentNode) { page.textContent = ''; add(page, head, sumBox, gates, qbox, lists); }
    drawHead(); drawSummary(); drawGates(); drawLock(); drawTemplates(); if (!qformBox.firstChild) { drawForm(); } else { refreshProjects(); } drawLists();
    if (!model) { lists.appendChild(h('div', 'skel')); }
    if (drawerId) { if (jobById(drawerId)) { drawDrawer(); } else { closeDrawer(); } }
  }
  function refreshProjects() { if (fProject && model) { var cur = fProject.value; var n = projectSelect(!!(sel && sel.needsProject)); n.value = cur; fProject.textContent = ''; [].slice.call(n.children).forEach(function (o) { fProject.appendChild(o); }); fProject.value = cur; } }
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (ask) { ask = null; drawDrawer(); } else if (drawerId) { closeDrawer(); } else if (sel) { sel = null; drawTemplates(); drawForm(); } } });
  window.addEventListener('message', function (e) {
    var m = e.data; if (!m) { return; }
    if (m.type === 'model') { model = m.model; failure = ''; build(); }
    else if (m.type === 'error') { failure = m.message || 'Unknown error'; build(); }
    else if (m.type === 'report') { reports[m.id] = m.text; if (m.id === drawerId) { var rb = drawer.querySelector('.repbox'); if (rb) { rb.textContent = ''; rb.appendChild(renderReport(m.text)); } } }
    else if (m.type === 'files') { if (m.note && !(m.files || []).length && m.note.indexOf('finished') >= 0) { delete files[m.id]; notes[m.id] = m.note; } else { files[m.id] = m.files || []; delete notes[m.id]; } if (m.id === drawerId) { drawDrawer(); } }
    else if (m.type === 'file') { var o = openFile[m.id + ':' + m.n]; if (o) { o.show(m); } }
    else if (m.type === 'result') {
      toast(m.text || (m.ok ? 'Done' : 'Failed'));
      if (m.added) { sel = null; drawTemplates(); drawForm(); } else if (fSubmit) { fSubmit.disabled = false; if (!m.ok && fErr) { fErr.textContent = m.text; } }
      if (m.model) { model = m.model; build(); }
      if (m.ok && (m.id && drawerId === m.id)) { var jj = jobById(m.id); if (jj && (jj.status === 'kept' || jj.status === 'dropped')) { closeDrawer(); } }
    }
  });
  build();
  api.postMessage({ type: 'ready' });
})();
`;

function renderAwayHtml({ nonce, cspSource = "'self'", extraCss = '', preamble = '', title = 'VS claude Away inbox', motion = 'rich', glass }) {
	return renderShell({ nonce, cspSource, extraCss, preamble, title, css: CSS, js: JS, motion, glass });
}

module.exports = { renderAwayHtml, CSS, JS };
