'use strict';
const { MOTION_JS, renderShell } = require('../ui/glassStyles');
// Builds the Focus page. No vscode import: the preview script uses it too.
// The page renders a model from data/focus.js, received by postMessage. Every string goes in as text, never as HTML.
// The page sends back ids only: ready, refresh, done {id}, skip {id}, step {id}, open {id}. It never names a path or a command.
// Look: one calm card, lots of space, a slow "breathing" glow behind it (transform and opacity only), coral only on the primary button and one kicker.

const CSS = `
.stage { overflow-x: clip; min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 48px 32px 72px; }
.wrap { position: relative; width: 100%; max-width: 760px; }
.topline { display: flex; align-items: baseline; justify-content: space-between; gap: 24px; margin: 0 8px 20px; color: var(--dim); font-size: 12px; letter-spacing: .08em; text-transform: uppercase; font-weight: 600; }
.topline .day { font-weight: 400; letter-spacing: .02em; text-transform: none; font-size: 13px; }
.topline .left b { color: var(--text); font-weight: 600; }
.topline .left { text-transform: none; letter-spacing: 0; font-weight: 400; font-size: 13px; }

.breath { position: absolute; z-index: 0; inset: -22% -18%; pointer-events: none; border-radius: 50%;
  background: radial-gradient(closest-side, color-mix(in srgb, var(--accent) 30%, transparent), color-mix(in srgb, var(--accent) 9%, transparent) 55%, transparent 100%);
  opacity: .55; transform: scale(.9); animation: breathe 8s ease-in-out infinite alternate; }
@keyframes breathe { from { transform: scale(.88); opacity: .4; } to { transform: scale(1.06); opacity: .8; } }

.fcard { position: relative; z-index: 1; padding: 64px 64px 40px; background: var(--card); border: 1px solid var(--line); border-radius: var(--r-pop); box-shadow: var(--hl), var(--sh2);
  -webkit-backdrop-filter: var(--bf-in); backdrop-filter: var(--bf-in); }
.fcard.enter { animation: vsc-pop var(--motion-slow) var(--ease) backwards; }
.fcard.out { animation: card-out 200ms var(--ease-exit) forwards; pointer-events: none; }
@keyframes card-out { to { opacity: 0; transform: translateY(-8px) scale(.985); } }
html[data-motion="subtle"] .fcard.enter { animation-name: vsc-fade; }

.cele { position: fixed; inset: 0; z-index: 40; pointer-events: none; }
.cele canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.cele .cnt { position: absolute; left: 50%; top: 20%; transform: translate(-50%, -50%); padding: 14px 28px; border-radius: 999px; font-size: 22px; font-weight: 600; letter-spacing: -0.005em; white-space: nowrap;
  background: var(--pop); border: 1px solid color-mix(in srgb, var(--accent) 50%, var(--line)); box-shadow: var(--hl), var(--sh3), 0 0 48px color-mix(in srgb, var(--accent) 35%, transparent); -webkit-backdrop-filter: var(--bf-pop); backdrop-filter: var(--bf-pop);
  animation: cnt 1300ms var(--ease) forwards; }
.cele .cele-crab { position: absolute; left: 50%; top: 46%; margin-left: -59px; }
.win .win-crab { display: block; width: max-content; margin: 0 auto 20px; }
.cele .cnt b { color: var(--accent-fg); }
@keyframes cnt { 0% { opacity: 0; transform: translate(-50%, -44%) scale(.94); } 18% { opacity: 1; transform: translate(-50%, -50%) scale(1); } 80% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -54%) scale(1); } }
.cele .glow { position: absolute; inset: 0; background: radial-gradient(closest-side at 50% 45%, color-mix(in srgb, var(--accent) 30%, transparent), transparent 70%); animation: glowf 1200ms var(--ease) forwards; }
@keyframes glowf { 0% { opacity: 0; } 25% { opacity: 1; } 100% { opacity: 0; } }
.fcard.slide { animation: slidein 340ms var(--ease) backwards; }
@keyframes slidein { from { opacity: 0; transform: translateX(48px); } to { opacity: 1; transform: none; } }
.kick { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 24px; }
.kick .k { color: var(--accent-fg); font-size: 11px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; margin-right: 4px; }
.fcard h2 { margin: 0; font-size: clamp(26px, 3.6vw, 40px); line-height: 1.22; letter-spacing: -0.015em; font-weight: 600; text-wrap: pretty; overflow-wrap: anywhere; }
.from { margin-top: 16px; color: var(--dim); font-size: 13px; }

.step { margin-top: 32px; padding: 16px 20px; border-left: 3px solid var(--accent); border-radius: 0 var(--r-ctl) var(--r-ctl) 0; background: color-mix(in srgb, var(--accent) 8%, transparent); animation: vsc-rise var(--motion-slow) var(--ease) backwards; }
.step .k { color: var(--accent-fg); font-size: 11px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; }
.step p { margin: 4px 0 0; font-size: 19px; line-height: 1.45; }

.acts { margin-top: 48px; display: flex; flex-direction: column; gap: 12px; }
.btn.go { width: 100%; height: 56px; flex: none; font-size: 16px; border-radius: var(--r-ctl); box-shadow: var(--hl), 0 6px 20px color-mix(in srgb, var(--accent) 28%, transparent); }
.go svg.ic { width: 20px; height: 20px; stroke-width: 2.2; }
.go.ok .tick path { stroke-dasharray: 22; animation: draw 300ms var(--ease) backwards; }
.go[disabled], .alt[disabled] { cursor: default; }
.go.busy { opacity: .92; }
.row3 { display: flex; gap: 12px; }
.btn.alt { flex: 1; height: 44px; }
.alt svg.ic { color: var(--accent-fg); }
.alt.thinking { color: var(--dim); }
.alt.thinking svg.ic { animation: think 1.6s ease-in-out infinite; }
@keyframes think { 0%, 100% { transform: scale(.85); opacity: .5; } 50% { transform: scale(1.15); opacity: 1; } }

.win { text-align: center; padding: 56px 64px 48px; }
.win .ring { width: 72px; height: 72px; margin: 0 auto 24px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--accent-fg); background: color-mix(in srgb, var(--accent) 14%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent); }
.win .ring svg { width: 36px; height: 36px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.win .ring path { stroke-dasharray: 24; stroke-dashoffset: 24; animation: draw 520ms var(--ease) 180ms forwards; }
@keyframes draw { to { stroke-dashoffset: 0; } }
.win h2 { font-size: clamp(26px, 3.4vw, 36px); }
.win .lede { margin: 12px 0 0; color: var(--dim); font-size: 15px; }
.next { margin: 40px auto 0; max-width: 520px; text-align: left; padding: 20px 24px; border: 1px solid var(--line); border-radius: var(--r-card); background: var(--fill); }
.next .k { color: var(--dim); font-size: 11px; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; }
.next p { margin: 8px 0 16px; font-size: 17px; line-height: 1.4; overflow-wrap: anywhere; }
.next .from { margin: -8px 0 16px; }

.sk { height: 320px; border-radius: var(--r-pop); border: 1px solid var(--line); background: linear-gradient(100deg, var(--card) 30%, color-mix(in srgb, var(--text) 8%, var(--card)) 50%, var(--card) 70%) 0 0 / 300% 100%; animation: vsc-shimmer 1.8s linear infinite; }
.fstate { margin-top: 0; }
@media (max-width: 900px) {
  .stage { padding: 24px 16px 48px; justify-content: flex-start; }
  .fcard { padding: 40px 28px 28px; }
  .win { padding: 40px 24px 32px; }
  .row3 { flex-direction: column; }
  .btn.alt { flex: none; }
}
`;

const JS = MOTION_JS + `
(function () {
  var api = acquireVsCodeApi();
  var root = document.getElementById('root');
  var NS = 'http://www.w3.org/2000/svg';
  var ICONS = {
    check: 'M5 12.5l4.5 4.5L19 7.5',
    spark: 'M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2Z',
    skip: 'M5 5l9 7-9 7V5zM19 5v14',
    open: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
    refresh: 'M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5'
  };
  function svg(name, cls) {
    var s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICONS[name]); s.appendChild(p); return s;
  }
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined && text !== null) { e.textContent = String(text); } return e; }
  function add(parent) { for (var i = 1; i < arguments.length; i++) { if (arguments[i]) { parent.appendChild(arguments[i]); } } return parent; }
  function button(cls, icon, label) { var b = h('button', cls); b.type = 'button'; if (icon) { b.appendChild(svg(icon[0], icon[1])); } b.appendChild(h('span', '', label)); return b; }

  var slideNext = false, model = null, shown = '', step = '', busy = false, stepBusy = false, els = {};
  var animate = function () { return VSC.level() !== 'off'; };

  function toast(msg) { VSC.toast(els.toast, msg, 3200); }

  function topline(m) {
    var t = els.top; t.textContent = '';
    var left = h('span', 'left');
    if (m && m.ok && m.state === 'task') {
      var b = h('b', '', m.remaining + (m.remaining === 1 ? ' task' : ' tasks')); add(left, b, document.createTextNode(' left today'));
    } else if (m && m.ok && m.progress && m.progress.total) {
      add(left, h('b', '', m.progress.done + ' of ' + m.progress.total), document.createTextNode(' done today'));
    } else { left.textContent = 'Focus'; }
    add(t, h('span', '', 'Focus'), left);
  }

  // ---- the task card
  function taskCard(m) {
    var t = m.task;
    var c = h('section', 'fcard enter'); c.setAttribute('aria-label', 'The task to do now');
    var kick = h('div', 'kick'); add(kick, h('span', 'k', 'Right now'), t.time ? h('span', 'chip', t.time) : null, t.duration ? h('span', 'chip dim', t.duration) : null);
    if (t.fromClaude) { kick.appendChild(h('span', 'chip claude', 'from Claude')); }
    if (t.claimed) { var cl = h('span', 'chip claude', 'Claude did this, check it'); cl.title = 'An away job reported this task as done. Check it, then tick it yourself.'; kick.appendChild(cl); }
    var title = h('h2', '', t.text);
    var from = t.note ? h('div', 'from', 'From ' + t.note) : null;
    els.step = h('div'); els.stepSlot = els.step;
    var acts = h('div', 'acts');
    els.done = button('btn primary go', ['check', 'tick'], 'Done');
    els.done.addEventListener('click', onDone);
    var row = h('div', 'row3');
    els.stepBtn = button('btn alt', ['spark'], 'Give me step one'); els.stepBtn.addEventListener('click', onStep);
    els.skip = button('btn alt', ['skip'], 'Skip'); els.skip.addEventListener('click', onSkip);
    els.open = button('btn alt', ['open'], 'Open in note'); els.open.addEventListener('click', function () { api.postMessage({ type: 'open', id: shown }); });
    add(row, els.stepBtn, els.skip, els.open); add(acts, els.done, row);
    add(c, kick, title, from, els.step, acts);
    return c;
  }
  function showStep(text) {
    step = text; els.stepSlot.textContent = '';
    var s = h('div', 'step'); s.setAttribute('role', 'status');
    add(s, h('div', 'k', 'First step'), h('p', '', text)); els.stepSlot.appendChild(s);
    els.stepBtn.hidden = true;
  }

  // ---- win and empty cards
  function winCard(m) {
    var c = h('section', 'fcard win enter');
    var ring = h('div', 'ring'); var s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICONS.check); s.appendChild(p); ring.appendChild(s);
    var noplan = m.state === 'noplan';
    var pet = VSC_CRAB.make(noplan ? 'chill' : 'done', 70); pet.classList.add('win-crab'); if (!noplan) { setTimeout(function () { VSC_CRAB.hearts(pet, 5); }, 500); }
    add(c, pet, h('h2', '', noplan ? 'No plan for today yet' : 'Today is done.'),
      h('p', 'lede', noplan ? 'Nothing to start with. Pick one below, or write today’s plan.' : 'Everything on today’s plan is ticked. Take a breath.'));
    if (m.suggestion) {
      var n = h('div', 'next'); n.appendChild(h('div', 'k', noplan ? 'You could start with' : 'If you want one more'));
      n.appendChild(h('p', '', m.suggestion.text));
      if (m.suggestion.note) { n.appendChild(h('div', 'from', 'From ' + m.suggestion.note)); }
      var ob = button('btn', ['open'], 'Open in note'); ob.addEventListener('click', function () { api.postMessage({ type: 'open', id: m.suggestion.id }); });
      n.appendChild(ob); c.appendChild(n);
      els.suggestId = m.suggestion.id;
    }
    return c;
  }

  // ---- states
  function stateCard(big, text, retry) {
    var s = h('div', 'state fstate'); add(s, h('div', 'big', big), h('div', '', text));
    if (retry) { var b = h('button', 'retry'); b.type = 'button'; b.textContent = 'Try again'; b.addEventListener('click', function () { api.postMessage({ type: 'refresh' }); }); s.appendChild(b); }
    return s;
  }
  function place(node, key) { els.slot.textContent = ''; els.slot.appendChild(node); shown = key; }

  function render(m, opts) {
    opts = opts || {};
    model = m;
    if (!m) { els.slot.textContent = ''; els.slot.appendChild(h('div', 'sk')); shown = ''; topline(null); return; }
    topline(m);
    if (!m.ok) {
      els.slot.textContent = '';
      var e = stateCard(m.error === 'no-vault' ? 'No vault found' : 'Could not read your tasks', m.message || 'Something went wrong.', true);
      e.classList.add('err'); els.slot.appendChild(e); shown = ''; return;
    }
    var key = m.state === 'task' ? m.task.id : m.state;
    if (key === shown && els.slot.firstChild && !els.slot.firstChild.classList.contains('state')) { return; }   // same card: leave it (the shown step stays)
    var build = function () {
      step = '';
      var card = m.state === 'task' ? taskCard(m) : winCard(m);
      if (!animate()) { card.classList.remove('enter'); } else if (slideNext && m.state === 'task') { card.classList.remove('enter'); card.classList.add('slide'); }
      slideNext = false;
      place(card, key);
      busy = false; stepBusy = false;
    };
    var old = els.slot.firstChild;
    if (opts.leave && old && old.classList && old.classList.contains('fcard') && animate()) {
      old.classList.add('out'); setTimeout(build, 190);
    } else { build(); }
  }

  // ---- celebration: confetti on a canvas (about 1.2 s), the count, a soft chime
  var audio = null;
  function chime() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) { return; }
      audio = audio || new AC(); if (audio.state === 'suspended') { audio.resume(); }
      var t = audio.currentTime;
      [[880, 0], [1318.5, 0.07]].forEach(function (n) {
        var o = audio.createOscillator(), g = audio.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(n[0], t + n[1]);
        g.gain.setValueAtTime(0.0001, t + n[1]); g.gain.exponentialRampToValueAtTime(0.035, t + n[1] + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + n[1] + 0.22);
        o.connect(g); g.connect(audio.destination); o.start(t + n[1]); o.stop(t + n[1] + 0.25);
      });
    } catch (e) { /* no sound is fine */ }
  }
  var COLORS = ['#D97757', '#E58A6B', '#F4F1EC', '#FFFFFF', '#4A4A4F', '#323235', '#C9623F'];
  function celebrate(m) {
    var box = h('div', 'cele'); box.setAttribute('aria-hidden', 'true');
    var p = m && m.progress && m.progress.total ? m.progress : null;
    var pet = VSC_CRAB.make('testp', 84); pet.classList.add('cele-crab'); setTimeout(function () { VSC_CRAB.hearts(pet, 5); }, 350); VSC_CRAB.rare(pet, 'nice one', 0.4);
    var cnt = h('div', 'cnt'); if (p) { add(cnt, h('b', '', String(p.done)), document.createTextNode(' of ' + p.total + ' today')); } else { cnt.textContent = 'Done'; }
    if (VSC.level() === 'off') { box.appendChild(h('div', 'glow')); box.appendChild(pet); box.appendChild(cnt); document.body.appendChild(box); setTimeout(function () { box.remove(); }, 1300); return; }
    var cv = document.createElement('canvas'); var W = cv.width = window.innerWidth, H = cv.height = window.innerHeight, ctx = cv.getContext('2d');
    var N = 140, parts = [], ox = W / 2, oy = H * 0.5;
    for (var i = 0; i < N; i++) {
      var a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, v = 7 + Math.random() * 11;
      parts.push({ x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, w: 5 + Math.random() * 7, h: 3 + Math.random() * 5, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: COLORS[i % COLORS.length], round: i % 5 === 0 });
    }
    add(box, cv, pet, cnt); document.body.appendChild(box);
    var t0 = null, DUR = 1250;
    function frame(t) {
      if (t0 === null) { t0 = t; }
      var k = (t - t0) / DUR; ctx.clearRect(0, 0, W, H);
      if (k >= 1) { box.remove(); return; }
      var fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      for (var j = 0; j < parts.length; j++) {
        var q = parts[j]; q.vy += 0.42; q.vx *= 0.985; q.x += q.vx; q.y += q.vy; q.r += q.vr;
        ctx.save(); ctx.globalAlpha = fade; ctx.translate(q.x, q.y); ctx.rotate(q.r); ctx.fillStyle = q.c;
        if (q.round) { ctx.beginPath(); ctx.arc(0, 0, q.w / 2, 0, 6.2832); ctx.fill(); } else { ctx.fillRect(-q.w / 2, -q.h / 2, q.w, q.h); }
        ctx.restore();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // ---- actions
  function lock(on) { var all = els.slot.querySelectorAll('button'); for (var i = 0; i < all.length; i++) { all[i].disabled = on; } }
  function onDone() {
    if (busy || !model || model.state !== 'task') { return; }
    busy = true; lock(true); els.done.classList.add('busy', 'ok');
    els.done.lastChild.textContent = 'Done';
    if (model.sounds !== false) { VSC_SOUND.enabled = true; VSC_SOUND.tick(); chime(); }
    api.postMessage({ type: 'done', id: shown });
  }
  function onSkip() {
    if (busy || !model || model.state !== 'task') { return; }
    busy = true; lock(true);
    api.postMessage({ type: 'skip', id: shown });
  }
  function onStep() {
    if (busy || stepBusy || !model || model.state !== 'task') { return; }
    stepBusy = true; els.stepBtn.disabled = true; els.stepBtn.classList.add('thinking'); els.stepBtn.lastChild.textContent = 'Thinking…';
    api.postMessage({ type: 'step', id: shown });
  }

  window.addEventListener('message', function (ev) {
    var m = ev.data; if (!m || typeof m !== 'object') { return; }
    if (m.type === 'model') {
      var wasSkip = m.skipped === true;
            render(m.model, { leave: wasSkip });
      if (wasSkip && m.model && m.model.wrapped) { toast('That was the last one. Back to the first.'); }
      return;
    }
    if (m.type === 'doneResult') {
      if (m.ok) {
        celebrate(m.model);
        var after = function () { slideNext = true; render(m.model, { leave: true }); };
        setTimeout(after, animate() ? 1000 : 1300);
      } else {
        toast(m.message || 'Could not tick that one.');
        busy = false; if (m.model) { shown = ''; render(m.model, {}); }
      }
      return;
    }
    if (m.type === 'stepResult') {
      if (m.id !== shown) { return; }
      stepBusy = false;
      if (m.ok && m.step) { showStep(m.step); }
      else {
        els.stepBtn.disabled = false; els.stepBtn.classList.remove('thinking'); els.stepBtn.lastChild.textContent = 'Give me step one';
        toast(m.message || 'No step this time.');
      }
    }
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !busy) { api.postMessage({ type: 'refresh' }); } });

  // ---- shell
  els.stage = h('div', 'stage'); els.wrap = h('div', 'wrap');
  els.top = h('div', 'topline'); els.slot = h('div', 'slot'); els.breath = h('div', 'breath'); els.breath.setAttribute('aria-hidden', 'true');
  add(els.wrap, els.breath, els.top, els.slot); els.stage.appendChild(els.wrap);
  els.toast = h('div', 'toast'); els.toast.setAttribute('role', 'status'); els.toast.setAttribute('aria-live', 'polite');
  add(root, els.stage, els.toast);
  render(null);
  api.postMessage({ type: 'ready' });
})();
`;

function renderFocusHtml({ nonce, cspSource = "'self'", extraCss = '', preamble = '', title = 'VS claude Focus', motion = 'rich', glass } = {}) {
	return renderShell({ nonce, cspSource, extraCss, preamble, title, css: CSS, js: JS, motion, glass });
}

module.exports = { renderFocusHtml, CSS, JS };
