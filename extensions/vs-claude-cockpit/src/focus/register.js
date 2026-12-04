'use strict';
// Registers the Focus screen: command vsClaude.openFocus, one webview editor tab wired to the pure handler (focus/handler.js).
// Called from extension.js as register(context, vscode, deps) and returns { show, update }.
//   deps = { vaultDir: () => string, tabIcon?: (name) => Uri, onWritten?: () => void, wrap?: string[] }
//   deps.onWritten runs after Done ticked a line (the integrator refreshes the Tasks board and Home there).
//   deps.wrap: optional command prefix for the one claude -p call, e.g. the capped systemd-run scope.
// Actions the handler may return: open, session, notify, refresh. Nothing else is performed here.
const os = require('os');
const { createHandler } = require('./handler');
const { renderFocusHtml } = require('./focusHtml');
const { makeNonce } = require('../home/homeHtml');

function register(context, vscode, deps) {
	let panel;
	const out = vscode.window.createOutputChannel ? vscode.window.createOutputChannel('VS claude Focus') : null;
	const handler = createHandler({
		home: os.homedir(),
		get vaultPath() { return deps.vaultDir(); },
		now: () => Date.now(),
		log: m => { if (out) { out.appendLine(m); } },
		wrap: deps.wrap,
		onTicked: deps.onTicked,
		sounds: () => vscode.workspace.getConfiguration('vsClaude').get('sounds', true),
	});

	async function perform(a) {
		if (!a || typeof a !== 'object') { return; }
		switch (a.type) {
			case 'open': {
				const line = Number.isInteger(a.line) && a.line >= 0 ? a.line : 0;
				await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(a.path), { selection: new vscode.Range(line, 0, line, 0) });
				break;
			}
			case 'notify': vscode.window.showInformationMessage(String(a.text || '')); break;
			case 'refresh': if (deps.onWritten) { deps.onWritten(); } break;
			case 'session': break;   // Focus never returns this one
		}
	}

	async function onMessage(m) {
		if (!m || typeof m !== 'object') { return; }
		try {
			const r = await handler.message(m);
			if (panel && r && r.reply) { panel.webview.postMessage(r.reply); }
			for (const a of (r && r.actions) || []) { await perform(a); }
		} catch (err) { if (out) { out.appendLine(`focus: ${err.message}`); } }
	}

	const post = async () => { if (panel) { panel.webview.postMessage({ type: 'model', model: await handler.model() }); } };

	function show() {
		if (panel) { panel.reveal(); post(); return; }
		panel = vscode.window.createWebviewPanel('vsClaude.focus', 'Focus', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
		if (deps.tabIcon) { panel.iconPath = deps.tabIcon('focus'); }
		panel.webview.html = renderFocusHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: vscode.workspace.getConfiguration('vsClaude').get('motion', 'rich') });
		panel.webview.onDidReceiveMessage(onMessage, undefined, context.subscriptions);
		panel.onDidDispose(() => { panel = undefined; }, undefined, context.subscriptions);
	}

	context.subscriptions.push(vscode.commands.registerCommand('vsClaude.openFocus', () => (vscode.workspace.getConfiguration('vsClaude').get('useCoreViews', false) === true ? vscode.commands.executeCommand('vsClaude.core.openFocus') : show())));
	context.subscriptions.push({ dispose: () => handler.dispose() });
	return { show, update: () => { post(); } };
}

module.exports = { register };
