'use strict';
const { MOTION_JS, renderShell } = require('../ui/glassStyles');
// Builds the Sessions screen. No vscode import: the preview script uses it too.
// The page renders a view-model (see data/sessionIndex.js) received by postMessage. Every string goes in as text, never as HTML.
// The page only ever sends a session ID back; the extension host resolves the file and folder from its last model.

const CSS = `
.toolbar { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
.toolbar .search { flex: 1 1 320px; }
.switch { display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 4px; border: 0; border-radius: 6px; background: transparent; color: var(--dim); cursor: pointer; font-size: 12px; }
.switch:hover { color: var(--text); }
.switch .track { position: relative; width: 28px; height: 16px; border-radius: 999px; border: 1px solid var(--line); transition: background-color var(--motion-base) var(--ease), border-color var(--motion-base) var(--ease); }
.switch .track::after { content: ''; position: absolute; top: 2px; left: 2px; width: 10px; height: 10px; border-radius: 50%; background: var(--dim); transition: transform 150ms var(--ease-out), background-color 150ms var(--ease-out); }
.switch[aria-checked="true"] .track { background: color-mix(in srgb, var(--accent) 25%, transparent); border-color: var(--accent); }
.switch[aria-checked="true"] .track::after { transform: translateX(12px); background: var(--accent); }
.switch:focus-visible { outline: 1px solid var(--focus); outline-offset: 2px; }
.tc.more { color: var(--dim); }
.tc .p { max-width: 190px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.rows { display: grid; grid-template-columns: repeat(auto-fill, minmax(480px, 1fr)); gap: 12px; }
.row { position: relative; isolation: isolate; display: grid; grid-template-columns: 32px minmax(0, 1fr); column-gap: 12px; padding: 16px; background: var(--card); border: 1px solid var(--line); border-radius: var(--r-card); box-shadow: var(--hl), var(--sh1); text-align: left;
  transition: transform var(--motion-base) var(--ease), border-color var(--motion-base) var(--ease), background-color var(--motion-base) var(--ease); }
.row.sel { border-color: var(--accent); box-shadow: var(--hl), var(--sh1), inset 3px 0 0 var(--accent); background: color-mix(in srgb, var(--accent) 9%, var(--card)); }
.row .main { min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.row .l1 { display: flex; align-items: center; gap: 12px; min-width: 0; min-height: 32px; margin-top: -4px; }
.row .name { flex: 1; min-width: 0; font-weight: 600; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pchip { flex: none; display: inline-flex; align-items: center; gap: 4px; max-width: 200px; padding: 0 8px; line-height: 20px; border-radius: 999px; font-size: 11px; color: var(--text);
  background: color-mix(in srgb, var(--accent) 12%, transparent); }
.pchip svg.ic { width: 11px; height: 11px; color: var(--accent-fg); }
.pchip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row .prev { margin: 0; color: color-mix(in srgb, var(--text) 80%, transparent); font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row .prev.hit { padding-left: 8px; border-left: 2px solid var(--accent); }
.row .prev.none { color: var(--dim); font-style: italic; }
.row .meta { margin-top: 4px; display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--dim); font-size: 11.5px; }
.row .meta .msgs { color: var(--text); opacity: .8; }
.row.empty { opacity: .72; }
mark { background: color-mix(in srgb, var(--accent) 35%, transparent); color: inherit; border-radius: 2px; padding: 0 1px; }

.d-sec .sub2 { margin: 0 0 8px; color: var(--dim); font-size: 12px; }
.msglist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.msglist li { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 8px; padding: 6px 8px; margin: 0 -8px; border-radius: 6px; font-size: 12.5px; line-height: 1.5; }
.msglist li.hit { background: color-mix(in srgb, var(--accent) 10%, transparent); }
.msglist .t { color: var(--dim); font-size: 11.5px; padding-top: 1px; white-space: nowrap; }
.msglist .x2 { overflow-wrap: anywhere; color: color-mix(in srgb, var(--text) 88%, transparent); }
.msglist .none { display: block; color: var(--dim); font-style: italic; }
.tools { display: flex; flex-direction: column; gap: 8px; }
.tool { display: grid; grid-template-columns: 112px minmax(0, 1fr) 32px; align-items: center; gap: 12px; font-size: 12px; }
.tool .tn { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tool .bar2 { height: 6px; border-radius: 999px; background: color-mix(in srgb, var(--text) 8%, transparent); overflow: hidden; }
.tool .bar2 i { display: block; height: 100%; border-radius: 999px; background: var(--accent); }
.tool .tc2 { text-align: right; color: var(--dim); }
.d-foot { flex-wrap: wrap; }
.d-foot .btn.primary { flex: 1 1 100%; }
.d-foot .btn:not(.primary) { flex: 1 1 0; padding: 0 8px; }
.note { flex: 1 1 100%; font-size: 12px; color: var(--dim); }
.note.err { color: var(--vscode-errorForeground); }
.d-title .d-topic { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; letter-spacing: .04em; text-transform: none; }
@media (max-width: 900px) {
  .rows { grid-template-columns: 1fr; }
}
}
`;

const JS = MOTION_JS + String.raw`
(function () {
  var api = acquireVsCodeApi();
  var root = document.getElementById('root');
  var NS = 'http://www.w3.org/2000/svg';
  var ICONS = {
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
    chat: 'M4 5h16v11H10l-5 4v-4H4z',
    close: 'M6 6l12 12M18 6 6 18',
    folder: 'M3 6h6l2 2h10v11H3z',
    cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5',
    history: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4M12 8v4l3 2',
    grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    terminal: 'M4 5h16v14H4zM8 10l3 2-3 2M13 15h3',
    copy: 'M9 9h10v10H9zM5 15V5h10',
    file: 'M7 3h7l5 5v13H7zM14 3v5h5',
    users: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 2.7-5 6-5s6 2 6 5M16 5.5a3 3 0 0 1 0 5.5M18 15c2 .6 3 2.2 3 5',
    bolt: 'M13 3 5 13h6l-1 8 8-10h-6z'
  };
  var GROUPS = [['today', 'Today', 'sun'], ['yesterday', 'Yesterday', 'clock'], ['week', 'This week', 'cal'], ['earlier', 'Earlier', 'history']];
  var MAX_CHIPS = 8;

  function svg(name) {
    var s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICONS[name] || ICONS.chat); s.appendChild(p); return s;
  }
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined && text !== null) { e.textContent = String(text); } return e; }
  function add(parent) { for (var i = 1; i < arguments.length; i++) { if (arguments[i]) { parent.appendChild(arguments[i]); } } return parent; }
  function btn(cls, label, icon, fn) {
    var b = h('button', 'btn ' + cls); b.type = 'button'; if (icon) { b.appendChild(svg(icon)); } b.appendChild(document.createTextNode(label)); b.addEventListener('click', fn); return b;
  }

  var init = window.__sessionsInitial || {};
  var state = { model: null, q: init.q || '', project: init.project || '', showEmpty: !!init.showEmpty, open: init.open || '', error: '', allChips: !!init.allChips, note: null };
  var els = {};

  /* ----- search ----- */
  function terms() { return state.q.toLowerCase().split(/\s+/).filter(Boolean); }
  function esc(s) { return s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&'); }
  function hay(s) {
    if (!s._hay) { s._hay = (s.title + ' ' + s.project + ' ' + s.msgs.map(function (m) { return m.text; }).join(' ')).toLowerCase(); }
    return s._hay;
  }
  function matches(s, ts) { if (!ts.length) { return true; } var t = hay(s); return ts.every(function (x) { return t.indexOf(x) >= 0; }); }
  function hasAny(text, ts) { var l = text.toLowerCase(); return ts.some(function (x) { return l.indexOf(x) >= 0; }); }
  /** Appends text to parent, with matching words wrapped in <mark>. */
  function mark(parent, text, ts) {
    if (!ts.length) { parent.appendChild(document.createTextNode(text)); return parent; }
    var re = new RegExp('(' + ts.map(esc).join('|') + ')', 'gi'); var last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) { parent.appendChild(document.createTextNode(text.slice(last, m.index))); }
      parent.appendChild(h('mark', '', m[0])); last = m.index + m[0].length;
      if (m[0].length === 0) { re.lastIndex++; }
    }
    if (last < text.length) { parent.appendChild(document.createTextNode(text.slice(last))); }
    return parent;
  }
  /** The first of his messages that contains a search word, cut around the hit. */
  function snippet(s, ts) {
    if (!ts.length) { return null; }
    for (var i = 0; i < s.msgs.length; i++) {
      var t = s.msgs[i].text; var l = t.toLowerCase(); var at = -1;
      for (var j = 0; j < ts.length; j++) { var k = l.indexOf(ts[j]); if (k >= 0 && (at < 0 || k < at)) { at = k; } }
      if (at >= 0) { return at > 50 ? '…' + t.slice(at - 40) : t; }
    }
    return null;
  }

  function visible() {
    var m = state.model, ts = terms();
    return m.sessions.filter(function (s) {
      if (s.empty && !state.showEmpty) { return false; }
      if (state.project && s.projectId !== state.project) { return false; }
      return matches(s, ts);
    });
  }
  function findSession(id) {
    if (!state.model) { return null; }
    for (var i = 0; i < state.model.sessions.length; i++) { if (state.model.sessions[i].id === id) { return state.model.sessions[i]; } }
    return null;
  }

  /* ----- rows ----- */
  function row(s, ts) {
    var c = h('div', 'row' + (state.open === s.id ? ' sel' : '') + (s.empty ? ' empty' : '')); c.tabIndex = 0; c.setAttribute('role', 'button'); c.dataset.id = s.id;
    var tile = h('span', 'tile'); tile.appendChild(svg('chat'));
    var name = h('span', 'name'); mark(name, s.title, ts);
    var chip = h('span', 'pchip'); chip.title = s.cwd; add(chip, svg('folder'), h('span', '', s.project));
    var snip = snippet(s, ts);
    var prev = h('p', 'prev' + (snip ? ' hit' : '') + (!snip && !s.preview ? ' none' : ''));
    if (snip) { mark(prev, snip, ts); } else if (s.preview) { mark(prev, s.preview, ts); } else { prev.textContent = 'No messages from you'; }
    var meta = h('div', 'meta'); add(meta, h('span', '', s.time), h('span', '', s.duration), h('span', 'msgs', s.messages + (s.messages === 1 ? ' message' : ' messages')));
    add(c, tile, add(h('div', 'main'), add(h('div', 'l1'), name, chip), prev, meta));
    c.title = s.title;
    c.addEventListener('click', function () { openDetail(s.id); });
    c.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openDetail(s.id); } });
    return c;
  }

  /* ----- detail ----- */
  function stat(k, v, small) {
    var val = h('div', 'v', v); if (small) { val.appendChild(document.createTextNode(' ')); val.appendChild(h('small', '', small)); }
    return add(h('div', 'stat'), add(h('div', 'k'), document.createTextNode(k)), val);
  }
  function fillDrawer() {
    var d = els.drawer; d.textContent = '';
    var s = state.open ? findSession(state.open) : null;
    if (!s) { return; }
    var ts = terms();
    var tile = h('span', 'tile'); tile.appendChild(svg('chat'));
    var x = h('button', 'x'); x.type = 'button'; x.title = 'Close (Esc)'; x.setAttribute('aria-label', 'Close'); x.appendChild(svg('close')); x.addEventListener('click', closeDetail);
    var topic = h('div', 'd-topic', s.project); topic.title = s.cwd;
    var title = add(h('div', 'd-title'), h('h2', '', s.title), topic); title.firstChild.id = 'd-name';
    add(d, add(h('div', 'd-head'), tile, title, x));
    var body = h('div', 'd-body');
    add(body, add(h('div', 'stats'),
      stat('Started', s.start), stat('Last message', s.end),
      stat('Duration', s.duration), stat('Messages', String(s.users), 'from you · ' + s.assistants + ' from Claude')));
    var ms = h('div', 'd-sec'); ms.appendChild(h('h3', '', 'Your messages'));
    var ul = h('ul', 'msglist');
    if (!s.msgs.length) { ul.appendChild(add(h('li'), h('span', 'none', 'No messages from you in this session.'))); }
    s.msgs.forEach(function (m) {
      var li = h('li', hasAny(m.text, ts) ? 'hit' : ''); var t = h('span', 't', m.t); var tx = h('span', 'x2'); mark(tx, m.text, ts); add(li, t, tx); ul.appendChild(li);
    });
    ms.appendChild(ul);
    if (s.more > 0) { ms.appendChild(h('p', 'sub2', '+ ' + s.more + ' more messages not shown. Open the summary to read them.')); }
    body.appendChild(ms);
    if (s.tools.length) {
      var top = s.tools[0].count; var tl = h('div', 'tools');
      s.tools.forEach(function (t) {
        var fill = h('i'); fill.style.width = Math.max(4, Math.round(t.count / top * 100)) + '%';
        tl.appendChild(add(h('div', 'tool'), h('span', 'tn', t.name), add(h('div', 'bar2'), fill), h('span', 'tc2', t.count + '×')));
      });
      body.appendChild(add(h('div', 'd-sec'), h('h3', '', 'Tools used most'), tl));
    }
    var id = s.id;
    var foot = h('div', 'd-foot');
    var note = h('div', 'note' + (state.note && !state.note.ok ? ' err' : ''), state.note && state.note.id === id ? state.note.message : '');
    note.setAttribute('role', 'status'); note.setAttribute('aria-live', 'polite'); els.note = note;
    if (!note.textContent) { note.style.display = 'none'; }
    var copyBtn = btn('', 'Copy resume command', 'copy', function () {
      api.postMessage({ type: 'copyResume', id: id });
      copyBtn.lastChild.textContent = 'Copied'; setTimeout(function () { if (copyBtn.lastChild) { copyBtn.lastChild.textContent = 'Copy resume command'; } }, 1500);
    });
    add(foot, note,
      btn('primary', 'Resume in terminal', 'terminal', function () { state.note = null; note.style.display = 'none'; api.postMessage({ type: 'resume', id: id }); }),
      copyBtn,
      btn('', 'Open summary', 'file', function () { api.postMessage({ type: 'openSummary', id: id }); }));
    add(d, body, foot);
    d.setAttribute('aria-labelledby', 'd-name');
  }
  function syncDrawer() {
    var on = !!(state.open && findSession(state.open));
    els.drawer.classList.toggle('on', on); els.scrim.classList.toggle('on', on);
    if (els.page) { if (on) { els.page.setAttribute('inert', ''); } else { els.page.removeAttribute('inert'); } }
  }
  function openDetail(id) { state.open = id; state.note = null; fillDrawer(); syncDrawer(); markSelected(); els.drawer.focus({ preventScroll: true }); }
  function closeDetail() {
    var id = state.open; state.open = ''; syncDrawer(); markSelected();
    var c = id && root.querySelector('.row[data-id="' + id + '"]');
    if (c) { c.focus({ preventScroll: true }); }
  }
  function markSelected() {
    var all = root.querySelectorAll('.row');
    for (var i = 0; i < all.length; i++) { all[i].classList.toggle('sel', all[i].dataset.id === state.open); }
  }

  /* ----- chips and list ----- */
  function chip(id, label, title, n, on) {
    var c = h('button', 'tc'); c.type = 'button'; c.setAttribute('aria-pressed', on ? 'true' : 'false'); c.dataset.id = id;
    if (title) { c.title = title; }
    add(c, id ? svg('folder') : svg('grid'), h('span', 'p', label), h('span', 'n', n));
    c.addEventListener('click', function () { state.project = on ? '' : id; renderBody(); var again = els.bar.querySelector('.tc[data-id="' + id + '"]'); if (again) { again.focus(); } });
    return c;
  }
  function chipsRow(m, ts) {
    var wrap = h('div', 'chips');
    var counts = {}; var total = 0;
    m.sessions.forEach(function (s) {
      if (s.empty && !state.showEmpty) { return; }
      if (!matches(s, ts)) { return; }
      counts[s.projectId] = (counts[s.projectId] || 0) + 1; total++;
    });
    wrap.appendChild(chip('', 'All', '', total, !state.project));
    var list = m.projects.filter(function (p) { return counts[p.id] || p.id === state.project; });
    var shown = state.allChips ? list : list.slice(0, MAX_CHIPS);
    if (state.project && shown.every(function (p) { return p.id !== state.project; })) { shown = shown.concat(list.filter(function (p) { return p.id === state.project; })); }
    shown.forEach(function (p) { wrap.appendChild(chip(p.id, p.label, p.full, counts[p.id] || 0, state.project === p.id)); });
    if (list.length > MAX_CHIPS) {
      var more = h('button', 'tc more', state.allChips ? 'Show fewer' : '+ ' + (list.length - MAX_CHIPS) + ' more'); more.type = 'button';
      more.addEventListener('click', function () { state.allChips = !state.allChips; renderBody(); var again = els.bar.querySelector('.tc.more'); if (again) { again.focus(); } });
      wrap.appendChild(more);
    }
    return wrap;
  }
  function results(m, ts) {
    var wrap = h('div', 'results');
    var list = visible();
    GROUPS.forEach(function (g) {
      var items = list.filter(function (s) { return s.group === g[0]; });
      if (!items.length) { return; }
      var sec = h('section', 'sec'); var h2 = h('h2'); var sg = h('span', 'sign'); sg.appendChild(svg(g[2]));
      add(h2, sg, document.createTextNode(g[1]), h('span', 'count', '· ' + items.length)); sec.appendChild(h2);
      var rows = h('div', 'rows'); items.forEach(function (s) { rows.appendChild(row(s, ts)); }); sec.appendChild(rows); wrap.appendChild(sec);
    });
    if (!list.length) {
      var st = h('div', 'state');
      var onlyEmpty = !state.showEmpty && !state.q && !state.project && m.meta.empty > 0 && m.meta.sessions === 0;
      if (onlyEmpty) {
        add(st, h('div', 'big', 'Only empty sessions so far'), h('div', '', m.meta.empty + ' sessions have no messages from you.'));
        st.appendChild(btn('', 'Show empty sessions', null, function () { state.showEmpty = true; render(); }));
      } else {
        add(st, h('div', 'big', state.q ? 'No sessions match “' + state.q + '”' : 'No sessions here'), h('div', '', 'Try a shorter word, or pick another project.'));
        st.appendChild(btn('', 'Clear filters', null, function () { state.q = ''; state.project = ''; els.input.value = ''; els.search.classList.remove('has'); renderBody(); }));
      }
      wrap.appendChild(st);
    }
    return wrap;
  }

  function subline(m) {
    var sub = h('div', 'sub');
    add(sub, h('b', '', String(m.meta.sessions)), document.createTextNode(' sessions · '), h('b', '', String(m.meta.projects)), document.createTextNode(' projects · '),
      h('b', '', String(m.meta.thisWeek)), document.createTextNode(' this week'));
    if (m.loading && m.progress) { sub.appendChild(document.createTextNode(' · reading ' + m.progress.done + ' of ' + m.progress.total + '…')); }
    return sub;
  }
  function skeleton(label) {
    var w = h('div'); w.style.marginTop = '32px';
    if (label) { var l = h('div', 'sub', label); l.style.marginBottom = '16px'; w.appendChild(l); }
    var g = h('div', 'rows');
    for (var i = 0; i < 8; i++) { var s = h('div', 'skel'); s.style.minHeight = '112px'; g.appendChild(s); }
    w.appendChild(g); return w;
  }

  function ready() { return state.model && state.model.ok && (state.model.sessions.length > 0); }

  function render() {
    var keep = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.id : '';
    var m = state.model;
    var page = h('div', 'page'); page.setAttribute('role', 'main'); els.page = page;
    var head = h('div', 'head'); var left = h('div'); left.appendChild(h('h1', '', 'Sessions'));
    if (ready()) { left.appendChild(subline(m)); }
    else if (!state.error && (!m || m.loading)) { left.appendChild(h('div', 'sub', 'Reading your sessions…')); }
    head.appendChild(left); page.appendChild(head);

    var bar = h('div', 'bar'); els.bar = bar;
    var tb = h('div', 'toolbar');
    var search = h('div', 'search' + (state.q ? ' has' : '')); els.search = search;
    var input = h('input'); input.type = 'text'; input.placeholder = 'Search titles and your messages'; input.value = state.q; input.setAttribute('aria-label', 'Search sessions'); input.spellcheck = false;
    input.addEventListener('input', function () { state.q = input.value; search.classList.toggle('has', !!state.q); renderBody(); });
    input.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && state.q) { ev.stopPropagation(); state.q = ''; input.value = ''; search.classList.remove('has'); renderBody(); } });
    var kbd = h('span', 'kbd', '/');
    var clr = h('button', 'clear'); clr.type = 'button'; clr.title = 'Clear'; clr.setAttribute('aria-label', 'Clear search'); clr.appendChild(svg('close'));
    clr.addEventListener('click', function () { state.q = ''; input.value = ''; search.classList.remove('has'); renderBody(); input.focus(); });
    add(search, svg('search'), input, kbd, clr); els.input = input; tb.appendChild(search);
    if (m && m.ok && m.meta.empty > 0) {
      var sw = h('button', 'switch'); sw.type = 'button'; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', state.showEmpty ? 'true' : 'false');
      add(sw, h('span', 'track'), document.createTextNode('Show empty sessions (' + m.meta.empty + ')'));
      sw.addEventListener('click', function () { state.showEmpty = !state.showEmpty; sw.setAttribute('aria-checked', state.showEmpty ? 'true' : 'false'); renderBody(); });
      tb.appendChild(sw);
    }
    bar.appendChild(tb); page.appendChild(bar);

    var holder = h('div'); els.holder = holder; page.appendChild(holder);
    if (state.error) {
      var e = h('div', 'state err'); add(e, h('div', 'big', 'Could not read the sessions'), h('div', '', state.error)); holder.appendChild(e);
    } else if (!m || (m.loading && !m.sessions.length)) {
      holder.appendChild(skeleton(m && m.progress ? 'Reading ' + m.progress.done + ' of ' + m.progress.total + ' sessions…' : ''));
    } else if (!m.ok || (!m.sessions.length)) {
      var em = h('div', 'state'); add(em, h('div', 'big', m.message || 'No sessions found in ~/.claude/projects'), h('div', '', 'Sessions appear here after you use Claude Code in a folder.')); holder.appendChild(em);
    } else { fillBody(); }

    root.textContent = ''; root.appendChild(page); root.appendChild(els.scrim); root.appendChild(els.drawer);
    fillDrawer(); syncDrawer();
    if (keep) { var c = root.querySelector('.row[data-id="' + keep + '"]'); if (c) { c.focus({ preventScroll: true }); } }
  }
  function fillBody() {
    var ts = terms();
    var old = els.bar.querySelector('.chips'); if (old) { old.remove(); }
    els.bar.appendChild(chipsRow(state.model, ts));
    var res = results(state.model, ts);
    els.holder.textContent = ''; els.holder.appendChild(res);
    VSC.slide(els.bar.querySelector('.chips'), '.tc[aria-pressed="true"]', 'chips');
    if (VSC.once('rows')) { VSC.stagger(res.querySelectorAll('.row')); }
  }
  function renderBody() { if (ready()) { fillBody(); markSelected(); if (state.open) { fillDrawer(); } } }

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
    if (d.type === 'resumeResult') {
      state.note = { id: d.id, ok: !!d.ok, message: String(d.message || '') };
      if (els.note && state.open === d.id) { els.note.textContent = state.note.message; els.note.className = 'note' + (d.ok ? '' : ' err'); els.note.style.display = state.note.message ? '' : 'none'; }
    }
  });
  render();
  api.postMessage({ type: 'ready' });
})();
`;

/**
 * @param {{nonce: string, cspSource?: string, extraCss?: string, preamble?: string, title?: string}} o
 * preamble: extra script (preview only) that runs before the page script and may define acquireVsCodeApi.
 */
function renderSessionsHtml({ nonce, cspSource = "'self'", extraCss = '', preamble = '', title = 'VS claude Sessions', motion = 'rich', glass }) {
	return renderShell({ nonce, cspSource, extraCss, preamble, title, css: CSS, js: JS, motion, glass });
}

module.exports = { renderSessionsHtml, CSS, JS };
