'use strict';
// Registers the Crab army screen: command vsClaude.openCrabArmy, one webview editor tab wired to the pure handler.
// Called from extension.js as register(context, vscode, { claudeDir, tabIcon?, log? }) and returns { show }.
// Read only. Nothing runs while the tab is hidden or closed: the page polls itself, and only while it is visible.
const os = require('os');
const path = require('path');
const { createHandler } = require('./handler');
const { scanSession } = require('../data/sessions');
const { renderCrabHtml } = require('./crabHtml');
const { makeNonce } = require('../home/homeHtml');

function register(context, vscode, deps) {
	deps = deps || {};
	let panel, handler;
	const home = () => (deps.claudeDir ? path.dirname(deps.claudeDir()) : os.homedir());

	async function perform(action) {
		try {
			if (action.type === 'session') {
				// same command as the Sessions tree and the Radar; names are checked so a path can never leave the projects folder
				const ok = x => typeof x === 'string' && /^[\w.-]+$/.test(x) && x !== '..' && x !== '.';
				if (!ok(action.projectDir) || !ok(action.sessionId)) { return; }
				const file = path.join(home(), '.claude', 'projects', action.projectDir, action.sessionId + '.jsonl');
				const info = scanSession(file);
				await vscode.commands.executeCommand('vsClaude.openSession', { file, id: action.sessionId, cwd: info.cwd || home(), title: info.title });
			}
		} catch (err) { if (deps.log) { deps.log('crab army action failed: ' + err.message); } }
	}

	async function onMessage(m) {
		if (!panel || !m || typeof m !== 'object') { return; }
		try {
			const r = handler.message(m);
			if (r.reply && panel) { panel.webview.postMessage(r.reply); }
			for (const a of r.actions || []) { await perform(a); }
		} catch (err) { if (panel) { panel.webview.postMessage({ type: 'error', message: err.message }); } }
	}

	function show() {
		if (panel) { panel.reveal(); return; }
		handler = createHandler({ home: home(), now: Date.now });
		panel = vscode.window.createWebviewPanel('vsClaude.crabArmyScreen', 'Crab army', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
		if (deps.tabIcon) { panel.iconPath = deps.tabIcon('radar'); }
		panel.webview.html = renderCrabHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: vscode.workspace.getConfiguration('vsClaude').get('motion', 'rich') });
		panel.webview.onDidReceiveMessage(onMessage, undefined, context.subscriptions);
		panel.onDidChangeViewState(e => { if (panel) { panel.webview.postMessage({ type: 'visibility', visible: e.webviewPanel.visible }); } }, undefined, context.subscriptions);
		panel.onDidDispose(() => { panel = undefined; if (handler) { handler.dispose(); handler = undefined; } }, undefined, context.subscriptions);
	}

	context.subscriptions.push(vscode.commands.registerCommand('vsClaude.openCrabArmy', () => show()));
	context.subscriptions.push({ dispose: () => { if (handler) { handler.dispose(); } } });
	return { show };
}

module.exports = { register };
