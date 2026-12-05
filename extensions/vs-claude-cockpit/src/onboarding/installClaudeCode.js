'use strict';
// Installs Claude Code (Anthropic's proprietary extension, never bundled with VS Claude) from the Open VSX gallery configured in
// product.json, through the workbench command `workbench.extensions.installExtension`. No vscode import: everything it needs is passed in, so
// the tests use fakes.
//   createInstaller({ id, label, execute, isInstalled, onChange, waitVisibleMs, installTimeoutMs, retryDelayMs, sleep }) -> { state(), start() }
// Also used for the theme pack (label 'the Claude themes'). A failed install is tried once more after retryDelayMs (a gallery that is not
// ready yet or a half-written download shows up as one-off errors such as "Cannot read the extension from ..."); a timeout is not retried.
//   state() -> { status: 'idle' | 'installing' | 'installed' | 'failed', message }
// start() is safe to call twice: while an install runs the second call returns the same promise.

const STATUSES = ['idle', 'installing', 'installed', 'failed'];

/** One short line for the page: no control characters, no angle brackets, capped. */
function cleanMessage(value) {
	return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f<>`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240);
}

function createInstaller({ id, label = 'Claude Code', execute, isInstalled, onChange = () => { }, waitVisibleMs = 20000, installTimeoutMs = 180000, retryDelayMs = 3000, sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
	let status = isInstalled() ? 'installed' : 'idle', message = '', running;
	const set = (s, m = '') => { status = s; message = cleanMessage(m); onChange(); };

	/** One try. Resolves to undefined on success, or { error, final } when it failed (final: do not retry). */
	async function attempt() {
		let timer;
		const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('The download took longer than 3 minutes. Check your internet connection.'), { timedOut: true })), installTimeoutMs); });
		try {
			await Promise.race([Promise.resolve(execute('workbench.extensions.installExtension', id)), timeout]);
		} catch (err) {
			return { error: (err && err.message) || 'The install did not finish.', final: !!(err && err.timedOut) };
		} finally { clearTimeout(timer); }
		return undefined;
	}

	async function run() {
		set('installing', `Downloading ${label} from Open VSX...`);
		let failed = await attempt();
		if (failed && !failed.final) {
			// the extension may have landed anyway, or the gallery was not ready: look, wait a moment, then try once more
			await sleep(retryDelayMs);
			if (isInstalled()) { set('installed'); return; }
			failed = await attempt();
		}
		if (failed) { set('failed', failed.error); return; }
		// the command can return before the extension host lists the new extension: give it a moment
		for (let waited = 0; waited <= waitVisibleMs; waited += 500) {
			if (isInstalled()) { set('installed'); return; }
			await sleep(500);
		}
		set('failed', `The install finished but ${label} is not visible yet. Reload the window (Ctrl+Shift+P, then "Developer: Reload Window") and press Check again.`);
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
