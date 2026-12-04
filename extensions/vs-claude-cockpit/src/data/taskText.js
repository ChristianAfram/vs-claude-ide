'use strict';
// One way to compare the text of a task, shared by the Keep-going claims (awayRun.recordClaims) and the Tasks board (tasks.js): the checkbox marker is dropped,
// whitespace is collapsed, the ends are trimmed. Two tasks are the same only when the whole normalised text is equal (never "contains").

/** The text of a task line without its list marker and checkbox, whitespace collapsed. */
function normTask(s) {
	return String(s == null ? '' : s).replace(/^\s*[-*]\s\[[ xX]\]\s*/, '').replace(/^\[[ xX]\]\s*/, '').replace(/\s+/g, ' ').trim();
}

/** True when both texts are the same task. Empty never matches. */
function sameTask(a, b) {
	const x = normTask(a), y = normTask(b);
	return x.length > 0 && x === y;
}

module.exports = { normTask, sameTask };
