'use strict';
// Claude live: where in the CURRENT document did each edit's new text land. Pure.

const MAX_REPLACE_ALL = 200;

/**
 * text: current document text. edits: [{old, new}] in event order.
 * Returns { segments: [{start, end, old}], missing }. Segments keep event order, never overlap;
 * an edit whose new text is empty, absent, or only found inside a range already taken counts as missing.
 */
function locateEdits(text, edits, opts) {
	const replaceAll = !!(opts && opts.replaceAll);
	const taken = [];
	const segments = [];
	let missing = 0;
	const free = (a, b) => !taken.some(t => a < t[1] && b > t[0]);
	for (const e of edits) {
		const n = e && e.new;
		if (typeof n !== 'string' || !n.length) { missing++; continue; }
		let found = 0;
		let from = 0;
		for (;;) {
			const i = text.indexOf(n, from);
			if (i < 0) { break; }
			from = i + 1;
			if (!free(i, i + n.length)) { continue; }
			taken.push([i, i + n.length]);
			segments.push({ start: i, end: i + n.length, old: found === 0 ? (e.old || '') : '' });
			found++;
			if (!replaceAll || found >= MAX_REPLACE_ALL) { break; }
			from = i + n.length;
		}
		if (!found) { missing++; }
	}
	return { segments, missing };
}

/** Event text uses \n; a CRLF document needs \r\n. */
function matchEol(text, edits) {
	if (!text.includes('\r\n')) { return edits; }
	const f = s => s.replace(/\r?\n/g, '\r\n');
	return edits.map(e => ({ old: f(e.old), new: f(e.new) }));
}

module.exports = { locateEdits, matchEol, MAX_REPLACE_ALL };
