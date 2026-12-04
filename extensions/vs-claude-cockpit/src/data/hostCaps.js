'use strict';
// What this computer can do, asked once. Used so that nothing Linux-only is attempted elsewhere.
const { spawnSync } = require('child_process');

let systemd;
/** True when `systemd-run --user` exists (Linux with systemd). Memory-capped scopes are used only then; elsewhere the command runs plain. */
function hasSystemdRun(env = {}) {
	if (env.platform || env.spawnSync) { return probe(env); }
	if (systemd === undefined) { systemd = probe({}); }
	return systemd;
}
function probe(env) {
	if ((env.platform || process.platform) !== 'linux') { return false; }
	try { return (env.spawnSync || spawnSync)('systemd-run', ['--version'], { encoding: 'utf8', timeout: 3000 }).status === 0; } catch { return false; }
}

/** The command prefix that caps a child's memory, or [] when this computer cannot. */
function memoryScope(maxGb) {
	return hasSystemdRun() ? ['systemd-run', '--user', '--scope', '--quiet', '-p', `MemoryMax=${maxGb}G`, '-p', 'MemorySwapMax=0', '--'] : [];
}

module.exports = { hasSystemdRun, memoryScope };
