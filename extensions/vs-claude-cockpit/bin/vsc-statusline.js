#!/usr/bin/env node
'use strict';
// Claude Code status line for VS Claude (works on Linux, macOS and Windows). Reads the status line JSON on stdin, prints one short
// line, and writes <claudeDir>/usage/latest.json (read by the Usage screen and the status bar) plus a throttled <claudeDir>/usage/log.csv.
// Setup, in <claudeDir>/settings.json:  "statusLine": { "type": "command", "command": "node \"<path to>/bin/vsc-statusline.js\"" }
// Never fails loudly. Env for tests: VSC_CLAUDE_DIR (default ~/.claude), VSC_NOW (epoch seconds).
const fs = require('fs');
const os = require('os');
const path = require('path');

const p2 = n => String(n).padStart(2, '0');
const local = ms => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const num = v => { const n = Number(v); return v !== undefined && v !== null && v !== '' && Number.isFinite(n) ? n : undefined; };

/** { text, snapshot, logRow } from the status line JSON. snapshot is undefined when Claude Code sent no rate limits. */
function build(input, nowSec) {
	const rl = (input && input.rate_limits) || {};
	const five = num(rl.five_hour && rl.five_hour.used_percentage), week = num(rl.seven_day && rl.seven_day.used_percentage);
	const r5 = num(rl.five_hour && rl.five_hour.resets_at), r7 = num(rl.seven_day && rl.seven_day.resets_at);
	if (five === undefined) { return { text: '5h: no data yet' }; }
	const s = r5 === undefined ? undefined : Math.max(0, Math.floor(r5) - nowSec);
	const left = s === undefined ? '?' : `${Math.floor(s / 3600)}h${p2(Math.floor((s % 3600) / 60))}`;
	const at = r5 === undefined ? '?' : new Date(r5 * 1000).toTimeString().slice(0, 5);
	return {
		text: `5h: ${Math.round(five)}% used · resets ${at} (in ${left}) · week: ${week === undefined ? '?' : Math.round(week)}%`,
		snapshot: { at: nowSec, five_hour_pct: five, five_hour_resets_at: r5 === undefined ? '-' : String(r5), seven_day_pct: week === undefined ? '-' : String(week), seven_day_resets_at: r7 === undefined ? '-' : String(r7) },
		logRow: `${local(nowSec * 1000)},${five},${r5 === undefined ? '?' : local(r5 * 1000)},${week === undefined ? '?' : week},${r7 === undefined ? '?' : local(r7 * 1000)}`,
	};
}

function write(dir, nowSec, b) {
	fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
	const f = path.join(dir, 'latest.json'), tmp = `${f}.${process.pid}.tmp`;
	fs.writeFileSync(tmp, JSON.stringify(b.snapshot) + '\n', { mode: 0o600 });
	fs.renameSync(tmp, f);
	const log = path.join(dir, 'log.csv');
	let last = 0, text = '';
	try { text = fs.readFileSync(log, 'utf8'); } catch { fs.writeFileSync(log, 'time,five_hour_pct,five_hour_resets,seven_day_pct,seven_day_resets\n', { mode: 0o600 }); }
	const rows = text.trim().split('\n'), t = Date.parse(String(rows[rows.length - 1] || '').split(',')[0]);
	if (Number.isFinite(t)) { last = Math.floor(t / 1000); }
	if (nowSec - last >= 60) { fs.appendFileSync(log, b.logRow + '\n'); }
}

function main() {
	let raw = '';
	try { raw = fs.readFileSync(0, 'utf8'); } catch { /* no stdin */ }
	let input = {};
	try { input = JSON.parse(raw); } catch { /* print the no-data line */ }
	const nowSec = Number(process.env.VSC_NOW) || Math.floor(Date.now() / 1000);
	const b = build(input, nowSec);
	if (b.snapshot) { try { write(path.join(process.env.VSC_CLAUDE_DIR || path.join(os.homedir(), '.claude'), 'usage'), nowSec, b); } catch { /* the line is still printed */ } }
	process.stdout.write(b.text);
}

if (require.main === module) { main(); }
module.exports = { build, write };
