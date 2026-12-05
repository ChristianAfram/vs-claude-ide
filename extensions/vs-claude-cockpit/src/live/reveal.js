'use strict';
// Claude live: the typing animation as a pure function of elapsed time. Pure, no vscode.
// Segments type in order. Each may first show its removed text as a struck-through ghost.

const GHOST_MS = 300;       // total ghost time
const GHOST_HOLD_MS = 180;  // fully shown, then it shrinks away over the rest
const GHOST_MAX = 120;      // characters shown of removed text
const MIN_TYPE_MS = 120;

function ghostText(old) {
	const flat = old.replace(/\r?\n/g, '↵').replace(/\t/g, ' ');
	return flat.length > GHOST_MAX ? flat.slice(0, GHOST_MAX) + '…' : flat;
}

/** segments: [{start,end,old}], cps: characters per second. Returns a plan with timings. */
function buildPlan(segments, cps) {
	let t = 0;
	const segs = segments.map(s => {
		const ghostMs = s.old ? GHOST_MS : 0;
		const typeMs = Math.max(MIN_TYPE_MS, ((s.end - s.start) / cps) * 1000);
		const seg = { start: s.start, end: s.end, ghost: s.old ? ghostText(s.old) : '', ghostMs, typeMs, t0: t };
		t += ghostMs + typeMs;
		return seg;
	});
	return { segs, totalMs: t };
}

/**
 * What is on screen at elapsed ms.
 * hidden: ranges (offsets) still hidden; typed: the part of the current segment already shown;
 * caret: offset of the typing edge (null when done); ghost: {at, text} or null.
 * done: true once everything is shown. charAt(i) (optional) keeps a surrogate pair together.
 */
function frameAt(plan, elapsed, charAt) {
	const hidden = [];
	let typed = null, caret = null, ghost = null;
	let current = -1;
	for (let i = 0; i < plan.segs.length; i++) {
		if (elapsed < plan.segs[i].t0 + plan.segs[i].ghostMs + plan.segs[i].typeMs) { current = i; break; }
	}
	if (current < 0) { return { hidden, typed, caret, ghost, done: true }; }
	const s = plan.segs[current];
	const len = s.end - s.start;
	const local = elapsed - s.t0;
	let revealed = 0;
	if (local < s.ghostMs) {
		caret = s.start;
		if (local >= GHOST_HOLD_MS) {
			const keep = 1 - (local - GHOST_HOLD_MS) / (s.ghostMs - GHOST_HOLD_MS);
			const n = Math.ceil(s.ghost.length * Math.max(0, keep));
			if (n > 0) { ghost = { at: s.start, text: s.ghost.slice(0, n) }; }
		} else { ghost = { at: s.start, text: s.ghost }; }
	} else {
		revealed = Math.min(len, Math.floor(((local - s.ghostMs) / s.typeMs) * len));
		if (revealed > 0 && revealed < len && charAt) {
			const c = charAt(s.start + revealed - 1);
			if (c >= 0xD800 && c <= 0xDBFF) { revealed++; }
		}
		caret = s.start + revealed;
		if (revealed > 0) { typed = [s.start, s.start + revealed]; }
	}
	if (s.start + revealed < s.end) { hidden.push([s.start + revealed, s.end]); }
	for (let i = current + 1; i < plan.segs.length; i++) { hidden.push([plan.segs[i].start, plan.segs[i].end]); }
	return { hidden, typed, caret, ghost, done: false };
}

/**
 * Where the view should scroll so the typing caret stays in sight, like a person typing.
 * Returns null (leave the view alone) or { line, center }: reveal that line; center true means
 * bring the caret itself into the middle. Otherwise the line is a little below the caret, so
 * the caret ends up about a third of the viewport above the bottom edge.
 * userScrolledAway: the owner scrolled by hand and the caret is out of view; do nothing then.
 */
function followTarget(caretLine, firstVisible, lastVisible, lineCount, userScrolledAway) {
	if (userScrolledAway || lineCount <= 0 || lastVisible < firstVisible) { return null; }
	if (caretLine < firstVisible) { return { line: caretLine, center: true }; }
	if (lastVisible >= lineCount - 1) { return null; }
	const height = lastVisible - firstVisible + 1;
	const third = Math.max(2, Math.floor(height / 3));
	if (caretLine < lastVisible - Math.max(1, Math.floor(third / 2))) { return null; }
	return { line: Math.min(lineCount - 1, caretLine + third), center: false };
}

module.exports = { buildPlan, frameAt, followTarget, GHOST_MS, GHOST_HOLD_MS, GHOST_MAX };
