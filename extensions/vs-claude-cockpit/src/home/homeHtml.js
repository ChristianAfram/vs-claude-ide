'use strict';
const { MOTION_JS, renderShell } = require('../ui/glassStyles');
// Builds the Home dashboard page. No vscode import: the preview script uses it too.
// The page renders a view-model (see data/home.js) received by postMessage. Every string goes in as text, never as HTML.

const CSS = `.page { max-width: 1120px; }
.go { flex: none; display: inline-flex; align-items: center; justify-content: center; background: var(--accent); color: var(--btn-on); border: 0; border-radius: var(--r-ctl); padding: 0 24px; line-height: 36px; font-weight: 600; cursor: pointer; box-shadow: var(--hl); transition: background-color var(--motion-fast) var(--ease), transform var(--motion-fast) var(--ease); }
.go:hover { background: var(--btn-on-hov); }
.go:active { transform: scale(var(--press)); }
.go.second { margin-top: 24px; background: var(--btn-bg); color: var(--btn-fg); border: 1px solid var(--line); font-weight: 500; }
.go.second:hover { background: var(--btn-hov); }

.grid { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 24px; margin-top: 24px; align-items: stretch; }
@media (max-width: 900px) {
  .page { padding: 32px 16px 48px; }
  .grid { grid-template-columns: minmax(0, 1fr); }
}

.page { position: relative; padding-top: 56px; }
.page::before { content: ""; position: absolute; left: 0; top: -20px; width: 640px; height: 280px; z-index: -1; pointer-events: none;
  background: radial-gradient(ellipse closest-side, color-mix(in srgb, var(--accent) 9%, transparent), transparent); }
.greet { display: flex; align-items: center; justify-content: space-between; gap: 24px; }
.greet .hello { margin: 0; font-size: 38px; font-weight: 600; letter-spacing: -.028em; line-height: 1.1; }
.greet .hello .nm { color: var(--accent-fg); }
.greet .date { margin-top: 10px; font-size: 13px; letter-spacing: .02em; color: var(--dim); }
.greet .gr { flex: none; display: flex; align-items: center; gap: 28px; }
.greet .clock { font-size: 46px; font-weight: 300; letter-spacing: -.035em; line-height: 1; color: var(--text); }
.greet .gr .div { width: 1px; align-self: stretch; margin: 6px 0; background: var(--line); }
.greet .gr .setup { height: 30px; padding: 0 12px; font-size: 12px; }
.greet .vcrab { margin: 0 4px 0 0; }
.greet .vcrab-bubble { left: auto; right: 100%; margin: 0 6px 0 0; border-radius: 10px 10px 2px 10px; }
@media (max-width: 640px) { .greet { flex-wrap: wrap; } .greet .hello { font-size: 30px; } .greet .clock { font-size: 36px; } }
html:not(.glass) .card, html:not(.glass) .tool { box-shadow: inset 0 1px 0 rgba(255,255,255,.035); }
.tools { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin-top: 24px; }
@media (max-width: 1100px) { .tools { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 900px) { .tools { grid-template-columns: repeat(2, minmax(0, 1fr)); } .tools > .tool:last-child:nth-child(odd) { grid-column: 1 / -1; } }
.tool { display: flex; flex-direction: column; gap: 4px; padding: 18px; min-width: 0; border: 1px solid var(--line); border-radius: var(--r-card); background: var(--card); box-shadow: var(--hl); backdrop-filter: var(--bf-in); -webkit-backdrop-filter: var(--bf-in); transition: transform var(--motion-base) var(--ease), border-color var(--motion-base) var(--ease), background-color var(--motion-fast) var(--ease); }
.tool.clickable:hover { transform: translateY(var(--lift)); border-color: color-mix(in srgb, var(--accent) 50%, var(--line)); }
.tool .top { display: flex; align-items: center; gap: 8px; color: var(--accent-fg); font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
.tool .top .badge { margin-left: auto; padding: 0 7px; line-height: 18px; border-radius: 999px; background: var(--accent); color: var(--btn-on); font-size: 11px; letter-spacing: 0; }
.tool .main { margin-top: 8px; font-size: 15px; font-weight: 600; line-height: 1.35; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; min-height: 40px; }
.tool .main.big { font-size: 30px; line-height: 1.15; letter-spacing: -.02em; min-height: 0; }
.tool .sub { color: var(--dim); font-size: 12px; }
.tool .mini { margin-top: 4px; height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; }
.tool .mini > div { height: 100%; background: var(--accent); }
.tool .mini > div.warn { background: var(--vscode-charts-yellow, #cca700); }
.tool .mini > div.hot { background: var(--vscode-charts-red, #f14c4c); }
.tool input { margin-top: 8px; width: 100%; height: 36px; padding: 0 12px; border: 1px solid var(--line); border-radius: var(--r-ctl); background: var(--field); color: var(--text); outline: none; }
.tool input:focus { border-color: var(--focus); }
.tool input::placeholder { color: var(--dim); }
.card { display: block; min-height: 0; gap: 0; padding: 24px; }
.title { margin: 0 0 20px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); display: flex; align-items: center; }
.title .sign { margin-right: 8px; color: var(--accent-fg); display: inline-flex; }
.title svg.ic { width: 14px; height: 14px; }
.title .count { margin-left: 8px; font-weight: 400; }
.title .link { margin-left: auto; display: inline-flex; align-items: center; gap: 4px; padding: 0 8px; line-height: 24px; border: 0; border-radius: 6px; background: transparent; color: var(--accent-fg); font-size: 12px; font-weight: 500; letter-spacing: 0; text-transform: none; cursor: pointer; }
.title .link:hover { background: var(--hov); }
.title .cchip { margin-left: 12px; display: inline-flex; align-items: center; gap: 5px; padding: 0 8px; line-height: 20px; border: 0; border-radius: 999px; background: color-mix(in srgb, var(--accent) 16%, transparent); color: var(--accent-fg); font-size: 11px; font-weight: 500; letter-spacing: 0; text-transform: none; cursor: pointer; white-space: nowrap; transition: background-color 150ms var(--ease-out); }
.title .cchip:hover { background: color-mix(in srgb, var(--accent) 26%, transparent); }
.title .cchip svg.ic.spark { width: 10px; height: 10px; fill: currentColor; stroke: none; }
.title .cchip + .link { margin-left: auto; }
.title .link svg.ic { width: 12px; height: 12px; }
.empty { color: var(--dim); padding: 8px 0; }
.clickable { cursor: pointer; }
.clickable:hover { background: var(--hov); }
.clickable { transition: background-color var(--motion-fast) var(--ease), transform var(--motion-fast) var(--ease); }
.clickable:active { transform: scale(var(--press)); }
.stile.clickable:hover { transform: translateY(var(--lift)); border-color: color-mix(in srgb, var(--accent) 50%, var(--line)); }

.hero { margin-top: 40px; display: flex; flex-direction: row; align-items: center; justify-content: space-between; gap: 32px; padding: 24px;
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
  background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 12%, var(--card)), var(--card) 70%); }
.hero .eyebrow { font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--accent-fg); }
.hero .big { margin-top: 10px; font-size: 24px; font-weight: 600; line-height: 1.3; letter-spacing: -0.005em; }
.hero .meta { margin-top: 16px; display: flex; gap: 8px; flex-wrap: wrap; }
.hero .body { min-width: 0; flex: 1; }
.prog { margin-top: 16px; max-width: 420px; height: 4px; border-radius: 2px; background: var(--line); overflow: hidden; }
.prog > div { height: 100%; background: var(--accent); }
.then { margin-top: 16px; color: var(--dim); font-size: 12px; }
.ring { flex: none; position: relative; width: 88px; height: 88px; margin-right: 8px; }
.ring svg { width: 88px; height: 88px; transform: rotate(-90deg); }
.ring .trk { stroke: var(--line); }
.ring .arc { stroke: var(--accent); transition: stroke-dasharray 900ms var(--ease); }
.ring .arc.muted { stroke: var(--dim); opacity: .6; }
.ring .mid { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.ring .v { font-size: 22px; font-weight: 600; line-height: 1.1; }
.ring .u { font-size: 11px; color: var(--dim); }
@media (max-width: 900px) { .hero { flex-direction: column; align-items: flex-start; padding: 24px; gap: 24px; } }


.task { display: flex; align-items: center; gap: 16px; padding: 8px; margin: 0 -8px; border-radius: 6px; }
.box { flex: none; width: 16px; height: 16px; border: 1.5px solid var(--dim); border-radius: 4px; opacity: .8; }
.task .text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chips { flex: none; margin-top: 0; display: flex; gap: 8px; align-items: center; }
.task.missed .text, .task.missed .box { opacity: .7; }
.task.missed .chip { opacity: .92; }
.task.now { box-shadow: inset 3px 0 0 var(--accent); padding-left: 16px; background: color-mix(in srgb, var(--accent) 9%, transparent); }
.task.now .box { border-color: var(--accent); opacity: 1; }
.task.now .text { font-weight: 600; }
.more { margin-top: 8px; padding: 8px 0; color: var(--dim); }

.bar-row + .bar-row { margin-top: 24px; }
.bar-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; }
.bar-head .pct { font-size: 24px; font-weight: 600; letter-spacing: -.02em; }
.track { height: 8px; border-radius: 4px; background: var(--line); overflow: hidden; }
.fill { height: 100%; border-radius: 4px; background: var(--accent); }
.fill.warn { background: var(--vscode-charts-yellow, #cca700); }
.fill.hot { background: var(--vscode-charts-red, var(--vscode-errorForeground, #f14c4c)); }
.reset { margin-top: 8px; color: var(--dim); font-size: 12px; }
.usage.stale .track, .usage.stale .pct { opacity: .35; }
.stale-note { margin-top: 24px; display: inline-block; padding: 0 8px; line-height: 22px; border-radius: 999px; font-size: 12px;
  border: 1px solid var(--vscode-editorWarning-foreground, #cca700); color: var(--vscode-editorWarning-foreground, #cca700); }
.age { margin-top: 24px; color: var(--dim); font-size: 12px; }

.session { display: flex; align-items: center; gap: 16px; padding: 10px 8px; margin: 0 -8px; border-radius: 6px; }
.session + .session { box-shadow: 0 -1px 0 color-mix(in srgb, var(--line) 60%, transparent); }
.session .main { flex: 1; min-width: 0; }
.session .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.session .meta { color: var(--dim); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.copy { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; background: transparent; color: var(--dim); border: 0; border-radius: 6px; cursor: pointer; }
.copy:hover { color: var(--text); background: var(--vscode-toolbar-hoverBackground, var(--hov)); }
.copy.done { color: var(--accent-fg); }

.tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.stile { padding: 16px; border: 1px solid var(--line); border-radius: var(--r-ctl); background: var(--fill); box-shadow: var(--hl); transition: transform var(--motion-base) var(--ease), border-color var(--motion-base) var(--ease), background-color var(--motion-fast) var(--ease); }
.stile .top { display: flex; align-items: center; justify-content: space-between; color: var(--accent-fg); }
.stile .n { margin-top: 8px; font-size: 30px; letter-spacing: -.02em; font-weight: 600; line-height: 1.2; color: var(--text); }
.stile .l { font-weight: 600; }
.stile .sub { color: var(--dim); font-size: 12px; }
.stile.map { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; gap: 16px; border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); position: relative; overflow: hidden; padding: 16px 24px; }
.stile.map .l { font-size: 14px; }
.stile.map svg.cons { flex: 1; height: 40px; min-width: 0; color: var(--accent-fg); opacity: .85; }
.stile.map .arrow { color: var(--accent-fg); }
`;

const JS = MOTION_JS + `
(function () {
  var api = acquireVsCodeApi();
  var root = document.getElementById('root');
  var anim = false;
  var pet = null;
  var clock = null, clockTimer = 0, prevOpen = null, prevRunning = null;
  var NS = 'http://www.w3.org/2000/svg';
  var ICONS = {
    skills: 'M13 3 5 13h6l-1 8 8-10h-6z',
    knowledge: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10',
    memory: 'M12 3 3 8l9 5 9-5zM3 13l9 5 9-5',
    agents: 'M7 8h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM12 8V5M9 13h.01M15 13h.01',
    copy: 'M9 9h10v10H9zM5 15V5h10',
    arrow: 'M5 12h14M13 6l6 6-6 6',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5',
    bolt: 'M13 3 5 13h6l-1 8 8-10h-6z',
    chat: 'M4 5h16v11H10l-5 4v-4H4z',
    target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM12 11.6v.8',
    inbox: 'M4 13l2.5-7h11L20 13v6H4zM4 13h5l1 2h4l1-2h5',
    pulse: 'M3 12h4l2-6 4 12 2-6h6',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
    brain: 'M9 4a3 3 0 0 0-3 3v1a3 3 0 0 0 0 6v1a3 3 0 0 0 3 3h1V4zM15 4a3 3 0 0 1 3 3v1a3 3 0 0 1 0 6v1a3 3 0 0 1-3 3h-1V4z'
  };
  function svg(name) {
    var s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICONS[name]); s.appendChild(p); return s;
  }
  function constellation() {
    var s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 200 40'); s.setAttribute('class', 'cons'); s.setAttribute('preserveAspectRatio', 'xMidYMid meet'); s.setAttribute('aria-hidden', 'true');
    var pts = [[10, 28], [42, 12], [78, 24], [112, 8], [140, 30], [172, 14], [192, 26]];
    var links = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [1, 3], [2, 4]];
    links.forEach(function (l) {
      var ln = document.createElementNS(NS, 'line');
      ln.setAttribute('x1', pts[l[0]][0]); ln.setAttribute('y1', pts[l[0]][1]); ln.setAttribute('x2', pts[l[1]][0]); ln.setAttribute('y2', pts[l[1]][1]);
      ln.setAttribute('stroke', 'currentColor'); ln.setAttribute('stroke-opacity', '.35'); ln.setAttribute('stroke-width', '1'); s.appendChild(ln);
    });
    pts.forEach(function (p, i) {
      var c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', p[0]); c.setAttribute('cy', p[1]); c.setAttribute('r', i % 3 === 0 ? 3 : 2);
      c.setAttribute('fill', 'currentColor'); s.appendChild(c);
    });
    return s;
  }
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined && text !== null) { e.textContent = String(text); } return e; }
  function add(parent) { for (var i = 1; i < arguments.length; i++) { if (arguments[i]) { parent.appendChild(arguments[i]); } } return parent; }
  function click(el, fn) {
    el.classList.add('clickable'); el.tabIndex = 0; el.setAttribute('role', 'button');
    el.addEventListener('click', fn);
    el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); fn(ev); } });
  }
  function card(cls, sign, title, count) {
    var c = h('section', 'card ' + cls);
    var t = h('h2', 'title'); var sg = h('span', 'sign'); sg.appendChild(svg(sign));
    add(t, sg, document.createTextNode(title), count ? h('span', 'count', '\\u00B7 ' + count) : null); c.appendChild(t);
    return c;
  }
  function chips(t) {
    var box = h('div', 'chips');
    if (t.time) { box.appendChild(h('span', 'chip', t.time)); }
    if (t.duration) { box.appendChild(h('span', 'chip dim', t.duration)); }
    return box;
  }
  function openTask(t) { api.postMessage({ type: 'openTask', path: t.path, line: t.line }); }
  function ring(r) {
    var box = h('div', 'ring'); box.setAttribute('role', 'img'); box.setAttribute('aria-label', r.value + ' ' + r.unit);
    var sv = document.createElementNS(NS, 'svg'); sv.setAttribute('viewBox', '0 0 88 88');
    var R = 38, C = 2 * Math.PI * R;
    function circ(cls) { var e = document.createElementNS(NS, 'circle'); e.setAttribute('cx', 44); e.setAttribute('cy', 44); e.setAttribute('r', R); e.setAttribute('fill', 'none'); e.setAttribute('stroke-width', 6); e.setAttribute('class', cls); return e; }
    var arc = circ('arc' + (r.live ? '' : ' muted')); arc.setAttribute('stroke-linecap', 'round');
    var dash = (C * r.fraction).toFixed(1) + ' ' + C.toFixed(1);
    if (anim && VSC.level() !== 'off') { arc.setAttribute('stroke-dasharray', '0 ' + C.toFixed(1)); requestAnimationFrame(function () { requestAnimationFrame(function () { arc.setAttribute('stroke-dasharray', dash); }); }); }
    else { arc.setAttribute('stroke-dasharray', dash); }
    add(sv, circ('trk'), arc);
    var mid = h('div', 'mid'); add(mid, h('div', 'v', r.value), h('div', 'u', r.unit));
    add(box, sv, mid);
    return box;
  }
  function hero(m) {
    var c = h('section', 'card hero');
    if (!m.hero) {
      add(c, add(h('div', 'body'), h('div', 'eyebrow', 'Next up'), h('div', 'big', m.plan ? 'Nothing open today' : 'No plan note yet')));
      return c;
    }
    var t = m.hero.task, k = m.hero.kind;
    var body = h('div', 'body');
    var meta = chips(t); meta.className = 'meta';
    if (m.hero.label) { meta.appendChild(h('span', k === 'now' ? 'chip live' : k === 'next' ? 'chip soft' : 'chip dim', m.hero.label)); }
    add(body, k === 'now' ? null : h('div', 'eyebrow', k === 'missed' ? 'Still open' : 'Next up'), h('div', 'big', t.text), meta.children.length ? meta : null);
    if (k === 'now') {
      var prog = h('div', 'prog'); var pf = h('div'); VSC.fill(pf, m.hero.progress, anim); prog.appendChild(pf);
      prog.setAttribute('role', 'progressbar'); prog.setAttribute('aria-valuenow', String(m.hero.progress)); prog.setAttribute('aria-label', 'Time passed in this slot');
      body.appendChild(prog);
    }
    if (m.hero.then) { body.appendChild(h('div', 'then', 'Then \\u00B7 ' + m.hero.then.text + (m.hero.then.time ? ' \\u00B7 ' + m.hero.then.time : ''))); }
    else if (m.hero.startsAt) { body.appendChild(h('div', 'then', 'Starts at ' + m.hero.startsAt)); }
    var go = h('button', 'go' + (m.hero.ring ? ' second' : ''), 'Open in plan'); go.type = 'button';
    go.addEventListener('click', function () { openTask(t); });
    if (m.hero.ring) { body.appendChild(go); add(c, body, ring(m.hero.ring)); } else { add(c, body, go); }
    return c;
  }
  function tasks(m) {
    var c = card('today', 'sun', 'Today', m.tasks.length + m.moreTasks + ' open');
    var board = h('button', 'link'); board.type = 'button'; board.title = 'Open the Tasks board';
    add(board, document.createTextNode('Open board'), svg('arrow')); board.addEventListener('click', function () { api.postMessage({ type: 'openTasks' }); });
    if (m.claudeRunning > 0) {
      var cc = h('button', 'cchip'); cc.type = 'button'; cc.title = 'Claude has ' + m.claudeRunning + ' open on the Tasks board';
      var sk = document.createElementNS(NS, 'svg'); sk.setAttribute('viewBox', '0 0 24 24'); sk.setAttribute('class', 'ic spark'); sk.setAttribute('aria-hidden', 'true');
      var sp = document.createElementNS(NS, 'path'); sp.setAttribute('d', 'M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2Z'); sk.appendChild(sp);
      add(cc, sk, document.createTextNode('Claude: ' + m.claudeRunning + ' running')); cc.addEventListener('click', function () { api.postMessage({ type: 'openTasks' }); });
      c.firstChild.appendChild(cc);
    }
    c.firstChild.appendChild(board);
    if (!m.plan) { c.appendChild(h('div', 'empty', 'No plan note yet')); return c; }
    if (!m.tasks.length) { c.appendChild(h('div', 'empty', 'Nothing open in this plan')); }
    m.tasks.forEach(function (t) {
      var row = h('div', 'task ' + t.state); var cs = chips(t);
      if (t.state === 'now') { cs.appendChild(h('span', 'chip live', 'now')); }
      if (t.state === 'missed') { cs.appendChild(h('span', 'chip dim', 'missed')); }
      add(row, h('span', 'box'), h('span', 'text', t.text), cs.children.length ? cs : null);
      row.title = t.text;
      click(row, function () { openTask(t); });
      c.appendChild(row);
    });
    if (m.moreTasks > 0) {
      var more = h('div', 'more', '+ ' + m.moreTasks + ' more in the note');
      click(more, function () { api.postMessage({ type: 'openTask', path: m.plan.path, line: 0 }); });
      c.appendChild(more);
    }
    return c;
  }
  function usage(m) {
    var u = m.usage; var c = card('usage' + (u.stale ? ' stale' : ''), 'bolt', 'Usage');
    var screen = h('button', 'link'); screen.type = 'button'; screen.title = 'Open the Usage screen';
    add(screen, document.createTextNode('Open screen'), svg('arrow')); screen.addEventListener('click', function () { api.postMessage({ type: 'openUsage' }); });
    c.firstChild.appendChild(screen);
    if (!u.ok) { c.appendChild(h('div', 'empty', u.message)); return c; }
    u.bars.forEach(function (b) {
      var r = h('div', 'bar-row'); var head = h('div', 'bar-head');
      add(head, h('span', 'label', b.label), h('span', 'pct', b.pct + '%'));
      var track = h('div', 'track'); var fill = h('div', 'fill ' + b.level); VSC.fill(fill, b.pct, anim); track.appendChild(fill);
      track.setAttribute('role', 'progressbar'); track.setAttribute('aria-valuenow', String(b.pct)); track.setAttribute('aria-label', b.label);
      add(r, head, track, b.reset ? h('div', 'reset', 'resets ' + b.reset) : null);
      c.appendChild(r);
    });
    c.appendChild(u.stale ? h('div', 'stale-note', 'stale \\u00B7 ' + u.age) : h('div', 'age', 'updated ' + u.age.replace(/ old$/, ' ago')));
    return c;
  }
  function sessions(m) {
    var c = card('sessions', 'chat', 'Recent sessions');
    var all = h('button', 'link'); all.type = 'button'; all.title = 'Open the Sessions browser';
    add(all, document.createTextNode('All sessions'), svg('arrow')); all.addEventListener('click', function () { api.postMessage({ type: 'openSessions' }); });
    c.firstChild.appendChild(all);
    if (!m.sessions.length) { c.appendChild(h('div', 'empty', 'No sessions yet')); }
    m.sessions.forEach(function (s) {
      var row = h('div', 'session'); var main = h('div', 'main');
      add(main, h('div', 'name', s.title), h('div', 'meta', s.projectName + ' \\u00B7 ' + s.when));
      var btn = h('button', 'copy'); btn.type = 'button'; btn.title = 'Copy resume command'; btn.setAttribute('aria-label', 'Copy resume command'); btn.appendChild(svg('copy'));
      btn.addEventListener('click', function (ev) { ev.stopPropagation(); api.postMessage({ type: 'copyResume', id: s.id }); btn.classList.add('done'); btn.title = 'Copied'; setTimeout(function () { btn.classList.remove('done'); btn.title = 'Copy resume command'; }, 1500); });
      btn.addEventListener('keydown', function (ev) { ev.stopPropagation(); });
      add(row, main, btn); row.title = s.title;
      click(row, function () { api.postMessage({ type: 'openSession', id: s.id }); });
      c.appendChild(row);
    });
    return c;
  }
  function brain(m) {
    var c = card('brain', 'brain', 'Brain'); var g = h('div', 'tiles');
    m.brain.tiles.forEach(function (t) {
      var el = add(h('div', 'stile'), add(h('div', 'top'), svg(t.icon)), h('div', 'n', t.count), h('div', 'l', t.label), h('div', 'sub', t.sub));
      click(el, function () { api.postMessage(t.id === 'skills' ? { type: 'openSkills' } : t.id === 'memory' ? { type: 'openMemory' } : t.id === 'knowledge' ? { type: 'openKnowledge' } : { type: 'revealBrain', group: t.id }); });
      g.appendChild(el);
    });
    var arrow = h('span', 'arrow'); arrow.appendChild(svg('arrow'));
    var map = add(h('div', 'stile map'), h('div', 'l', 'Knowledge map'), constellation(), arrow);
    click(map, function () { api.postMessage({ type: 'openGraph' }); });
    g.appendChild(map); c.appendChild(g);
    return c;
  }
  function tools(m) {
    var t = m.tools; var g = h('div', 'tools');
    if (!t) { return g; }
    function tile(icon, label, badge) {
      var el = h('div', 'tool'); var top = h('div', 'top'); add(top, svg(icon), document.createTextNode(label));
      if (badge) { top.appendChild(h('span', 'badge', badge)); }
      el.appendChild(top); return el;
    }
    var f = tile('target', 'Focus');
    add(f, h('div', 'main', t.focus.text || (t.focus.state === 'win' ? 'Today is done' : 'Nothing open')), h('div', 'sub', t.focus.text ? 'Start it now' : 'Open Focus'));
    click(f, function () { api.postMessage({ type: 'openFocus' }); });
    var a = tile('inbox', 'Away inbox', !t.away.locked && t.away.review > 0 ? String(t.away.review) : '');
    if (t.away.locked) { add(a, h('div', 'main', 'Locked'), h('div', 'sub', t.away.unsupported ? (t.away.needsBwrap ? 'Needs bubblewrap (Linux only)' : 'Linux only') : 'Off. Turn it on in Settings (Linux only)')); }
    else add(a, h('div', 'main big', String(t.away.review)), h('div', 'sub', (t.away.review === 1 ? 'job to review' : 'jobs to review') + (t.away.running ? ' \u00B7 ' + t.away.running + ' running' : '') + (t.away.queued ? ' \u00B7 ' + t.away.queued + ' waiting' : '')));
    click(a, function () { api.postMessage({ type: 'openAway' }); });
    var r = tile('pulse', 'Agent radar');
    if (t.radar.ok) {
      var track = h('div', 'mini'); var fill = h('div', t.radar.level === 'ok' ? '' : t.radar.level); fill.style.width = t.radar.usedPct + '%'; track.appendChild(fill);
      track.setAttribute('role', 'progressbar'); track.setAttribute('aria-valuenow', String(t.radar.usedPct)); track.setAttribute('aria-label', 'PC memory in use');
      add(r, h('div', 'main big', t.radar.availGb + ' GB'), track, h('div', 'sub', 'free of ' + t.radar.totalGb + ' GB memory'));
    } else { add(r, h('div', 'main', 'No reading'), h('div', 'sub', 'Open the radar')); }
    click(r, function () { api.postMessage({ type: 'openRadar' }); });
    var b = tile('search', 'Ask my brain'); var inp = h('input'); inp.type = 'text'; inp.placeholder = 'Search everything Claude knows'; inp.setAttribute('aria-label', 'Search the brain'); inp.spellcheck = false;
    inp.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Enter') { api.postMessage({ type: 'openBrain', q: inp.value.slice(0, 200) }); inp.value = ''; } });
    add(b, inp, h('div', 'sub', 'Press Enter. Ctrl+Shift+Space from anywhere.'));
    add(g, f, a, r, b);
    return g;
  }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  // The greeting follows the clock of this PC, not the moment the model was built. window.__homeNow is set by the preview script only.
  function nowDate() { return typeof window.__homeNow === 'number' ? new Date(window.__homeNow) : new Date(); }
  function dayPart(d) { var hr = d.getHours(); return hr < 5 ? 'Late night' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'; }
  function longDate(d) {
    try { return d.toLocaleDateString('en-GB', { weekday: 'long' }) + ', ' + d.getDate() + ' ' + d.toLocaleDateString('en-GB', { month: 'long' }); } catch (e) { return ''; }
  }
  function tick() {
    if (!clock) { return; }
    var d = nowDate(), t = p2(d.getHours()) + ':' + p2(d.getMinutes());
    var hi = dayPart(d) + (clock.named ? ', ' : '');
    if (clock.hello.firstChild.nodeValue !== hi) { clock.hello.firstChild.nodeValue = hi; }
    if (clock.time.textContent !== t) { clock.time.textContent = t; clock.time.setAttribute('datetime', t); }
    var ds = longDate(d); if (ds && clock.date.textContent !== ds) { clock.date.textContent = ds; }
  }
  function scheduleTick() {
    clearTimeout(clockTimer);
    var d = nowDate();
    clockTimer = setTimeout(function () { tick(); scheduleTick(); }, 60000 - (d.getSeconds() * 1000 + d.getMilliseconds()) + 40);
  }
  // Clawd is happy when a task was ticked off or a Claude job ended since the last model (the page already polls every 30 s).
  function celebrate(m) {
    var open = m.tasks.length + m.moreTasks, running = m.claudeRunning || 0, good = false;
    if (prevOpen !== null && open < prevOpen) { good = true; }
    if (prevRunning !== null && running < prevRunning) { good = true; }
    prevOpen = open; prevRunning = running;
    if (!good || !pet) { return; }
    VSC_CRAB.pose(pet, 'done'); VSC_CRAB.hearts(pet, 5); VSC_CRAB.say(pet, 'Nice one', 2400);
    clearTimeout(pet._calm); pet._calm = setTimeout(function () { VSC_CRAB.pose(pet, 'chill'); }, 3600);
  }
  function render(m) {
    root.textContent = '';
    var page = h('div', 'page'); page.setAttribute('role', 'main');
    var greet = h('div', 'greet'); var gl = h('div');
    var hello = h('h1', 'hello'); if (m.userName) { add(hello, document.createTextNode(m.greeting + ', '), h('span', 'nm', m.userName)); } else { add(hello, document.createTextNode(m.greeting)); }
    var dateEl = h('div', 'date', m.date), timeEl = h('time', 'clock', ''); add(gl, hello, dateEl);
    clock = { hello: hello, time: timeEl, date: dateEl, named: !!m.userName }; tick(); scheduleTick();
    if (!pet) {
      pet = VSC_CRAB.make('chill', 64);
      if (VSC_CRAB.firstToday()) { VSC_CRAB.pose(pet, 'wave'); VSC_CRAB.rare(pet, m.greeting.toLowerCase(), 0.5); setTimeout(function () { VSC_CRAB.pose(pet, 'chill'); }, 3300); }
    }
    var setup = h('button', 'btn setup', 'Set up VS Claude'); setup.type = 'button'; setup.addEventListener('click', function () { api.postMessage({ type: 'openSetup' }); });
    var gr = h('div', 'gr'); add(gr, setup, timeEl, h('span', 'div'), pet);
    add(greet, gl, gr); add(page, greet, hero(m), tools(m));
    var grid = h('div', 'grid');
    add(grid, tasks(m), usage(m), sessions(m), brain(m));
    page.appendChild(grid); root.appendChild(page);
    celebrate(m);
    if (anim) {
      VSC.stagger([greet, page.querySelector('.hero'), page.querySelector('.tools')].concat([].slice.call(grid.children)));
      [].forEach.call(page.querySelectorAll('.stile .n, .ring .v, .bar-head .pct'), function (el) { VSC.count(el); });
    }
  }
  window.addEventListener('message', function (ev) { if (ev.data && ev.data.type === 'model') { anim = VSC.first(); render(ev.data.model); anim = false; } });
  api.postMessage({ type: 'ready' });
  setInterval(function () { api.postMessage({ type: 'ready' }); }, 30000);
})();
`;

/**
 * @param {{nonce: string, cspSource?: string, extraCss?: string, preamble?: string, title?: string}} o
 * preamble: extra script (preview only) that runs before the page script and may define acquireVsCodeApi.
 */
function renderHomeHtml({ nonce, cspSource = "'self'", extraCss = '', preamble = '', title = 'VS claude Home', motion = 'rich', glass }) {
	return renderShell({ nonce, cspSource, extraCss, preamble, title, css: CSS, js: JS, motion, glass });
}

function makeNonce() {
	const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
	let s = '';
	for (let i = 0; i < 32; i++) { s += chars[Math.floor(Math.random() * chars.length)]; }
	return s;
}

module.exports = { renderHomeHtml, makeNonce, CSS, JS };
