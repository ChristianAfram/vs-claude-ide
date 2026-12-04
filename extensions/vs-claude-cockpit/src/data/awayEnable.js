'use strict';
// Away inbox: the runner-side "enabled" record. The runner (bin/vsc-away.js, run by systemd timers) never reads the editor's settings, so the host writes
// ~/.claude/away/enabled while the setting vsClaude.away.enabled is true and removes it when it is false. No record = the runner starts nothing.
// Written by the editor host (extension path and core path); only ever touched in tests with a throwaway home. The sandboxed job cannot reach this folder.
const fs = require('fs');
const path = require('path');
const { awaySupport } = require('./awaySupport');

const recordFile = home => path.join(home, '.claude', 'away', 'enabled');

/** True only for a regular file (never a link) owned by this user. */
function isEnabled(home) {
	try {
		const st = fs.lstatSync(recordFile(home));
		return st.isFile() && (typeof process.getuid !== 'function' || st.uid === process.getuid());
	} catch { return false; }
}

/** Makes the record match the setting. Returns the resulting state. Never throws. Without Linux and bubblewrap the record is never written (env.support: tests). */
function syncEnabled(home, on, env = {}) {
	try {
		const f = recordFile(home);
		if (on === true && (env.support || awaySupport)().supported) {
			if (isEnabled(home)) { return true; }
			fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
			const tmp = `${f}.${process.pid}.tmp`;
			fs.writeFileSync(tmp, JSON.stringify({ at: Date.now() }), { mode: 0o600 });
			fs.renameSync(tmp, f);
			return true;
		}
		try { fs.unlinkSync(f); } catch (e) { if (e.code !== 'ENOENT') { throw e; } }
		return false;
	} catch { return isEnabled(home); }
}

module.exports = { isEnabled, syncEnabled, recordFile };
