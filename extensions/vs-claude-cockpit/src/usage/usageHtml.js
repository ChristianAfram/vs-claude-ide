'use strict';
const { MOTION_JS, renderShell } = require('../ui/glassStyles');
// Builds the Usage page. No vscode import: the preview script uses it too.
// The page renders a view-model (see data/usageHistory.js) received by postMessage. Every string goes in as text, never as HTML.
// Charts are inline SVG drawn at the real width (redrawn on resize). The page sends back: ready, refresh.

const CSS = `html { --blue: var(--vscode-charts-blue, #5aa0d8); --warn: var(--vscode-editorWarning-foreground, #cca700); --err: var(--vscode-errorForeground, #f48771); }
.head { flex-wrap: nowrap; }

.head { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; }
.titlerow { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }

.chip.stale { background: color-mix(in srgb, var(--warn) 20%, transparent); border: 1px solid color-mix(in srgb, var(--warn) 55%, transparent); line-height: 18px; display: inline-flex; align-items: center; gap: 6px; }
.chip.stale::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--warn); }

.gauges { margin-top: 32px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; }
.gauge { display: flex; align-items: center; gap: 24px; background: var(--card); border: 1px solid var(--line); border-radius: var(--r-card); box-shadow: var(--hl), var(--sh1); padding: 24px; min-width: 0; }
.gauge svg { flex: none; width: 132px; height: 132px; }
.gauge .ring-track { fill: none; stroke: var(--line); stroke-width: 10; }
.gauge .ring { fill: none; stroke: var(--accent); stroke-width: 10; stroke-linecap: round; transition: stroke-dasharray 1000ms var(--ease); }
.gauge.warn .ring { stroke: var(--warn); }
.gauge.high .ring { stroke: var(--err); }
.gauge .num { font-size: 32px; font-weight: 600; letter-spacing: -0.01em; fill: var(--text); }
.gauge.stale svg { opacity: .45; }
.gauge .what { font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); }
.gauge .big { margin-top: 4px; font-size: 22px; font-weight: 600; line-height: 1.3; }
.gauge .big small { font-size: 14px; font-weight: 400; color: var(--dim); }
.gauge .reset { margin-top: 8px; color: var(--text); }
.gauge .reset span { color: var(--dim); }
.gauge.stale .big, .gauge.stale .reset { color: var(--dim); }
.gauges .nodata { grid-column: 1 / -1; padding: 24px; border: 1px solid var(--line); border-radius: var(--r-card); background: var(--card); color: var(--dim); }

.grid { margin-top: 24px; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 24px; align-items: start; }
.card { display: block; min-height: 0; gap: 0; padding: 24px; min-width: 0; grid-column: span 6; }
.card.w4 { grid-column: span 4; }
.card.w2 { grid-column: span 2; }
.card h2 { margin: 0; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); display: flex; align-items: center; gap: 12px; }
.card h2 .legend { margin-left: auto; display: inline-flex; gap: 16px; text-transform: none; letter-spacing: 0; font-weight: 400; font-size: 12px; }
.legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
.card .hint { margin-top: 4px; color: var(--dim); font-size: 12px; }
.chartbox { margin-top: 16px; min-height: 120px; position: relative; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
svg.chart { display: block; width: 100%; overflow: visible; border-radius: 4px; }
svg.chart text { fill: var(--dim); font-size: 11px; font-family: inherit; }
svg.chart .grid line { stroke: var(--line); stroke-dasharray: 2 5; }
svg.chart .grid line.base { stroke-dasharray: none; }
svg.chart .ticks line.day { stroke: var(--line); stroke-dasharray: 2 5; opacity: .6; }
svg.chart text.dayl { fill: var(--text); opacity: .8; }
svg.chart .area { stroke: none; pointer-events: none; }
svg.chart .gapl { fill: none; stroke-width: 1.5; stroke-linecap: round; stroke-dasharray: 0.1 5; opacity: .45; }
svg.chart .s5l { stroke: var(--accent); }
svg.chart .swl { stroke: var(--blue); }
svg.chart .s5 { fill: var(--accent); }
svg.chart .sw { fill: var(--blue); }
svg.chart .gs5 { stop-color: var(--accent); }
svg.chart .gsw { stop-color: var(--blue); }
svg.chart .axis line { stroke: var(--line); }
svg.chart .l5 { fill: none; stroke: var(--accent); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
svg.chart .lw { fill: none; stroke: var(--blue); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
svg.chart .wreset { stroke: var(--dim); stroke-dasharray: 3 4; opacity: .55; }
svg.chart text.rl { fill: var(--dim); font-size: 10px; letter-spacing: .04em; text-transform: uppercase; }
svg.chart .r5 { fill: var(--accent); opacity: .55; }
svg.chart .cross { stroke: var(--text); opacity: .35; }
svg.chart .dot5 { fill: var(--accent); stroke: var(--card); stroke-width: 2; }
svg.chart .dotw { fill: var(--blue); stroke: var(--card); stroke-width: 2; }
svg.chart .end5 { fill: var(--accent); font-weight: 600; font-size: 12px; font-variant-numeric: tabular-nums; }
svg.chart .endw { fill: var(--blue); font-weight: 600; font-size: 12px; font-variant-numeric: tabular-nums; }
.seg { display: inline-flex; margin-top: 14px; padding: 2px; gap: 2px; border: 1px solid var(--line); border-radius: 8px; }
.seg button { font: inherit; font-size: 12px; color: var(--dim); background: transparent; border: 0; border-radius: 6px; padding: 3px 12px; cursor: pointer; transition: background var(--motion-fast) var(--ease), color var(--motion-fast) var(--ease); }
.seg button:hover { color: var(--text); }
.seg button.on { background: color-mix(in srgb, var(--text) 12%, transparent); color: var(--text); }
.seg button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
svg.chart .bar { fill: var(--accent); fill-opacity: .62; transition: fill-opacity var(--motion-fast) var(--ease); }
svg.chart .bar.today { fill-opacity: 1; }
svg.chart .bar.on, svg.chart .bar:hover { fill-opacity: 1; }
svg.chart .todaylbl { fill: var(--accent); font-weight: 600; }
svg.chart .cell { fill: var(--accent); }
svg.chart .cell0 { fill: var(--line); fill-opacity: .55; }
svg.chart .cell.on { stroke: var(--text); stroke-width: 1.5; }
svg.chart .pbar { fill: var(--accent); transition: fill-opacity 120ms var(--ease-out); }
svg.chart .ptrack { fill: var(--line); fill-opacity: .6; }
svg.chart .plabel { fill: var(--text); font-size: 12px; }
svg.chart .pnum { font-size: 12px; font-weight: 600; fill: var(--text); }
@keyframes vsc-growy { from { transform: scaleY(0); } to { transform: none; } }
@keyframes vsc-growx { from { transform: scaleX(0); } to { transform: none; } }
@keyframes vsc-draw { from { stroke-dashoffset: var(--len); } to { stroke-dashoffset: 0; } }
svg.chart .grow-y { transform-box: fill-box; transform-origin: 50% 100%; animation: vsc-growy 700ms var(--ease) backwards; animation-delay: calc(var(--i, 0) * 14ms); }
svg.chart .grow-x { transform-box: fill-box; transform-origin: 0 50%; animation: vsc-growx 700ms var(--ease) backwards; animation-delay: calc(var(--i, 0) * 70ms); }
svg.chart .fade-in { animation: vsc-fade 520ms var(--ease) backwards; animation-delay: calc(var(--i, 0) * 7ms); }
svg.chart .draw { stroke-dasharray: var(--len); animation: vsc-draw 1200ms var(--ease) backwards; }
.scale { margin-top: 12px; display: flex; align-items: center; gap: 8px; color: var(--dim); font-size: 11px; }
.scale i { width: 14px; height: 14px; border-radius: 3px; background: var(--accent); display: inline-block; }
.empty { margin-top: 16px; padding: 24px; border: 1px dashed var(--line); border-radius: 8px; color: var(--dim); }
.empty b { display: block; color: var(--text); font-weight: 600; margin-bottom: 4px; }
.skel { height: 160px; border-radius: 6px; background: linear-gradient(100deg, color-mix(in srgb, var(--text) 5%, var(--card)) 30%, color-mix(in srgb, var(--text) 11%, var(--card)) 50%, color-mix(in srgb, var(--text) 5%, var(--card)) 70%) 0 0 / 300% 100%; animation: shimmer 1.4s linear infinite; }
@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
.tip { position: fixed; z-index: 10; left: 0; top: 0; pointer-events: none; opacity: 0; transform: translateY(4px); transition: opacity var(--motion-fast) var(--ease), transform var(--motion-fast) var(--ease);
  padding: 8px 12px; border-radius: var(--r-pop); border: 1px solid var(--line); background: var(--pop); color: var(--text); box-shadow: var(--hl), var(--sh3); -webkit-backdrop-filter: var(--bf-pop); backdrop-filter: var(--bf-pop); font-size: 12px; line-height: 1.5; max-width: 280px; }
.tip.on { opacity: 1; transform: none; }
.tip b { font-weight: 600; }
.tip .row { display: flex; align-items: center; gap: 8px; }
.tip .sw { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.tip .d { color: var(--dim); }
.state { margin-top: 32px; padding: 32px; border: 1px solid var(--line); text-align: left; border-radius: var(--r-card); background: var(--card); max-width: 560px; }
.state h2 { margin: 0 0 8px; font-size: 16px; font-weight: 600; letter-spacing: 0; text-transform: none; color: var(--text); }
.state p { margin: 0; color: var(--dim); }
@media (max-width: 999px) {
  .page { padding: 32px 16px 64px; }
  .gauges { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .gauge { padding: 16px; gap: 16px; }
  .gauge svg { width: 104px; height: 104px; }
  .grid { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .card, .card.w4, .card.w2 { grid-column: auto; padding: 16px; }
}
}
`;

const JS = MOTION_JS + `
(function () {
  var api = acquireVsCodeApi();
  var root = document.getElementById('root');
  var NS = 'http://www.w3.org/2000/svg';
  var MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  var model = null, failure = '', charts = [], tip, ro;
  var uid = 0;

  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined) { e.textContent = text; } return e; }
  function s(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    if (attrs) { for (var k in attrs) { if (attrs[k] !== undefined && attrs[k] !== null) { e.setAttribute(k, String(attrs[k])); } } }
    if (text !== undefined) { e.textContent = text; }
    return e;
  }
  function add(p) { for (var i = 1; i < arguments.length; i++) { if (arguments[i]) { p.appendChild(arguments[i]); } } return p; }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function hhmm(ms) { var d = new Date(ms); return p2(d.getHours()) + ':' + p2(d.getMinutes()); }
  function dayName(ms) { var d = new Date(ms); return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; }
  function icon(path) { var v = s('svg', { 'class': 'ic', viewBox: '0 0 24 24', 'aria-hidden': 'true' }); v.appendChild(s('path', { d: path })); return v; }
  var REFRESH = 'M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5';

  /* ---- tooltip ---- */
  function tipLine(label, value, color) {
    var r = h('div', 'row');
    if (color) { var sw = h('span', 'sw'); sw.style.background = color; r.appendChild(sw); }
    add(r, h('span', 'd', label), h('b', '', value));
    return r;
  }
  function showTip(title, rows, x, y) {
    tip.textContent = '';
    tip.appendChild(h('div', '', title)).style.fontWeight = '600';
    rows.forEach(function (r) { tip.appendChild(r); });
    tip.classList.add('on');
    var w = tip.offsetWidth, hh = tip.offsetHeight;
    var left = Math.min(Math.max(8, x + 14), window.innerWidth - w - 8);
    var top = y - hh - 14; if (top < 8) { top = y + 18; }
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
  }
  function hideTip() { tip.classList.remove('on'); }
  function anchorOf(el) { var r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top }; }

  /* ---- keyboard: arrows move through the items of one chart; Esc hides the tooltip ---- */
  function nav(svg, items, cols, onFocusItem) {
    var cur = -1;
    function go(i) { if (i < 0 || i >= items.length) { return; } cur = i; onFocusItem(items[i], true); }
    svg.addEventListener('keydown', function (e) {
      var k = e.key, i = cur < 0 ? items.length - 1 : cur;
      if (k === 'Escape') { hideTip(); items.forEach(function (it) { if (it.clear) { it.clear(); } }); return; }
      var d = 0;
      if (k === 'ArrowRight') { d = 1; } else if (k === 'ArrowLeft') { d = -1; }
      else if (k === 'ArrowDown') { d = cols > 1 ? cols : 1; } else if (k === 'ArrowUp') { d = cols > 1 ? -cols : -1; }
      else if (k === 'Home') { d = -i; } else if (k === 'End') { d = items.length - 1 - i; } else { return; }
      if (e.shiftKey && (k === 'ArrowRight' || k === 'ArrowLeft') && cols === 1) { d *= 5; }
      e.preventDefault();
      if (cur < 0 && d !== 0) { go(i); return; }
      go(Math.max(0, Math.min(items.length - 1, i + d)));
    });
    svg.addEventListener('focus', function () { if (cur < 0) { cur = items.length - 1; if (cols > 1) { cur = 0; } onFocusItem(items[cur], true); } });
    svg.addEventListener('blur', function () { hideTip(); items.forEach(function (it) { if (it.clear) { it.clear(); } }); cur = -1; });
  }

  /* draw-in, first draw of each chart only (a resize redraws without replaying) */
  function animIn(box, kind) {
    if (VSC.level() === 'off' || !VSC.once('chart:' + kind)) { return; }
    function tag(sel, cls) { [].forEach.call(box.querySelectorAll(sel), function (el, i) { el.style.setProperty('--i', String(i)); el.classList.add(cls); }); }
    if (kind === 'line') { [].forEach.call(box.querySelectorAll('svg.chart .l5, svg.chart .lw'), function (el) { el.style.setProperty('--len', String(Math.ceil(el.getTotalLength()))); el.classList.add('draw'); }); }
    if (kind === 'daily') { tag('svg.chart .bar', 'grow-y'); }
    if (kind === 'heat') { tag('svg.chart .cell', 'fade-in'); }
    if (kind === 'projects') { tag('svg.chart .pbar', 'grow-x'); }
  }
  function chartSvg(w, hgt, label, descId) {
    var v = s('svg', { 'class': 'chart', viewBox: '0 0 ' + w + ' ' + hgt, width: w, height: hgt, role: 'group', tabindex: '0', 'aria-label': label + '. Use the arrow keys to read values.', 'aria-describedby': descId });
    return v;
  }
  function niceMax(v) { if (v <= 5) { return 5; } var p = Math.pow(10, Math.floor(Math.log(v) / Math.LN10)); var f = v / p; var n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10; return n * p; }

  /* ---- chart 1: usage over time ---- */
  var lineUid = 0;
  function pickStep(spanMs, pw) {
    var H = 3600000, steps = [1, 2, 3, 6, 12, 24].map(function (n) { return n * H; });
    for (var i = 0; i < steps.length; i++) { if (spanMs / steps[i] <= pw / 78) { return steps[i]; } }
    return 24 * H;
  }
  function drawLine(box, ser, summaryId, range) {
    var W = Math.max(320, box.clientWidth), H = W < 520 ? 230 : 300;
    var ml = 40, mr = 54, mt = 26, mb = 32;
    var pw = W - ml - mr, ph = H - mt - mb;
    var HR = 3600000;
    var all = [];
    ser.segments.forEach(function (seg) { seg.forEach(function (p) { all.push(p); }); });
    var from = ser.from, to = ser.to;
    if (range === '24h') { from = to - 24 * HR; }
    else if (ser.weekStart !== null && ser.weekStart !== undefined) { from = ser.weekStart; to = Math.max(to, from + HR); }   // this week: from the latest weekly reset (a very recent reset still gets an hour of room)
    var span = to - from;
    var x = function (t) { return ml + (t - from) / span * pw; };
    var y = function (v) { return mt + (1 - v / 100) * ph; };
    var id = ++lineUid;
    var svg = chartSvg(W, H, 'Usage over time', summaryId);
    var defs = s('defs');
    [['5', 'gs5', 0.26], ['w', 'gsw', 0.075]].forEach(function (d) {
      var gr = s('linearGradient', { id: 'ug' + d[0] + id, x1: 0, y1: 0, x2: 0, y2: 1 });
      gr.appendChild(s('stop', { 'class': d[1], offset: '0%', 'stop-opacity': d[2] }));
      gr.appendChild(s('stop', { 'class': d[1], offset: '100%', 'stop-opacity': 0 }));
      defs.appendChild(gr);
    });
    var hf = s('linearGradient', { id: 'uh' + id, x1: 0, y1: 0, x2: 1, y2: 0 });
    [[0, 0], [0.16, 1], [0.84, 1], [1, 0]].forEach(function (q) { hf.appendChild(s('stop', { offset: q[0], 'stop-color': '#fff', 'stop-opacity': q[1] })); });
    defs.appendChild(hf);
    var mk = s('mask', { id: 'uf' + id, maskContentUnits: 'objectBoundingBox', x: 0, y: 0, width: 1, height: 1 });
    mk.appendChild(s('rect', { x: 0, y: 0, width: 1, height: 1, fill: 'url(#uh' + id + ')' }));
    defs.appendChild(mk);
    svg.appendChild(defs);
    var g = s('g', { 'class': 'grid' });
    [0, 25, 50, 75, 100].forEach(function (v) {
      g.appendChild(s('line', { x1: ml, x2: ml + pw, y1: y(v), y2: y(v), 'class': v === 0 ? 'base' : '' }));
      svg.appendChild(s('text', { x: ml - 10, y: y(v) + 4, 'text-anchor': 'end' }, v + '%'));
    });
    svg.appendChild(g);
    // time axis: hour ticks for short ranges, one tick per local midnight for long ones
    var step = pickStep(span, pw), tg = s('g', { 'class': 'ticks' });
    var tk = new Date(from); tk.setMinutes(0, 0, 0);
    var tms = tk.getTime();
    while (tms < from) { tms += HR; }
    for (; tms <= to; tms += HR) {
      var dd = new Date(tms), mid = dd.getHours() === 0;
      if (step >= 24 * HR ? !mid : (dd.getHours() % (step / HR) !== 0)) { continue; }
      var tx = x(tms);
      if (tx < ml + 14 || tx > ml + pw - 14) { continue; }
      if (mid || step >= 24 * HR) { tg.appendChild(s('line', { 'class': 'day', x1: tx, x2: tx, y1: mt, y2: mt + ph })); }
      svg.appendChild(s('text', { 'class': mid ? 'dayl' : '', x: tx, y: mt + ph + 20, 'text-anchor': 'middle' }, mid ? DAYS[dd.getDay()] + ' ' + dd.getDate() : hhmm(tms)));
    }
    svg.appendChild(tg);
    // resets: one faint dashed line per weekly reset, labelled above the plot; one small tick per 5-hour reset on the baseline
    (ser.resets.week || []).forEach(function (t2) {
      if (t2 < from || t2 > to) { return; }
      var cx = x(t2);
      svg.appendChild(s('line', { 'class': 'wreset', x1: cx, x2: cx, y1: mt, y2: mt + ph }));
      svg.appendChild(s('text', { 'class': 'rl', x: Math.min(Math.max(cx, ml + 34), ml + pw - 34), y: mt - 9, 'text-anchor': 'middle' }, 'Week reset'));
    });
    (ser.resets.five || []).forEach(function (t2) {
      if (t2 < from || t2 > to) { return; }
      var cx = x(t2), cy = mt + ph;
      svg.appendChild(s('path', { 'class': 'r5', d: 'M' + (cx - 3.5) + ' ' + (cy + 5) + 'L' + (cx + 3.5) + ' ' + (cy + 5) + 'L' + cx + ' ' + (cy - 1) + 'Z' }));
    });
    var vis = all.filter(function (p) { return p.t >= from && p.t <= to; });
    var base = mt + ph;
    function plotSeries(key, cls, grad, dotCls) {
      var lastPt = null, pieces = [], lines = [], areas = [], dots = [], links = [];
      ser.segments.forEach(function (seg) {
        var pts = seg.filter(function (p) { return p.t >= from && p.t <= to && p[key] !== null && p[key] !== undefined; });
        if (!pts.length) { return; }
        var f0 = pts[0], l0 = pts[pts.length - 1];
        pieces.push({ a: f0, b: l0 });
        lastPt = l0;
        if (l0.t - f0.t < 30 * 60000) { dots.push(s('circle', { 'class': dotCls, cx: x(l0.t), cy: y(l0[key]), r: 2 })); return; }
        var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p[key]).toFixed(1); }).join('');
        lines.push(s('path', { 'class': cls, d: d }));
        if (x(l0.t) - x(f0.t) >= 36) { areas.push(s('path', { 'class': 'area', fill: 'url(#' + grad + id + ')', mask: 'url(#uf' + id + ')', d: d + 'L' + x(l0.t).toFixed(1) + ' ' + base + 'L' + x(f0.t).toFixed(1) + ' ' + base + 'Z' })); }
      });
      // across a gap: a faint dotted join between the last real point and the next when the value stayed close (a big jump means a reset happened in the gap)
      for (var i = 1; i < pieces.length; i++) {
        var p0 = pieces[i - 1].b, p1 = pieces[i].a;
        if (Math.abs(p1[key] - p0[key]) > 30) { continue; }   // a big jump across a gap is a reset, not a trend: no join
        links.push(s('path', { 'class': 'gapl ' + dotCls + 'l', d: 'M' + x(p0.t).toFixed(1) + ' ' + y(p0[key]).toFixed(1) + 'L' + x(p1.t).toFixed(1) + ' ' + y(p1[key]).toFixed(1) }));
      }
      return { nodes: areas.concat(links, lines, dots), last: lastPt };
    }
    var bw = plotSeries('week', 'lw', 'ugw', 'sw'), b5 = plotSeries('five', 'l5', 'ug5', 's5');
    bw.nodes.concat(b5.nodes).forEach(function (l) { svg.appendChild(l); });
    // end-of-line dots and labels (the labels are kept apart)
    var ends = [];
    if (b5.last) { ends.push({ cls: 'end5', dot: 'dot5', t: b5.last.t, v: b5.last.five }); }
    if (bw.last) { ends.push({ cls: 'endw', dot: 'dotw', t: bw.last.t, v: bw.last.week }); }
    var ly = ends.map(function (e) { return y(e.v) + 4; });
    if (ends.length === 2) {
      var hi = ly[0] <= ly[1] ? 0 : 1, lo = 1 - hi;
      if (ly[lo] - ly[hi] < 15) { var mid2 = (ly[lo] + ly[hi]) / 2; ly[hi] = mid2 - 8; ly[lo] = mid2 + 8; }
    }
    ends.forEach(function (e, i) {
      svg.appendChild(s('circle', { 'class': e.dot, cx: x(e.t), cy: y(e.v), r: 4 }));
      svg.appendChild(s('text', { 'class': e.cls, x: Math.min(x(e.t) + 10, W - 4 - 30), y: ly[i] }, Math.round(e.v) + '%'));
    });
    var cross = s('line', { 'class': 'cross', y1: mt, y2: mt + ph, visibility: 'hidden' });
    var d5 = s('circle', { 'class': 'dot5', r: 4.5, visibility: 'hidden' }), dw = s('circle', { 'class': 'dotw', r: 4.5, visibility: 'hidden' });
    add(svg, cross, dw, d5);
    var catcher = s('rect', { x: ml, y: mt, width: pw, height: ph, fill: 'transparent' });
    svg.appendChild(catcher);
    function clear() { cross.setAttribute('visibility', 'hidden'); d5.setAttribute('visibility', 'hidden'); dw.setAttribute('visibility', 'hidden'); }
    function at(p, px, py) {
      var cx = x(p.t);
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
      if (p.five !== null && p.five !== undefined) { d5.setAttribute('cx', cx); d5.setAttribute('cy', y(p.five)); d5.setAttribute('visibility', 'visible'); } else { d5.setAttribute('visibility', 'hidden'); }
      if (p.week !== null && p.week !== undefined) { dw.setAttribute('cx', cx); dw.setAttribute('cy', y(p.week)); dw.setAttribute('visibility', 'visible'); } else { dw.setAttribute('visibility', 'hidden'); }
      var rows = [];
      if (p.five !== null && p.five !== undefined) { rows.push(tipLine('5 hours', p.five + '%', 'var(--accent)')); }
      if (p.week !== null && p.week !== undefined) { rows.push(tipLine('Week', p.week + '%', 'var(--blue)')); }
      if (px === undefined) { var r = svg.getBoundingClientRect(); px = r.left + cx * (r.width / W); py = r.top + y(p.five !== null && p.five !== undefined ? p.five : p.week || 0) * (r.height / H); }
      showTip(dayName(p.t) + ', ' + hhmm(p.t), rows, px, py);
    }
    catcher.addEventListener('mousemove', function (e) {
      if (!vis.length) { return; }
      var r = svg.getBoundingClientRect(), t0 = from + ((e.clientX - r.left) / r.width * W - ml) / pw * span;
      var lo = 0, hi = vis.length - 1;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (vis[mid].t < t0) { lo = mid + 1; } else { hi = mid; } }
      if (lo > 0 && Math.abs(vis[lo - 1].t - t0) < Math.abs(vis[lo].t - t0)) { lo--; }
      at(vis[lo], e.clientX, e.clientY);
    });
    catcher.addEventListener('mouseleave', function () { clear(); hideTip(); });
    var items = vis.map(function (p) { return { p: p, clear: clear }; });
    nav(svg, items, 1, function (it) { at(it.p); });
    box.textContent = ''; box.appendChild(svg); animIn(box, 'line');
  }

  /* ---- chart 2: activity per day ---- */
  function drawDaily(box, d, summaryId) {
    var W = Math.max(320, box.clientWidth), H = 200;
    var ml = 32, mr = 4, mt = 12, mb = 26;
    var pw = W - ml - mr, ph = H - mt - mb, n = d.items.length;
    var max = niceMax(d.max), slot = pw / n, bw = Math.max(3, slot * 0.68);
    var svg = chartSvg(W, H, 'Messages per day, last 30 days', summaryId);
    var y = function (v) { return mt + (1 - v / max) * ph; };
    var g = s('g', { 'class': 'grid' });
    [0, 0.5, 1].forEach(function (f) { var v = Math.round(max * f); g.appendChild(s('line', { x1: ml, x2: ml + pw, y1: y(v), y2: y(v) })); svg.appendChild(s('text', { x: ml - 6, y: y(v) + 4, 'text-anchor': 'end' }, String(v))); });
    svg.appendChild(g);
    var items = [];
    d.items.forEach(function (it, i) {
      var bx = ml + i * slot + (slot - bw) / 2, bh = Math.max(it.count ? 2 : 1, ph - (y(it.count) - mt));
      var r = s('rect', { 'class': 'bar' + (it.today ? ' today' : ''), x: bx, y: mt + ph - bh, width: bw, height: bh, rx: Math.min(3, bw / 2) });
      if (!it.count) { r.setAttribute('fill-opacity', '.25'); }
      svg.appendChild(r);
      var hit = s('rect', { x: ml + i * slot, y: mt, width: slot, height: ph + 4, fill: 'transparent' });
      var item = { r: r, clear: function () { r.classList.remove('on'); } };
      function show(px, py) { items.forEach(function (o) { o.clear(); }); r.classList.add('on'); var a = anchorOf(r); showTip(it.label + (it.today ? ' (today)' : ''), [tipLine('Messages', String(it.count), 'var(--accent)')], px === undefined ? a.x : px, py === undefined ? a.y : py); }
      item.show = show;
      hit.addEventListener('mousemove', function (e) { show(e.clientX, e.clientY); });
      hit.addEventListener('mouseleave', function () { item.clear(); hideTip(); });
      svg.appendChild(hit);
      items.push(item);
      if (it.today) { svg.appendChild(s('text', { 'class': 'todaylbl', x: bx + bw / 2, y: H - 8, 'text-anchor': 'middle' }, 'today')); }
      else if (i % 5 === 0 && i < n - 4) { svg.appendChild(s('text', { x: bx + bw / 2, y: H - 8, 'text-anchor': 'middle' }, it.short)); }
    });
    nav(svg, items, 1, function (it) { it.show(); });
    box.textContent = ''; box.appendChild(svg); animIn(box, 'daily');
  }

  /* ---- chart 3: heatmap, weekday x hour ---- */
  function drawHeat(box, d, summaryId) {
    var W = Math.max(320, box.clientWidth);
    var ml = 36, mt = 18, gap = 3;
    var cw = (W - ml) / 24, ch = Math.max(18, Math.min(30, cw * 0.9));
    var H = mt + 7 * ch + 4;
    var svg = chartSvg(W, H, 'When you work, weekday by hour', summaryId);
    for (var hr = 0; hr < 24; hr += 3) { svg.appendChild(s('text', { x: ml + hr * cw + cw / 2, y: 10, 'text-anchor': 'middle' }, p2(hr))); }
    var items = [];
    d.rows.forEach(function (rw, ri) {
      svg.appendChild(s('text', { x: ml - 8, y: mt + ri * ch + ch / 2 + 4, 'text-anchor': 'end' }, rw.day));
      rw.hours.forEach(function (n, hi) {
        var op = n ? 0.16 + 0.84 * Math.pow(n / d.max, 0.6) : 0;
        var c = s('rect', { 'class': n ? 'cell' : 'cell0', x: ml + hi * cw + gap / 2, y: mt + ri * ch + gap / 2, width: Math.max(2, cw - gap), height: Math.max(2, ch - gap), rx: 3 });
        if (n) { c.setAttribute('fill-opacity', op.toFixed(2)); }
        svg.appendChild(c);
        var item = { c: c, clear: function () { c.classList.remove('on'); } };
        item.show = function (px, py) {
          items.forEach(function (o) { o.clear(); }); c.classList.add('on'); var a = anchorOf(c);
          showTip(rw.full + ', ' + p2(hi) + ':00 to ' + p2((hi + 1) % 24) + ':00', [tipLine('Messages', String(n), 'var(--accent)')], px === undefined ? a.x : px, py === undefined ? a.y : py);
        };
        c.addEventListener('mousemove', function (e) { item.show(e.clientX, e.clientY); });
        c.addEventListener('mouseleave', function () { item.clear(); hideTip(); });
        items.push(item);
      });
    });
    nav(svg, items, 24, function (it) { it.show(); });
    box.textContent = ''; box.appendChild(svg); animIn(box, 'heat');
  }

  /* ---- chart 4: top projects ---- */
  function drawProjects(box, d, summaryId) {
    var W = Math.max(240, box.clientWidth), rowH = 40, H = d.items.length * rowH;
    var svg = chartSvg(W, H, 'Top projects this week', summaryId);
    var max = d.items.length ? d.items[0].count : 1, numW = 40, items = [];
    var maxChars = Math.max(8, Math.floor((W - numW) / 6.8));
    d.items.forEach(function (it, i) {
      var yy = i * rowH, lab = it.label.length > maxChars ? '\\u2026' + it.label.slice(it.label.length - maxChars + 1) : it.label;
      svg.appendChild(s('text', { 'class': 'plabel', x: 0, y: yy + 14 }, lab));
      svg.appendChild(s('text', { 'class': 'pnum', x: W, y: yy + 14, 'text-anchor': 'end' }, String(it.count)));
      svg.appendChild(s('rect', { 'class': 'ptrack', x: 0, y: yy + 22, width: W, height: 8, rx: 4 }));
      var bar = s('rect', { 'class': 'pbar', x: 0, y: yy + 22, width: Math.max(6, (W) * it.count / max), height: 8, rx: 4 });
      svg.appendChild(bar);
      var hit = s('rect', { x: 0, y: yy, width: W, height: rowH, fill: 'transparent' });
      var item = { clear: function () { bar.setAttribute('fill-opacity', '1'); } };
      item.show = function (px, py) { items.forEach(function (o) { o.bar.setAttribute('fill-opacity', '.55'); }); bar.setAttribute('fill-opacity', '1'); var a = anchorOf(bar); showTip(it.label, [tipLine('Messages this week', String(it.count), 'var(--accent)')], px === undefined ? a.x : px, py === undefined ? a.y : py); };
      item.bar = bar; item.clear = function () { items.forEach(function (o) { o.bar.setAttribute('fill-opacity', '1'); }); };
      hit.addEventListener('mousemove', function (e) { item.show(e.clientX, e.clientY); });
      hit.addEventListener('mouseleave', function () { item.clear(); hideTip(); });
      svg.appendChild(hit);
      items.push(item);
    });
    nav(svg, items, 1, function (it) { it.show(); });
    box.textContent = ''; box.appendChild(svg); animIn(box, 'projects');
  }

  /* ---- page ---- */
  function gauge(g, stale) {
    var c = h('div', 'gauge ' + g.level + (stale ? ' stale' : ''));
    var R = 54, C = 2 * Math.PI * R, pct = g.pct === null ? 0 : g.pct;
    var v = s('svg', { viewBox: '0 0 132 132', role: 'img', 'aria-label': g.label + ': ' + (g.pct === null ? 'unknown' : g.pct + ' percent used') });
    v.appendChild(s('circle', { 'class': 'ring-track', cx: 66, cy: 66, r: R }));
    var ring = s('circle', { 'class': 'ring', cx: 66, cy: 66, r: R, transform: 'rotate(-90 66 66)', 'stroke-dasharray': '0 ' + C.toFixed(1) });
    v.appendChild(ring);
    var num = s('text', { 'class': 'num', x: 66, y: 76, 'text-anchor': 'middle' }, g.pct === null ? '?' : g.pct + '%'); v.appendChild(num);
    if (VSC.once('gauge:' + g.label)) { VSC.count(num, { ms: 1000 }); }
    requestAnimationFrame(function () { ring.setAttribute('stroke-dasharray', (C * pct / 100).toFixed(1) + ' ' + C.toFixed(1)); });
    var t = h('div', 'text');
    add(t, h('div', 'what', g.label), h('div', 'big', g.pct === null ? 'No number' : g.pct + '% '), null);
    if (g.pct !== null) { t.lastChild.appendChild(h('small', '', 'used')); }
    if (g.reset) {
      var rs = h('div', 'reset', (g.resetPassed ? 'Was due ' : 'Resets ') + g.reset + ' ');
      rs.appendChild(h('span', '', '\\u00B7 ' + g.resetNote)); t.appendChild(rs);
    }
    return add(c, v, t);
  }

  function card(cls, title, hint, legend) {
    var c = h('section', 'card ' + cls), hd = h('h2', '', title);
    if (legend) { var l = h('span', 'legend'); legend.forEach(function (it) { var sp = h('span'); var i = h('i'); i.style.background = it[1]; add(sp, i, document.createTextNode(it[0])); l.appendChild(sp); }); hd.appendChild(l); }
    add(c, hd, hint ? h('div', 'hint', hint) : null);
    return c;
  }
  function sr(text, id) { var e = h('p', 'sr', text); e.id = id; return e; }

  function build() {
    root.textContent = ''; charts = [];
    if (failure) { var st = h('div', 'state'); add(st, h('h2', '', 'Could not read usage'), h('p', '', failure)); var rb = h('button', 'retry', 'Try again'); rb.type = 'button'; rb.addEventListener('click', function () { api.postMessage({ type: 'refresh' }); }); st.appendChild(rb); root.appendChild(st); return; }
    var page = h('div', 'page'); page.setAttribute('role', 'main'); root.appendChild(page);
    var head = h('div', 'head'), left = h('div'), tr = h('div', 'titlerow');
    tr.appendChild(h('h1', '', 'Usage'));
    if (!model) { add(left, tr, h('div', 'sub', 'Loading\\u2026')); }
    else {
      if (model.header.ok && model.header.stale) { tr.appendChild(h('span', 'chip stale', 'Stale \\u00B7 ' + model.header.age)); }
      add(left, tr, h('div', 'sub', model.meta));
    }
    var rf = h('button', 'iconbtn'); rf.type = 'button'; rf.title = 'Refresh'; rf.setAttribute('aria-label', 'Refresh'); rf.appendChild(icon(REFRESH));
    rf.addEventListener('click', function () { rf.classList.remove('spin'); void rf.offsetWidth; rf.classList.add('spin'); api.postMessage({ type: 'refresh' }); });
    add(head, left, rf); page.appendChild(head);
    if (!model) { var sk = h('div', 'gauges'); add(sk, h('div', 'skel'), h('div', 'skel')); page.appendChild(sk); return; }

    var gz = h('div', 'gauges'); gz.setAttribute('aria-label', model.header.summary || 'Current usage');
    if (!model.header.ok) { gz.appendChild(h('div', 'nodata', model.header.message)); }
    else { model.header.gauges.forEach(function (g) { gz.appendChild(gauge(g, model.header.stale)); }); }
    page.appendChild(gz);

    var grid = h('div', 'grid'); page.appendChild(grid);
    if (VSC.once('usage-in')) { VSC.stagger([].slice.call(gz.children).concat([].slice.call(grid.children))); }
    var ser = model.series, act = model.activity;

    var c1 = card('w6', '5-hour and weekly usage', 'Triangles mark 5-hour resets, the dashed line the weekly reset.', [['5 hours', 'var(--accent)'], ['Week', 'var(--blue)']]);
    var id1 = 'sum' + (++uid); c1.appendChild(sr(ser.summary, id1));
    var b1 = h('div', 'chartbox');
    var rangeNow = 'week';
    if (ser.state === 'ok') {
      var seg = h('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Time range');
      [['week', 'This week'], ['24h', '24 h']].forEach(function (r) {
        var bt = h('button', r[0] === rangeNow ? 'on' : '', r[1]); bt.type = 'button'; bt.setAttribute('aria-pressed', r[0] === rangeNow ? 'true' : 'false');
        bt.addEventListener('click', function () { rangeNow = r[0]; [].forEach.call(seg.children, function (o) { o.classList.remove('on'); o.setAttribute('aria-pressed', 'false'); }); bt.classList.add('on'); bt.setAttribute('aria-pressed', 'true'); drawLine(b1, ser, id1, rangeNow); });
        seg.appendChild(bt);
      });
      c1.appendChild(seg);
    }
    c1.appendChild(b1); grid.appendChild(c1);
    if (ser.state !== 'ok') { var em = h('div', 'empty'); add(em, h('b', '', ser.state === 'missing' ? 'No usage history yet' : 'Not enough history yet'), document.createTextNode(ser.message)); b1.appendChild(em); b1.style.minHeight = '0'; }
    else { charts.push(function () { drawLine(b1, ser, id1, rangeNow); }); }

    var c2 = card('w6', 'Activity per day', act.loading ? 'Counting messages\\u2026' : 'Claude messages, last 30 days. Today is highlighted.');
    var b2 = h('div', 'chartbox'); c2.appendChild(b2); grid.appendChild(c2);
    var c3 = card('w4', 'When you work', act.loading ? 'Counting messages\\u2026' : 'Messages by weekday and hour, last ' + (act.heat ? act.heat.days : 90) + ' days, your local time.');
    var b3 = h('div', 'chartbox'); c3.appendChild(b3); grid.appendChild(c3);
    var c4 = card('w2', 'Top projects', act.loading ? 'Counting messages\\u2026' : 'Messages this week' + (act.projects && act.projects.more ? ' (+' + act.projects.more + ' more projects)' : ''));
    var b4 = h('div', 'chartbox'); c4.appendChild(b4); grid.appendChild(c4);
    if (act.loading) { [b2, b3, b4].forEach(function (b) { b.appendChild(h('div', 'skel')); }); }
    else {
      var id2 = 'sum' + (++uid), id3 = 'sum' + (++uid), id4 = 'sum' + (++uid);
      c2.appendChild(sr(act.daily.summary, id2)); c3.appendChild(sr(act.heat.summary, id3)); c4.appendChild(sr(act.projects.summary, id4));
      function empty(b, title, text) { var e = h('div', 'empty'); add(e, h('b', '', title), document.createTextNode(text)); b.appendChild(e); b.style.minHeight = '0'; }
      if (!act.daily.total) { empty(b2, 'No messages in the last 30 days', 'Charts appear once Claude has answered something.'); } else { charts.push(function () { drawDaily(b2, act.daily, id2); }); }
      if (!act.heat.total) { empty(b3, 'No messages yet', 'The heatmap fills in as you work.'); }
      else {
        charts.push(function () { drawHeat(b3, act.heat, id3); });
        var sc = h('div', 'scale'); sc.appendChild(document.createTextNode('Less'));
        [0.16, 0.4, 0.65, 1].forEach(function (o) { var i = h('i'); i.style.opacity = String(o); sc.appendChild(i); });
        sc.appendChild(document.createTextNode('More')); c3.appendChild(sc);
      }
      if (!act.projects.items.length) { empty(b4, 'No messages this week', 'Projects show up here once you work in them.'); } else { charts.push(function () { drawProjects(b4, act.projects, id4); }); }
    }
    draw();
  }
  function draw() { hideTip(); charts.forEach(function (f) { f(); }); }

  var rt; function onResize() { clearTimeout(rt); rt = setTimeout(function () { if (model) { draw(); } }, 80); }
  window.addEventListener('resize', onResize);
  if (window.ResizeObserver) { ro = new ResizeObserver(onResize); ro.observe(document.body); }
  tip = h('div', 'tip'); tip.setAttribute('role', 'status'); document.body.appendChild(tip);
  window.addEventListener('message', function (e) {
    var m = e.data; if (!m) { return; }
    if (m.type === 'model') { model = m.model; failure = ''; build(); }
    if (m.type === 'error') { failure = m.message || 'Unknown error'; build(); }
  });
  build();
  api.postMessage({ type: 'ready' });
})();
`;

function renderUsageHtml({ nonce, cspSource = "'self'", extraCss = '', preamble = '', title = 'VS claude Usage', motion = 'rich', glass }) {
	return renderShell({ nonce, cspSource, extraCss, preamble, title, css: CSS, js: JS, motion, glass });
}

module.exports = { renderUsageHtml, CSS, JS };
