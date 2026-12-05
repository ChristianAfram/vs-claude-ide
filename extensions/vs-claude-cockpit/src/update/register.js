'use strict';
// Wires the update check: once a day at startup, one quiet notification per version. Off with vsClaude.checkForUpdates.
const { shouldCheck, decide, fetchLatest } = require('../data/updateCheck');
const KEY_LAST = 'vsClaude.update.lastCheck';
const KEY_TAG = 'vsClaude.update.lastNotifiedTag';

function register(context, vscode, deps = {}) {
	const current = deps.version || require('../../package.json').version;
	const enabled = () => vscode.workspace.getConfiguration('vsClaude').get('checkForUpdates', true) === true;
	const run = async () => {
		if (!enabled()) { return; }
		const now = Date.now();
		if (!shouldCheck(context.globalState.get(KEY_LAST), now)) { return; }
		await context.globalState.update(KEY_LAST, now);
		const release = await (deps.fetchLatest || fetchLatest)();
		const d = decide(release, current, context.globalState.get(KEY_TAG));
		if (!d.notify) { return; }
		await context.globalState.update(KEY_TAG, d.tag);
		const open = 'Open release page';
		const pick = await vscode.window.showInformationMessage(`VS Claude ${d.tag.startsWith('v') ? d.tag : 'v' + d.tag} is out`, open);
		if (pick === open) { await vscode.env.openExternal(vscode.Uri.parse(d.url)); }
	};
	const timer = setTimeout(() => { run().catch(() => { }); }, 15000);
	context.subscriptions.push({ dispose: () => clearTimeout(timer) });
	return { run };
}

module.exports = { register };
