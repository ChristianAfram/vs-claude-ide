'use strict';
// The gate: Away runs only on Linux with bubblewrap. Off Linux, or without bwrap, it is locked with a clear message and no job runs unsandboxed.
// These tests run on every OS (platform and spawn are injected).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const { awaySupport, NEEDS } = require('../src/data/awaySupport');
const { syncEnabled, isEnabled } = require('../src/data/awayEnable');
const { createHandler } = require('../src/away/handler');
const { buildHome } = require('../src/data/home');
const { renderLockedHtml } = require('../src/ui/lockedScreen');

const tmp = () => T.tmp('away-gate-');
const ok = () => ({ status: 0 }), missing = () => ({ status: null, error: new Error('ENOENT') }), noRun = () => ({ status: 1 });

test('awaySupport: Linux with a working bwrap only', () => {
	assert.deepStrictEqual(awaySupport({ platform: 'linux', spawnSync: ok }), { supported: true, reason: '' });
	for (const [platform, word] of [['win32', 'Windows'], ['darwin', 'macOS'], ['freebsd', 'freebsd']]) {
		const r = awaySupport({ platform, spawnSync: ok });
		assert.strictEqual(r.supported, false, 'bwrap cannot rescue another OS');
		assert.ok(r.reason.startsWith(NEEDS) && r.reason.includes(word), r.reason);
	}
	for (const sp of [missing, noRun, () => { throw new Error('boom'); }]) {
		const r = awaySupport({ platform: 'linux', spawnSync: sp });
		assert.strictEqual(r.supported, false);
		assert.match(r.reason, /bwrap was not found/);
	}
});

test('the runner record is never written without the sandbox, and an old one is removed', () => {
	const home = tmp();
	try {
		const no = () => ({ supported: false, reason: 'x' }), yes = () => ({ supported: true, reason: '' });
		assert.strictEqual(syncEnabled(home, true, { support: no }), false);
		assert.strictEqual(isEnabled(home), false);
		assert.strictEqual(syncEnabled(home, true, { support: yes }), true);
		assert.strictEqual(isEnabled(home), true);
		assert.strictEqual(syncEnabled(home, true, { support: no }), false, 'the setting on, the sandbox gone: the record goes');
		assert.strictEqual(isEnabled(home), false);
	} finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('the Away handler refuses every action while unsupported, but still shows its page', async () => {
	const home = tmp();
	try {
		const h = createHandler({ home, now: () => 1780000000000, kick: () => { throw new Error('must not start the runner'); }, locked: () => false, timerActive: () => true, usageText: () => '', meminfoText: () => '', inProcess: true, support: () => ({ supported: false, reason: 'Away needs Linux with bubblewrap (bwrap). test' }) });
		const r = await h.message({ type: 'ready' });
		assert.strictEqual(r.reply.model.unsupported, 'Away needs Linux with bubblewrap (bwrap). test');
		for (const type of ['add', 'runNow', 'keep', 'drop', 'stop', 'setting']) {
			const x = await h.message({ type, id: 'a', title: 't', prompt: 'p', template: 'fix' });
			assert.deepStrictEqual([x.reply.type, x.reply.ok], ['result', false], type);
		}
		assert.ok(!fs.existsSync(path.join(home, '.claude', 'away', 'jobs')) || fs.readdirSync(path.join(home, '.claude', 'away', 'jobs')).length === 0, 'no job was created');
		h.dispose();
	} finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('Home tile and locked page say why, even with the setting on', () => {
	const m = buildHome({ claudeDir: path.join(tmp(), '.claude'), vaultDir: tmp(), awayEnabled: true, awaySupportFn: () => ({ supported: false, reason: 'r' }) });
	assert.deepStrictEqual([m.tools.away.locked, m.tools.away.unsupported], [true, true]);
	const html = renderLockedHtml({ nonce: 'n', unsupported: 'Away needs Linux with bubblewrap (bwrap). </script>' });
	assert.ok(html.includes('Away needs Linux with bubblewrap'));
	assert.ok(!html.includes('(bwrap). </script>'), 'the reason is escaped inside the script');
});

test('runJob refuses to start on a platform that is not Linux, before any sandbox call', () => {
	const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'data', 'awayRun.js'), 'utf8');
	assert.match(src, /process\.platform !== 'linux'\) \{ throw new Error\('Away needs Linux with bubblewrap/);
	assert.ok(src.indexOf("process.platform !== 'linux'") < src.indexOf("spawnSync(bwrap, ['--version']"));
});
