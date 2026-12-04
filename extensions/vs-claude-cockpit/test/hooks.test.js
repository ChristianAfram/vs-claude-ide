'use strict';
// The two Node hooks that replace shell scripts, so Usage and Live work on every OS. They run as real child processes against a temp folder.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const { spawnSync } = require('child_process');
const { parseUsage } = require('../src/data/usage');
const { parseEventLine } = require('../src/live/events');

const BIN = path.join(__dirname, '..', 'bin');
const tmp = () => T.tmp('vsc-hook-');
const run = (script, input, dir, env = {}) => spawnSync(process.execPath, [path.join(BIN, script)], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8', env: { ...process.env, VSC_CLAUDE_DIR: dir, ...env } });

test('statusline: prints a line, writes latest.json the Usage screen can read, logs at most once a minute', () => {
	const dir = tmp();
	try {
		const now = 1780000020, input = { rate_limits: { five_hour: { used_percentage: 42.4, resets_at: now + 5400 }, seven_day: { used_percentage: 10, resets_at: now + 86400 * 3 } } };
		const r = run('vsc-statusline.js', input, dir, { VSC_NOW: String(now) });
		assert.strictEqual(r.status, 0);
		assert.match(r.stdout, /^5h: 42% used .* \(in 1h30\) .* week: 10%$/);
		const u = parseUsage(fs.readFileSync(path.join(dir, 'usage', 'latest.json'), 'utf8'), now * 1000);
		assert.deepStrictEqual([u.ok, u.stale, u.fiveHourPct, u.weekPct], [true, false, 42.4, 10]);
		run('vsc-statusline.js', input, dir, { VSC_NOW: String(now + 30) });
		run('vsc-statusline.js', input, dir, { VSC_NOW: String(now + 120) });
		assert.strictEqual(fs.readFileSync(path.join(dir, 'usage', 'log.csv'), 'utf8').trim().split('\n').length, 3, 'header, first row, a row after a minute');
		assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'usage')).sort(), ['latest.json', 'log.csv']);
	} finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('statusline: no rate limits or broken input prints a calm line and writes nothing', () => {
	const dir = tmp();
	try {
		for (const input of [{}, 'not json', '']) {
			const r = run('vsc-statusline.js', input, dir);
			assert.deepStrictEqual([r.status, r.stdout], [0, '5h: no data yet']);
		}
		assert.deepStrictEqual(fs.readdirSync(dir), []);
	} finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('live hook: one event line per file write, readable by the Live screen; other tools and bad input write nothing', () => {
	const dir = tmp(), proj = path.join(tmp(), 'proj');
	try {
		const file = path.join(proj, 'a.txt');
		assert.strictEqual(run('vsc-live-hook.js', { tool_name: 'Edit', session_id: 's1', cwd: proj, tool_input: { file_path: 'a.txt', old_string: 'x', new_string: 'y', replace_all: true } }, dir).status, 0);
		run('vsc-live-hook.js', { tool_name: 'Write', session_id: 's1', tool_input: { file_path: file, content: 'hello' } }, dir);
		run('vsc-live-hook.js', { tool_name: 'Bash', tool_input: { command: 'ls' } }, dir);
		run('vsc-live-hook.js', 'garbage', dir);
		run('vsc-live-hook.js', { tool_name: 'Write', tool_input: {} }, dir);
		const lines = fs.readFileSync(path.join(dir, 'live', 'events.jsonl'), 'utf8').trim().split('\n');
		assert.strictEqual(lines.length, 2);
		const [e1, e2] = lines.map(parseEventLine);
		assert.deepStrictEqual([e1.tool, e1.filePath, e1.replaceAll, e1.edits.length, e2.tool, e2.full], ['Edit', file, true, 1, 'Write', true]);
	} finally { fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(path.dirname(proj), { recursive: true, force: true }); }
});

test('live hook: speed from the transcript, and the log rotates past the limit', () => {
	const dir = tmp();
	try {
		const tp = path.join(dir, 't.jsonl'), body = 'z'.repeat(600);
		fs.writeFileSync(tp, [
			{ type: 'assistant', uuid: 'a', timestamp: '2026-12-01T10:00:00.000Z', message: { content: [{ type: 'text', text: 'hi' }] } },
			{ type: 'assistant', uuid: 'b', parentUuid: 'a', timestamp: '2026-12-01T10:00:02.000Z', message: { content: [{ type: 'tool_use', id: 'tu1' }] } },
		].map(o => JSON.stringify(o)).join('\n'));
		run('vsc-live-hook.js', { tool_name: 'Write', transcript_path: tp, tool_use_id: 'tu1', tool_input: { file_path: path.resolve('/x/y.txt'), content: body } }, dir);
		const e = JSON.parse(fs.readFileSync(path.join(dir, 'live', 'events.jsonl'), 'utf8').trim());
		assert.strictEqual(e.speed_cps, 300);
		run('vsc-live-hook.js', { tool_name: 'Write', tool_input: { file_path: path.resolve('/x/z.txt'), content: 'k' } }, dir, { VSC_LIVE_MAX: '10' });
		assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'live')).sort(), ['events.1.jsonl', 'events.jsonl']);
	} finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
