'use strict';
const { MOTION_JS, renderShell } = require('../ui/glassStyles');
// Builds the Crab army page. No vscode import: the preview script and the tests use it too.
// The page renders a model (see data/crabArmy.js, published by crabs/handler.js) received by postMessage. Every string goes in as text, never as HTML.
// The page sends back ids only: ready, refresh, openSession {id}. A click on any crab opens its parent session.
// It asks for a fresh model every 2 s, only while visible. Crabs are updated in place (keyed by id), so their animations never restart.

const CSS = `html { --warn: var(--vscode-editorWarning-foreground, #e0a93a); --err: var(--vscode-errorForeground, #f48771); --ok: var(--vscode-testing-iconPassed, #73c991); }
.hd-crab .c-sprite { width: 48px; height: 36px; }
.titlerow { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.live { display: inline-flex; align-items: center; gap: 7px; height: 22px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--line); color: var(--dim); font-size: 11.5px; }
.live i { width: 6px; height: 6px; border-radius: 50%; background: var(--ok); }
.live.paused i { background: var(--warn); }
.tally { margin-top: 22px; display: flex; flex-wrap: wrap; gap: 10px; }
.tally .t { display: inline-flex; align-items: baseline; gap: 8px; padding: 10px 16px; border-radius: 12px; border: 1px solid var(--line); background: color-mix(in srgb, var(--text) 4%, transparent); }
.tally .t b { font-size: 24px; font-weight: 600; letter-spacing: -.01em; line-height: 1; }
.tally .t span { color: var(--dim); font-size: 12px; }
.tally .t.k-working b { color: var(--accent-fg); }
.tally .t.k-waiting b { color: var(--warn); }
.tally .t.k-failed b { color: var(--err); }
.army { margin-top: 28px; display: grid; grid-template-columns: repeat(auto-fill, minmax(460px, 1fr)); gap: 18px; align-items: start; }
.form { position: relative; border: 1px solid var(--line); border-radius: 16px; padding: 18px 20px 22px; overflow: hidden;
  background: radial-gradient(420px 220px at 18% 0%, color-mix(in srgb, var(--accent) 7%, transparent), transparent 70%), color-mix(in srgb, var(--text) 3%, transparent); }
.form.f-working { border-color: color-mix(in srgb, var(--accent) 42%, var(--line)); }
.form.f-waiting { border-color: color-mix(in srgb, var(--warn) 55%, var(--line)); }
.form.f-failed { border-color: color-mix(in srgb, var(--err) 45%, var(--line)); }
.form.f-done { opacity: .72; }
.form.f-done:hover { opacity: 1; }
.f-head { display: flex; align-items: baseline; gap: 10px; min-width: 0; margin-bottom: 14px; }
.f-title { font-size: 13.5px; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.f-proj { color: var(--dim); font-size: 12px; margin-left: auto; flex: none; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.squad { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 16px; align-items: start; }
.squad:not(.has-subs) { grid-template-columns: 200px; }
.form.has-subs { grid-column: 1 / -1; }
.subs { display: grid; grid-template-columns: repeat(auto-fill, 176px); gap: 14px 12px; align-content: start; padding-bottom: 10px; }
.subs .crab:nth-child(even) { transform: translateY(10px); }

.crab { all: unset; box-sizing: border-box; position: relative; display: block; width: 176px; padding: 10px 12px 12px; border-radius: 12px; border: 1px solid var(--line); background: color-mix(in srgb, var(--text) 5%, var(--vscode-editor-background, #1b1b1a)); cursor: pointer; color: var(--text); font: inherit; transition: border-color 160ms, background 160ms; }
.crab.main { width: 200px; }
.crab:hover, .crab:focus-visible { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 9%, var(--vscode-editor-background, #1b1b1a)); }
.crab:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.c-top { display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; }
.c-sprite { flex: none; width: 64px; height: 48px; display: block; }
.main .c-sprite { width: 80px; height: 60px; }
.chip.st { font-size: 10.5px; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: color-mix(in srgb, var(--text) 12%, transparent); color: var(--dim); white-space: nowrap; }
.s-working .chip.st { background: var(--accent); color: var(--btn-on, #fff); }
.s-waiting .chip.st { background: var(--warn); color: #1b1b1a; }
.s-failed .chip.st { background: var(--err); color: #1b1b1a; }
.s-done .chip.st { background: color-mix(in srgb, var(--ok) 22%, transparent); color: var(--ok); }
.c-name { margin-top: 8px; font-size: 12px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.c-tool { margin-top: 3px; height: 16px; font-size: 11.5px; color: var(--dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.c-tool b { color: var(--text); font-weight: 600; margin-right: 5px; }
.s-working .c-tool b { color: var(--accent-fg); }
.c-meta { margin-top: 8px; display: flex; justify-content: space-between; font-size: 11px; color: var(--dim); font-variant-numeric: tabular-nums; }
.c-ctx { margin-top: 6px; height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--text) 12%, transparent); overflow: hidden; }
.c-ctx i { display: block; height: 100%; width: 0; background: var(--accent); transition: width 600ms; }
.c-ctx.hi i { background: var(--warn); }
.c-ctx.full i { background: var(--err); }
.c-bubble { position: absolute; top: 8px; left: 56px; font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 8px; background: var(--warn); color: #1b1b1a; display: none; animation: bubble 1.1s ease-in-out infinite; }
.main .c-bubble { left: 70px; }
.s-waiting .c-bubble { display: block; }
@keyframes bubble { 50% { transform: translateY(-3px); } }

.state { margin-top: 60px; text-align: center; color: var(--dim); }
.state h2 { color: var(--text); font-size: 18px; margin: 12px 0 6px; }
.state .sprite-lg { width: 120px; height: 90px; opacity: .8; }

/* the pixel crab: body, claws, legs and eyes are rects; the state classes pick the animation */
.px { shape-rendering: crispEdges; overflow: visible; }
.px .body { fill: var(--accent); }
.px .shade { fill: color-mix(in srgb, var(--accent) 62%, #000); }
.px .eye { fill: #1b1b1a; transform-box: fill-box; transform-origin: 50% 50%; }
.px .shadow { fill: rgba(0,0,0,.28); }
.px g { transform-box: fill-box; transform-origin: 50% 100%; }
.s-working .px .whole { animation: bob .46s steps(1) infinite; }
.s-working .px .cl-l { animation: snipL .46s steps(1) infinite; }
.s-working .px .cl-r { animation: snipR .46s steps(1) infinite .23s; }
.s-working .px .legs-a { animation: stepA .46s steps(1) infinite; }
.s-working .px .legs-b { animation: stepB .46s steps(1) infinite; }
.s-working .px .eye { animation: look 2.4s steps(1) infinite; }
.s-done .px .whole { animation: breathe 3.2s ease-in-out infinite; }
.s-done .px .eye { animation: blink 4.5s steps(1) infinite; }
.s-waiting .px .cl-r { animation: raise .9s steps(1) infinite; }
.s-waiting .px .eye { animation: look 1.8s steps(1) infinite; }
.s-failed .px .body, .s-failed .px .shade { filter: saturate(.35) brightness(.85); }
.s-failed .px .whole { animation: shake .3s steps(1) infinite; }
@keyframes bob { 0% { transform: translateY(0); } 50% { transform: translateY(-1px); } }
@keyframes snipL { 0% { transform: rotate(0); } 50% { transform: translateY(-1px); } }
@keyframes snipR { 0% { transform: rotate(0); } 50% { transform: translateY(-1px); } }
@keyframes stepA { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
@keyframes stepB { 0%, 100% { opacity: 0; } 50% { opacity: 1; } }
@keyframes look { 0%, 60% { transform: translateX(0); } 70%, 85% { transform: translateX(1px); } 90% { transform: translateX(-1px); } }
@keyframes breathe { 50% { transform: translateY(.5px) scaleY(.97); } }
@keyframes blink { 0%, 92%, 100% { transform: scaleY(1); } 94%, 98% { transform: scaleY(.15); } }
@keyframes raise { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
@keyframes shake { 0%, 100% { transform: translateX(0); } 50% { transform: translateX(.5px); } }
html[data-motion="off"] .px *, html[data-motion="off"] .c-bubble, html[data-motion="off"] .c-ctx i { animation: none !important; transition: none !important; }
@media (prefers-reduced-motion: reduce) { .px *, .c-bubble { animation: none !important; } }
@media (max-width: 999px) { .army { grid-template-columns: minmax(0, 1fr); } }
`;

const POLL_JS = `
function pollAllowed(hostVisible, docState) { return hostVisible !== false && docState !== 'hidden'; }
`;

// Pixel art, 16 x 12 cells. Letters: B body, S shade (claws, legs), E eye. One string per row.
const SPRITE_JS = `
var SPR = {
  claws: [
    { cls: 'cl-l', rows: [[0, 3, 'SS'], [0, 4, 'SSS'], [1, 5, 'SS']] },
    { cls: 'cl-r', rows: [[14, 3, 'SS'], [13, 4, 'SSS'], [13, 5, 'SS']] }
  ],
  body: [[3, 1, 'BBBBBBBBBB'], [2, 2, 'BBBBBBBBBBBB'], [2, 3, 'BBBBBBBBBBBB'], [2, 4, 'BBBBBBBBBBBB'], [2, 5, 'BBBBBBBBBBBB'], [3, 6, 'BBBBBBBBBB'], [4, 7, 'BBBBBBBB']],
  eyes: [[5, 3, 'E'], [5, 4, 'E'], [10, 3, 'E'], [10, 4, 'E']],
  legsA: [[3, 8, 'S'], [3, 9, 'S'], [6, 8, 'S'], [6, 9, 'S'], [9, 8, 'S'], [9, 9, 'S'], [12, 8, 'S']],
  legsB: [[4, 8, 'S'], [4, 9, 'S'], [7, 8, 'S'], [7, 9, 'S'], [10, 8, 'S'], [10, 9, 'S'], [11, 8, 'S']]
};
`;

const JS = MOTION_JS + POLL_JS + SPRITE_JS + `
(function () {
  var api = acquireVsCodeApi();
  var root = document.getElementById('root');
  var NS = 'http://www.w3.org/2000/svg';
  var POLL_MS = 2000;
  var model = null, failure = '', hostVisible = true, el = {}, forms = {}, crabs = {};
  var LABEL = { working: 'Working', waiting: 'Needs you', done: 'Done', failed: 'Failed' };

  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined && text !== null) { e.textContent = text; } return e; }
  function s(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) { e.setAttribute(k, attrs[k]); } return e; }
  function add(p) { for (var i = 1; i < arguments.length; i++) { if (arguments[i]) { p.appendChild(arguments[i]); } } return p; }
  function post(m) { api.postMessage(m); }

  function fmtDur(ms) {
    var t = Math.floor(ms / 1000);
    if (t < 60) { return t + 's'; }
    var m = Math.floor(t / 60); if (m < 60) { return m + 'm ' + (t % 60 < 10 ? '0' : '') + (t % 60) + 's'; }
    var hr = Math.floor(m / 60); return hr + 'h ' + (m % 60 < 10 ? '0' : '') + (m % 60) + 'm';
  }
  function fmtTok(n) { return n === null || n === undefined ? '-' : n >= 1000000 ? (n / 1000000).toFixed(1) + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n); }

  function rects(g, list, cls) {
    list.forEach(function (r) { for (var i = 0; i < r[2].length; i++) { var ch = r[2][i]; g.appendChild(s('rect', { x: r[0] + i, y: r[1], width: 1, height: 1, 'class': ch === 'B' ? 'body' : ch === 'S' ? 'shade' : 'eye' })); } });
  }
  function sprite(extra) {
    var v = s('svg', { 'class': 'px ' + (extra || 'c-sprite'), viewBox: '0 0 16 12', 'aria-hidden': 'true' });
    v.appendChild(s('rect', { 'class': 'shadow', x: 2, y: 10, width: 12, height: 1 }));
    var whole = s('g', { 'class': 'whole' });
    var cl = s('g', { 'class': 'cl-l' }); rects(cl, SPR.claws[0].rows); whole.appendChild(cl);
    var cr = s('g', { 'class': 'cl-r' }); rects(cr, SPR.claws[1].rows); whole.appendChild(cr);
    var la = s('g', { 'class': 'legs-a' }); rects(la, SPR.legsA); whole.appendChild(la);
    var lb = s('g', { 'class': 'legs-b' }); rects(lb, SPR.legsB); whole.appendChild(lb);
    var b = s('g', { 'class': 'torso' }); rects(b, SPR.body); whole.appendChild(b);
    var e = s('g', { 'class': 'eyes' }); rects(e, SPR.eyes); whole.appendChild(e);
    v.appendChild(whole);
    return v;
  }

  function makeCrab(id, isMain) {
    var b = h('button', 'crab' + (isMain ? ' main' : '')); b.type = 'button';
    var top = h('div', 'c-top'), chip = h('span', 'chip st');
    add(top, sprite(), chip);
    var bubble = h('span', 'c-bubble', '?');
    var name = h('div', 'c-name'), tool = h('div', 'c-tool'), meta = h('div', 'c-meta'), run = h('span'), tok = h('span');
    add(meta, run, tok);
    var ctx = h('div', 'c-ctx'), bar = h('i'); ctx.appendChild(bar);
    add(b, top, bubble, name, tool, meta, ctx);
    return { el: b, chip: chip, name: name, tool: tool, run: run, tok: tok, ctx: ctx, bar: bar };
  }
  function updCrab(c, d, nowOffset, isMain, sess) {
    c.el.className = 'crab' + (isMain ? ' main' : '') + ' s-' + d.status;
    c.chip.textContent = LABEL[d.status] || d.status;
    c.name.textContent = isMain ? 'Main session' : (d.name || 'Subagent');
    c.name.title = d.reason || '';
    c.tool.textContent = '';
    if (d.tool) { c.tool.appendChild(h('b', '', d.tool.name)); c.tool.appendChild(document.createTextNode(d.tool.target || '')); }
    else { c.tool.textContent = d.reason || ''; }
    c.run.textContent = fmtDur(d.status === 'working' || d.status === 'waiting' ? d.runMs + nowOffset : d.runMs);
    c.run.setAttribute('data-run', String(d.runMs)); c.run.setAttribute('data-live', d.status === 'working' || d.status === 'waiting' ? '1' : '');
    c.tok.textContent = d.tokens === null ? '' : (d.context ? '~' + fmtTok(d.context.used) + ' ctx' : fmtTok(d.tokens));
    c.tok.title = d.context ? 'About ' + d.context.pct + '% of an assumed ' + fmtTok(d.context.window) + ' window' : '';
    c.bar.style.width = (d.context ? d.context.pct : 0) + '%';
    c.ctx.className = 'c-ctx' + (d.context && d.context.pct >= 95 ? ' full' : d.context && d.context.pct >= 80 ? ' hi' : '');
    c.el.setAttribute('aria-label', (isMain ? 'Session ' + (sess.title || '') : 'Subagent ' + (d.name || '')) + ', ' + (LABEL[d.status] || d.status) + (d.tool ? ', ' + d.tool.name + ' ' + (d.tool.target || '') : ''));
  }

  function formStatus(f) {
    var all = (f.main ? [f.main] : []).concat(f.subs).map(function (c) { return c.status; });
    return all.indexOf('waiting') >= 0 ? 'waiting' : all.indexOf('working') >= 0 ? 'working' : all.indexOf('failed') >= 0 ? 'failed' : 'done';
  }
  function makeForm(f) {
    var box = h('section', 'form'), head = h('div', 'f-head'), title = h('div', 'f-title'), proj = h('div', 'f-proj');
    add(head, title, proj);
    var squad = h('div', 'squad'), subs = h('div', 'subs');
    add(box, head, squad);
    return { el: box, title: title, proj: proj, squad: squad, subs: subs, main: null, subCrabs: {} };
  }

  function renderAll() {
    if (!model || !el.page) { return; }
    var nowOffset = Math.max(0, Date.now() - clientAt);
    var sm = model.summary;
    el.tally.textContent = '';
    [['crabs', 'crabs', sm.crabs], ['working', 'working', sm.working], ['waiting', 'need you', sm.waiting], ['done', 'done', sm.done], ['failed', 'failed', sm.failed]].forEach(function (t) {
      var d = h('div', 't k-' + t[0]); add(d, h('b', '', String(t[2])), h('span', '', t[1])); el.tally.appendChild(d);
    });
    el.sub.textContent = sm.sessions + (sm.sessions === 1 ? ' session' : ' sessions') + ' active in the last 30 minutes';
    var seen = {};
    model.formations.forEach(function (f, idx) {
      seen[f.id] = true;
      var F = forms[f.id];
      if (!F) { F = forms[f.id] = makeForm(f); }
      F.el.className = 'form f-' + formStatus(f);
      F.title.textContent = f.title || (f.main ? 'Session' : 'Subagents of an older session');
      F.proj.textContent = f.project || '';
      if (f.main) {
        if (!F.main) { F.main = makeCrab(f.id, true); F.main.el.addEventListener('click', function () { post({ type: 'openSession', id: f.id }); }); F.squad.insertBefore(F.main.el, F.squad.firstChild); }
        updCrab(F.main, f.main, nowOffset, true, f);
      }
      F.squad.className = 'squad' + (f.subs.length ? ' has-subs' : ''); F.el.className += f.subs.length ? ' has-subs' : '';
      if (f.subs.length && !F.subs.parentNode) { F.squad.appendChild(F.subs); }
      if (!f.subs.length && F.subs.parentNode) { F.subs.parentNode.removeChild(F.subs); }
      var subSeen = {};
      f.subs.forEach(function (c) {
        subSeen[c.id] = true;
        var C = F.subCrabs[c.id];
        if (!C) { C = F.subCrabs[c.id] = makeCrab(c.id, false); C.el.addEventListener('click', function () { post({ type: 'openSession', id: f.id }); }); }
        F.subs.appendChild(C.el);
        updCrab(C, c, nowOffset, false, f);
      });
      Object.keys(F.subCrabs).forEach(function (k) { if (!subSeen[k]) { var n = F.subCrabs[k].el; if (n.parentNode) { n.parentNode.removeChild(n); } delete F.subCrabs[k]; } });
      el.army.appendChild(F.el); // appending in order keeps the model's order (needs you first) without recreating anything
    });
    Object.keys(forms).forEach(function (k) { if (!seen[k]) { var n = forms[k].el; if (n.parentNode) { n.parentNode.removeChild(n); } delete forms[k]; } });
    el.quiet.hidden = model.formations.length > 0;
  }
  var clientAt = Date.now();
  function tickRun() {
    var off = Math.max(0, Date.now() - clientAt);
    var nodes = document.querySelectorAll('[data-live="1"]');
    for (var i = 0; i < nodes.length; i++) { nodes[i].textContent = fmtDur(Number(nodes[i].getAttribute('data-run')) + off); }
  }

  function build() {
    root.textContent = ''; forms = {};
    var page = h('div', 'page'); root.appendChild(page);
    var head = h('div', 'head'), left = h('div'), tr = h('div', 'titlerow');
    var live = h('span', 'live'); live.appendChild(h('i')); live.appendChild(document.createTextNode('Live \\u00B7 every 2 s'));
    var logo = h('span', 's-working hd-crab'); logo.appendChild(sprite('c-sprite'));
    add(tr, logo, h('h1', '', 'Crab army'), live);
    var sub = h('div', 'sub', 'Looking\\u2026'); add(left, tr, sub); head.appendChild(left); page.appendChild(head);
    el = { page: page, sub: sub, live: live, tally: h('div', 'tally'), army: h('div', 'army'), quiet: h('div', 'state') };
    el.quiet.hidden = true;
    var big = h('span', 's-done'); big.appendChild(sprite('sprite-lg'));
    add(el.quiet, big, h('h2', '', 'No crabs yet'), h('p', '', 'Start a Claude Code session and its crab shows up here, with every subagent beside it.'));
    add(page, el.tally, el.army, el.quiet);
    if (model) { renderAll(); }
  }

  var timer = null;
  function setLive() { if (el.live) { el.live.classList.toggle('paused', !pollAllowed(hostVisible, document.visibilityState)); } }
  function tick() { if (pollAllowed(hostVisible, document.visibilityState)) { post({ type: 'refresh' }); } setLive(); }
  document.addEventListener('visibilitychange', function () { if (pollAllowed(hostVisible, document.visibilityState)) { post({ type: 'refresh' }); } setLive(); });
  window.addEventListener('message', function (e) {
    var m = e.data; if (!m) { return; }
    if (m.type === 'model') { var first = !model; model = m.model; clientAt = Date.now(); failure = ''; if (first) { build(); } else { renderAll(); } }
    if (m.type === 'error') { failure = m.message || 'Unknown error'; if (el.sub) { el.sub.textContent = 'Could not refresh: ' + failure; } }
    if (m.type === 'visibility') { hostVisible = m.visible !== false; setLive(); if (pollAllowed(hostVisible, document.visibilityState)) { post({ type: 'refresh' }); } }
  });
  build();
  timer = setInterval(tick, POLL_MS);
  setInterval(function () { if (pollAllowed(hostVisible, document.visibilityState)) { tickRun(); } }, 1000);
  post({ type: 'ready' });
})();
`;

function renderCrabHtml({ nonce, cspSource = "'self'", extraCss = '', preamble = '', title = 'VS claude Crab army', motion = 'rich', glass }) {
	return renderShell({ nonce, cspSource, extraCss, preamble, title, css: CSS, js: JS, motion, glass });
}

module.exports = { renderCrabHtml, CSS, JS, POLL_JS };
