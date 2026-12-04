'use strict';
const { execFile } = require('child_process');
const { formatWhen } = require('./util');

/** Parse `systemctl --user list-timers --all --output=json`. Times are microseconds since epoch. */
function parseTimersJson(text) {
	let arr;
	try { arr = JSON.parse(text); } catch { return undefined; }
	if (!Array.isArray(arr)) { return undefined; }
	return arr.map(t => ({
		unit: String(t.unit || ''),
		activates: String(t.activates || ''),
		nextMs: t.next ? Math.round(t.next / 1000) : 0,
		lastMs: t.last ? Math.round(t.last / 1000) : 0,
	})).filter(t => t.unit);
}

/** Fallback: pull `*.timer` names out of the plain table. Times are left out. */
function parseTimersPlain(text) {
	const out = [];
	for (const line of String(text || '').split(/\r?\n/)) {
		const m = /(\S+\.timer)\s+(\S+\.service)/.exec(line);
		if (m) { out.push({ unit: m[1], activates: m[2], nextMs: 0, lastMs: 0 }); }
	}
	return out;
}

function timerDescription(t, now) {
	return t.nextMs ? `next ${formatWhen(t.nextMs, now)}` : 'not scheduled';
}

function run(args) {
	return new Promise(resolve => {
		execFile('systemctl', ['--user', ...args], { timeout: 5000, maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => resolve(err ? undefined : stdout));
	});
}

/** [] when there are none or systemctl is unavailable. */
async function loadTimers(runner = run) {
	const json = await runner(['list-timers', '--all', '--output=json']);
	if (json !== undefined) {
		const parsed = parseTimersJson(json);
		if (parsed) { return parsed; }
	}
	const plain = await runner(['list-timers', '--all', '--no-pager']);
	return plain === undefined ? [] : parseTimersPlain(plain);
}

module.exports = { loadTimers, parseTimersJson, parseTimersPlain, timerDescription };
