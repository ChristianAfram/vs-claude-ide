'use strict';
// Away runs jobs only inside a bubblewrap sandbox (Linux namespaces). Everywhere else (Windows, macOS, a Linux without bwrap) Away is
// locked with a clear message and no job is ever started unsandboxed. This is the one place that decides it.
const { spawnSync } = require('child_process');

const NEEDS = 'Away needs Linux with bubblewrap (bwrap)';

/** { supported, reason }. env.platform and env.spawnSync are for tests. The bwrap answer is cached for 60 s (it can be installed meanwhile). */
let cache;
function awaySupport(env = {}) {
	const platform = env.platform || process.platform;
	if (platform !== 'linux') { return { supported: false, reason: `${NEEDS}. This computer runs ${platform === 'win32' ? 'Windows' : platform === 'darwin' ? 'macOS' : platform}, so no job can be started.` }; }
	const now = Date.now();
	if (!env.spawnSync && cache && now - cache.at < 60000) { return cache.v; }
	let ok = false;
	try { ok = (env.spawnSync || spawnSync)('bwrap', ['--version'], { encoding: 'utf8', timeout: 3000 }).status === 0; } catch { ok = false; }
	const v = ok ? { supported: true, reason: '' } : { supported: false, reason: `${NEEDS}. bwrap was not found or does not run on this computer (on Debian or Ubuntu: sudo apt install bubblewrap; on Fedora: sudo dnf install bubblewrap), so no job can be started.` };
	if (!env.spawnSync) { cache = { at: now, v }; }
	return v;
}

module.exports = { awaySupport, NEEDS };
