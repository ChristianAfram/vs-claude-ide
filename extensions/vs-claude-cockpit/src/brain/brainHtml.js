'use strict';
const { MOTION_JS, renderShell } = require('../ui/glassStyles');
// "Ask my brain": one search box over everything Claude knows. No vscode import: the preview script uses it too.
// The page sends { type:'ready' }, { type:'search', q, seq } and { type:'open', id }; it receives { type:'model' } and { type:'results' }
// (see brain/handler.js). Every string is set as text (snippets as text nodes and <mark> elements), never as HTML.

const EXTRA_CSS = `
.page { max-width: 1240px; }
.bar { padding-bottom: 8px; }
.ask { max-width: 760px; }
.ask input { height: 48px; font-size: 15px; padding-left: 44px; padding-right: 48px; border-radius: calc(var(--r-ctl) + 4px); }
.ask > svg.ic { left: 15px; width: 18px; height: 18px; }
.ask .kbd { right: 12px; }
.ask .clear { right: 10px; }
.status { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-height: 28px; margin-top: 12px; color: var(--dim); font-size: 12.5px; }
.status b { color: var(--text); font-weight: 600; }
.status .chip.soft { max-width: 100%; }
.pulse { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); animation: vsc-pulse 1s ease-in-out infinite; }
@keyframes vsc-pulse { 0%, 100% { opacity: .25; transform: scale(.8); } 50% { opacity: 1; transform: scale(1); } }
.results { transition: opacity var(--motion-base) var(--ease); }
.results.busy { opacity: .55; }
.items { display: grid; grid-template-columns: repeat(auto-fill, minmax(440px, 1fr)); gap: 16px; align-items: start; }
.item { min-height: 0; gap: 4px; padding: 16px 16px 12px; }
.item.loose { border-style: dashed; }
.i-head { display: flex; align-items: center; gap: 12px; width: 100%; padding: 0; border: 0; background: transparent; text-align: left; cursor: pointer; border-radius: var(--r-ctl); }
.i-head .tile { width: 28px; height: 28px; }
.i-head .tile svg.ic { width: 15px; height: 15px; }
.i-text { flex: 1; min-width: 0; }
.i-title { font-weight: 600; font-size: 13.5px; line-height: 1.35; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.i-where { margin-top: 1px; color: var(--dim); font-size: 11px; font-family: var(--vscode-editor-font-family, monospace); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.i-when { flex: none; color: var(--dim); font-size: 11px; align-self: flex-start; padding-top: 2px; }
.i-head:hover .i-title { color: var(--accent-fg); }
.hits { display: flex; flex-direction: column; gap: 2px; margin: 8px -8px 0; }
.hit { display: flex; align-items: baseline; gap: 10px; width: 100%; padding: 6px 8px; border: 0; border-radius: 6px; background: transparent; text-align: left; cursor: pointer; font-size: 12.5px; line-height: 1.5; color: color-mix(in srgb, var(--text) 82%, transparent);
  transition: background-color var(--motion-fast) var(--ease); }
.hit:hover { background: color-mix(in srgb, var(--accent) 13%, transparent); }
.hit .tag { flex: none; min-width: 34px; text-align: right; font-size: 10.5px; color: var(--dim); font-family: var(--vscode-editor-font-family, monospace); }
.hit .tag.who { font-family: inherit; font-weight: 600; letter-spacing: .02em; }
.hit .tag.who.you { color: var(--accent-fg); }
.hit .snip { flex: 1; min-width: 0; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
mark { background: color-mix(in srgb, var(--accent) 38%, transparent); color: var(--text); border-radius: 3px; padding: 0 1px; }
.more { margin: 2px 0 0; color: var(--dim); font-size: 11.5px; }
.sec.first { margin-top: 24px; }
.sec h2 .count { margin-left: 8px; font-weight: 400; }
.cap { margin: 12px 0 0; color: var(--dim); font-size: 12px; }
.sources { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 8px; }
.src { display: flex; align-items: center; gap: 12px; padding: 12px 16px; border: 1px solid var(--line); border-radius: var(--r-card); background: var(--card); box-shadow: var(--hl), var(--sh1); }
.src .n { font-size: 18px; font-weight: 600; line-height: 1.2; }
.src .l { color: var(--dim); font-size: 12px; }
.tips { margin-top: 24px; display: flex; flex-wrap: wrap; gap: 8px 24px; color: var(--dim); font-size: 12.5px; }
.tips b { color: var(--text); font-weight: 500; font-family: var(--vscode-editor-font-family, monospace); font-size: 12px; }
.intro { margin-top: 24px; }
.intro h2 { margin: 0 0 4px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); }
.skel.row { min-height: 96px; }
@media (max-width: 900px) { .sources { grid-template-columns: repeat(2, minmax(0, 1fr)); } .items { grid-template-columns: 1fr; } .ask input { height: 44px; } }
`;

const JS = MOTION_JS + `
(function () {
  var api = acquireVsCodeApi();
  var root = document.getElementById('root');
  var NS = 'http://www.w3.org/2000/svg';
  var ICONS = {
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
    close: 'M6 6l12 12M18 6 6 18',
    memory: 'M12 20s-7-4.4-7-9.6A4.2 4.2 0 0 1 12 7.8 4.2 4.2 0 0 1 19 10.4C19 15.6 12 20 12 20z',
    knowledge: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10',
    skills: 'M13 3 5 14h6l-1 7 8-11h-6z',
    agents: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 20a8 8 0 0 1 16 0',
    vault: 'M3 6h6l2 2h10v11H3z',
    sessions: 'M4 5h16v11H10l-4 4v-4H4z'
  };
  var state = { model: null, res: null, q: '', seq: 0, busy: false, filter: '', error: '' };
  var els = {};
  var timer = 0, busyTimer = 0;

  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined && text !== null) { e.textContent = text; } return e; }
  function add(p) { for (var i = 1; i < arguments.length; i++) { if (arguments[i]) { p.appendChild(arguments[i]); } } return p; }
  function svg(name) {
    var s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'ic'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICONS[name] || ICONS.knowledge); s.appendChild(p); return s;
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function snippet(parts) {
    var s = h('span', 'snip');
    for (var i = 0; i < parts.length; i++) {
      if (parts[i].m) { s.appendChild(h('mark', '', parts[i].t)); } else { s.appendChild(document.createTextNode(parts[i].t)); }
    }
    return s;
  }
  function open(id) { api.postMessage({ type: 'open', id: id }); }

  function hit(x, groupId) {
    var b = h('button', 'hit'); b.type = 'button'; b.dataset.id = x.id;
    var tag;
    if (groupId === 'sessions') { tag = h('span', 'tag who' + (x.role === 'user' ? ' you' : ''), x.role === 'user' ? 'You' : 'Claude'); }
    else { tag = h('span', 'tag', x.line ? 'L' + x.line : ''); }
    add(b, tag, snippet(x.parts));
    b.addEventListener('click', function () { open(x.id); });
    return b;
  }

  function item(it, g) {
    var c = h('div', 'card item' + (it.loose ? ' loose' : '')); c.dataset.id = it.hits[0].id;
    var head = h('button', 'i-head'); head.type = 'button'; head.title = it.where;
    var tile = h('span', 'tile'); tile.appendChild(svg(g.id));
    var tx = h('span', 'i-text'); add(tx, h('div', 'i-title', it.title), h('div', 'i-where', it.where));
    add(head, tile, tx, h('span', 'i-when', it.when));
    head.addEventListener('click', function () { open(it.hits[0].id); });
    c.appendChild(head);
    var list = h('div', 'hits');
    it.hits.forEach(function (x) { list.appendChild(hit(x, g.id)); });
    c.appendChild(list);
    if (it.loose) { c.appendChild(h('div', 'more', 'The words are on different lines of this file.')); }
    else if (it.more > 0) { c.appendChild(h('div', 'more', '+ ' + plural(it.more, 'more match', 'more matches') + ' in this file')); }
    return c;
  }

  function sources(m) {
    var wrap = h('div', 'intro');
    wrap.appendChild(h('h2', '', 'Searches through'));
    var g = h('div', 'sources');
    m.sources.forEach(function (s) {
      var c = h('div', 'src'); var t = h('span', 'tile'); t.appendChild(svg(s.id));
      var x = h('div'); add(x, h('div', 'n', String(s.count)), h('div', 'l', s.label + (s.id === 'sessions' ? ' (chats)' : s.id === 'vault' ? (m.vault ? ' (notes)' : ' (not found)') : ' (files)')));
      add(c, t, x); g.appendChild(c);
    });
    wrap.appendChild(g);
    var tips = h('div', 'tips');
    var t1 = h('span'); add(t1, h('b', '', 'two words'), document.createTextNode(' must both appear'));
    var t2 = h('span'); add(t2, h('b', '', '\\u201Cexact phrase\\u201D'), document.createTextNode(' in quotes'));
    var t3 = h('span'); add(t3, h('b', '', '/'), document.createTextNode(' jumps to the box'));
    add(tips, t1, t2, t3); wrap.appendChild(tips);
    return wrap;
  }

  function statusLine(r) {
    var s = h('div', 'status'); els.status = s;
    if (state.busy) { add(s, h('span', 'pulse'), h('span', '', 'Searching\\u2026')); return s; }
    if (!r || r.short) { return s; }
    var b = h('b', '', String(r.hits));
    add(s, b, document.createTextNode(r.hits === 1 ? ' hit' : ' hits'), document.createTextNode(' \\u00B7 ' + r.ms + ' ms'));
    if (r.partial) {
      s.appendChild(h('span', 'chip soft', 'Partial \\u00B7 searched ' + r.partial.done + ' of ' + r.partial.total + ' chats, newest first'));
    }
    return s;
  }

  function chips(r) {
    var box = h('div', 'chips'); els.chips = box;
    if (!r || r.short || !r.groups.length) { return box; }
    function chip(id, label, n) {
      var c = h('button', 'tc'); c.type = 'button'; c.setAttribute('aria-pressed', state.filter === id ? 'true' : 'false');
      if (id) { c.appendChild(svg(id)); }
      add(c, document.createTextNode(label), h('span', 'n', String(n)));
      c.addEventListener('click', function () { state.filter = state.filter === id ? '' : id; renderResults(); });
      return c;
    }
    box.appendChild(chip('', 'All', r.hits));
    r.groups.forEach(function (g) { box.appendChild(chip(g.id, g.label, g.hits + (g.capped ? '+' : ''))); });
    return box;
  }

  function resultsBody(r) {
    var wrap = h('div', 'results' + (state.busy ? ' busy' : ''));
    if (state.error) { var e = h('div', 'state err'); add(e, h('div', 'big', 'The search did not work'), h('div', '', state.error)); wrap.appendChild(e); return wrap; }
    if (r.error) { var e2 = h('div', 'state err'); add(e2, h('div', 'big', 'The search did not work'), h('div', '', r.error)); wrap.appendChild(e2); return wrap; }
    if (!r.groups.length) {
      var st = h('div', 'state');
      var pet = VSC_CRAB.make('chill', 64); pet.style.display = 'block'; pet.style.margin = '0 auto 12px';
      add(st, pet, h('div', 'big', 'Nothing found for \\u201C' + r.q + '\\u201D'), h('div', '', r.partial ? 'Only part of the chats was searched. Try a rarer word.' : 'Try fewer or shorter words. All words must be in the same line.'));
      wrap.appendChild(st); return wrap;
    }
    var first = true;
    r.groups.forEach(function (g) {
      if (state.filter && state.filter !== g.id) { return; }
      var sec = h('section', 'sec' + (first ? ' first' : '')); first = false;
      var h2 = h('h2'); var sg = h('span', 'sign'); sg.appendChild(svg(g.id));
      add(h2, sg, document.createTextNode(g.label), h('span', 'count', '\\u00B7 ' + g.hits + (g.capped ? '+' : '')));
      sec.appendChild(h2);
      var grid = h('div', 'items');
      g.items.forEach(function (it) { grid.appendChild(item(it, g)); });
      sec.appendChild(grid);
      if (g.capped) { sec.appendChild(h('p', 'cap', 'Showing the first ' + g.hits + '. Add a word to narrow it down.')); }
      wrap.appendChild(sec);
    });
    return wrap;
  }

  function renderResults() {
    var r = state.res;
    els.status.replaceWith(statusLine(r));
    els.chips.replaceWith(chips(r));
    els.body.textContent = '';
    if (!state.q.trim() || (r && r.short && !state.busy)) {
      if (state.model) { els.body.appendChild(sources(state.model)); }
      if (r && r.short && state.q.trim()) { els.body.insertBefore(h('div', 'status', 'Type at least two letters.'), els.body.firstChild); }
      return;
    }
    if (!r) { for (var i = 0; i < 4; i++) { var k = h('div', 'skel row'); k.style.marginTop = '16px'; els.body.appendChild(k); } return; }
    els.body.appendChild(resultsBody(r));
    if (VSC.once('stagger' + (r.q || ''))) { VSC.stagger(els.body.querySelectorAll('.item')); }
    var slide = els.chips; if (slide && slide.firstChild) { VSC.slide(slide, '.tc[aria-pressed="true"]', 'chips'); }
  }

  function send() {
    var q = state.q.trim();
    clearTimeout(busyTimer);
    if (!q) { state.res = null; state.busy = false; state.filter = ''; renderResults(); return; }
    state.seq++;
    api.postMessage({ type: 'search', q: q, seq: state.seq });
    busyTimer = setTimeout(function () { state.busy = true; renderResults(); }, 220);
  }

  function build() {
    var page = h('div', 'page'); page.setAttribute('role', 'main'); els.page = page;
    var head = h('div', 'head'); var left = h('div'); left.appendChild(h('h1', '', 'Ask my brain'));
    els.sub = h('div', 'sub'); left.appendChild(els.sub); head.appendChild(left); page.appendChild(head);
    var bar = h('div', 'bar'); els.bar = bar;
    var search = h('div', 'search ask' + (state.q ? ' has' : '')); els.search = search;
    var input = h('input'); input.type = 'text'; input.placeholder = 'Ask anything: a word, a name, or \\u201Can exact phrase\\u201D'; input.value = state.q;
    input.setAttribute('aria-label', 'Search everything Claude knows'); input.spellcheck = false; input.autocomplete = 'off';
    input.addEventListener('input', function () {
      state.q = input.value; search.classList.toggle('has', !!state.q); state.filter = '';
      clearTimeout(timer); timer = setTimeout(send, 140);
    });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && state.q) { ev.stopPropagation(); input.value = ''; state.q = ''; search.classList.remove('has'); send(); }
      else if (ev.key === 'Enter') { clearTimeout(timer); send(); }
      else if (ev.key === 'ArrowDown') { var f = els.body.querySelector('.hit'); if (f) { ev.preventDefault(); f.focus(); } }
    });
    var kbd = h('span', 'kbd', '/');
    var clr = h('button', 'clear'); clr.type = 'button'; clr.title = 'Clear'; clr.setAttribute('aria-label', 'Clear search'); clr.appendChild(svg('close'));
    clr.addEventListener('click', function () { input.value = ''; state.q = ''; search.classList.remove('has'); send(); input.focus(); });
    add(search, svg('search'), input, kbd, clr); els.input = input;
    bar.appendChild(search);
    els.status = h('div', 'status'); els.chips = h('div', 'chips');
    add(bar, els.status, els.chips); page.appendChild(bar);
    els.body = h('div'); page.appendChild(els.body);
    root.textContent = ''; root.appendChild(page);
    subline(); renderResults();
  }
  function subline() {
    els.sub.textContent = '';
    var m = state.model;
    if (!m) { els.sub.textContent = 'Loading\\u2026'; return; }
    var n = {}; m.sources.forEach(function (s) { n[s.id] = s.count; });
    var files = m.total - (n.sessions || 0);
    add(els.sub, h('b', '', String(files)), document.createTextNode(' notes and files \\u00B7 '), h('b', '', String(n.sessions || 0)), document.createTextNode(' chats \\u00B7 only real hits, nothing is made up'));
  }

  document.addEventListener('keydown', function (ev) {
    var tag = ev.target && ev.target.tagName;
    if (ev.key === '/' && tag !== 'INPUT' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && els.input) { ev.preventDefault(); els.input.focus(); els.input.select(); return; }
    if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && ev.target && ev.target.classList && ev.target.classList.contains('hit')) {
      var all = Array.prototype.slice.call(els.body.querySelectorAll('.hit')), i = all.indexOf(ev.target);
      var j = ev.key === 'ArrowDown' ? i + 1 : i - 1;
      ev.preventDefault();
      if (j < 0) { els.input.focus(); } else if (all[j]) { all[j].focus(); }
    }
  });
  window.addEventListener('scroll', function () { if (els.bar) { els.bar.classList.toggle('stuck', window.scrollY > 8); } }, { passive: true });

  window.addEventListener('message', function (ev) {
    var d = ev.data; if (!d) { return; }
    if (d.type === 'prefill' && typeof d.q === 'string') { var pq = d.q.slice(0, 200); els.input.value = pq; state.q = pq; els.search.classList.toggle('has', !!pq); els.input.focus(); send(); return; }
    if (d.type === 'model') { state.model = d.model; subline(); if (!state.q.trim()) { renderResults(); } }
    if (d.type === 'results') {
      if (d.seq !== state.seq) { return; }
      clearTimeout(busyTimer); state.busy = false; state.res = d; state.error = '';
      if (state.filter && !d.groups.some(function (g) { return g.id === state.filter; })) { state.filter = ''; }
      renderResults();
    }
  });
  var init = window.__brainInitial || {};
  state.q = init.q || '';
  build();
  els.input.focus();
  api.postMessage({ type: 'ready' });
  if (state.q) { send(); }
})();
`;

/** preamble: extra script (preview only) that runs before the page script and may define acquireVsCodeApi. */
function renderBrainHtml({ nonce, cspSource = "'self'", extraCss = '', preamble = '', title = 'VS claude Ask my brain', motion = 'rich', glass }) {
	return renderShell({ nonce, cspSource, extraCss, preamble, title, css: EXTRA_CSS, js: JS, motion, glass });
}

module.exports = { renderBrainHtml, EXTRA_CSS, JS };
