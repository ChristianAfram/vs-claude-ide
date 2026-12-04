'use strict';
// Usage poller, in Node so it runs on Linux, macOS and Windows while the app is open (no systemd, no curl, no jq).
// Writes the same files as bin/vsc-statusline.js: <claudeDir>/usage/latest.json, log.csv (one row per 60 s at most) and poll-status.txt.
// Reads the Claude sign-in token (read-only: never refreshed, never written, never logged) and asks Anthropic's usage endpoint for the
// 5-hour and weekly numbers. Fails quietly: on any problem it writes one line to poll-status.txt and leaves the old data alone.
// Order of work: pollOnce(opts) does one poll; startPoller(opts) runs pollOnce on an interval and returns { stop, pollNow }.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage';
const KEYCHAIN_SERVICE = 'Claude Code-credentials';   // where Claude Code keeps its sign-in on macOS
const FRESH_SEC = 120;                                  // the status line wrote latest.json this recently: no need to ask the server
const p2 = n => String(n).padStart(2, '0');
const local = ms => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };

/** The access token and its expiry (epoch ms, 0 = unknown) from the credentials JSON text, or undefined. */
function parseCredentials(text) {
	let j;
	try { j = JSON.parse(text); } catch { return undefined; }
	const o = j && j.claudeAiOauth;
	if (!o || typeof o.accessToken !== 'string' || !o.accessToken) { return undefined; }
	const exp = Number(o.expiresAt);
	return { token: o.accessToken, expiresAtMs: Number.isFinite(exp) && exp > 0 ? exp : 0 };
}

/** The macOS Keychain entry as text (undefined elsewhere or when missing). Used only when the credentials file does not exist. */
function readKeychain(platform = process.platform) {
	if (platform !== 'darwin') { return Promise.resolve(undefined); }
	return new Promise(resolve => {
		execFile('security', ['find-generic-password', '-s', KEYCHAIN_SERVICE, '-w'], { timeout: 10000 }, (err, stdout) => resolve(err ? undefined : String(stdout).trim()));
	});
}

/** Validates the usage response; returns { five, week, r5, r7 } (resets as epoch seconds) or an error note. */
function parseResponse(body) {
	const f = body && body.five_hour, w = body && body.seven_day;
	const pct = v => { const n = typeof v === 'string' && v.trim() ? Number(v) : v; return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100 ? n : undefined; };
	const secs = v => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? Math.floor(t / 1000) : undefined; };
	if (!f || !w) { return { error: 'response not understood' }; }
	const five = pct(f.utilization), week = pct(w.utilization);
	if (five === undefined || week === undefined) { return { error: 'response numbers out of range or missing' }; }
	const r5 = secs(f.resets_at), r7 = secs(w.resets_at);
	if (r5 === undefined || r7 === undefined) { return { error: 'response times not parseable' }; }
	return { five, week, r5, r7 };
}

function writeFiles(dir, nowSec, v) {
	fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
	const f = path.join(dir, 'latest.json'), tmp = `${f}.${process.pid}.tmp`;
	// same shape as vsc-statusline.js and the old shell poller: reset times and the weekly number as strings
	fs.writeFileSync(tmp, JSON.stringify({ at: nowSec, five_hour_pct: v.five, five_hour_resets_at: String(v.r5), seven_day_pct: String(v.week), seven_day_resets_at: String(v.r7) }) + '\n', { mode: 0o600 });
	fs.renameSync(tmp, f);
	const log = path.join(dir, 'log.csv');
	let last = 0;
	try { last = Math.floor(fs.statSync(log).mtimeMs / 1000); } catch { fs.writeFileSync(log, 'time,five_hour_pct,five_hour_resets,seven_day_pct,seven_day_resets\n', { mode: 0o600 }); }
	if (nowSec - last >= 60) { fs.appendFileSync(log, `${local(nowSec * 1000)},${v.five},${local(v.r5 * 1000)},${v.week},${local(v.r7 * 1000)}\n`); }
}

/**
 * One poll. opts: { claudeDir, now?: () => ms, fetchFn?: fetch-like, platform?, keychain?: () => Promise<string|undefined> }
 * Returns { ok: boolean, note: string }; the note is also written to <claudeDir>/usage/poll-status.txt.
 */
async function pollOnce(opts) {
	const dir = path.join(opts.claudeDir, 'usage');
	const nowMs = (opts.now || Date.now)();
	const nowSec = Math.floor(nowMs / 1000);
	const note = (ok, text) => {
		try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(dir, 'poll-status.txt'), `${local(nowMs)} ${text}\n`, { mode: 0o600 }); } catch { /* nowhere to write */ }
		return { ok, note: text };
	};
	try {
		try { if (nowSec - fs.statSync(path.join(dir, 'latest.json')).mtimeMs / 1000 < FRESH_SEC) { return { ok: true, note: 'fresh (status line wrote it a moment ago)' }; } } catch { /* no file yet */ }
		let credText;
		try { credText = fs.readFileSync(path.join(opts.claudeDir, '.credentials.json'), 'utf8'); } catch { /* try the keychain */ }
		if (credText === undefined) { credText = await (opts.keychain || (() => readKeychain(opts.platform)))(); }
		if (credText === undefined) { return note(false, 'no credentials found; numbers update after Claude Code is used again'); }
		const cred = parseCredentials(credText);
		credText = undefined;
		if (!cred) { return note(false, 'no token in credentials'); }
		if (cred.expiresAtMs && cred.expiresAtMs <= nowMs) { return note(false, `token expired at ${p2(new Date(cred.expiresAtMs).getHours())}:${p2(new Date(cred.expiresAtMs).getMinutes())}; numbers update after Claude Code is used again`); }
		const f = opts.fetchFn || globalThis.fetch;
		if (typeof f !== 'function') { return note(false, 'no network API in this runtime'); }
		let res;
		try {
			res = await f(USAGE_URL, { headers: { Authorization: `Bearer ${cred.token}`, 'anthropic-beta': 'oauth-2025-04-20' }, redirect: 'error', signal: AbortSignal.timeout(15000) });
		} catch { return note(false, 'usage request failed (no answer)'); }
		cred.token = '';
		if (res.status === 401 || res.status === 403) { return note(false, `token rejected (HTTP ${res.status}); numbers update after Claude Code is used again`); }
		if (res.status !== 200) { return note(false, `usage request failed (HTTP ${res.status})`); }
		let body;
		try { body = await res.json(); } catch { return note(false, 'response not understood'); }
		const v = parseResponse(body);
		if (v.error) { return note(false, v.error); }
		writeFiles(dir, nowSec, v);
		return note(true, 'ok');
	} catch (err) { return note(false, `poll failed: ${String(err && err.message).slice(0, 80)}`); }
}

/**
 * Polls on an interval while the app runs. opts: pollOnce opts plus { intervalMs = 300000, firstDelayMs = 8000, enabled?: () => boolean, onResult?: (r) => void,
 * setTimer?, clearTimer? (tests) }. Never overlaps two polls. Returns { stop, pollNow }.
 */
function startPoller(opts) {
	const setT = opts.setTimer || setTimeout, clearT = opts.clearTimer || clearTimeout;
	const interval = opts.intervalMs || 5 * 60 * 1000;
	let timer, running = false, stopped = false;
	async function pollNow() {
		if (running || stopped) { return undefined; }
		if (opts.enabled && !opts.enabled()) { return undefined; }
		running = true;
		try { const r = await pollOnce(opts); if (opts.onResult) { opts.onResult(r); } return r; } finally { running = false; }
	}
	const schedule = ms => {
		if (stopped) { return; }
		timer = setT(async () => { await pollNow(); schedule(interval); }, ms);
		if (timer && typeof timer.unref === 'function') { timer.unref(); }
	};
	schedule(opts.firstDelayMs === undefined ? 8000 : opts.firstDelayMs);
	return { stop() { stopped = true; clearT(timer); }, pollNow };
}

module.exports = { pollOnce, startPoller, parseCredentials, parseResponse, USAGE_URL };
