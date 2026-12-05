'use strict';
const { MOTION_JS, renderShell } = require('../ui/glassStyles');
// Builds the Tasks board page. No vscode import: the preview script uses it too.
// The page renders a view-model (see data/tasks.js) received by postMessage. Every string goes in as text, never as HTML.
// The page sends back: ready, refresh, toggle {id, path, line, raw, done}, add {text}, openTask {path, line}.

const CSS = `.head { align-items: flex-end; flex-wrap: nowrap; }

.head { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; }

.top { margin-top: 32px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(260px, 420px); gap: 32px; align-items: end; }
.prog .row { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin-bottom: 8px; }
.prog .big { font-size: 22px; font-weight: 600; letter-spacing: -0.005em; line-height: 1.3; }
.prog .big small { font-size: 14px; font-weight: 400; color: var(--dim); }
.prog .pct { color: var(--dim); font-size: 13px; }
.track { height: 8px; border-radius: 4px; background: var(--line); overflow: hidden; }
.fill { height: 100%; background: var(--accent); }
.prog .focus { margin-top: 8px; min-height: 20px; color: var(--dim); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.prog .focus b { color: var(--accent-fg); font-weight: 600; letter-spacing: .06em; text-transform: uppercase; font-size: 11px; margin-right: 8px; }
.prog.all .big { display: flex; align-items: center; gap: 8px; }
.prog.all .big svg.ic { width: 22px; height: 22px; color: var(--accent-fg); animation: pop 420ms var(--ease-out); }
@keyframes pop { from { transform: scale(.5); opacity: 0; } to { transform: scale(1); opacity: 1; } }

.add { position: relative; display: flex; align-items: center; }
.add > svg.ic { position: absolute; left: 12px; color: var(--dim); pointer-events: none; }
.add input { width: 100%; height: 36px; padding: 0 56px 0 36px; border-radius: var(--r-ctl); border: 1px solid var(--line); background: var(--field); box-shadow: var(--hl); outline: none; transition: border-color 150ms var(--ease-out), box-shadow 150ms var(--ease-out); }
.add input::placeholder { color: var(--dim); }
.add input:focus { border-color: var(--accent); box-shadow: var(--hl), 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent); }
.add input:disabled { opacity: .5; }
.kbd { position: absolute; right: 8px; padding: 0 6px; line-height: 20px; font-size: 11px; color: var(--dim); border: 1px solid var(--line); border-radius: 4px; pointer-events: none; transition: opacity 150ms var(--ease-out); }
.add input:placeholder-shown ~ .kbd { opacity: 0; }

.tabs { position: relative; display: none; margin-top: 24px; gap: 4px; padding: 4px; border: 1px solid var(--line); border-radius: calc(var(--r-ctl) + 2px); background: var(--card); box-shadow: var(--hl); }
.tab { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 32px; border: 0; border-radius: 6px; background: transparent; color: var(--dim); cursor: pointer; font-weight: 500; transition: background-color 150ms var(--ease-out), color 150ms var(--ease-out); }
.tab .n { font-size: 11px; font-weight: 400; }
.tab:hover { color: var(--text); }
.tab[aria-selected="true"] { background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--text); }

.cols { margin-top: 24px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 24px; align-items: start; }
.col { background: var(--card); border: 1px solid var(--line); border-radius: var(--r-card); box-shadow: var(--hl), var(--sh1); padding: 24px 16px 16px; min-width: 0; }
.title { margin: 0 8px 16px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); display: flex; align-items: center; }
.title .sign { margin-right: 8px; color: var(--accent-fg); display: inline-flex; }
.title svg.ic { width: 14px; height: 14px; }
.title .count { margin-left: 8px; font-weight: 400; }
.title .tag { margin-left: auto; text-transform: none; letter-spacing: 0; font-weight: 400; }
.empty { color: var(--dim); padding: 8px; }
/* 1000-1299 px: Today, Claude, Open side by side; Done becomes a full-width strip right under the header */
@media (max-width: 1299px) {
  .cols { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .col[data-col="done"] { grid-column: 1 / -1; grid-row: 1; padding-bottom: 8px; }
  .col[data-col="done"] .dlist { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); column-gap: 24px; max-height: 232px; overflow: hidden auto; }
  .col[data-col="done"] .meta { display: none; }
  .col[data-col="done"] .text { -webkit-line-clamp: 1; }
}
@media (max-width: 999px) {
  .col[data-col="done"] { grid-column: auto; grid-row: auto; padding-bottom: 16px; }
  .col[data-col="done"] .dlist { display: block; max-height: none; overflow: visible; }
  .col[data-col="done"] .meta { display: flex; }
  .col[data-col="done"] .text { -webkit-line-clamp: 2; }
  .page { padding: 32px 16px 64px; }
  .top { grid-template-columns: minmax(0, 1fr); gap: 24px; align-items: stretch; }
  .tabs { display: flex; }
  .cols { grid-template-columns: minmax(0, 1fr); margin-top: 16px; }
  .col { display: none; }
  .col.on { display: block; }
}


.task { display: flex; align-items: flex-start; gap: 12px; padding: 8px; margin: 0 -8px; border-radius: 6px; transition: background-color 150ms var(--ease-out); }
.task:hover { background: var(--hov); }
.task + .task { margin-top: 0; }
.cb { flex: none; position: relative; width: 18px; height: 18px; margin-top: 1px; padding: 0; border: 1.5px solid var(--dim); border-radius: 5px; background: transparent; color: var(--vscode-button-foreground, #fff); cursor: pointer; opacity: .85;
  transition: background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), opacity 140ms var(--ease-out); }
.cb::after { content: ""; position: absolute; inset: -9px; }
.cb:hover { border-color: var(--accent); opacity: 1; }
.cb:active { transform: scale(.9); }
.cb svg { position: absolute; inset: -1.5px; width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.cb svg path { stroke-dasharray: 22; stroke-dashoffset: 22; transition: stroke-dashoffset 260ms var(--ease) 80ms; }
.cb[aria-checked="true"] { background: var(--accent); border-color: var(--accent); opacity: 1; }
.cb[aria-checked="true"] svg path { stroke-dashoffset: 0; }
.task.ticking .cb { animation: tickpop 360ms var(--ease); }
.task.ticking .cb::before { content: ""; position: absolute; inset: -1.5px; border-radius: inherit; border: 2px solid var(--accent); pointer-events: none; animation: burst 560ms var(--ease) both; }
@keyframes burst { from { transform: scale(1); opacity: .9; } to { transform: scale(2.4); opacity: 0; } }
@keyframes tickpop { 0% { transform: scale(1); } 35% { transform: scale(.82); } 65% { transform: scale(1.2); } 100% { transform: scale(1); } }
.main { flex: 1; min-width: 0; }
.text { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 20px; cursor: pointer; overflow-wrap: anywhere;
  text-decoration: line-through; text-decoration-color: transparent; text-decoration-thickness: 1.5px; transition: color 200ms var(--ease-out), text-decoration-color 200ms var(--ease-out); }
.text:hover { color: var(--text); }
.meta { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
.task.ticking .text { color: var(--dim); text-decoration-color: currentColor; }
.task.leaving { overflow: hidden; opacity: 0; max-height: 0 !important; padding-top: 0; padding-bottom: 0; transition: max-height 240ms var(--ease-out), padding 240ms var(--ease-out), opacity 180ms var(--ease-out); }
.task.enter { animation: enter 320ms var(--ease-out); }
@keyframes enter { from { opacity: 0; transform: translateY(-6px); background: color-mix(in srgb, var(--accent) 16%, transparent); } to { opacity: 1; transform: none; } }
.task.missed .text, .task.missed .cb { opacity: .7; }
.task.missed .chip { opacity: .92; }
.task.now { box-shadow: inset 3px 0 0 var(--accent); padding-left: 16px; background: color-mix(in srgb, var(--accent) 9%, transparent); }
.task.now .cb { border-color: var(--accent); opacity: 1; }
.task.now .text { font-weight: 600; }
.task.isdone .text { color: var(--dim); text-decoration-color: color-mix(in srgb, var(--dim) 70%, transparent); }
.task.untick .text { color: var(--text); text-decoration-color: transparent; }
.task.ghost { opacity: .55; pointer-events: none; }

.group + .group { margin-top: 8px; }
.gh { display: flex; align-items: center; gap: 8px; width: calc(100% + 16px); margin: 0 -8px; padding: 6px 8px; border: 0; border-radius: 6px; background: transparent; cursor: pointer; text-align: left; color: var(--text); font-weight: 600; transition: background-color 150ms var(--ease-out); }
.gh:hover { background: var(--hov); }
.gh svg.ic { width: 14px; height: 14px; color: var(--dim); transition: transform 180ms var(--ease-out); }
.gh[aria-expanded="true"] svg.ic { transform: rotate(90deg); }
.gh .gl { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gh .gn { color: var(--dim); font-weight: 400; font-size: 12px; }
.gbody[hidden] { display: none; }

.skel { height: 20px; margin: 16px 8px; border-radius: 6px; background: linear-gradient(100deg, color-mix(in srgb, var(--text) 5%, var(--card)) 30%, color-mix(in srgb, var(--text) 11%, var(--card)) 50%, color-mix(in srgb, var(--text) 5%, var(--card)) 70%) 0 0 / 300% 100%; animation: shimmer 1.4s linear infinite; }
.skel.s { width: 70%; }
@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }

.state { margin-top: 32px; padding: 32px; border: 1px solid var(--line); border-style: solid; text-align: left; background: var(--card); max-width: 560px; }
.state h2 { margin: 0 0 8px; font-size: 16px; font-weight: 600; }
.state p { margin: 0; color: var(--dim); }

/* Claude: spark badge, session, time, the "from Claude" chip, live tick and arrival */
.spk { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 999px; flex: none; color: var(--accent-fg); background: color-mix(in srgb, var(--accent) 18%, transparent); }
.spk svg.ic { width: 10px; height: 10px; }
svg.ic.spark { fill: currentColor; stroke: none; }
.title .sign svg.ic.spark { width: 13px; height: 13px; }
.meta .cm { display: inline-flex; align-items: center; gap: 6px; min-width: 0; max-width: 100%; font-size: 11px; line-height: 16px; color: var(--dim); }
.meta .cm .ss { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.meta .cm .tm { flex: none; }
.chip.claude { display: inline-flex; align-items: center; gap: 4px; padding-left: 6px; background: color-mix(in srgb, var(--accent) 16%, transparent); color: var(--accent-fg); }
.chip.claude svg.ic { width: 10px; height: 10px; }
.task { position: relative; }
.task.just-added { animation: slidein 220ms var(--ease-out) backwards; }
.task.just-added::before { content: ""; position: absolute; inset: 0; border-radius: 6px; pointer-events: none; background: color-mix(in srgb, var(--accent) 24%, transparent); animation: glow 1200ms var(--ease-out) both; }
@keyframes slidein { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: none; } }
@keyframes glow { from { opacity: 1; } to { opacity: 0; } }
.task.hl { background: color-mix(in srgb, var(--accent) 22%, transparent); }
.gbody .task:first-child { margin-top: 2px; }
.cdone { margin-top: 12px; padding-top: 8px; border-top: 1px solid var(--line); }
`;

const JS = MOTION_JS + `
(function () {
  var api = acquireVsCodeApi();
  var root = document.getElementById('root');
  var NS = 'http://www.w3.org/2000/svg';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var ICONS = {
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5',
    list: 'M4 6h16M4 12h16M4 18h10',
    done: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.5l3 3 5-6',
    plus: 'M12 5v14M5 12h14',
    refresh: 'M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5',
    chevron: 'M9 6l6 6-6 6',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    spark: 'M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2Z'
  };
  function svg(name) {
    var s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', name === 'spark' ? 'ic spark' : 'ic'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICONS[name]); s.appendChild(p); return s;
  }
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined && text !== null) { e.textContent = String(text); } return e; }
  function add(parent) { for (var i = 1; i < arguments.length; i++) { if (arguments[i]) { parent.appendChild(arguments[i]); } } return parent; }

  var saved = api.getState() || {};
  var state = { model: null, error: '', tab: saved.tab || 'today', collapsed: saved.collapsed || {}, enter: '', fresh: {} };
  var animating = false;  // a live tick from a file change is playing
  var pending = {};   // id -> { moved, resultIn, snap, timer }
  var queued = null;  // a model that arrived while a tick was still animating
  var els = {};
  function persist() { api.setState({ tab: state.tab, collapsed: state.collapsed }); }
  function pendingCount() { return Object.keys(pending).length; }

  // ---- toast
  var toastTimer;
  function toast(text) {
    els.toast.textContent = text; els.toast.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { els.toast.classList.remove('on'); }, 3600);
  }

  // ---- small builders
  function chips(t, extra) {
    var box = h('div', 'meta');
    if (t.time) { box.appendChild(h('span', 'chip', t.time)); }
    if (t.duration) { box.appendChild(h('span', 'chip dim', t.duration)); }
    if (t.state === 'now') { box.appendChild(h('span', 'chip live', 'now' + (t.minutesLeft ? ' \\u00B7 ' + t.minutesLeft + ' min left' : ''))); }
    if (t.state === 'next') { box.appendChild(h('span', 'chip soft', 'next')); }
    if (t.state === 'missed') { box.appendChild(h('span', 'chip dim', 'missed')); }
    if (t.claimed && !t.done) { var cd = h('span', 'chip claude'); add(cd, svg('spark'), document.createTextNode('Claude did this, check it')); cd.title = 'An away job reported this task as done. Check it, then tick it yourself.'; box.appendChild(cd); }
    if (t.fromClaude) { var fc = h('span', 'chip claude'); add(fc, svg('spark'), document.createTextNode('from Claude')); box.appendChild(fc); }
    if (t.spark) {
      var cm = h('span', 'cm'); var sp = h('span', 'spk'); sp.appendChild(svg('spark')); sp.title = 'Added by Claude';
      add(cm, sp, t.session ? h('span', 'ss', t.session) : null, t.at ? h('span', 'tm', (t.session ? '\\u00B7 ' : '') + t.at) : null);
      if (t.session) { cm.title = t.session + (t.at ? ' \\u00B7 added ' + t.at : ''); }
      box.appendChild(cm);
    }
    if (t.added) { box.appendChild(h('span', 'chip dim', 'added ' + t.added)); }
    if (extra) { box.appendChild(h('span', 'chip dim', extra)); }
    return box.children.length ? box : null;
  }
  function checkSvg() {
    var s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 18 18'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M4.5 9.5l3 3 6-7'); s.appendChild(p); return s;
  }
  function row(t, opts) {
    opts = opts || {};
    var key = t.key || t.id, fresh = state.fresh[key] && !(opts && opts.quiet);
    var r = h('div', 'task' + (t.state ? ' ' + t.state : '') + (t.done ? ' isdone' : '') + (t.ghost ? ' ghost' : '') + (t.spark ? ' spark' : '') + (state.enter === t.id ? ' enter' : '') + (fresh ? (t.done ? ' enter' : ' just-added') : ''));
    r.dataset.id = t.id; r.dataset.key = key;
    if (fresh) { r.dataset.fresh = '1'; }
    var cb = h('button', 'cb'); cb.type = 'button'; cb.setAttribute('role', 'checkbox'); cb.setAttribute('aria-checked', t.done ? 'true' : 'false');
    cb.setAttribute('aria-label', (t.done ? 'Mark not done: ' : 'Mark done: ') + t.text); cb.title = t.done ? 'Mark not done' : 'Mark done'; cb.appendChild(checkSvg());
    cb.addEventListener('click', function () { toggle(t, r, cb); });
    var text = h('span', 'text', t.text); text.tabIndex = 0; text.setAttribute('role', 'link'); text.title = t.text + (opts.showNote && t.note ? '  \\u00B7  ' + t.note : '');
    function open() { api.postMessage({ type: 'openTask', path: t.path, line: t.line }); }
    text.addEventListener('click', open);
    text.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); open(); } });
    add(r, cb, add(h('div', 'main'), text, chips(t, opts.showNote ? t.note : '')));
    return r;
  }
  function column(id, sign, title, count, tag) {
    var c = h('section', 'col' + (state.tab === id ? ' on' : '')); c.dataset.col = id;
    var t = h('h2', 'title'); var sg = h('span', 'sign'); sg.appendChild(svg(sign));
    add(t, sg, document.createTextNode(title), h('span', 'count', '\\u00B7 ' + count), tag ? h('span', 'count tag', tag) : null);
    c.appendChild(t); return c;
  }

  // ---- columns
  function todayCol(m) {
    var tag = m.plan && !m.plan.isToday ? 'plan from ' + m.plan.dayLabel : '';
    var c = column('today', 'sun', 'Today', m.today.length + ' left', tag);
    if (!m.plan) { c.appendChild(h('div', 'empty', 'No plan note yet')); return c; }
    if (!m.today.length) { c.appendChild(VSC_CRAB.empty(m.progress.total ? 'Everything in this plan is ticked, the crab is dancing inside' : 'Nothing here, the crab is chilling', m.progress.total ? 'dance' : 'chill')); }
    m.today.forEach(function (t) { c.appendChild(row(t)); });
    return c;
  }
  function openCol(m) {
    var c = column('open', 'list', 'Open', m.counts.open);
    if (!m.open.length) { c.appendChild(h('div', 'empty', 'No other open tasks')); return c; }
    m.open.forEach(function (g, i) {
      var key = g.path;
      var expanded = state.collapsed[key] === undefined ? i < 4 : !state.collapsed[key];
      var gr = h('div', 'group');
      var head = h('button', 'gh'); head.type = 'button'; head.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      add(head, svg('chevron'), h('span', 'gl', g.label), h('span', 'gn', g.tasks.length)); head.title = g.label;
      var body = h('div', 'gbody'); body.hidden = !expanded;
      g.tasks.forEach(function (t) { body.appendChild(row(t)); });
      head.addEventListener('click', function () {
        var now = head.getAttribute('aria-expanded') !== 'true';
        head.setAttribute('aria-expanded', now ? 'true' : 'false'); body.hidden = !now; state.collapsed[key] = !now; persist();
      });
      add(gr, head, body); c.appendChild(gr);
    });
    return c;
  }
  function doneCol(m) {
    var c = column('done', 'done', 'Done', m.counts.done);
    if (!m.done.length) { c.appendChild(VSC_CRAB.empty('Nothing ticked yet, the crab is waiting')); }
    var list = h('div', 'dlist');
    m.done.forEach(function (t) { list.appendChild(row(t, { showNote: !(m.plan && t.path === m.plan.path) })); });
    c.appendChild(list);
    return c;
  }
  function claudeCol(m) {
    var cl = m.claude || { open: [], done: [], exists: false };
    var c = column('claude', 'spark', 'Claude', cl.open.length + ' open');
    if (!cl.open.length) { c.appendChild(VSC_CRAB.empty(cl.exists && cl.done.length ? 'Nothing running right now, the crab is chilling' : 'Claude has no tasks yet, the crab is chilling')); }
    cl.open.forEach(function (t) { c.appendChild(row(t)); });
    if (cl.done.length) {
      var key = 'claude-done', expanded = state.collapsed[key] === undefined ? false : !state.collapsed[key];
      var gr = h('div', 'group cdone');
      var head = h('button', 'gh'); head.type = 'button'; head.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      add(head, svg('chevron'), h('span', 'gl', 'Done today'), h('span', 'gn', cl.done.length));
      var body = h('div', 'gbody'); body.hidden = !expanded;
      cl.done.forEach(function (t) { body.appendChild(row(t, { quiet: true })); });
      head.addEventListener('click', function () {
        var now = head.getAttribute('aria-expanded') !== 'true';
        head.setAttribute('aria-expanded', now ? 'true' : 'false'); body.hidden = !now; state.collapsed[key] = !now; persist();
      });
      add(gr, head, body); c.appendChild(gr);
    }
    return c;
  }

  // ---- header
  function focusLine(m) {
    var today = m.today || [];
    var now = today.filter(function (t) { return t.state === 'now'; })[0];
    var next = today.filter(function (t) { return t.state === 'next'; })[0];
    var missed = today.filter(function (t) { return t.state === 'missed'; }).length;
    var f = els.focus; f.textContent = '';
    if (now) { add(f, h('b', '', 'Now'), document.createTextNode(now.text + (now.minutesLeft ? ' \\u00B7 ' + now.minutesLeft + ' min left' : ''))); }
    else if (next) { add(f, h('b', '', 'Next'), document.createTextNode((next.time ? next.time + ' \\u00B7 ' : '') + next.text)); }
    else if (missed) { add(f, document.createTextNode(missed + (missed === 1 ? ' slot' : ' slots') + ' past and still open')); }
  }
  function header(m) {
    var p = m.progress, pct = p.total ? Math.round(p.done / p.total * 100) : 0, all = p.total > 0 && p.done === p.total;
    els.prog.className = 'prog' + (all ? ' all' : '');
    els.big.textContent = '';
    if (!m.plan) { els.big.textContent = 'No plan for today yet'; els.pct.textContent = ''; }
    else if (all) { add(els.big, svg('done'), document.createTextNode('All ' + p.total + ' done')); els.pct.textContent = '100%'; }
    else { add(els.big, document.createTextNode(p.done + ' of ' + p.total + ' done')); els.pct.textContent = pct + '%'; }
    var target = m.plan ? pct : 0;
    if (VSC.once('fill')) { VSC.fill(els.fill, target, true); VSC.count(els.pct); }
    else { els.fill.classList.add('vfill'); els.fill.style.setProperty('--p', String(target / 100)); }
    els.track.setAttribute('aria-valuenow', String(pct));
    els.sub.textContent = m.longDay + (m.plan ? ' \\u00B7 ' + m.plan.label : '');
    focusLine(m);
  }
  function tabs(m) {
    els.tabs.textContent = '';
    [['today', 'Today', m.today.length], ['claude', 'Claude', m.counts.claude || 0], ['open', 'Open', m.counts.open], ['done', 'Done', m.counts.done]].forEach(function (x) {
      var b = h('button', 'tab'); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', state.tab === x[0] ? 'true' : 'false');
      add(b, document.createTextNode(x[1]), h('span', 'n', x[2]));
      b.addEventListener('click', function () { state.tab = x[0]; persist(); render(); });
      els.tabs.appendChild(b);
    });
    VSC.slide(els.tabs, '[aria-selected="true"]', 'tabs');
  }

  // ---- render
  function skeleton() {
    els.cols.textContent = '';
    for (var c = 0; c < 4; c++) {
      var col = h('section', 'col' + (c === 0 ? ' on' : ''));
      for (var i = 0; i < 4; i++) { col.appendChild(h('div', 'skel' + (i % 2 ? ' s' : ''))); }
      els.cols.appendChild(col);
    }
  }
  function showShell(on) { els.shell.hidden = !on; els.stateBox.hidden = on; }
  function render() {
    var m = state.model;
    if (state.error) { return showState('Could not read the board', state.error, true); }
    if (!m) { showShell(true); els.input.disabled = true; skeleton(); return; }
    if (!m.ok) { return showState(m.error === 'no-vault' ? 'Vault not found' : 'Could not read the board', m.message + (m.error === 'no-vault' ? '. Set vsClaude.vaultPath in Settings.' : ''), true); }
    showShell(true);
    els.input.disabled = false;
    header(m); tabs(m);
    els.cols.textContent = '';
    add(els.cols, todayCol(m), claudeCol(m), openCol(m), doneCol(m));
    if (VSC.once('cols')) { VSC.stagger(els.cols.querySelectorAll('.task')); }
    if (VSC.level() === 'off') {   // reduced motion: no movement, only a one second highlight
      var hl = els.cols.querySelectorAll('.task[data-fresh]');
      for (var q = 0; q < hl.length; q++) { hl[q].classList.add('hl'); }
      if (hl.length) { setTimeout(function () { for (var z = 0; z < hl.length; z++) { hl[z].classList.remove('hl'); } }, 1000); }
    }
    state.enter = ''; state.fresh = {};
  }
  function showState(title, text, retry) {
    showShell(false); els.stateBox.textContent = '';
    add(els.stateBox, h('h2', '', title), h('p', '', text));
    if (retry) { var b = h('button', 'retry', 'Try again'); b.type = 'button'; b.addEventListener('click', function () { state.error = ''; api.postMessage({ type: 'refresh' }); }); els.stateBox.appendChild(b); }
  }

  // ---- ticking: optimistic, then confirmed by the host
  function setBox(raw, done) {
    var cands = ['[ ]', '[x]', '[X]'], at = -1;
    cands.forEach(function (c) { var i = raw.indexOf(c); if (i >= 0 && (at < 0 || i < at)) { at = i; } });
    return at < 0 ? raw : raw.slice(0, at) + (done ? '[x]' : '[ ]') + raw.slice(at + 3);
  }
  function timeKey(t) { return t.time ? t.time : '99:99'; }
  function applyLocal(id, want) {
    var m = state.model; if (!m || !m.ok) { return; }
    var t = null;
    function pull(list) { return list.filter(function (x) { if (x.id === id) { if (!t) { t = x; } return false; } return true; }); }
    m.today = pull(m.today);
    m.open.forEach(function (g) { g.tasks = pull(g.tasks); }); m.open = m.open.filter(function (g) { return g.tasks.length; });
    m.done = pull(m.done);
    if (m.claude) { m.claude.open = pull(m.claude.open); m.claude.done = pull(m.claude.done); }
    if (!t) { return; }
    var inPlan = m.plan && t.path === m.plan.path;
    t.done = want; t.raw = setBox(t.raw, want); t.state = t.spark ? '' : (want ? '' : (t.time ? 'later' : 'untimed')); t.minutesLeft = undefined;
    if (want) { m.done.unshift(t); if (inPlan) { m.progress.done++; } if (t.spark && m.claude) { m.claude.done.unshift(t); } }
    else if (t.spark && m.claude) {
      var co = m.claude.open, cp = co.length; for (var k = 0; k < co.length; k++) { if (co[k].line > t.line) { cp = k; break; } }
      co.splice(cp, 0, t);
    }
    else if (inPlan) {
      m.progress.done = Math.max(0, m.progress.done - 1);
      var at = m.today.length;
      for (var i = 0; i < m.today.length; i++) { if (t.time ? (m.today[i].time ? timeKey(m.today[i]) > timeKey(t) : true) : false) { at = i; break; } }
      m.today.splice(at, 0, t);
    } else {
      var g = m.open.filter(function (x) { return x.path === t.path; })[0];
      if (!g) { g = { label: t.note || t.path, path: t.path, tasks: [] }; m.open.unshift(g); }
      var pos = g.tasks.length; for (var j = 0; j < g.tasks.length; j++) { if (g.tasks[j].line > t.line) { pos = j; break; } }
      g.tasks.splice(pos, 0, t);
    }
    m.counts = { today: m.today.length, open: m.open.reduce(function (n, g2) { return n + g2.tasks.length; }, 0), done: m.done.length, claude: m.claude ? m.claude.open.length : 0 };
    state.enter = id;
  }
  function toggle(t, rowEl, cb) {
    if (pending[t.id] || t.ghost) { return; }
    var want = !t.done;
    if (want) { VSC_SOUND.tick(); } else { VSC_SOUND.untick(); }
    var p = pending[t.id] = { moved: false, resultIn: false, snap: JSON.stringify(state.model), timer: 0 };
    api.postMessage({ type: 'toggle', id: t.id, path: t.path, line: t.line, raw: t.raw, done: want });
    function move() { p.moved = true; applyLocal(t.id, want); render(); release(t.id); }
    if (VSC.level() === 'off') { move(); return; }
    cb.setAttribute('aria-checked', want ? 'true' : 'false');
    if (want) { rowEl.classList.add('ticking'); }
    if (!want) { rowEl.classList.add('untick'); }
    p.timer = setTimeout(function () {
      rowEl.style.maxHeight = rowEl.offsetHeight + 'px'; void rowEl.offsetHeight; rowEl.classList.add('leaving');
      p.timer = setTimeout(move, 250);
    }, want ? 460 : 260);
  }
  function release(id) {
    var p = pending[id]; if (!p || !p.moved || !p.resultIn) { return; }
    delete pending[id];
    if (!pendingCount() && !animating && queued) { var q = queued; queued = null; applyModel(q); }
  }
  function onResult(m) {
    var p = pending[m.id]; if (!p) { return; }
    p.resultIn = true;
    if (!m.ok) {
      clearTimeout(p.timer);
      if (p.moved) { state.model = JSON.parse(p.snap); }
      delete pending[m.id];
      state.enter = ''; render();
      toast(m.message || 'Could not save that change');
      if (!pendingCount() && queued) { queued = null; api.postMessage({ type: 'refresh' }); }
      return;
    }
    release(m.id);
  }

  // ---- add
  function submitAdd() {
    var text = els.input.value.replace(/\\s+/g, ' ').trim(); if (!text) { return; }
    if (!state.model || !state.model.ok) { return; }
    els.input.value = ''; els.input.dataset.last = text;
    var m = state.model, file = m.vault + '/VS claude/Tasks.md';
    var g = m.open.filter(function (x) { return x.path === file; })[0];
    if (!g) { g = { label: 'VS claude/Tasks', path: file, tasks: [] }; m.open.unshift(g); }
    g.tasks.push({ id: 'new:' + Date.now(), path: file, line: -1, raw: '', done: false, text: text, time: '', duration: '', added: '', state: '', note: g.label, ghost: true });
    m.counts.open++; state.collapsed[file] = false; state.tab = state.tab === 'done' ? 'open' : state.tab;
    render();
    api.postMessage({ type: 'add', text: text });
  }

  // ---- live updates: a file change (Claude ticked or added something) plays the tick, then the row moves to Done
  function claudeKeys(m) {
    var o = {};
    if (m && m.ok && m.claude) { m.claude.open.forEach(function (t) { o[t.key || t.id] = 0; }); m.claude.done.forEach(function (t) { o[t.key || t.id] = 1; }); }
    return o;
  }
  function applyModel(next) {
    var prev = claudeKeys(state.model), cur = claudeKeys(next), fresh = {};
    if (state.model && state.model.ok) { Object.keys(cur).forEach(function (k) { if (prev[k] === undefined || (prev[k] === 0 && cur[k] === 1)) { fresh[k] = 1; } }); }
    state.fresh = fresh; state.model = next; render();
  }
  function onModel(next) {
    var prev = claudeKeys(state.model), cur = claudeKeys(next), rows = [];
    if (state.model && state.model.ok && next && next.ok && VSC.level() !== 'off') {
      Object.keys(cur).forEach(function (k) {
        if (prev[k] === 0 && cur[k] === 1) { var el = els.cols.querySelector('.col[data-col="claude"] .task[data-key="' + k + '"]'); if (el && el.offsetParent) { rows.push(el); } }
      });
    }
    if (!rows.length) { applyModel(next); return; }
    animating = true; queued = null;
    rows.forEach(function (el) { el.classList.add('ticking'); var cb = el.querySelector('.cb'); if (cb) { cb.setAttribute('aria-checked', 'true'); } });
    setTimeout(function () {
      rows.forEach(function (el) { el.style.maxHeight = el.offsetHeight + 'px'; void el.offsetHeight; el.classList.add('leaving'); });
      setTimeout(function () { animating = false; var n = queued || next; queued = null; applyModel(n); }, 250);
    }, 460);
  }

  // ---- messages
  window.addEventListener('message', function (ev) {
    var d = ev.data; if (!d) { return; }
    if (d.type === 'model') {
      VSC_SOUND.enabled = !(d.model && d.model.sounds === false);
      state.error = '';
      if (pendingCount() || animating) { queued = d.model; return; }
      onModel(d.model);
      els.refresh.classList.remove('spin');
    } else if (d.type === 'toggleResult') { onResult(d); }
    else if (d.type === 'addResult') { if (!d.ok) { toast(d.message || 'Could not add the task'); els.input.value = els.input.dataset.last || ''; } }
    else if (d.type === 'toast') { toast(d.text); }
    else if (d.type === 'error') { state.error = d.message || 'Unknown error'; render(); }
  });

  // ---- shell, built once
  els.shell = h('div', 'shell');
  var head = h('div', 'head');
  var titleBox = add(h('div'), h('h1', '', 'Tasks'));
  els.sub = h('div', 'sub', ''); titleBox.appendChild(els.sub);
  els.refresh = h('button', 'iconbtn'); els.refresh.type = 'button'; els.refresh.title = 'Refresh'; els.refresh.setAttribute('aria-label', 'Refresh'); els.refresh.appendChild(svg('refresh'));
  els.refresh.addEventListener('click', function () { els.refresh.classList.remove('spin'); void els.refresh.offsetWidth; els.refresh.classList.add('spin'); api.postMessage({ type: 'refresh' }); });
  add(head, titleBox, els.refresh);

  var top = h('div', 'top');
  els.prog = h('div', 'prog'); els.big = h('div', 'big'); els.pct = h('div', 'pct');
  els.track = h('div', 'track'); els.track.setAttribute('role', 'progressbar'); els.track.setAttribute('aria-label', 'Done today'); els.track.setAttribute('aria-valuemin', '0'); els.track.setAttribute('aria-valuemax', '100');
  els.fill = h('div', 'fill'); els.track.appendChild(els.fill); els.focus = h('div', 'focus');
  add(els.prog, add(h('div', 'row'), els.big, els.pct), els.track, els.focus);
  var addBox = h('div', 'add'); els.input = h('input'); els.input.type = 'text'; els.input.placeholder = 'Add a task'; els.input.setAttribute('aria-label', 'Add a task'); els.input.maxLength = 300;
  els.input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); submitAdd(); } });
  add(addBox, svg('plus'), els.input, h('span', 'kbd', 'Enter'));
  add(top, els.prog, addBox);

  els.tabs = h('div', 'tabs'); els.tabs.setAttribute('role', 'tablist');
  els.cols = h('div', 'cols');
  add(els.shell, head, top, els.tabs, els.cols);
  els.stateBox = h('div', 'state'); els.stateBox.hidden = true;
  els.toast = h('div', 'toast'); els.toast.setAttribute('role', 'status'); els.toast.setAttribute('aria-live', 'polite');
  var page = h('div', 'page'); page.setAttribute('role', 'main'); add(page, els.shell, els.stateBox);
  add(root, page, els.toast);

  document.addEventListener('keydown', function (ev) { if (ev.key === '/' && document.activeElement !== els.input && !ev.metaKey && !ev.ctrlKey) { ev.preventDefault(); els.input.focus(); } });
  render();
  api.postMessage({ type: 'ready' });
})();
`;

/**
 * @param {{nonce: string, cspSource?: string, extraCss?: string, preamble?: string, title?: string}} o
 * preamble: extra script (preview only) that runs before the page script and may define acquireVsCodeApi.
 */
function renderTasksHtml({ nonce, cspSource = "'self'", extraCss = '', preamble = '', title = 'VS claude Tasks', motion = 'rich', glass }) {
	return renderShell({ nonce, cspSource, extraCss, preamble, title, css: CSS, js: JS, motion, glass });
}

module.exports = { renderTasksHtml, CSS, JS };
