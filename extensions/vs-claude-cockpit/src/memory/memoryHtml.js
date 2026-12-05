'use strict';
const { MOTION_JS, renderShell } = require('../ui/glassStyles');
// Builds the Memory & Soul screen. No vscode import: the preview script uses it too.
// The page renders a view-model (see data/memory.js) received by postMessage. Every string goes in as text, never as HTML.
// The page only ever sends an id back ({ type: 'openAt', id }); the extension host maps it to a file and a line.

const CSS = `
html { --blue: var(--vscode-charts-blue, #6aa6ff); --green: var(--vscode-testing-iconPassed, #73c991); --amber: var(--vscode-editorWarning-foreground, #cca700); }
.row2 { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-top: 16px; }

.day { display: flex; align-items: center; gap: 16px; margin: 32px 0 16px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); }
.day::after { content: ""; flex: 1; height: 1px; background: var(--line); }
.day .count { font-weight: 400; margin-left: -8px; }
.pgrid { columns: 2 440px; column-gap: 16px; }
.cols { columns: 2 380px; column-gap: 16px; }

.ftop { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 20px; color: var(--dim); font-size: 11.5px; }
.ftext { margin: 0; font-size: 13px; line-height: 1.55; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.ftext.open { display: block; }
.ftext strong { font-weight: 600; }
code, .code { font-family: var(--vscode-editor-font-family, ui-monospace, "SF Mono", Menlo, Consolas, monospace); font-size: .92em; padding: 1px 5px; border-radius: 4px; background: color-mix(in srgb, var(--text) 9%, transparent); }
.more { align-self: flex-start; margin: -4px 0 0 -4px; padding: 2px 4px; border: 0; border-radius: 4px; background: transparent; color: var(--accent-fg); cursor: pointer; font-size: 12px; }
.more:hover { text-decoration: underline; }
.chip { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 11px; font-weight: 500; white-space: nowrap; --c: var(--dim); color: color-mix(in srgb, var(--c) 55%, var(--text)); background: color-mix(in srgb, var(--c) 15%, transparent); }
.chip.said { --c: var(--dim); }
.chip.correction, .chip.hard, .chip.project { --c: var(--accent); }
.chip.seen, .chip.user { --c: var(--blue); }
.chip.verified, .chip.reference { --c: var(--green); }
.chip.feedback { --c: var(--amber); }
.chip.note { --c: var(--dim); }

.scard { display: block; break-inside: avoid; margin: 0 0 16px; gap: 0; }
.scard .top { display: flex; align-items: center; gap: 12px; }
.scard .name { font-weight: 600; font-size: 14px; }
.scard .kick { font-size: 11px; color: var(--dim); }
.scard .intro { margin: 12px 0 0; color: color-mix(in srgb, var(--text) 80%, transparent); font-size: 12.5px; }
.scard ul { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.scard li { position: relative; padding-left: 16px; font-size: 12.5px; color: color-mix(in srgb, var(--text) 88%, transparent); display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.scard li::before { content: ""; position: absolute; left: 3px; top: .62em; width: 4px; height: 4px; border-radius: 50%; background: var(--dim); }
.scard li.sub { margin-left: 16px; }
.scard li strong { font-weight: 600; }
.scard .rest { margin-top: 8px; padding-left: 16px; font-size: 12px; color: var(--dim); }
.scard.hard { border-color: color-mix(in srgb, var(--accent) 38%, var(--line)); box-shadow: inset 3px 0 0 var(--accent); background: color-mix(in srgb, var(--accent) 5%, var(--card)); }
.scard.hard.sel { background: color-mix(in srgb, var(--accent) 11%, var(--card)); border-color: var(--accent); }
.scard.hard .tile { color: var(--accent-fg); background: color-mix(in srgb, var(--accent) 18%, transparent); }

.proj { cursor: default; gap: 0; padding: 0; overflow: hidden; break-inside: avoid; margin: 0 0 16px; }
.proj:hover { transform: none; background: var(--card); border-color: var(--line); }
.phead { display: flex; align-items: center; gap: 12px; padding: 16px; }
.phead .ptitle { flex: 1; min-width: 0; }
.phead .pname { font-weight: 600; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.phead .ppath { color: var(--dim); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.link { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border: 1px solid var(--line); border-radius: 6px; background: transparent; color: var(--dim); cursor: pointer; font-size: 12px; transition: color 150ms var(--ease-out), border-color 150ms var(--ease-out); }
.link:hover { color: var(--text); border-color: color-mix(in srgb, var(--accent) 50%, var(--line)); }
.link svg.ic { width: 13px; height: 13px; }
.nrow { display: flex; align-items: flex-start; gap: 12px; width: 100%; padding: 12px 16px; border: 0; border-top: 1px solid var(--line); background: transparent; cursor: pointer; text-align: left; transition: background-color 150ms var(--ease-out); }
.nrow:hover { background: color-mix(in srgb, var(--accent) 6%, transparent); }
.nrow.sel { background: color-mix(in srgb, var(--accent) 10%, transparent); box-shadow: inset 3px 0 0 var(--accent); }
.nrow:focus-visible { outline: 1px solid var(--focus); outline-offset: -2px; }
.nrow .nmain { flex: 1; min-width: 0; }
.nrow .nname { font-weight: 600; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nrow .ndesc { margin-top: 2px; color: var(--dim); font-size: 12.5px; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.nrow .chip { margin-top: 1px; }
.pnone { padding: 12px 16px; border-top: 1px solid var(--line); color: var(--dim); font-size: 12.5px; }

.state .acts { margin-top: 16px; display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }

.d-sec { margin-top: 24px; }
.d-sec h3 { margin: 0 0 8px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); }
.d-sec p { margin: 0 0 12px; line-height: 1.6; overflow-wrap: anywhere; }
.d-sec p:last-child { margin-bottom: 0; }
.d-sec p.lead { color: var(--dim); }
.d-sec h4 { margin: 16px 0 6px; font-size: 13px; font-weight: 600; }
.d-sec ul { margin: 0 0 12px; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; }
.d-sec li { position: relative; padding-left: 16px; line-height: 1.55; overflow-wrap: anywhere; }
.d-sec li::before { content: ""; position: absolute; left: 3px; top: .65em; width: 4px; height: 4px; border-radius: 50%; background: var(--accent); }
.d-sec li.sub { margin-left: 16px; }
.d-sec pre { margin: 0 0 12px; padding: 12px; overflow-x: auto; border-radius: 6px; background: color-mix(in srgb, var(--text) 7%, transparent); font-size: 12px; font-family: var(--vscode-editor-font-family, ui-monospace, Menlo, Consolas, monospace); }
.quote { padding: 12px 16px; border-radius: 8px; border-left: 3px solid var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent); color: color-mix(in srgb, var(--text) 85%, transparent); }
.where { display: block; padding: 8px 12px; border-radius: 6px; background: color-mix(in srgb, var(--text) 7%, transparent); font-family: var(--vscode-editor-font-family, ui-monospace, Menlo, Consolas, monospace); font-size: 12px; overflow-wrap: anywhere; }
@media (max-width: 900px) {
  .page { padding: 32px 16px 64px; }
  .bar { position: static; margin: 24px -16px 0; padding: 0 16px; }
  .grid { grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
  .pgrid { columns: 1; }
  .cols { columns: 1; }
}
}
`;

const JS = MOTION_JS + `
(function () {
  var api = acquireVsCodeApi();
  var root = document.getElementById('root');
  var NS = 'http://www.w3.org/2000/svg';
  var ICONS = {
    user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 20c0-4 4-6 8-6s8 2 8 6',
    briefcase: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
    sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
    flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
    link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
    lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 15v2',
    star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
    chat: 'M4 5h16v11H9l-5 4z',
    layers: 'M12 3 3 8l9 5 9-5zM3 13l9 5 9-5',
    spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18',
    folder: 'M3 6h6l2 2h10v11H3z',
    save: 'M5 4h12l2 2v14H5zM8 4v5h7V4M8 20v-6h8v6',
    tool: 'M14 5a4 4 0 0 0-1 5L5 18l1.5 1.5L14.5 11.5A4 4 0 0 0 19 9l-2.5 2.5-2-.5-.5-2L16.5 6A4 4 0 0 0 14 5z',
    ruler: 'M3 9h18v6H3zM7 9v3M11 9v3M15 9v3M19 9v3',
    heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
    close: 'M6 6l12 12M18 6 6 18',
    file: 'M7 3h7l5 5v13H7zM14 3v5h5',
    cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2',
    rows: 'M4 6h16M4 12h16M4 18h16',
    book: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10',
    dots: 'M5 12h.01M12 12h.01M19 12h.01'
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
  // Text parts from the host: { k: 't' | 'b' | 'c', v }. Only textContent is used, so nothing can become markup.
  function fill(el, parts) {
    (parts || []).forEach(function (p) {
      if (p.k === 'b') { el.appendChild(h('strong', '', p.v)); }
      else if (p.k === 'c') { el.appendChild(h('code', '', p.v)); }
      else { el.appendChild(document.createTextNode(p.v)); }
    });
    return el;
  }
  function chip(c) { return c ? h('span', 'chip ' + c.kind, c.label) : null; }

  var init = window.__memoryInitial || {};
  var saved = {}; try { saved = api.getState && api.getState() || {}; } catch (e) { saved = {}; }
  var state = { model: null, tab: init.tab || saved.tab || 'about', sort: init.sort || saved.sort || 'section', q: init.q || '', open: init.open || '', error: '', expanded: {} };
  var els = {};
  function remember() { try { if (api.setState) { api.setState({ tab: state.tab, sort: state.sort }); } } catch (e) { /* ignore */ } }

  function terms() { return state.q.toLowerCase().split(' ').filter(Boolean); }
  function hit(q, ts) { return ts.every(function (t) { return q.indexOf(t) >= 0; }); }

  // What survives the search, per tab.
  function filtered(m) {
    var ts = terms();
    var sections = m.about.sections.map(function (s) { return { s: s, facts: s.facts.filter(function (f) { return hit(f.q, ts); }) }; }).filter(function (x) { return x.facts.length; });
    var cards = m.how.cards.filter(function (c) { return hit(c.q, ts); });
    var projects = m.projects.map(function (p) {
      var all = hit(p.q, ts);
      var notes = p.notes.filter(function (n) { return all || hit(n.q, ts); });
      return { p: p, notes: notes, show: ts.length ? notes.length > 0 : true };
    }).filter(function (x) { return x.show; });
    var nFacts = sections.reduce(function (a, x) { return a + x.facts.length; }, 0);
    var nNotes = projects.reduce(function (a, x) { return a + x.notes.length; }, 0);
    return { sections: sections, cards: cards, projects: projects, counts: { about: nFacts, how: cards.length, projects: ts.length ? nNotes : m.meta.notes } };
  }

  // ---- fact cards
  function factCard(f, timeline) {
    var c = h('div', 'card fact' + (state.open === f.id ? ' sel' : '')); c.tabIndex = 0; c.setAttribute('role', 'button'); c.dataset.id = f.id;
    var left = f.source ? h('span', 'chip ' + f.source.kind, f.source.label) : h('span', '');
    var right = h('span', '', timeline ? f.section : (f.shortDate || ''));
    var text = fill(h('p', 'ftext' + (state.expanded[f.id] ? ' open' : '')), f.parts);
    var more = h('button', 'more', state.expanded[f.id] ? 'less' : 'more'); more.type = 'button'; more.hidden = !state.expanded[f.id];
    more.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var on = !text.classList.contains('open'); text.classList.toggle('open', on); state.expanded[f.id] = on; more.textContent = on ? 'less' : 'more';
    });
    more.addEventListener('keydown', function (ev) { ev.stopPropagation(); });
    add(c, add(h('div', 'ftop'), left, right), text, more);
    wire(c, f.id);
    return c;
  }
  function wire(el, id) {
    el.addEventListener('click', function () { openDetail(id); });
    el.addEventListener('keydown', function (ev) { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === el) { ev.preventDefault(); openDetail(id); } });
  }
  function measure() {
    var all = root.querySelectorAll('.fact .ftext');
    for (var i = 0; i < all.length; i++) {
      var t = all[i];
      if (t.classList.contains('open')) { continue; }
      t.parentNode.querySelector('.more').hidden = !(t.scrollHeight > t.clientHeight + 1);
    }
  }

  function section(icon, title, n) {
    var sec = h('section', 'sec'); var h2 = h('h2'); var sg = h('span', 'sign'); sg.appendChild(svg(icon));
    add(h2, sg, document.createTextNode(title), h('span', 'count', '\\u00B7 ' + n)); sec.appendChild(h2); return sec;
  }

  function aboutBody(m, f) {
    var wrap = h('div');
    if (!m.about.exists) { return emptyState('No MEMORY.md found', 'Looked for ' + m.about.path); }
    if (state.sort === 'time') {
      var list = [];
      f.sections.forEach(function (x) { x.facts.forEach(function (fa, i) { list.push({ f: fa, i: list.length }); }); });
      list.sort(function (a, b) { var da = a.f.date || '', db = b.f.date || ''; return da === db ? a.i - b.i : (da < db ? 1 : -1); });
      var groups = [], cur = null;
      list.forEach(function (x) {
        var key = x.f.date || '';
        if (!cur || cur.key !== key) { cur = { key: key, label: x.f.dayLabel || 'No date', items: [] }; groups.push(cur); }
        cur.items.push(x.f);
      });
      groups.forEach(function (g) {
        var d = h('div', 'day'); add(d, h('span', '', g.label), h('span', 'count', '\\u00B7 ' + g.items.length)); wrap.appendChild(d);
        var grid = h('div', 'grid'); g.items.forEach(function (fa) { grid.appendChild(factCard(fa, true)); }); wrap.appendChild(grid);
      });
      return wrap;
    }
    f.sections.forEach(function (x) {
      var sec = section(x.s.icon, x.s.title, x.facts.length); var grid = h('div', 'grid');
      x.facts.forEach(function (fa) { grid.appendChild(factCard(fa, false)); });
      sec.appendChild(grid); wrap.appendChild(sec);
    });
    return wrap;
  }

  // ---- soul cards
  function soulCard(c) {
    var el = h('div', 'card scard' + (c.hard ? ' hard' : '') + (state.open === c.id ? ' sel' : '')); el.tabIndex = 0; el.setAttribute('role', 'button'); el.dataset.id = c.id;
    var tile = h('span', 'tile'); tile.appendChild(svg(c.icon));
    var titles = add(h('div'), h('div', 'name', c.title));
    if (c.hard) { titles.appendChild(h('div', 'kick', 'A rule that always applies')); }
    add(el, add(h('div', 'top'), tile, titles));
    c.intro.slice(0, 2).forEach(function (p) { el.appendChild(fill(h('p', 'intro'), p)); });
    if (c.bullets.length) {
      var ul = h('ul');
      c.bullets.slice(0, 5).forEach(function (b) { ul.appendChild(fill(h('li', b.sub ? 'sub' : ''), b.parts)); });
      el.appendChild(ul);
      if (c.bullets.length > 5) { el.appendChild(h('div', 'rest', '+ ' + (c.bullets.length - 5) + ' more')); }
    }
    wire(el, c.id);
    return el;
  }
  function howBody(m, cards) {
    var wrap = h('div');
    if (!m.how.exists) { return emptyState('No SOUL.md found', 'Looked for ' + m.how.path); }
    var run = null, last = '\\u0000';
    cards.forEach(function (c) {
      if (c.group !== last) {
        last = c.group;
        var sec = c.group ? section('layers', c.group, 0) : h('section', 'sec');
        if (c.group) { sec.querySelector('.count').remove(); }
        run = h('div', 'cols'); sec.appendChild(run); wrap.appendChild(sec);
      }
      run.appendChild(soulCard(c));
    });
    return wrap;
  }

  // ---- projects
  function noteRow(n) {
    var r = h('button', 'nrow' + (state.open === n.id ? ' sel' : '')); r.type = 'button'; r.dataset.id = n.id;
    var main = add(h('div', 'nmain'), h('div', 'nname', n.name), n.description ? h('div', 'ndesc', n.description) : null);
    add(r, main, h('span', 'chip ' + n.type, n.type));
    r.title = n.name;
    r.addEventListener('click', function () { openDetail(n.id); });
    return r;
  }
  function projectCard(x) {
    var p = x.p;
    var c = h('div', 'card proj');
    var tile = h('span', 'tile'); tile.appendChild(svg('folder'));
    var title = add(h('div', 'ptitle'), h('div', 'pname', p.label), h('div', 'ppath', p.notes.length + (p.notes.length === 1 ? ' note' : ' notes') + (p.updated ? ' \\u00B7 updated ' + p.updated : '')));
    title.title = p.label;
    var head = add(h('div', 'phead'), tile, title);
    if (p.index) {
      var b = h('button', 'link'); b.type = 'button'; b.title = 'Open the memory index of this project'; b.appendChild(svg('book')); b.appendChild(document.createTextNode('Index'));
      b.addEventListener('click', function () { openDetail(p.index.id); }); head.appendChild(b);
    }
    c.appendChild(head);
    if (!x.notes.length) { c.appendChild(h('div', 'pnone', 'No separate notes, only the index.')); }
    x.notes.forEach(function (n) { c.appendChild(noteRow(n)); });
    return c;
  }
  function projectsBody(m, f) {
    if (!m.projects.length) { return emptyState('No project memories yet', 'Notes appear here when a project folder in ~/.claude/projects has a memory folder.'); }
    var g = h('div', 'pgrid');
    f.projects.forEach(function (x) { g.appendChild(projectCard(x)); });
    return g;
  }

  function emptyState(big, small, acts) {
    var st = h('div', 'state'); add(st, h('div', 'big', big), h('div', '', small));
    if (acts && acts.length) { var a = h('div', 'acts'); acts.forEach(function (x) { a.appendChild(x); }); st.appendChild(a); }
    return st;
  }

  // ---- detail drawer
  function detailOf(id) { return state.model && state.model.details ? state.model.details[id] : null; }
  function iconOfId(id) {
    var m = state.model, i, j;
    for (i = 0; i < m.about.sections.length; i++) { for (j = 0; j < m.about.sections[i].facts.length; j++) { if (m.about.sections[i].facts[j].id === id) { return m.about.sections[i].icon; } } }
    for (i = 0; i < m.how.cards.length; i++) { if (m.how.cards[i].id === id) { return m.how.cards[i].icon; } }
    return id.charAt(0) === 'n' || id.charAt(0) === 'i' ? 'book' : 'dots';
  }
  function stat(icon, k, v) {
    var val = h('div', 'v'); if (typeof v === 'string') { val.textContent = v; } else if (v) { val.appendChild(v); }
    return add(h('div', 'stat'), add(h('div', 'k'), svg(icon), document.createTextNode(k)), val);
  }
  function blocks(list) {
    var box = h('div'), ul = null;
    (list || []).forEach(function (b) {
      if (b.k === 'li') { if (!ul) { ul = h('ul'); box.appendChild(ul); } ul.appendChild(fill(h('li', b.sub ? 'sub' : ''), b.parts)); return; }
      ul = null;
      if (b.k === 'h') { box.appendChild(fill(h('h4'), b.parts)); }
      else if (b.k === 'pre') { box.appendChild(h('pre', '', b.text)); }
      else if (b.k === 'lead') { box.appendChild(fill(h('p', 'lead'), b.parts)); }
      else { box.appendChild(fill(h('p'), b.parts)); }
    });
    return box;
  }
  var KINDS = { project: 1, feedback: 1, user: 1, reference: 1, note: 1, hard: 1 };
  function fillDrawer() {
    var d = els.drawer; d.textContent = '';
    var det = state.open ? detailOf(state.open) : null;
    if (!det) { return; }
    var tile = h('span', 'tile'); tile.appendChild(svg(det.chip && det.chip.kind === 'hard' ? 'lock' : iconOfId(state.open)));
    var x = h('button', 'x'); x.type = 'button'; x.title = 'Close (Esc)'; x.setAttribute('aria-label', 'Close'); x.appendChild(svg('close')); x.addEventListener('click', closeDetail);
    var title = add(h('div', 'd-title'), h('h2', '', det.title), h('div', 'd-kick', det.kicker)); title.firstChild.id = 'd-name';
    add(d, add(h('div', 'd-head'), tile, title, x));
    var body = h('div', 'd-body');
    var srcCell = det.chip ? h('span', 'chip ' + det.chip.kind, det.chip.label) : '\\u2014';
    add(body, add(h('div', 'stats'), stat('flag', det.chip && KINDS[det.chip.kind] ? 'Kind' : 'Source', srcCell), stat(det.stat[0] === 'Date' ? 'cal' : det.stat[0] === 'Part of' ? 'layers' : 'clock', det.stat[0], det.stat[1] || '\\u2014')));
    if (det.tag) { add(body, add(h('div', 'd-sec'), h('h3', '', 'Where it came from'), h('div', 'quote', det.tag))); }
    add(body, add(h('div', 'd-sec'), h('h3', '', 'Full text'), blocks(det.blocks)));
    add(body, add(h('div', 'd-sec'), h('h3', '', 'File'), h('code', 'where', det.path + ':' + det.line)));
    var id = state.open;
    var foot = add(h('div', 'd-foot'), btn('primary', det.button || 'Open at line', 'file', function () { api.postMessage({ type: 'openAt', id: id }); }));
    add(d, body, foot);
    d.setAttribute('aria-labelledby', 'd-name');
  }
  function syncDrawer() {
    var on = !!(state.open && detailOf(state.open));
    els.drawer.classList.toggle('on', on); els.scrim.classList.toggle('on', on);
    if (els.page) { if (on) { els.page.setAttribute('inert', ''); } else { els.page.removeAttribute('inert'); } }
  }
  function openDetail(id) { state.open = id; fillDrawer(); syncDrawer(); markSelected(); els.drawer.focus({ preventScroll: true }); }
  function closeDetail() {
    var id = state.open; state.open = ''; syncDrawer(); markSelected();
    var c = id && root.querySelector('[data-id="' + id + '"]');
    if (c) { c.focus({ preventScroll: true }); }
  }
  function markSelected() {
    var all = root.querySelectorAll('[data-id]');
    for (var i = 0; i < all.length; i++) { all[i].classList.toggle('sel', all[i].dataset.id === state.open); }
  }

  // ---- page
  function subline(m) {
    var sub = h('div', 'sub');
    add(sub, h('b', '', String(m.meta.facts)), document.createTextNode(' facts \\u00B7 '), h('b', '', String(m.meta.notes)), document.createTextNode(' project notes'));
    if (m.meta.updatedLabel) { sub.appendChild(document.createTextNode(' \\u00B7 last updated ' + m.meta.updatedLabel)); }
    return sub;
  }
  var TABS = [['about', 'About you', 'user'], ['how', 'How I work', 'heart'], ['projects', 'Projects', 'folder']];
  function setTab(id) { state.tab = id; remember(); renderBody(); var t = els.tabs && els.tabs.querySelector('[data-tab="' + id + '"]'); if (t) { t.focus(); } }
  function tabs() {
    var seg = h('div', 'seg'); seg.setAttribute('role', 'tablist'); seg.setAttribute('aria-label', 'Memory and soul'); els.tabs = seg;
    TABS.forEach(function (t) {
      var b = h('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.tab = t[0];
      add(b, svg(t[2]), document.createTextNode(t[1]), h('span', 'n', ''));
      b.addEventListener('click', function () { setTab(t[0]); });
      b.addEventListener('keydown', function (ev) {
        var i = TABS.findIndex(function (x) { return x[0] === t[0]; });
        if (ev.key === 'ArrowRight') { ev.preventDefault(); setTab(TABS[(i + 1) % 3][0]); }
        if (ev.key === 'ArrowLeft') { ev.preventDefault(); setTab(TABS[(i + 2) % 3][0]); }
      });
      seg.appendChild(b);
    });
    VSC.slide(seg, '[aria-selected="true"]', 'tabs');
    return seg;
  }
  function sortSwitch() {
    var seg = h('div', 'seg small'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Sort facts'); els.sort = seg;
    [['section', 'By section', 'rows'], ['time', 'Timeline', 'clock']].forEach(function (s) {
      var b = h('button'); b.type = 'button'; b.dataset.sort = s[0]; add(b, svg(s[2]), document.createTextNode(s[1]));
      b.addEventListener('click', function () { state.sort = s[0]; remember(); renderBody(); });
      seg.appendChild(b);
    });
    VSC.slide(seg, '[aria-pressed="true"]', 'sort');
    return seg;
  }

  function renderBody() {
    var m = state.model;
    if (!m || !els.holder) { return; }
    els.holder.textContent = '';
    if (!m.ok) { els.holder.appendChild(emptyState('Nothing to read yet', m.message || 'Memory lives in MEMORY.md and SOUL.md.')); syncChrome(null); return; }
    var f = filtered(m);
    syncChrome(f);
    var total = f.counts.about + f.counts.how + f.counts.projects;
    var here = f.counts[state.tab];
    if (terms().length && !here) {
      var acts = [];
      TABS.forEach(function (t) { if (t[0] !== state.tab && f.counts[t[0]]) { acts.push(btn('', f.counts[t[0]] + ' in ' + t[1], t[2], function () { setTab(t[0]); })); } });
      acts.push(btn('', 'Clear search', null, function () { state.q = ''; els.input.value = ''; els.search.classList.remove('has'); renderBody(); }));
      els.holder.appendChild(emptyState('Nothing matches \\u201C' + state.q + '\\u201D' + (total ? ' here' : ''), total ? 'It is in another tab.' : 'Try a shorter word.', acts));
      return;
    }
    var out = state.tab === 'about' ? aboutBody(m, f) : state.tab === 'how' ? howBody(m, f.cards) : projectsBody(m, f);
    els.holder.appendChild(out);
    if (VSC.once('body')) { VSC.stagger(out.querySelectorAll('.card')); }
    markSelected();
    requestAnimationFrame(measure);
  }
  function syncChrome(f) {
    var tb = els.tabs.querySelectorAll('button');
    for (var i = 0; i < tb.length; i++) {
      var id = tb[i].dataset.tab, on = id === state.tab;
      tb[i].setAttribute('aria-selected', on ? 'true' : 'false'); tb[i].tabIndex = on ? 0 : -1;
      tb[i].querySelector('.n').textContent = f ? String(f.counts[id]) : '';
    }
    els.sortWrap.hidden = state.tab !== 'about';
    var sb = els.sort.querySelectorAll('button');
    for (var j = 0; j < sb.length; j++) { sb[j].setAttribute('aria-pressed', sb[j].dataset.sort === state.sort ? 'true' : 'false'); }
  }

  function skeleton() {
    var g = h('div', 'grid'); g.style.marginTop = '32px';
    for (var i = 0; i < 9; i++) { g.appendChild(h('div', 'skel')); }
    return g;
  }

  function render() {
    var m = state.model;
    var page = h('div', 'page'); page.setAttribute('role', 'main'); els.page = page;
    var left = h('div'); left.appendChild(h('h1', '', 'Memory & Soul'));
    if (m && m.ok) { left.appendChild(subline(m)); } else if (!m && !state.error) { left.appendChild(h('div', 'sub', 'Loading\\u2026')); }
    page.appendChild(left);

    var bar = h('div', 'bar'); els.bar = bar;
    var search = h('div', 'search' + (state.q ? ' has' : '')); els.search = search;
    var input = h('input'); input.type = 'text'; input.placeholder = 'Search everything Claude knows'; input.value = state.q; input.setAttribute('aria-label', 'Search memory and soul'); input.spellcheck = false;
    input.addEventListener('input', function () { state.q = input.value; search.classList.toggle('has', !!state.q); renderBody(); });
    input.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && state.q) { ev.stopPropagation(); state.q = ''; input.value = ''; search.classList.remove('has'); renderBody(); } });
    var kbd = h('span', 'kbd', '/');
    var clr = h('button', 'clear'); clr.type = 'button'; clr.title = 'Clear'; clr.setAttribute('aria-label', 'Clear search'); clr.appendChild(svg('close'));
    clr.addEventListener('click', function () { state.q = ''; input.value = ''; search.classList.remove('has'); renderBody(); input.focus(); });
    add(search, svg('search'), input, kbd, clr); els.input = input;
    var sortWrap = h('div'); sortWrap.appendChild(sortSwitch()); els.sortWrap = sortWrap;
    add(bar, search, add(h('div', 'row2'), tabs(), sortWrap));
    page.appendChild(bar);

    var holder = h('div'); els.holder = holder; page.appendChild(holder);
    root.textContent = ''; root.appendChild(page); root.appendChild(els.scrim); root.appendChild(els.drawer);
    if (state.error) { holder.appendChild(add(h('div', 'state err'), h('div', 'big', 'Could not read memory'), h('div', '', state.error))); syncChrome(null); }
    else if (!m) { holder.appendChild(skeleton()); syncChrome(null); }
    else { renderBody(); }
    if (m && state.open && !detailOf(state.open)) { state.open = ''; }
    fillDrawer(); syncDrawer();
  }

  document.addEventListener('keydown', function (ev) {
    var tag = ev.target && ev.target.tagName;
    if (ev.key === 'Escape' && state.open) { ev.preventDefault(); closeDetail(); return; }
    if (ev.key === '/' && tag !== 'INPUT' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !state.open) { ev.preventDefault(); els.input.focus(); els.input.select(); }
  });
  window.addEventListener('scroll', function () { if (els.bar) { els.bar.classList.toggle('stuck', window.scrollY > 8); } }, { passive: true });
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(measure, 120); });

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
function renderMemoryHtml({ nonce, cspSource = "'self'", extraCss = '', preamble = '', title = 'VS claude Memory & Soul', motion = 'rich', glass }) {
	return renderShell({ nonce, cspSource, extraCss, preamble, title, css: CSS, js: JS, motion, glass });
}

module.exports = { renderMemoryHtml, CSS, JS };
