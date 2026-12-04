'use strict';
// Registers Ask my brain: the command vsClaude.openBrain and its webview tab. The page <-> handler wiring is generic;
// this file only performs the actions the handler returns (open a file at a line, open a session summary, show a notice).
const path = require('path');
const { createHandler } = require('./handler');
const { renderBrainHtml } = require('./brainHtml');
const { makeNonce } = require('../home/homeHtml');
const { expandHome } = require('../data/util');

/**
 * @param context  the extension context
 * @param vscode   the vscode module
 * @param deps     optional: { home, claudeDir: () => string, vaultPath: () => string, tabIcon }
 * @returns {{ show(): void }}
 */
function register(context, vscode, deps = {}) {
	const cfg = () => vscode.workspace.getConfiguration('vsClaude');
	const home = () => deps.home || require('os').homedir();
	const vault = () => (deps.vaultPath ? deps.vaultPath() : expandHome(cfg().get('vaultPath') || '~/Notes'));
	let panel, handler;

	async function perform(actions) {
		for (const a of actions || []) {
			if (a.type === 'open') {
				const line = Number.isInteger(a.line) && a.line > 0 ? a.line - 1 : 0;
				const pos = new vscode.Position(line, 0);
				await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(a.path), { selection: new vscode.Range(pos, pos), preview: false });
			} else if (a.type === 'session') {
				await vscode.commands.executeCommand('vsClaude.openSession', { file: path.join(a.projectDir, a.sessionId + '.jsonl'), id: a.sessionId, cwd: a.projectDir, title: a.title || ('Session ' + a.sessionId.slice(0, 8)) });
			} else if (a.type === 'notify') {
				vscode.window.showInformationMessage(a.text);
			}
		}
	}

	async function onMessage(m) {
		if (!panel || !handler) { return; }
		try {
			const out = await handler.message(m);
			if (out.reply && panel) { panel.webview.postMessage(out.reply); }
			await perform(out.actions);
		} catch (err) { if (panel) { panel.webview.postMessage({ type: 'results', seq: m && m.seq, q: '', error: err.message }); } }
	}

	const cleanQ = q => (typeof q === 'string' ? q.slice(0, 200) : '');
	function show(q) {
		q = cleanQ(q);
		if (panel) { panel.reveal(); if (q) { panel.webview.postMessage({ type: 'prefill', q }); } return; }
		handler = createHandler({ home: home(), vaultPath: vault(), now: () => Date.now(), log: () => { } });
		panel = vscode.window.createWebviewPanel('vsClaude.brain', 'Ask my brain', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
		if (deps.tabIcon) { panel.iconPath = deps.tabIcon('brain'); }
		panel.webview.html = renderBrainHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: cfg().get('motion', 'rich'), preamble: q ? `window.__brainInitial = ${JSON.stringify({ q }).replace(/</g, '\\u003c')};` : '' });
		panel.webview.onDidReceiveMessage(onMessage, undefined, context.subscriptions);
		panel.onDidDispose(() => { if (handler) { handler.dispose(); } panel = undefined; handler = undefined; }, undefined, context.subscriptions);
	}

	context.subscriptions.push(vscode.commands.registerCommand('vsClaude.openBrain', q => (cfg().get('useCoreViews', false) === true ? vscode.commands.executeCommand('vsClaude.core.openBrain', cleanQ(q)) : show(q))));
	return { show };
}

module.exports = { register };
