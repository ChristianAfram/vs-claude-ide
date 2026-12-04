'use strict';
// The VS claude mascot: the crab of crab-buddy (https://github.com/pvjbuilds/crab-buddy, MIT, Copyright (c) 2026 pvjbuilds;
// licence text in THIRD_PARTY_NOTICES), 31 moods and 122 animated takes, ported to plain JS in ./clawd/art.js and ./clawd/moods.js.
// This file lives in the cockpit extension and is not part of the
// Graphite Glass theme pack (extensions/graphite-glass).
// renderShell (glassStyles.js) puts CRAB_CSS and CRAB_JS into every cockpit page, so any page can call window.VSC_CRAB:
//   VSC_CRAB.make(pose, px)          -> <span class="vcrab"> with the crab. pose: chill | wave | dance | work | sleep | done, or any mood
//                                       name of crab-buddy (idle think read build test testp web sub ask doze ...). px is the width of the crab's body area.
//   VSC_CRAB.pose(el, pose)          -> change the pose/mood of a crab made here (nothing happens when it is already that one, so a poll never restarts the animation)
//   VSC_CRAB.forTool(tool, command)  -> the mood for a Claude Code tool call (Read -> read, Edit -> build, Bash test -> test, WebFetch -> web, Task -> sub, AskUserQuestion -> ask)
//   VSC_CRAB.empty(text, pose)       -> a centred empty state: crab plus one line
//   VSC_CRAB.say(el, text, ms)       -> a short speech bubble next to the crab, gone after ms (default 2600)
//   VSC_CRAB.rare(el, text, p)       -> say() with probability p (default 0.3): the crab speaks rarely
//   VSC_CRAB.hearts(el, n)           -> a small burst of hearts over the crab
//   VSC_CRAB.corner(pose)            -> the crab pinned to the lower right corner of the page; returns the element
//   VSC_CRAB.firstToday()            -> true once per calendar day per webview (localStorage; false when storage is not available)
// Every take is an SVG image (<img src="data:image/svg+xml,...">) that carries its own <style>, so the page CSP (nonce styles only) is
// untouched and takes cannot clash. Press or click any crab: it squashes, hearts rise, sometimes it speaks.
// Reduced motion (prefers-reduced-motion, vsClaude.motion "off") shows the first frame; a hidden webview drops the images so nothing animates unseen.

const fs = require('fs');
const path = require('path');
const art = require('./clawd/art');
const moods = require('./clawd/moods');

const read = (f) => fs.readFileSync(path.join(__dirname, 'clawd', f), 'utf8');
const wrap = (src) => '(function(){var module={exports:{}};' + src + '\nreturn module.exports;})()';

// Kept for callers that want one still markup (tests, tooling): the crab in its first idle frame.
function crabSvg() { return art.crabArt('idle', 0); }

const CRAB_CSS = `
.vcrab { display: inline-block; position: relative; line-height: 0; user-select: none; transform-origin: 50% 100%; }
.vcrab-svg { display: block; overflow: visible; pointer-events: none; }
.vcrab.squash { animation: vcrab-squash .46s ease-out; }
@keyframes vcrab-squash { 0% { transform: scale(1, 1); } 30% { transform: scale(1.16, .78); } 62% { transform: scale(.94, 1.1); } 100% { transform: scale(1, 1); } }
.vcrab-heart { position: absolute; left: 50%; bottom: 62%; width: 14px; height: 12px; margin-left: -7px; opacity: 0; pointer-events: none; }
.vcrab-heart svg { display: block; width: 100%; height: 100%; }
.vcrab-heart.h0 { animation: vcrab-h0 1s ease-out forwards; } .vcrab-heart.h1 { animation: vcrab-h1 1.1s ease-out .08s forwards; }
.vcrab-heart.h2 { animation: vcrab-h2 1.05s ease-out .16s forwards; } .vcrab-heart.h3 { animation: vcrab-h3 1.15s ease-out .04s forwards; }
.vcrab-heart.h4 { animation: vcrab-h4 1.1s ease-out .2s forwards; }
@keyframes vcrab-h0 { 0% { opacity: 0; transform: translate(0, 4px) scale(.6); } 20% { opacity: 1; } 100% { opacity: 0; transform: translate(-14px, -30px) scale(1); } }
@keyframes vcrab-h1 { 0% { opacity: 0; transform: translate(0, 4px) scale(.6); } 20% { opacity: 1; } 100% { opacity: 0; transform: translate(0, -38px) scale(1.15); } }
@keyframes vcrab-h2 { 0% { opacity: 0; transform: translate(0, 4px) scale(.6); } 20% { opacity: 1; } 100% { opacity: 0; transform: translate(15px, -28px) scale(.95); } }
@keyframes vcrab-h3 { 0% { opacity: 0; transform: translate(0, 4px) scale(.6); } 20% { opacity: 1; } 100% { opacity: 0; transform: translate(-26px, -20px) scale(.8); } }
@keyframes vcrab-h4 { 0% { opacity: 0; transform: translate(0, 4px) scale(.6); } 20% { opacity: 1; } 100% { opacity: 0; transform: translate(27px, -22px) scale(.8); } }
.vcrab-empty { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 24px 8px; color: var(--dim); text-align: center; }
.vcrab-empty .vcrab-line { font-size: 13px; }
.vcrab-bubble { position: absolute; left: 100%; bottom: 70%; margin-left: 4px; padding: 3px 9px; line-height: 1.4; white-space: nowrap; font-size: 12px; color: var(--text);
  background: var(--pop); border: 1px solid var(--line); border-radius: 10px 10px 10px 2px; box-shadow: var(--sh1); pointer-events: none; opacity: 0; transform: translateY(4px) scale(.96); transition: opacity 180ms var(--ease, ease), transform 180ms var(--ease, ease); z-index: 6; }
.vcrab-bubble.on { opacity: 1; transform: none; }
.vcrab-corner { position: fixed; right: 20px; bottom: 16px; z-index: 5; }
.vcrab-corner .vcrab-bubble { left: auto; right: 100%; margin: 0 4px 0 0; border-radius: 10px 10px 2px 10px; }
@media (prefers-reduced-motion: reduce) { .vcrab, .vcrab-heart, .vcrab-bubble { animation: none !important; transition: none !important; } }
html[data-motion="off"] .vcrab, html[data-motion="off"] .vcrab-heart, html[data-motion="off"] .vcrab-bubble { animation: none !important; transition: none !important; }
`;

// The page runtime. It is written as a real function (so it can be read and linted) and sent into the page as source text,
// together with the two ported modules: runtime(ART, MOODS) runs in the webview.
function runtime(ART, MOODS) {
	var K = 1.4;                    // the crab's art has room for props around it; the image is K times the asked width
	var LEGACY = { chill: ['idle', 0], wave: ['done', 1], dance: ['done', 2], work: ['build', 0], sleep: ['doze', 0] };
	var BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
	var cache = {};
	var HEART = '<svg viewBox="0 0 6 5" shape-rendering="crispEdges" aria-hidden="true"><path fill="#D4537E" d="M0 0h2v2H0zM4 0h2v2H4zM0 1h6v2H0zM1 3h4v1H1zM2 4h2v1H2z"/></svg>';
	function still() {
		try { if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { return true; } } catch (e) { /* ignore */ }
		return document.documentElement.getAttribute('data-motion') === 'off';
	}
	// pose name -> { mood, take }. Legacy poses keep their meaning; calendar looks (Friday evening, weekend, Christmas ...) replace idle, done and doze when the date matches.
	function resolve(name, seed) {
		var s = MOODS.season(Date.now());
		if (name === 'chill' || name === 'idle' || name === 'done' || name === 'doze' || name === 'sleep') {
			var m = name === 'chill' ? 'idle' : name === 'sleep' ? 'doze' : name;
			if (s === 'christmas' || s === 'newYear') { return { mood: m, take: 0, season: s }; }
			if (m !== 'doze' && s && MOODS.takes(m, s) > MOODS.baseTakes(m)) { return { mood: m, take: MOODS.pickTake(m, seed, Date.now(), s), season: s }; }
			return { mood: m, take: m === 'done' || m === 'doze' ? 0 : (name === 'chill' ? seed % 4 : 0), season: s };
		}
		if (LEGACY[name]) { return { mood: LEGACY[name][0], take: LEGACY[name][1], season: undefined }; }
		if (MOODS.MEANING[name]) { return { mood: name, take: MOODS.pickTake(name, seed, Date.now()), season: undefined }; }
		return { mood: 'idle', take: 0, season: s };
	}
	function uri(r) {
		var k = r.mood + '|' + r.take + '|' + (r.season || '') + '|' + (still() ? 1 : 0);
		return cache[k] || (cache[k] = ART.crabImage(r.mood, r.take, { season: r.season, year: new Date().getFullYear(), still: still() }));
	}
	function size(img, px) {
		var w = Math.round((px || 56) * K); img.setAttribute('width', String(w)); img.setAttribute('height', String(Math.round(w * 30 / 38)));
	}
	function apply(host, name) {
		var r = resolve(name, host._seed);
		var key = r.mood + '|' + r.take + '|' + (r.season || '');
		if (host._key === key) { return; }
		host._key = key; host._uri = uri(r);
		var img = host.firstChild; img.setAttribute('src', document.hidden ? BLANK : host._uri);
		host.setAttribute('aria-label', MOODS.MEANING[r.mood] || 'Crab');
		host.setAttribute('data-mood', r.mood);
	}
	function make(name, px) {
		var host = document.createElement('span'); host.className = 'vcrab'; host.setAttribute('role', 'img');
		host._seed = Math.floor(Math.random() * 1000);
		var img = document.createElement('img'); img.className = 'vcrab-svg'; img.alt = ''; img.draggable = false; size(img, px);
		host.appendChild(img); host._name = name; apply(host, name); return host;
	}
	function setPose(el, name) { if (el && el.firstChild) { el._name = name; apply(el, name); } }
	function empty(text, name) {
		var box = document.createElement('div'); box.className = 'vcrab-empty';
		var line = document.createElement('div'); line.className = 'vcrab-line'; line.textContent = text || 'Nothing here, the crab is chilling';
		box.appendChild(make(name || 'chill', 72)); box.appendChild(line); return box;
	}
	function say(el, text, ms) {
		if (!el || !text) { return; }
		var old = el.querySelector('.vcrab-bubble'); if (old) { old.remove(); }
		var b = document.createElement('span'); b.className = 'vcrab-bubble'; b.textContent = text; b.setAttribute('role', 'status'); el.appendChild(b);
		requestAnimationFrame(function () { requestAnimationFrame(function () { b.classList.add('on'); }); });
		setTimeout(function () { b.classList.remove('on'); setTimeout(function () { b.remove(); }, 260); }, ms || 2600);
	}
	function rare(el, text, p) { if (Math.random() < (p === undefined ? 0.3 : p)) { say(el, text); } }
	function hearts(el, n) {
		if (!el) { return; }
		n = Math.min(5, n || 4);
		for (var i = 0; i < n; i++) {
			var hs = document.createElement('span'); hs.className = 'vcrab-heart h' + i; hs.innerHTML = HEART;
			el.appendChild(hs); (function (x) { setTimeout(function () { x.remove(); }, 1500); })(hs);
		}
	}
	function corner(name) {
		var el = make(name || 'chill', 40); el.classList.add('vcrab-corner'); document.body.appendChild(el); return el;
	}
	function firstToday() {
		try {
			var day = new Date().toDateString(), k = 'vsc.crab.day';
			if (window.localStorage.getItem(k) === day) { return false; }
			window.localStorage.setItem(k, day); return true;
		} catch (e) { return false; }
	}
	function forTool(tool, command) { return MOODS.classify(tool, command); }
	// Press or click any crab: squash, hearts, and now and then a line of its own.
	document.addEventListener('pointerdown', function (ev) {
		var el = ev.target && ev.target.closest ? ev.target.closest('.vcrab') : null;
		if (!el) { return; }
		el.classList.remove('squash'); void el.offsetWidth; el.classList.add('squash');
		setTimeout(function () { el.classList.remove('squash'); }, 520);
		hearts(el, 3 + Math.floor(Math.random() * 3));
		if (Math.random() < 0.35) { say(el, MOODS.petLine(1 + Math.floor(Math.random() * 100))); }
	});
	// A hidden webview keeps no animation running: drop the images, put them back when it shows again.
	document.addEventListener('visibilitychange', function () {
		var all = document.querySelectorAll('.vcrab'); for (var i = 0; i < all.length; i++) {
			var img = all[i].firstChild; if (img && all[i]._uri) { img.setAttribute('src', document.hidden ? BLANK : all[i]._uri); }
		}
	});
	window.VSC_CRAB = { make: make, pose: setPose, empty: empty, say: say, rare: rare, hearts: hearts, corner: corner, firstToday: firstToday, forTool: forTool, resolve: resolve };

	// Away inbox: its page is closed for edits, so the crab follows the model it receives. Building while a job runs, doing a little
	// victory when one just finished, dozing while jobs wait, idle otherwise.
	if (/Away inbox/.test(document.title)) {
		var pet = null, last = '', prevRun = -1;
		window.addEventListener('message', function (ev) {
			var d = ev.data; if (!d || d.type !== 'model' || !d.model || !Array.isArray(d.model.jobs)) { return; }
			var jobs = d.model.jobs, run = jobs.filter(function (j) { return j.status === 'running'; });
			var c = d.model.counts || {}, mood;
			if (run.length) { mood = 'build'; } else if (c.review) { mood = 'done'; } else if (c.waiting) { mood = 'doze'; } else { mood = 'idle'; }
			if (!pet) { pet = corner(mood); }
			if (mood !== last) {
				setPose(pet, mood);
				if (last && mood === 'build' && run.length > prevRun) { say(pet, 'I got this'); }
				else if (last === 'build' && mood !== 'build') { rare(pet, 'All quiet', 0.5); }
				last = mood;
			}
			prevRun = run.length;
		});
	}
}

const CRAB_JS = '(' + runtime.toString() + ')(' + wrap(read('art.js')) + ',' + wrap(read('moods.js')) + ');';

module.exports = { CRAB_CSS, CRAB_JS, crabSvg };
