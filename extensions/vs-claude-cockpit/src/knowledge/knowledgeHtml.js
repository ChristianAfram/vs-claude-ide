'use strict';
const { MOTION_JS, renderShell } = require('../ui/glassStyles');
const { CSS: CARD_CSS } = require('../skills/skillsHtml'); // card anatomy (.top, .name, .desc, .meta) shared with Skills
// Builds the Knowledge library screen. No vscode import: the preview script uses it too.
// The page renders a view-model (see data/knowledge.js) received by postMessage. Every string goes in as text, never as HTML.
// The page only ever sends a file id and a line number back; the host checks both against the last model it sent.

const EXTRA_CSS = `
.drawer { width: min(560px, 96vw); }
.card.book { min-height: 168px; border-left: 3px solid color-mix(in srgb, var(--accent) 55%, var(--line)); }
.card.book .name { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.35; }
.card .desc { -webkit-line-clamp: 3; line-clamp: 3; }
.hits { display: flex; flex-direction: column; gap: 6px; margin: 0; }
.hit { display: block; width: 100%; text-align: left; padding: 6px 8px; border: 0; border-radius: 6px; background: color-mix(in srgb, var(--text) 5%, transparent); cursor: pointer; font-size: 12px; line-height: 1.45; }
.hit:hover { background: color-mix(in srgb, var(--accent) 14%, transparent); }
.hit .ht { display: block; font-weight: 600; font-size: 11.5px; color: var(--accent-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hit .hs { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; color: color-mix(in srgb, var(--text) 80%, transparent); }
.more { color: var(--dim); font-size: 11.5px; padding-left: 2px; }
mark { background: color-mix(in srgb, var(--accent) 35%, transparent); color: inherit; border-radius: 2px; padding: 0 1px; }
.d-file { margin-top: 4px; font-size: 11.5px; color: var(--dim); font-family: var(--vscode-editor-font-family, monospace); overflow-wrap: anywhere; }
.toc { display: flex; flex-direction: column; gap: 2px; margin: 0 -8px; }
.ch { display: block; width: 100%; text-align: left; padding: 8px 8px; border: 0; border-radius: 6px; background: transparent; cursor: pointer; }
.ch:hover { background: var(--hov); }
.ch:focus-visible { outline: 1px solid var(--focus); outline-offset: -1px; }
.ch .cr { display: flex; align-items: baseline; gap: 8px; }
.ch .ct { flex: 1; min-width: 0; font-weight: 600; font-size: 13px; overflow-wrap: anywhere; }
.ch .cl { flex: none; color: var(--dim); font-size: 11px; }
.ch .cp { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-top: 2px; color: var(--dim); font-size: 12px; line-height: 1.45; }
.ch.l3 { padding-left: 24px; }
.ch.l3 .ct { font-weight: 500; font-size: 12.5px; }
.ch.hot .ct::before { content: ''; display: inline-block; width: 6px; height: 6px; margin-right: 8px; border-radius: 50%; background: var(--accent); vertical-align: middle; }
.sum { color: color-mix(in srgb, var(--text) 85%, transparent); }
@media (max-width: 900px) { .grid { grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); } }
`;

const JS = MOTION_JS + `
(function () {
  var api = acquireVsCodeApi();
  var root = document.getElementById('root');
  var NS = 'http://www.w3.org/2000/svg';
  var ICONS = {
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
    close: 'M6 6l12 12M18 6 6 18',
    file: 'M7 3h7l5 5v13H7zM14 3v5h5',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    folder: 'M3 6h6l2 2h10v11H3z',
    cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    lines: 'M4 6h16M4 12h16M4 18h10',
    book: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
    layers: 'M12 3 3 8l9 5 9-5zM3 13l9 5 9-5',
    image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9h.01',
    pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
    film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4',
    tag: 'M3 12V4h8l10 10-8 8zM7.5 8h.01',
    chip: 'M7 7h10v10H7zM10 10h4v4h-4zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4',
    grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'
  };
  function svg(name) {
    var s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICONS[name] || ICONS.folder); s.appendChild(p); return s;
  }
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined && text !== null) { e.textContent = String(text); } return e; }
  function add(parent) { for (var i = 1; i < arguments.length; i++) { if (arguments[i]) { parent.appendChild(arguments[i]); } } return parent; }
  function btn(cls, label, icon, fn) {
    var b = h('button', 'btn ' + cls); b.type = 'button'; if (icon) { b.appendChild(svg(icon)); } b.appendChild(document.createTextNode(label)); b.addEventListener('click', fn); return b;
  }

  var init = window.__knowledgeInitial || {};
  var state = { model: null, q: init.q || '', topic: init.topic || '', open: init.open || '', error: '' };
  var els = {};

  function terms() { return state.q.toLowerCase().split(' ').filter(Boolean); }
  function hasAny(s, ts) { s = s.toLowerCase(); return ts.some(function (t) { return s.indexOf(t) >= 0; }); }
  function fileHay(f) {
    var s = f.title + ' ' + f.intro;
    f.chapters.forEach(function (c) { s += ' ' + c.title + ' ' + c.text; });
    return s.toLowerCase();
  }
  function matches(f, ts) {
    if (!ts.length) { return true; }
    var hay = fileHay(f);
    return ts.every(function (t) { return hay.indexOf(t) >= 0; });
  }
  function hitChapters(f, ts) {
    if (!ts.length) { return []; }
    var hits = f.chapters.filter(function (c) { return hasAny(c.title + ' ' + c.text, ts); });
    if (!hits.length && f.intro && hasAny(f.intro, ts)) { hits = [{ title: 'Introduction', text: f.intro, line: 1 }]; }
    return hits;
  }
  function findFile(id) {
    if (!state.model) { return null; }
    for (var i = 0; i < state.model.topics.length; i++) {
      var list = state.model.topics[i].files;
      for (var j = 0; j < list.length; j++) { if (list[j].id === id) { return list[j]; } }
    }
    return null;
  }
  function topicOf(id) {
    for (var i = 0; i < state.model.topics.length; i++) {
      var list = state.model.topics[i].files;
      for (var j = 0; j < list.length; j++) { if (list[j].id === id) { return state.model.topics[i]; } }
    }
    return { icon: 'folder', label: 'Other' };
  }

  // Text with the search words marked. Long texts are cut around the first hit.
  function hl(parent, text, ts, cut) {
    text = String(text || '');
    var low = text.toLowerCase(), first = -1;
    ts.forEach(function (t) { var p = low.indexOf(t); if (p >= 0 && (first < 0 || p < first)) { first = p; } });
    if (cut && first > 60) { var from = Math.max(0, first - 40); text = '\\u2026' + text.slice(from); low = text.toLowerCase(); }
    var pos = 0;
    while (pos < text.length) {
      var best = -1, len = 0;
      ts.forEach(function (t) { var p = low.indexOf(t, pos); if (p >= 0 && (best < 0 || p < best)) { best = p; len = t.length; } });
      if (best < 0) { break; }
      if (best > pos) { parent.appendChild(document.createTextNode(text.slice(pos, best))); }
      parent.appendChild(h('mark', '', text.slice(best, best + len)));
      pos = best + len;
    }
    if (pos < text.length) { parent.appendChild(document.createTextNode(text.slice(pos))); }
    return parent;
  }

  function openFile(id, line) { api.postMessage({ type: 'open', id: id, line: line || 1 }); }

  function card(f, icon, ts) {
    var c = h('div', 'card book' + (state.open === f.id ? ' sel' : '')); c.tabIndex = 0; c.setAttribute('role', 'button'); c.dataset.id = f.id;
    var tile = h('span', 'tile'); tile.appendChild(svg(icon));
    var name = h('span', 'name'); hl(name, f.title, ts, false);
    add(c, add(h('div', 'top'), tile, name));
    var hits = hitChapters(f, ts);
    if (hits.length) {
      var box = h('div', 'hits');
      hits.slice(0, 3).forEach(function (ch) {
        var b = h('button', 'hit'); b.type = 'button';
        var t = h('span', 'ht'); hl(t, ch.title, ts, false);
        var s = h('span', 'hs'); hl(s, ch.text, ts, true);
        add(b, t, s);
        b.addEventListener('click', function (ev) { ev.stopPropagation(); openFile(f.id, ch.line); });
        b.addEventListener('keydown', function (ev) { ev.stopPropagation(); });
        box.appendChild(b);
      });
      if (hits.length > 3) { box.appendChild(h('div', 'more', '+ ' + (hits.length - 3) + ' more chapters')); }
      c.appendChild(box);
    } else {
      c.appendChild(hl(h('p', 'desc'), f.summary || 'No summary', ts, false));
    }
    var meta = h('div', 'meta');
    add(meta, h('span', '', f.chapterCount + (f.chapterCount === 1 ? ' chapter' : ' chapters') + ' \\u00B7 ' + f.readMin + ' min read'), h('span', '', f.changed || '\\u2014'));
    c.appendChild(meta);
    c.title = f.id;
    c.addEventListener('click', function () { openDetail(f.id); });
    c.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openDetail(f.id); } });
    return c;
  }

  function stat(icon, k, v, small) {
    var val = h('div', 'v', v); if (small) { val.appendChild(document.createTextNode(' ')); val.appendChild(h('small', '', small)); }
    return add(h('div', 'stat'), add(h('div', 'k'), svg(icon), document.createTextNode(k)), val);
  }
  function fillDrawer() {
    var d = els.drawer; d.textContent = '';
    var f = state.open ? findFile(state.open) : null;
    if (!f) { return; }
    var t = topicOf(f.id), ts = terms();
    var tile = h('span', 'tile'); tile.appendChild(svg(t.icon));
    var x = h('button', 'x'); x.type = 'button'; x.title = 'Close (Esc)'; x.setAttribute('aria-label', 'Close'); x.appendChild(svg('close')); x.addEventListener('click', closeDetail);
    var title = add(h('div', 'd-title'), h('h2', '', f.title), h('div', 'd-topic', t.label), h('div', 'd-file', f.id)); title.firstChild.id = 'd-name';
    add(d, add(h('div', 'd-head'), tile, title, x));
    var body = h('div', 'd-body');
    add(body, add(h('div', 'stats'),
      stat('book', 'Chapters', String(f.chapterCount)),
      stat('clock', 'Reading time', String(f.readMin), 'min'),
      stat('cal', 'Last changed', f.changed || '\\u2014'),
      stat('lines', 'Length', String(f.lines), 'lines')));
    if (f.summary) { add(body, add(h('div', 'd-sec'), h('h3', '', 'About'), h('p', 'sum', f.summary))); }
    var sec = h('div', 'd-sec'); sec.appendChild(h('h3', '', 'Contents'));
    if (!f.chapters.length) { sec.appendChild(h('p', 'sum', 'This file has no chapters. Open it to read it.')); }
    var toc = h('div', 'toc');
    f.chapters.forEach(function (ch) {
      var b = h('button', 'ch l' + ch.level + (ts.length && hasAny(ch.title + ' ' + ch.text, ts) ? ' hot' : '')); b.type = 'button';
      var t1 = h('span', 'ct'); hl(t1, ch.title, ts, false);
      add(b, add(h('span', 'cr'), t1, h('span', 'cl', 'line ' + ch.line)));
      if (ch.text) { b.appendChild(hl(h('span', 'cp'), ch.text, ts, true)); }
      b.addEventListener('click', function () { openFile(f.id, ch.line); });
      toc.appendChild(b);
    });
    sec.appendChild(toc); body.appendChild(sec);
    var id = f.id;
    var foot = add(h('div', 'd-foot'),
      btn('primary', 'Open', 'file', function () { openFile(id, 1); }),
      btn('', 'Open as preview', 'eye', function () { api.postMessage({ type: 'preview', id: id }); }));
    add(d, body, foot);
    d.setAttribute('aria-labelledby', 'd-name');
  }
  function syncDrawer() {
    var on = !!(state.open && findFile(state.open));
    els.drawer.classList.toggle('on', on); els.scrim.classList.toggle('on', on);
    if (els.page) { if (on) { els.page.setAttribute('inert', ''); } else { els.page.removeAttribute('inert'); } }
  }
  function openDetail(id) {
    state.open = id; fillDrawer(); syncDrawer(); markSelected();
    els.drawer.focus({ preventScroll: true });
  }
  function closeDetail() {
    var id = state.open; state.open = ''; syncDrawer(); markSelected();
    var all = root.querySelectorAll('.card'), c = null;
    for (var i = 0; i < all.length; i++) { if (all[i].dataset.id === id) { c = all[i]; } }
    if (c) { c.focus({ preventScroll: true }); }
  }
  function markSelected() {
    var all = root.querySelectorAll('.card');
    for (var i = 0; i < all.length; i++) { all[i].classList.toggle('sel', all[i].dataset.id === state.open); }
  }

  function chip(id, label, icon, n, on, dis) {
    var c = h('button', 'tc' + (dis ? ' off' : '')); c.type = 'button'; c.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (icon) { c.appendChild(svg(icon)); }
    add(c, document.createTextNode(label), h('span', 'n', n));
    c.dataset.id = id;
    c.addEventListener('click', function () {
      state.topic = on && id ? '' : id; renderBody();
      var all = root.querySelectorAll('.tc');
      for (var i = 0; i < all.length; i++) { if (all[i].dataset.id === id) { all[i].focus(); } }
    });
    return c;
  }

  function body(m) {
    var ts = terms();
    var wrap = h('div', 'results');
    var counts = {}, shown = 0, total = 0;
    m.topics.forEach(function (t) { counts[t.id] = t.files.filter(function (f) { return matches(f, ts); }).length; total += counts[t.id]; });
    var chips = h('div', 'chips');
    chips.appendChild(chip('', 'All', 'grid', total, !state.topic, false));
    m.topics.forEach(function (t) { chips.appendChild(chip(t.id, t.label, t.icon, counts[t.id], state.topic === t.id, counts[t.id] === 0)); });
    m.topics.forEach(function (t) {
      if (state.topic && state.topic !== t.id) { return; }
      var list = t.files.filter(function (f) { return matches(f, ts); });
      if (!list.length) { return; }
      shown += list.length;
      var sec = h('section', 'sec');
      var h2 = h('h2'); var sg = h('span', 'sign'); sg.appendChild(svg(t.icon));
      add(h2, sg, document.createTextNode(t.label), h('span', 'count', '\\u00B7 ' + list.length)); sec.appendChild(h2);
      var g = h('div', 'grid');
      list.forEach(function (f) { g.appendChild(card(f, t.icon, ts)); });
      sec.appendChild(g); wrap.appendChild(sec);
    });
    if (!shown) {
      var st = h('div', 'state'); add(st, h('div', 'big', 'Nothing matches \\u201C' + state.q + '\\u201D'), h('div', '', 'Try a shorter word, or pick another folder.'));
      st.appendChild(btn('', 'Clear search', null, function () { state.q = ''; state.topic = ''; els.input.value = ''; els.search.classList.remove('has'); renderBody(); }));
      wrap.appendChild(st);
    }
    return { chips: chips, results: wrap };
  }

  function subline(m) {
    var sub = h('div', 'sub');
    add(sub, h('b', '', String(m.total)), document.createTextNode(' files \\u00B7 '), h('b', '', String(m.topics.length)), document.createTextNode(' topics'));
    if (m.newest) { sub.appendChild(document.createTextNode(' \\u00B7 updated ' + m.newest)); }
    return sub;
  }

  function skeleton() {
    var g = h('div', 'grid'); g.style.marginTop = '32px';
    for (var i = 0; i < 9; i++) { g.appendChild(h('div', 'skel')); }
    return g;
  }

  function render() {
    var m = state.model;
    var page = h('div', 'page'); page.setAttribute('role', 'main'); els.page = page;
    var head = h('div', 'head');
    var left = h('div'); left.appendChild(h('h1', '', 'Knowledge'));
    if (m && m.ok && m.total) { left.appendChild(subline(m)); } else if (!m && !state.error) { left.appendChild(h('div', 'sub', 'Loading\\u2026')); }
    head.appendChild(left); page.appendChild(head);

    var bar = h('div', 'bar'); els.bar = bar;
    var search = h('div', 'search' + (state.q ? ' has' : '')); els.search = search;
    var input = h('input'); input.type = 'text'; input.placeholder = 'Search titles, headings and text'; input.value = state.q; input.setAttribute('aria-label', 'Search knowledge'); input.spellcheck = false;
    input.addEventListener('input', function () { state.q = input.value; search.classList.toggle('has', !!state.q); renderBody(); });
    input.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && state.q) { ev.stopPropagation(); state.q = ''; input.value = ''; search.classList.remove('has'); renderBody(); } });
    var kbd = h('span', 'kbd', '/');
    var clr = h('button', 'clear'); clr.type = 'button'; clr.title = 'Clear'; clr.setAttribute('aria-label', 'Clear search'); clr.appendChild(svg('close'));
    clr.addEventListener('click', function () { state.q = ''; input.value = ''; search.classList.remove('has'); renderBody(); input.focus(); });
    add(search, svg('search'), input, kbd, clr); els.input = input;
    bar.appendChild(search); page.appendChild(bar);

    var holder = h('div'); els.holder = holder; page.appendChild(holder);
    if (state.error) {
      var e = h('div', 'state err'); add(e, h('div', 'big', 'Could not read the knowledge files'), h('div', '', state.error)); holder.appendChild(e);
    } else if (!m) {
      holder.appendChild(skeleton());
    } else if (!m.ok || !m.total) {
      var em = h('div', 'state'); add(em, h('div', 'big', m.message || 'No knowledge files found in ~/.claude/knowledge'), h('div', '', 'Reference notes live there as Markdown files.')); holder.appendChild(em);
    } else { fillBody(); }

    root.textContent = ''; root.appendChild(page);
    root.appendChild(els.scrim); root.appendChild(els.drawer);
    fillDrawer(); syncDrawer();
  }
  function fillBody() {
    var b = body(state.model);
    els.holder.textContent = '';
    var old = els.bar.querySelector('.chips'); if (old) { old.remove(); }
    els.bar.appendChild(b.chips);
    els.holder.appendChild(b.results);
    VSC.slide(b.chips, '.tc[aria-pressed="true"]', 'chips');
    if (VSC.once('cards')) { VSC.stagger(b.results.querySelectorAll('.card')); }
  }
  function renderBody() { if (state.model && state.model.ok && state.model.total) { fillBody(); markSelected(); if (state.open) { fillDrawer(); } } }

  document.addEventListener('keydown', function (ev) {
    var tag = ev.target && ev.target.tagName;
    if (ev.key === 'Escape' && state.open) { ev.preventDefault(); closeDetail(); return; }
    if (ev.key === '/' && tag !== 'INPUT' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !state.open && els.input) { ev.preventDefault(); els.input.focus(); els.input.select(); }
  });
  window.addEventListener('scroll', function () { if (els.bar) { els.bar.classList.toggle('stuck', window.scrollY > 8); } }, { passive: true });

  els.scrim = h('div', 'scrim'); els.scrim.addEventListener('click', closeDetail);
  els.drawer = h('aside', 'drawer'); els.drawer.tabIndex = -1; els.drawer.setAttribute('role', 'dialog'); els.drawer.setAttribute('aria-modal', 'true');
  window.addEventListener('message', function (ev) {
    var d = ev.data; if (!d) { return; }
    if (d.type === 'model') { state.model = d.model; state.error = ''; render(); }
    if (d.type === 'error') { state.error = String(d.message || 'Unknown error'); render(); }
  });
  render();
  api.postMessage({ type: 'ready' });
})();
`;

/** preamble: extra script (preview only) that runs before the page script and may define acquireVsCodeApi. */
function renderKnowledgeHtml({ nonce, cspSource = "'self'", extraCss = '', preamble = '', title = 'VS claude Knowledge', motion = 'rich', glass }) {
	return renderShell({ nonce, cspSource, extraCss, preamble, title, css: CARD_CSS + EXTRA_CSS, js: JS, motion, glass });
}

module.exports = { renderKnowledgeHtml, EXTRA_CSS, JS };
