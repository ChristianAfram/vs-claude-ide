'use strict';
const { MOTION_JS, renderShell } = require('../ui/glassStyles');
// Builds the Skills screen. No vscode import: the preview script uses it too.
// The page renders a view-model (see data/skills.js) received by postMessage. Every string goes in as text, never as HTML.
// The page only ever sends a skill NAME back; the extension host resolves the path from its own list.

const CSS = `
.card .top { display: flex; align-items: center; gap: 12px; min-width: 0; }
.card .name { font-weight: 600; font-size: 13px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.card .desc { margin: 0; color: var(--dim); font-size: 12.5px; line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.card .meta { margin-top: auto; padding-top: 8px; display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; color: var(--dim); font-size: 11.5px; }
.uses.hot { color: var(--accent-fg); font-weight: 600; }
.uses.none { opacity: .92; }
`;


const JS = MOTION_JS + `
(function () {
  var api = acquireVsCodeApi();
  var root = document.getElementById('root');
  var NS = 'http://www.w3.org/2000/svg';
  var ICONS = {
    globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
    tag: 'M3 12V4h8l10 10-8 8zM7.5 8h.01',
    pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
    image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9h.01',
    cog: 'M4 5h16v14H4zM8 10l3 2-3 2M13 15h3',
    palette: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2-.6-1.3.3-2.5 1.7-2.5H17a4 4 0 0 0 4-4c0-5-4-9.5-9-9.5zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01',
    dots: 'M5 12h.01M12 12h.01M19 12h.01',
    close: 'M6 6l12 12M18 6 6 18',
    file: 'M7 3h7l5 5v13H7zM14 3v5h5',
    folder: 'M3 6h6l2 2h10v11H3z',
    cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    lines: 'M4 6h16M4 12h16M4 18h10',
    book: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10',
    bolt: 'M13 3 5 13h6l-1 8 8-10h-6z',
    layers: 'M12 3 3 8l9 5 9-5zM3 13l9 5 9-5',
    grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'
  };
  function svg(name) {
    var s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICONS[name] || ICONS.dots); s.appendChild(p); return s;
  }
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined && text !== null) { e.textContent = String(text); } return e; }
  function add(parent) { for (var i = 1; i < arguments.length; i++) { if (arguments[i]) { parent.appendChild(arguments[i]); } } return parent; }
  function btn(cls, label, icon, fn) {
    var b = h('button', 'btn ' + cls); b.type = 'button'; if (icon) { b.appendChild(svg(icon)); } b.appendChild(document.createTextNode(label)); b.addEventListener('click', fn); return b;
  }

  var init = window.__skillsInitial || {};
  var state = { model: null, q: init.q || '', topic: init.topic || '', open: init.open || '', error: '' };
  var els = {};

  function usesText(u) { return u === null || u === undefined ? '\\u2026' : String(u) + '\\u00D7'; }
  function terms() { return state.q.toLowerCase().split(' ').filter(Boolean); }
  function matches(s, ts) {
    if (!ts.length) { return true; }
    var hay = (s.name + ' ' + s.purpose + ' ' + s.whenToUse).toLowerCase();
    return ts.every(function (t) { return hay.indexOf(t) >= 0; });
  }
  function findSkill(name) {
    if (!state.model) { return null; }
    for (var i = 0; i < state.model.topics.length; i++) {
      var list = state.model.topics[i].skills;
      for (var j = 0; j < list.length; j++) { if (list[j].name === name) { return list[j]; } }
    }
    return null;
  }
  function topicOf(id) { var t = state.model.topics.filter(function (x) { return x.id === id; })[0]; return t || { icon: 'dots', label: 'Other' }; }

  function card(s, icon) {
    var c = h('div', 'card' + (state.open === s.name ? ' sel' : '')); c.tabIndex = 0; c.setAttribute('role', 'button'); c.dataset.name = s.name;
    var tile = h('span', 'tile'); tile.appendChild(svg(icon));
    add(c, add(h('div', 'top'), tile, h('span', 'name', s.name)), h('p', 'desc', s.short));
    var uses = h('span', 'uses ' + (s.uses > 0 ? 'hot' : s.uses === 0 ? 'none' : ''), 'used ' + usesText(s.uses) + ' \\u00B7 30d');
    add(c, add(h('div', 'meta'), uses, h('span', '', 'changed ' + (s.changed || '\\u2014'))));
    c.title = s.name;
    c.addEventListener('click', function () { openDetail(s.name); });
    c.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openDetail(s.name); } });
    return c;
  }

  function stat(icon, k, v, small) {
    var val = h('div', 'v', v); if (small) { val.appendChild(document.createTextNode(' ')); val.appendChild(h('small', '', small)); }
    return add(h('div', 'stat'), add(h('div', 'k'), svg(icon), document.createTextNode(k)), val);
  }
  function fillDrawer() {
    var d = els.drawer; d.textContent = '';
    var s = state.open ? findSkill(state.open) : null;
    if (!s) { return; }
    var t = topicOf(s.topic);
    var tile = h('span', 'tile'); tile.appendChild(svg(t.icon));
    var x = h('button', 'x'); x.type = 'button'; x.title = 'Close (Esc)'; x.setAttribute('aria-label', 'Close'); x.appendChild(svg('close')); x.addEventListener('click', closeDetail);
    var title = add(h('div', 'd-title'), h('h2', '', s.name), h('div', 'd-topic', t.label)); title.firstChild.id = 'd-name';
    add(d, add(h('div', 'd-head'), tile, title, x));
    var body = h('div', 'd-body');
    add(body, add(h('div', 'stats'),
      stat('cal', 'Last changed', s.changed || '\\u2014'),
      stat('lines', 'Length', String(s.lines), 'lines'),
      stat('book', 'References', s.hasReferences ? 'Yes' : 'No'),
      stat('bolt', 'Used', usesText(s.uses), s.uses === null ? '' : 'in 30 days')));
    add(body, add(h('div', 'd-sec'), h('h3', '', 'What it does'), h('p', '', s.purpose || '\\u2014')));
    if (s.whenToUse) { add(body, add(h('div', 'd-sec'), h('h3', '', 'When to use'), h('p', 'when', s.whenToUse))); }
    var name = s.name;
    var foot = add(h('div', 'd-foot'),
      btn('primary', 'Open SKILL.md', 'file', function () { api.postMessage({ type: 'openSkill', name: name }); }),
      btn('', 'Reveal folder', 'folder', function () { api.postMessage({ type: 'revealSkill', name: name }); }));
    add(d, body, foot);
    d.setAttribute('aria-labelledby', 'd-name');
  }
  function syncDrawer() {
    var on = !!(state.open && findSkill(state.open));
    els.drawer.classList.toggle('on', on); els.scrim.classList.toggle('on', on);
    if (els.page) { if (on) { els.page.setAttribute('inert', ''); } else { els.page.removeAttribute('inert'); } }
  }
  function openDetail(name) {
    state.open = name; fillDrawer(); syncDrawer(); markSelected();
    els.drawer.focus({ preventScroll: true });
  }
  function closeDetail() {
    var name = state.open; state.open = ''; syncDrawer(); markSelected();
    var c = name && root.querySelector('.card[data-name="' + name + '"]');
    if (c) { c.focus({ preventScroll: true }); }
  }
  function markSelected() {
    var all = root.querySelectorAll('.card');
    for (var i = 0; i < all.length; i++) { all[i].classList.toggle('sel', all[i].dataset.name === state.open); }
  }

  function chip(id, label, icon, n, on, dis) {
    var c = h('button', 'tc' + (dis ? ' off' : '')); c.type = 'button'; c.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (icon) { c.appendChild(svg(icon)); }
    add(c, document.createTextNode(label), h('span', 'n', n));
    c.addEventListener('click', function () { state.topic = on && id ? '' : id; render(); var again = root.querySelector('.tc[data-id="' + id + '"]'); if (again) { again.focus(); } });
    c.dataset.id = id;
    return c;
  }

  function body(m) {
    var ts = terms();
    var wrap = h('div', 'results');
    var counts = {}, shown = 0, usedCount = 0;
    m.topics.forEach(function (t) { counts[t.id] = t.skills.filter(function (s) { return matches(s, ts); }).length; });
    var chips = h('div', 'chips');
    var total = 0; m.topics.forEach(function (t) { total += counts[t.id]; });
    chips.appendChild(chip('', 'All', 'grid', total, !state.topic, false));
    m.topics.forEach(function (t) { chips.appendChild(chip(t.id, t.label, t.icon, counts[t.id], state.topic === t.id, counts[t.id] === 0)); });
    m.topics.forEach(function (t) {
      if (state.topic && state.topic !== t.id) { return; }
      var list = t.skills.filter(function (s) { return matches(s, ts); });
      if (!list.length) { return; }
      shown += list.length;
      var sec = h('section', 'sec');
      var h2 = h('h2'); var sg = h('span', 'sign'); sg.appendChild(svg(t.icon));
      add(h2, sg, document.createTextNode(t.label), h('span', 'count', '\\u00B7 ' + list.length)); sec.appendChild(h2);
      var g = h('div', 'grid');
      list.forEach(function (s) { g.appendChild(card(s, t.icon)); });
      sec.appendChild(g); wrap.appendChild(sec);
    });
    if (!shown) {
      var st = h('div', 'state'); add(st, h('div', 'big', 'No skills match \\u201C' + state.q + '\\u201D'), h('div', '', 'Try a shorter word, or pick another topic.'));
      var b = btn('', 'Clear search', null, function () { state.q = ''; state.topic = ''; els.input.value = ''; render(); }); st.appendChild(b);
      wrap.appendChild(st);
    }
    return { chips: chips, results: wrap };
  }

  function subline(m) {
    var sub = h('div', 'sub');
    var used = 0; m.topics.forEach(function (t) { t.skills.forEach(function (s) { if (s.uses > 0) { used++; } }); });
    var topics = m.topics.length;
    add(sub, h('b', '', String(m.total)), document.createTextNode(' skills \\u00B7 ' + topics + ' topics \\u00B7 '));
    if (m.usageReady) { add(sub, h('b', '', String(used)), document.createTextNode(' used in the last 30 days')); }
    else { sub.appendChild(document.createTextNode('counting uses\\u2026')); }
    return sub;
  }

  function skeleton() {
    var g = h('div', 'grid'); g.style.marginTop = '32px';
    for (var i = 0; i < 9; i++) { g.appendChild(h('div', 'skel')); }
    return g;
  }

  function render() {
    var keepFocus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.name : '';
    var m = state.model;
    var page = h('div', 'page'); page.setAttribute('role', 'main'); els.page = page;
    var head = h('div', 'head');
    var left = h('div'); left.appendChild(h('h1', '', 'Skills'));
    if (m && m.ok && m.total) { left.appendChild(subline(m)); } else if (!m && !state.error) { left.appendChild(h('div', 'sub', 'Loading\\u2026')); }
    head.appendChild(left); page.appendChild(head);

    var bar = h('div', 'bar'); els.bar = bar;
    var search = h('div', 'search' + (state.q ? ' has' : '')); els.search = search;
    var input = h('input'); input.type = 'text'; input.placeholder = 'Search skills by name or description'; input.value = state.q; input.setAttribute('aria-label', 'Search skills'); input.spellcheck = false;
    input.addEventListener('input', function () { state.q = input.value; search.classList.toggle('has', !!state.q); renderBody(); });
    input.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && state.q) { ev.stopPropagation(); state.q = ''; input.value = ''; search.classList.remove('has'); renderBody(); } });
    var kbd = h('span', 'kbd', '/');
    var clr = h('button', 'clear'); clr.type = 'button'; clr.title = 'Clear'; clr.setAttribute('aria-label', 'Clear search'); clr.appendChild(svg('close'));
    clr.addEventListener('click', function () { state.q = ''; input.value = ''; search.classList.remove('has'); renderBody(); input.focus(); });
    add(search, svg('search'), input, kbd, clr); els.input = input;
    bar.appendChild(search); page.appendChild(bar);

    var holder = h('div'); els.holder = holder; page.appendChild(holder);
    if (state.error) {
      var e = h('div', 'state err'); add(e, h('div', 'big', 'Could not read the skills'), h('div', '', state.error)); holder.appendChild(e);
    } else if (!m) {
      holder.appendChild(skeleton());
    } else if (!m.ok || !m.total) {
      var em = h('div', 'state'); add(em, h('div', 'big', m.message || 'No skills found in ~/.claude/skills'), h('div', '', 'Skills live in folders with a SKILL.md file.')); holder.appendChild(em);
    } else { els.chips = null; fillBody(); }

    root.textContent = ''; root.appendChild(page);
    root.appendChild(els.scrim); root.appendChild(els.drawer);
    fillDrawer(); syncDrawer();
    if (keepFocus) { var c = root.querySelector('.card[data-name="' + keepFocus + '"]'); if (c) { c.focus({ preventScroll: true }); } }
  }
  function fillBody() {
    var b = body(state.model);
    els.holder.textContent = '';
    // chips sit in the sticky bar, results below
    var old = els.bar.querySelector('.chips'); if (old) { old.remove(); }
    els.bar.appendChild(b.chips);
    els.holder.appendChild(b.results);
    VSC.slide(b.chips, '.tc[aria-pressed="true"]', 'chips');
    if (VSC.once('cards')) { VSC.stagger(b.results.querySelectorAll('.card')); }
  }
  function renderBody() { if (state.model && state.model.ok && state.model.total) { fillBody(); markSelected(); } }

  document.addEventListener('keydown', function (ev) {
    var tag = ev.target && ev.target.tagName;
    if (ev.key === 'Escape' && state.open) { ev.preventDefault(); closeDetail(); return; }
    if (ev.key === '/' && tag !== 'INPUT' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !state.open) { ev.preventDefault(); els.input.focus(); els.input.select(); }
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

/**
 * @param {{nonce: string, cspSource?: string, extraCss?: string, preamble?: string, title?: string}} o
 * preamble: extra script (preview only) that runs before the page script and may define acquireVsCodeApi.
 */
function renderSkillsHtml({ nonce, cspSource = "'self'", extraCss = '', preamble = '', title = 'VS claude Skills', motion = 'rich', glass }) {
	return renderShell({ nonce, cspSource, extraCss, preamble, title, css: CSS, js: JS, motion, glass });
}

module.exports = { renderSkillsHtml, CSS, JS };
