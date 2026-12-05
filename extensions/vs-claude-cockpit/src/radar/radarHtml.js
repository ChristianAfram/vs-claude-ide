'use strict';
const { MOTION_JS, renderShell } = require('../ui/glassStyles');
// Builds the Agent radar page ("mission control"). No vscode import: the preview script uses it too.
// The page renders a model (see data/radar.js, published by radar/handler.js) received by postMessage. Every string goes in as text, never as HTML.
// The page sends back ids only: ready, refresh, stop {id}, openFile {id}, openSession {id}.
// The page asks for a fresh model every 2 s, but only while it is visible (see POLL_JS); a hidden page asks for nothing.

const CSS = `html { --blue: var(--vscode-charts-blue, #5aa0d8); --warn: var(--vscode-editorWarning-foreground, #cca700); --err: var(--vscode-errorForeground, #f48771); --ok: var(--vscode-testing-iconPassed, #73c991); }
.head { flex-wrap: nowrap; }
.titlerow { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.radar-ic { width: 40px; height: 40px; flex: none; color: var(--accent-fg); }
.radar-ic circle { fill: none; stroke: currentColor; stroke-width: 1.4; opacity: .5; }
.radar-ic .sweep { transform-origin: 50% 50%; transform-box: fill-box; animation: radar-sweep 3.2s linear infinite; }
.radar-ic .sweep path { fill: currentColor; opacity: .38; stroke: none; }
.radar-ic .sweep line { stroke: currentColor; stroke-width: 1.8; opacity: .95; stroke-linecap: round; }
.radar-ic .blip { fill: currentColor; stroke: none; opacity: .9; }
@keyframes radar-sweep { to { transform: rotate(360deg); } }
#root .sub b { margin-right: 4px; }
.spark-cap { display: flex; justify-content: space-between; margin-top: 6px; color: var(--dim); font-size: 11px; }
.live { display: inline-flex; align-items: center; gap: 7px; height: 22px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--line); color: var(--dim); font-size: 11.5px; }
.live i { width: 6px; height: 6px; border-radius: 50%; background: var(--ok); }
.live.paused i { background: var(--warn); }
.live.paused { color: var(--warn); }

/* the PC strip */
.pc { margin-top: 32px; display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 16px; }
.pc .card { min-height: 0; gap: 0; padding: 20px 24px; }
.pc h2 { margin: 0; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); display: flex; align-items: center; gap: 10px; }
.pc h2 svg.ic { width: 14px; height: 14px; color: var(--accent-fg); }
.pc h2 .chip { margin-left: auto; letter-spacing: 0; text-transform: none; font-weight: 500; }
.chip.ok { background: color-mix(in srgb, var(--ok) 18%, transparent); }
.chip.warn { background: color-mix(in srgb, var(--warn) 22%, transparent); }
.chip.crit { background: color-mix(in srgb, var(--err) 24%, transparent); }
.bignum { margin-top: 12px; display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.bignum b { font-size: 34px; font-weight: 600; letter-spacing: -0.015em; line-height: 1.1; }
.bignum span { color: var(--dim); font-size: 13px; }
.pc .level-warn b.num { color: var(--warn); }
.pc .level-crit b.num { color: var(--err); }
.stack { position: relative; margin-top: 16px; height: 14px; border-radius: 7px; overflow: hidden; background: color-mix(in srgb, var(--text) 9%, transparent); box-shadow: inset 0 0 0 1px var(--line); }
.stack i { position: absolute; left: 0; top: 0; width: 100%; height: 100%; transform-origin: 0 50%; transition: transform 700ms var(--ease); }
.stack .s-agents { background: var(--accent); }
.stack .s-jobs { background: var(--blue); }
.stack .s-other { background: color-mix(in srgb, var(--text) 38%, transparent); }
.legend { margin-top: 12px; display: flex; flex-wrap: wrap; gap: 6px 20px; font-size: 12px; color: var(--dim); }
.legend span { display: inline-flex; align-items: center; gap: 7px; }
.legend i { width: 9px; height: 9px; border-radius: 3px; display: inline-block; }
.legend b { color: var(--text); font-weight: 600; }
.swapline { margin-top: 12px; font-size: 12px; color: var(--dim); }
.spark { margin-top: 14px; display: block; width: 100%; height: 56px; overflow: visible; }
.spark path.fill { fill: color-mix(in srgb, var(--accent) 16%, transparent); stroke: none; }
.spark path.line { fill: none; stroke: var(--accent); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.spark line { stroke: var(--line); vector-effect: non-scaling-stroke; }

/* sections and agent cards */
.group { margin-top: 36px; }
.group > h2 { margin: 0 0 16px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); display: flex; align-items: center; gap: 8px; }
.group > h2 svg.ic { width: 14px; height: 14px; color: var(--accent-fg); }
.group > h2 .count { font-weight: 400; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(400px, 1fr)); gap: 16px; }
.agent { min-height: 0; gap: 14px; padding: 18px 20px; }
.agent.state-working { border-color: color-mix(in srgb, var(--accent) 38%, var(--line)); }
.agent.state-working::before { content: ""; position: absolute; left: 0; top: 14px; bottom: 14px; width: 3px; border-radius: 0 3px 3px 0; background: var(--accent); }
.agent.state-idle { opacity: .96; transition: opacity var(--motion-base) var(--ease); }
.agent.state-idle:hover, .agent.state-idle:focus-within { opacity: .95; }
.a-top .a-crab { flex: none; margin: -6px 0 -10px; }
.a-top { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
.pulse { position: relative; flex: none; width: 10px; height: 10px; margin-top: 6px; }
.pulse i { position: absolute; inset: 0; border-radius: 50%; background: color-mix(in srgb, var(--text) 40%, transparent); }
.state-working .pulse i, .state-active .pulse i { background: var(--accent); }
.state-active .pulse i { box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); }
.state-waiting .pulse i { background: var(--warn); }
.state-working .pulse::after { content: ""; position: absolute; inset: 0; border-radius: 50%; background: var(--accent); animation: radar-ping 1.9s var(--ease) infinite; }
@keyframes radar-ping { from { transform: scale(1); opacity: .6; } to { transform: scale(3.2); opacity: 0; } }
.a-id { flex: 1; min-width: 0; }
.a-title { display: block; max-width: 100%; margin: 0; padding: 0; border: 0; background: transparent; color: var(--text); font-size: 14.5px; font-weight: 600; line-height: 1.35; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: default; }
.a-title.link { cursor: pointer; }
.a-title.link:hover { color: var(--accent-fg); }
.a-proj { margin-top: 2px; color: var(--dim); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chip.st { flex: none; margin-top: 1px; }
.state-working .chip.st { background: var(--live-bg); color: var(--btn-on); font-weight: 600; }
.state-idle .chip.st { background: transparent; border: 1px solid var(--line); color: var(--dim); line-height: 18px; }
.state-waiting .chip.st { background: color-mix(in srgb, var(--warn) 22%, transparent); }
.meters { display: grid; grid-template-columns: 1.5fr 1fr 1fr; gap: 16px; }
.m { min-width: 0; }
.m .k { color: var(--dim); font-size: 11px; letter-spacing: .04em; text-transform: uppercase; }
.m .v { margin-top: 2px; font-size: 15px; font-weight: 600; white-space: nowrap; }
.m .v small { font-size: 11.5px; font-weight: 400; color: var(--dim); }
.mbar { margin-top: 7px; height: 5px; border-radius: 3px; overflow: hidden; background: color-mix(in srgb, var(--text) 10%, transparent); }
.mbar i { display: block; height: 100%; background: var(--accent); border-radius: 0; }
.mbar.warn i { background: var(--warn); }
.mbar.crit i { background: var(--err); }
.mbar.cpu i { background: var(--blue); }
.tool { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 8px 10px; border-radius: var(--r-ctl); background: var(--fill); border: 1px solid var(--line); }
.tool .tn { flex: none; display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 600; color: var(--accent-fg); }
.tool .tn svg.ic { width: 14px; height: 14px; }
.tool .tf { flex: 1; min-width: 0; margin: 0; padding: 0; border: 0; background: transparent; color: var(--text); font-size: 12px; font-family: var(--vscode-editor-font-family, ui-monospace, "SFMono-Regular", Menlo, monospace); text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: rtl; }
.tool .tf > span { unicode-bidi: plaintext; }
button.tf { cursor: pointer; }
button.tf:hover { color: var(--accent-fg); text-decoration: underline; }
.tool .tf.dim { color: var(--dim); cursor: default; direction: ltr; }
.tool .ta { flex: none; color: var(--dim); font-size: 11.5px; }
.subs { display: flex; flex-direction: column; gap: 2px; margin-left: 4px; padding-left: 14px; border-left: 2px solid var(--line); }
.sub { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 5px 0; font-size: 12.5px; }
.sub .pulse { width: 8px; height: 8px; margin-top: 0; }
.sub.on .pulse i { background: var(--accent); }
.sub.on .pulse::after { content: ""; position: absolute; inset: 0; border-radius: 50%; background: var(--accent); animation: radar-ping 1.9s var(--ease) infinite; }
.sub .sd { flex: none; max-width: 46%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.sub .st2 { flex: 1; min-width: 0; color: var(--dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sub .st2 b { color: var(--accent-fg); font-weight: 600; margin-right: 6px; }
.subs-h { margin: 0 0 2px 4px; color: var(--dim); font-size: 11px; letter-spacing: .04em; text-transform: uppercase; }
.foot { margin-top: auto; display: flex; align-items: center; gap: 10px; justify-content: space-between; min-height: 30px; }
.foot .fm { color: var(--dim); font-size: 11.5px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.foot .fa { display: inline-flex; align-items: center; gap: 8px; flex: none; }
.foot .ask { font-size: 12.5px; font-weight: 600; }
.btn.sm { height: 28px; padding: 0 12px; font-size: 12px; }
.btn.stop { color: color-mix(in srgb, var(--err) 85%, var(--text)); }
.btn.stop:hover { background: color-mix(in srgb, var(--err) 16%, transparent); border-color: color-mix(in srgb, var(--err) 55%, var(--line)); }
.btn.danger { background: var(--err); border-color: transparent; color: #1b1b1a; font-weight: 600; }
.btn.danger:hover { background: color-mix(in srgb, var(--err) 85%, #fff); }
.locked { display: inline-flex; align-items: center; gap: 6px; color: var(--dim); font-size: 11.5px; }
.locked svg.ic { width: 13px; height: 13px; }
.working-txt { color: var(--dim); font-size: 12px; }
.idle-crab { display: block; width: max-content; margin: 0 auto 16px; }
.idle-art { margin: 0 auto 16px; width: 72px; height: 72px; color: var(--accent-fg); }
.state.quiet { max-width: none; text-align: center; padding: 48px 24px; margin-top: 36px; }
.state.quiet h2 { font-size: 18px; margin-bottom: 6px; }
.state.quiet p { max-width: 460px; margin: 0 auto; }
@media (max-width: 999px) {
  .pc { grid-template-columns: minmax(0, 1fr); }
  .cards { grid-template-columns: minmax(0, 1fr); }
  .meters { grid-template-columns: 1fr 1fr; }
  .meters .m:first-child { grid-column: 1 / -1; }
}
`;

// Poll gate, kept as its own snippet so the tests can run it: ask the host for a model only while the page is shown.
const POLL_JS = `
function pollAllowed(hostVisible, docState) { return hostVisible !== false && docState !== 'hidden'; }
`;

const JS = MOTION_JS + POLL_JS + `
(function () {
  var api = acquireVsCodeApi();
  var root = document.getElementById('root');
  var NS = 'http://www.w3.org/2000/svg';
  var POLL_MS = 2000, SPARK_N = 60;
  var ICONS = {
    refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
    lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    file: 'M7 3h7l5 5v13H7zM14 3v5h5',
    pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
    term: 'M4 5h16v14H4zM8 10l3 2-3 2M13 15h3',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
    globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z',
    bolt: 'M13 3 5 13h6l-1 8 8-10h-6z',
    mem: 'M4 8h16v8H4zM8 8v8M12 8v8M16 8v8M7 19v-3M17 19v-3',
    cpu: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
    robot: 'M6 8h12v10H6zM12 4v4M9 13h.01M15 13h.01M10 16h4',
    cube: 'M12 3 4 7.5v9L12 21l8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9',
    moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z'
  };
  var TOOL_ICON = { Read: 'file', Edit: 'pen', MultiEdit: 'pen', Write: 'pen', NotebookEdit: 'pen', Bash: 'term', Grep: 'search', Glob: 'search', WebSearch: 'globe', WebFetch: 'globe', Task: 'robot', Agent: 'robot', AskUserQuestion: 'bolt' };
  var model = null, failure = '', hostVisible = true, confirming = null, stopping = {}, hist = { cpu: [] }, ctrls = { claude: {}, away: {}, scope: {} }, el = {};
  var uid = 0;

  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined && text !== null) { e.textContent = text; } return e; }
  function s(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) { e.setAttribute(k, attrs[k]); } return e; }
  function add(p) { for (var i = 1; i < arguments.length; i++) { if (arguments[i]) { p.appendChild(arguments[i]); } } return p; }
  function icon(name) { var v = s('svg', { 'class': 'ic', viewBox: '0 0 24 24', 'aria-hidden': 'true' }); v.appendChild(s('path', { d: ICONS[name] || ICONS.file })); return v; }
  function btn(cls, text, fn) { var b = h('button', 'btn ' + cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }

  function fmtBytes(n) {
    if (n === null || n === undefined) { return '\\u2014'; }
    var gb = n / 1073741824;
    if (gb >= 1) { return gb.toFixed(gb >= 100 ? 0 : 1) + ' GB'; }
    var mb = n / 1048576;
    return (mb >= 10 ? Math.round(mb) : mb.toFixed(1)) + ' MB';
  }
  function fmtAge(sec) {
    if (sec === null || sec === undefined) { return '\\u2014'; }
    if (sec < 90) { return sec + ' s'; }
    var m = Math.round(sec / 60); if (m < 90) { return m + ' min'; }
    var hh = Math.floor(sec / 3600), mm = Math.round((sec - hh * 3600) / 60);
    if (hh < 48) { return hh + ' h' + (mm ? ' ' + mm + ' min' : ''); }
    return Math.floor(hh / 24) + ' d';
  }
  function pct(n) { return n === null || n === undefined ? '\\u2014' : n + '%'; }

  /* keyed list: reuse the element of an id, add new ones with a rise, drop gone ones, keep the order */
  function syncList(box, items, store, key, create) {
    var seen = {};
    items.forEach(function (it, i) {
      var k = key(it), c = store[k]; seen[k] = true;
      if (!c) { c = store[k] = create(it); c.el.setAttribute('data-k', k); if (VSC.level() !== 'off' && model && !c.noRise) { c.el.style.setProperty('--i', String(Math.min(i, 8))); c.el.classList.add('rise'); } }
      c.update(it);
      var at = box.children[i]; if (at !== c.el) { box.insertBefore(c.el, at || null); }
    });
    Object.keys(store).forEach(function (k) { if (!seen[k]) { if (store[k].el.parentNode) { store[k].el.parentNode.removeChild(store[k].el); } delete store[k]; } });
  }

  function post(m) { api.postMessage(m); }

  /* ---------- agent card ---------- */
  function toolLine(t, idleSec, id) {
    var row = h('div', 'tool'), tn = h('span', 'tn'), tf, ta = h('span', 'ta');
    tn.appendChild(icon(TOOL_ICON[t.name] || 'bolt')); tn.appendChild(document.createTextNode(t.name));
    if (t.file) { tf = h('button', 'tf'); tf.type = 'button'; tf.title = 'Open ' + t.file; var sp = h('span', '', t.file); tf.appendChild(sp); tf.addEventListener('click', function () { post({ type: 'openFile', id: id }); }); }
    else if (t.hidden) { tf = h('span', 'tf dim'); tf.appendChild(h('span', '', 'a protected file')); }
    else { tf = h('span', 'tf dim'); tf.appendChild(h('span', '', t.hint || '')); }
    add(row, tn, tf, ta);
    return { el: row, ta: ta, tn: tn, tf: tf };
  }

  function meter(label, withBar, barCls) {
    var m = h('div', 'm'), k = h('div', 'k', label), v = h('div', 'v'), bar = null, fill = null;
    add(m, k, v);
    if (withBar) { bar = h('div', 'mbar ' + (barCls || '')); fill = h('i'); bar.appendChild(fill); m.appendChild(bar); }
    return { el: m, v: v, k: k, bar: bar, fill: fill };
  }

  function makeAgent(c0) {
    var kind = c0.kind;
    var card = h('article', 'card agent');
    var top = h('div', 'a-top'), pulse = h('span', 'pulse'), idb = h('div', 'a-id'), title = h('button', 'a-title'), proj = h('div', 'a-proj'), st = h('span', 'chip st');
    title.type = 'button'; pulse.appendChild(h('i')); pulse.setAttribute('aria-hidden', 'true');
    add(idb, title, proj);
    var crab = kind === 'scope' ? null : VSC_CRAB.make('idle', 32); if (crab) { crab.classList.add('a-crab'); }
    add(top, pulse, idb); if (crab) { top.appendChild(crab); } top.appendChild(st);
    var meters = h('div', 'meters'), mMem = meter('Memory', true, ''), mCpu = meter('CPU', true, 'cpu'), mAge = meter('Running', false);
    add(meters, mMem.el, mCpu.el, mAge.el);
    var toolBox = h('div'), subsBox = h('div'), subsHead = h('div', 'subs-h', 'Subagents'), subsList = h('div', 'subs'), subStore = {};
    add(subsBox, subsHead, subsList); subsBox.hidden = true;
    var foot = h('div', 'foot'), fm = h('div', 'fm'), fa = h('div', 'fa'); add(foot, fm, fa);
    add(card, top, meters, toolBox, subsBox, foot);
    var toolCtl = null, footSig = '', cur = c0;

    title.addEventListener('click', function () { if (cur.session) { post({ type: 'openSession', id: cur.id }); } });

    function renderFoot() {
      var c = cur, sig = [c.canStop, c.protectedReason, confirming === c.id, !!stopping[c.id]].join('|');
      if (sig === footSig) { return; }
      footSig = sig; fa.textContent = '';
      if (stopping[c.id]) { fa.appendChild(h('span', 'working-txt', 'Stopping\\u2026')); return; }
      if (!c.canStop) {
        var lk = h('span', 'locked'); lk.appendChild(icon('lock')); lk.appendChild(document.createTextNode(c.protectedReason ? 'Protected' : 'Cannot stop'));
        if (c.protectedReason) { lk.title = c.protectedReason; }
        fa.appendChild(lk); return;
      }
      var what = c.kind === 'claude' ? 'this agent' : c.kind === 'away' ? 'this job' : 'this job';
      if (confirming === c.id) {
        var ask = h('span', 'ask', 'Stop ' + what + '?');
        var yes = btn('sm danger', 'Yes, stop', function () { stopping[c.id] = Date.now(); confirming = null; post({ type: 'stop', id: c.id }); renderAll(); });
        var no = btn('sm', 'No', function () { confirming = null; renderAll(); });
        add(fa, ask, yes, no); no.focus();
        return;
      }
      var b = btn('sm stop', 'Stop', function () { confirming = c.id; renderAll(); });
      b.setAttribute('aria-label', 'Stop ' + c.title);
      fa.appendChild(b);
    }

    function update(c) {
      cur = c;
      card.className = 'card agent state-' + c.state + ' kind-' + c.kind;
      title.textContent = c.title; title.className = 'a-title' + (c.session ? ' link' : ''); title.title = c.session ? 'Open the session summary' : c.title; title.disabled = !c.session;
      proj.textContent = c.project; proj.title = c.project;
      st.textContent = c.stateLabel;
      // the small crab acts out the agent's last tool; pose() does nothing when the mood is unchanged, so the 2 s poll never restarts it
      if (crab) { VSC_CRAB.pose(crab, c.kind === 'away' ? (c.state === 'working' ? 'build' : 'doze') : c.state === 'idle' ? 'doze' : c.tool ? VSC_CRAB.forTool(c.tool.name, c.tool.hint) : 'think'); }
      // memory: bar against the cap when there is one, else against the biggest agent (at least 1.5 GB) so the bars stay comparable
      var cap = c.memMax || Math.max(1.5 * 1073741824, model ? model.cards.reduce(function (m, x) { return Math.max(m, x.rss || 0); }, 0) : 0);
      var p = c.rss === null ? 0 : Math.min(100, 100 * c.rss / cap);
      mMem.v.textContent = fmtBytes(c.rss);
      if (c.memMax) { var sm = h('small', '', ' of ' + fmtBytes(c.memMax)); mMem.v.appendChild(sm); }
      else if (c.helpers) { mMem.v.appendChild(h('small', '', ' with ' + c.helpers + ' helper' + (c.helpers === 1 ? '' : 's'))); }
      mMem.bar.className = 'mbar' + (c.memMax && p > 90 ? ' crit' : c.memMax && p > 75 ? ' warn' : '');
      VSC.fill(mMem.fill, p, false);
      mCpu.v.textContent = pct(c.cpu);
      VSC.fill(mCpu.fill, c.cpu === null ? 0 : Math.min(100, c.cpu), false);
      mAge.v.textContent = fmtAge(c.ageSec);
      // last action
      if (c.tool) {
        var sig = c.tool.name + '|' + c.tool.file + '|' + c.tool.hint + '|' + c.tool.hidden;
        if (!toolCtl || toolCtl.sig !== sig) { toolBox.textContent = ''; toolCtl = toolLine(c.tool, c.idleSec, c.id); toolCtl.sig = sig; toolBox.appendChild(toolCtl.el); }
        toolCtl.ta.textContent = c.idleSec === null || c.idleSec === undefined ? '' : (c.idleSec < 10 ? 'now' : fmtAge(c.idleSec) + ' ago');
      } else if (toolCtl) { toolBox.textContent = ''; toolCtl = null; }
      // subagents
      subsBox.hidden = !c.subagents.length;
      subsHead.textContent = c.subagents.length + (c.subagents.length === 1 ? ' subagent' : ' subagents');
      syncList(subsList, c.subagents, subStore, function (x) { return x.id; }, makeSub);
      if (c.kind === 'claude') { fm.textContent = 'pid ' + c.pid; }
      else if (c.kind === 'away') { fm.textContent = c.branch ? 'branch ' + c.branch : ''; }
      else { fm.textContent = c.scope; }
      fm.title = fm.textContent;
      renderFoot();
    }
    update(c0);
    return { el: card, update: update, refoot: function () { footSig = ''; renderFoot(); } };
  }

  function makeSub() {
    var row = h('div', 'sub'), pulse = h('span', 'pulse'), d = h('span', 'sd'), t = h('span', 'st2');
    pulse.appendChild(h('i')); pulse.setAttribute('aria-hidden', 'true'); add(row, pulse, d, t);
    return { el: row, noRise: false, update: function (x) {
      row.className = 'sub' + (x.working ? ' on' : '');
      d.textContent = x.desc; d.title = x.desc;
      t.textContent = '';
      if (x.tool) { t.appendChild(h('b', '', x.tool.name)); t.appendChild(document.createTextNode(x.tool.file || x.tool.hint || '')); }
      else { t.textContent = x.working ? 'working' : fmtAge(x.ageSec) + ' ago'; }
    } };
  }

  /* ---------- PC strip ---------- */
  function buildPc() {
    var wrap = h('div', 'pc');
    var mc = h('section', 'card'), mh = h('h2'), chip = h('span', 'chip ok');
    mh.appendChild(icon('mem')); mh.appendChild(document.createTextNode('Memory')); mh.appendChild(chip);
    var big = h('div', 'bignum'), num = h('b', 'num'), of = h('span'); add(big, num, of);
    var stack = h('div', 'stack'); var sA = h('i', 's-agents'), sJ = h('i', 's-jobs'), sO = h('i', 's-other'); add(stack, sO, sJ, sA);
    var lg = h('div', 'legend'), swap = h('div', 'swapline');
    function lgi(color, name) { var sp = h('span'), i = h('i'); i.style.background = color; var b = h('b'); add(sp, i, document.createTextNode(name + ' '), b); lg.appendChild(sp); return b; }
    var lA = lgi('var(--accent)', 'Claude agents'), lJ = lgi('var(--blue)', 'Jobs and builds'), lO = lgi('color-mix(in srgb, var(--text) 38%, transparent)', 'Everything else'), lF = lgi('transparent', 'Free'); lF.parentNode.firstChild.style.boxShadow = 'inset 0 0 0 1px var(--line)';
    add(mc, mh, big, stack, lg, swap);
    var cc = h('section', 'card'), ch = h('h2'); ch.appendChild(icon('cpu')); ch.appendChild(document.createTextNode('Processor'));
    var cbig = h('div', 'bignum'), cnum = h('b', 'num'), cof = h('span'); add(cbig, cnum, cof);
    var spark = s('svg', { 'class': 'spark', viewBox: '0 0 300 56', preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Processor use, last two minutes' });
    spark.appendChild(s('line', { x1: 0, x2: 300, y1: 55.5, y2: 55.5 })); var fill = s('path', { 'class': 'fill', d: '' }), line = s('path', { 'class': 'line', d: '' }); add(spark, fill, line);
    var cap = h('div', 'spark-cap'); add(cap, h('span', '', '2 min ago'), h('span', '', 'now')); add(cc, ch, cbig, spark, cap);
    add(wrap, mc, cc);
    el.pc = { wrap: wrap, mc: mc, chip: chip, num: num, of: of, sA: sA, sJ: sJ, sO: sO, lA: lA, lJ: lJ, lO: lO, lF: lF, swap: swap, cnum: cnum, cof: cof, fill: fill, line: line, cc: cc };
    return wrap;
  }
  function seg(node, from, size) { node.style.transform = 'translateX(' + (from * 100).toFixed(3) + '%) scaleX(' + Math.max(0, size).toFixed(4) + ')'; }
  function updatePc(hst) {
    var p = el.pc, tot = hst.total || 1;
    p.mc.className = 'card level-' + hst.level;
    p.chip.className = 'chip ' + hst.level; p.chip.textContent = hst.level === 'crit' ? 'Almost full' : hst.level === 'warn' ? 'Getting low' : 'Plenty free';
    p.num.textContent = fmtBytes(hst.avail); p.of.textContent = 'free of ' + fmtBytes(hst.total);
    var a = hst.agentsRss / tot, j = hst.jobsRss / tot, o = hst.otherRss / tot;
    seg(p.sO, a + j, o); seg(p.sJ, a, j); seg(p.sA, 0, a);
    p.lA.textContent = fmtBytes(hst.agentsRss); p.lJ.textContent = fmtBytes(hst.jobsRss); p.lO.textContent = fmtBytes(hst.otherRss); p.lF.textContent = fmtBytes(hst.avail);
    p.swap.textContent = hst.swapTotal ? 'Swap ' + fmtBytes(hst.swapUsed) + ' of ' + fmtBytes(hst.swapTotal) + ' used' : 'No swap';
    p.cnum.textContent = pct(hst.cpuPct);
    p.cof.textContent = (hst.load1 !== null ? 'load ' + hst.load1.toFixed(2) + ' \\u00B7 ' : '') + hst.cores + ' cores';
    var d = (hst.cpuHistory || []).slice(-SPARK_N), n = d.length;
    if (n >= 2) {
      var pts = d.map(function (v, i) { return [(i / (SPARK_N - 1)) * 300 + (300 - (n - 1) / (SPARK_N - 1) * 300), 54 - Math.min(100, v) / 100 * 50]; });
      var ln = 'M' + pts.map(function (q) { return q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join(' L');
      p.line.setAttribute('d', ln); p.fill.setAttribute('d', ln + ' L' + pts[n - 1][0].toFixed(1) + ' 55 L' + pts[0][0].toFixed(1) + ' 55 Z');
    }
  }

  /* ---------- page ---------- */
  function radarSvg() {
    var v = s('svg', { 'class': 'radar-ic', viewBox: '0 0 40 40', 'aria-hidden': 'true' });
    [18, 12, 6].forEach(function (r) { v.appendChild(s('circle', { cx: 20, cy: 20, r: r })); });
    var g = s('g', { 'class': 'sweep' }); g.appendChild(s('path', { d: 'M20 20 L20 2 A18 18 0 0 1 36.6 13.2 Z' })); g.appendChild(s('line', { x1: 20, y1: 20, x2: 20, y2: 2 })); v.appendChild(g);
    v.appendChild(s('circle', { 'class': 'blip', cx: 28, cy: 12, r: 1.8 })); v.appendChild(s('circle', { 'class': 'blip', cx: 13, cy: 26, r: 1.4 }));
    return v;
  }
  function group(title, ic) {
    var g = h('section', 'group'), hd = h('h2'), cnt = h('span', 'count'); hd.appendChild(icon(ic)); hd.appendChild(document.createTextNode(title)); hd.appendChild(cnt);
    var box = h('div', 'cards'); add(g, hd, box);
    return { el: g, box: box, count: cnt };
  }
  function build() {
    root.textContent = ''; ctrls = { claude: {}, away: {}, scope: {} }; el = {};
    if (failure && !model) { var st = h('div', 'state'); add(st, h('h2', '', 'Could not read the radar'), h('p', '', failure)); st.appendChild(btn('retry', 'Try again', function () { post({ type: 'refresh' }); })); root.appendChild(st); return; }
    var page = h('div', 'page'); page.setAttribute('role', 'main'); root.appendChild(page);
    var head = h('div', 'head'), left = h('div'), tr = h('div', 'titlerow');
    var live = h('span', 'live'); live.appendChild(h('i')); live.appendChild(document.createTextNode('Live \\u00B7 every 2 s'));
    add(tr, radarSvg(), h('h1', '', 'Agent radar'), live);
    var sub = h('div', 'sub', 'Looking\\u2026'); add(left, tr, sub);
    var rf = h('button', 'iconbtn'); rf.type = 'button'; rf.title = 'Refresh'; rf.setAttribute('aria-label', 'Refresh'); rf.appendChild(icon('refresh'));
    rf.addEventListener('click', function () { rf.classList.remove('spin'); void rf.offsetWidth; rf.classList.add('spin'); post({ type: 'refresh' }); });
    add(head, left, rf); page.appendChild(head);
    el.sub = sub; el.live = live; el.page = page;
    page.appendChild(buildPc());
    el.gClaude = group('Claude agents', 'robot'); el.gAway = group('Away jobs', 'moon'); el.gScope = group('Builds and test apps', 'cube');
    el.quiet = h('div', 'state quiet'); el.quiet.hidden = true;
    var art = s('svg', { 'class': 'idle-art', viewBox: '0 0 40 40', 'aria-hidden': 'true' }); [18, 12, 6].forEach(function (r) { art.appendChild(s('circle', { cx: 20, cy: 20, r: r, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2, opacity: .5 })); }); art.appendChild(s('circle', { cx: 20, cy: 20, r: 1.8, fill: 'currentColor' }));
    var pet = VSC_CRAB.make('chill', 80); pet.classList.add('idle-crab');
    add(el.quiet, pet, h('h2', '', 'All quiet'), h('p', '', 'No Claude agents, jobs or builds are running right now. They show up here the moment they start.'));
    add(page, el.quiet, el.gClaude.el, el.gAway.el, el.gScope.el);
    if (model) { renderAll(); }
    if (VSC.once('radar-in')) { VSC.stagger([el.pc.mc, el.pc.cc]); }
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function renderAll() {
    if (!model || !el.page) { return; }
    var cards = model.cards, claude = cards.filter(function (c) { return c.kind === 'claude'; }), away = cards.filter(function (c) { return c.kind === 'away'; }), scopes = cards.filter(function (c) { return c.kind === 'scope'; });
    var sm = model.summary, parts = [];
    el.sub.textContent = ''; el.sub.appendChild(h('b', '', String(sm.agents)));
    var rest = [sm.working + ' working', plural(sm.subagents, 'subagent', 'subagents'), plural(sm.jobs, 'away job', 'away jobs'), plural(sm.scopes, 'build', 'builds')];
    el.sub.appendChild(document.createTextNode((sm.agents === 1 ? 'agent' : 'agents') + ' \\u00B7 ' + rest.join(' \\u00B7 ')));
    updatePc(model.host);
    function fill(g, items, kind) {
      g.el.hidden = !items.length; g.count.textContent = items.length ? String(items.length) : '';
      syncList(g.box, items, ctrls[kind], function (c) { return c.id; }, makeAgent);
    }
    fill(el.gClaude, claude, 'claude'); fill(el.gAway, away, 'away'); fill(el.gScope, scopes, 'scope');
    el.quiet.hidden = cards.length > 0;
    // forget finished stops
    Object.keys(stopping).forEach(function (id) { if (!cards.some(function (c) { return c.id === id; }) || Date.now() - stopping[id] > 9000) { delete stopping[id]; } });
  }

  var timer = null;
  function setLive() { if (el.live) { var on = pollAllowed(hostVisible, document.visibilityState); el.live.classList.toggle('paused', !on); } }
  function tick() { if (pollAllowed(hostVisible, document.visibilityState)) { post({ type: 'refresh' }); } setLive(); }
  function start() { if (!timer) { timer = setInterval(tick, POLL_MS); } }
  document.addEventListener('visibilitychange', function () { if (pollAllowed(hostVisible, document.visibilityState)) { post({ type: 'refresh' }); } setLive(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && confirming) { confirming = null; renderAll(); } });

  window.addEventListener('message', function (e) {
    var m = e.data; if (!m) { return; }
    if (m.type === 'model') { var first = !model; model = m.model; failure = ''; if (first) { build(); } else { renderAll(); } }
    if (m.type === 'error') { failure = m.message || 'Unknown error'; if (!model) { build(); } else if (el.sub) { el.sub.textContent = 'Could not refresh: ' + failure; } }
    if (m.type === 'visibility') { hostVisible = m.visible !== false; setLive(); if (pollAllowed(hostVisible, document.visibilityState)) { post({ type: 'refresh' }); } }
    if (m.type === 'stopResult') {
      delete stopping[m.id];
      var t = document.getElementById('toast'); if (t) { VSC.toast(t, m.message || (m.ok ? 'Stop sent.' : 'Could not stop it.'), 3200); }
      renderAll();
    }
  });
  var toast = h('div', 'toast'); toast.id = 'toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast);
  build(); start();
  post({ type: 'ready' });
})();
`;

function renderRadarHtml({ nonce, cspSource = "'self'", extraCss = '', preamble = '', title = 'VS claude Agent radar', motion = 'rich', glass }) {
	return renderShell({ nonce, cspSource, extraCss, preamble, title, css: CSS, js: JS, motion, glass });
}

module.exports = { renderRadarHtml, CSS, JS, POLL_JS };
