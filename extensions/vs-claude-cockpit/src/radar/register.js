'use strict';
// Registers the Agent radar screen: command vsClaude.openRadar, one webview editor tab wired to the pure handler.
// Called from extension.js as register(context, vscode, { claudeDir, vaultPath, tabIcon?, log? }) and returns { show }.
// Nothing runs while the tab is hidden or closed: the page polls itself, and only while it is visible (the host also tells it when the tab is hidden).
const os = require('os');
const path = require('path');
const { createHandler } = require('./handler');
const { scanSession } = require('../data/sessions');
const { renderRadarHtml } = require('./radarHtml');
const { makeNonce } = require('../home/homeHtml');

/**
 * @param {object} context vscode.ExtensionContext
 * @param {object} vscode the vscode module
 * @param {{claudeDir?: () => string, vaultPath?: () => string, tabIcon?: (name: string) => any, log?: (m: string) => void}} deps
 */
function register(context, vscode, deps) {
	deps = deps || {};
	let panel, handler;

	const home = () => (deps.claudeDir ? path.dirname(deps.claudeDir()) : os.homedir());

	async function perform(action) {
		try {
			if (action.type === 'open' && typeof action.path === 'string') {
				const opts = action.line ? { selection: new vscode.Range(action.line - 1, 0, action.line - 1, 0) } : {};
				await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(action.path), opts);
			} else if (action.type === 'session') {
				// same command as the Sessions tree: open its generated summary. Names are checked so a path can never escape the projects folder.
				const ok = x => typeof x === 'string' && /^[\w.-]+$/.test(x) && x !== '..' && x !== '.';
				if (!ok(action.projectDir) || !ok(action.sessionId)) { return; }
				const file = path.join(home(), '.claude', 'projects', action.projectDir, action.sessionId + '.jsonl');
				const info = scanSession(file);
				await vscode.commands.executeCommand('vsClaude.openSession', { file, id: action.sessionId, cwd: info.cwd || home(), title: info.title });
			} else if (action.type === 'notify' && action.text) {
				vscode.window.showInformationMessage(String(action.text));
			} else if (action.type === 'refresh' && panel) {
				const r = await handler.message({ type: 'refresh' });
				if (r.reply) { panel.webview.postMessage(r.reply); }
			}
		} catch (err) { if (deps.log) { deps.log('radar action failed: ' + err.message); } }
	}

	async function onMessage(m) {
		if (!panel || !m || typeof m !== 'object') { return; }
		try {
			const r = await handler.message(m);
			if (r.reply && panel) { panel.webview.postMessage(r.reply); }
			for (const a of r.actions || []) { await perform(a); }
		} catch (err) { if (panel) { panel.webview.postMessage({ type: 'error', message: err.message }); } }
	}

	function show() {
		if (panel) { panel.reveal(); return; }
		handler = createHandler({ home: home(), vaultPath: deps.vaultPath ? deps.vaultPath() : '', now: Date.now, log: deps.log });
		panel = vscode.window.createWebviewPanel('vsClaude.radarScreen', 'Agent radar', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
		if (deps.tabIcon) { panel.iconPath = deps.tabIcon('radar'); }
		panel.webview.html = renderRadarHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: vscode.workspace.getConfiguration('vsClaude').get('motion', 'rich') });
		panel.webview.onDidReceiveMessage(onMessage, undefined, context.subscriptions);
		panel.onDidChangeViewState(e => { if (panel) { panel.webview.postMessage({ type: 'visibility', visible: e.webviewPanel.visible }); } }, undefined, context.subscriptions);
		panel.onDidDispose(() => { panel = undefined; if (handler) { handler.dispose(); handler = undefined; } }, undefined, context.subscriptions);
	}

	context.subscriptions.push(vscode.commands.registerCommand('vsClaude.openRadar', () => (vscode.workspace.getConfiguration('vsClaude').get('useCoreViews', false) === true ? vscode.commands.executeCommand('vsClaude.core.openRadar') : show())));
	context.subscriptions.push({ dispose: () => { if (handler) { handler.dispose(); } } });
	return { show };
}

module.exports = { register };
