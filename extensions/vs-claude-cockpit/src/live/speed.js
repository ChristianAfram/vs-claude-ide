'use strict';
// Claude live: typing speed. The hook estimates Claude's real writing speed per tool call from the
// transcript (speed_cps in the event); this picks what the viewer uses. No upper cap.

const DEFAULT_CPS = 300; // measured 260 to 310 chars/s on real Write and Edit calls, 2026-12-04

/** setting: 'real' (default) or a number / numeric string in characters per second. */
function resolveSpeed(setting, eventCps) {
	const n = typeof setting === 'number' ? setting : (typeof setting === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(setting) ? parseFloat(setting) : NaN);
	if (Number.isFinite(n) && n > 0) { return n; }
	return Number.isFinite(eventCps) && eventCps > 0 ? eventCps : DEFAULT_CPS;
}

module.exports = { resolveSpeed, DEFAULT_CPS };
