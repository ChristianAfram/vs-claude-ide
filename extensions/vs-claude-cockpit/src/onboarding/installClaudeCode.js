'use strict';
// Installs Claude Code (Anthropic's proprietary extension, never bundled with VS Claude) from the Open VSX gallery configured in
// product.json, through the workbench command `workbench.extensions.installExtension`. No vscode import: everything it needs is passed in, so
// the tests use fakes.
//   createInstaller({ id, execute, isInstalled, onChange, waitVisibleMs, installTimeoutMs, sleep }) -> { state(), start() }
//   state() -> { status: 'idle' | 'installing' | 'installed' | 'failed', message }
// start() is safe to call twice: while an install runs the second call returns the same promise.

const STATUSES = ['idle', 'installing', 'installed', 'failed'];

/** One short line for the page: no control characters, no angle brackets, capped. */
function cleanMessage(value) {
	return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f<>`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240);
}

function createInstaller({ id, execute, isInstalled, onChange = () => { }, waitVisibleMs = 20000, installTimeoutMs = 180000, sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
	let status = isInstalled() ? 'installed' : 'idle', message = '', running;
	const set = (s, m = '') => { status = s; message = cleanMessage(m); onChange(); };

	async function run() {
		set('installing', 'Downloading Claude Code from Open VSX...');
		let timer;
		const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('The download took longer than 3 minutes. Check your internet connection.')), installTimeoutMs); if (timer.unref) { timer.unref(); } });
		try {
			await Promise.race([Promise.resolve(execute('workbench.extensions.installExtension', id)), timeout]);
		} catch (err) {
			set('failed', (err && err.message) || 'The install did not finish.');
			return;
		} finally { clearTimeout(timer); }
		// the command can return before the extension host lists the new extension: give it a moment
		for (let waited = 0; waited <= waitVisibleMs; waited += 500) {
			if (isInstalled()) { set('installed'); return; }
			await sleep(500);
		}
		set('failed', 'The install finished but Claude Code is not visible yet. Reload the window (Ctrl+Shift+P, then "Developer: Reload Window") and press Check again.');
	}

	return {
		state: () => ({ status, message }),
		start() {
			if (isInstalled()) { set('installed'); return Promise.resolve(); }
			if (running) { return running; }
			running = run().finally(() => { running = undefined; });
			return running;
		},
	};
}

module.exports = { createInstaller, cleanMessage, STATUSES };
