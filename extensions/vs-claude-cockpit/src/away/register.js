'use strict';
// Registers the Away inbox: command vsClaude.openAway, one webview editor tab wired to the pure handler.
// Called from extension.js as register(context, vscode, { vaultPath, tabIcon, onBadge }) and returns { show, update, badgeCount }.
// deps.onBadge(n) is called whenever the number of unseen finished jobs changes (the integrator puts it on the activity bar).
// Reads and writes only through the handler (~/.claude/away and the job projects' away branches); never writes to the vault.
const os = require('os');
const fs = require('fs');
const path = require('path');
const { createHandler } = require('./handler');
const { badgeCount, jobsDir } = require('../data/away');
const { renderAwayHtml } = require('./awayHtml');
const { makeNonce } = require('../home/homeHtml');

function debounce(fn, ms) { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; }

function register(context, vscode, deps = {}) {
	const home = os.homedir();
	const cfg = () => vscode.workspace.getConfiguration('vsClaude');
	const handler = createHandler({ home, vaultPath: deps.vaultPath ? deps.vaultPath() : '', now: Date.now, log: m => { try { console.log('[vs-claude away]', m); } catch { /* no console */ } } });
	let panel, timer, lastBadge = -1, watcher;

	const badge = () => { const n = badgeCount(home); if (n !== lastBadge) { lastBadge = n; if (deps.onBadge) { try { deps.onBadge(n); } catch { /* integrator problem */ } } } return n; };
	async function post() {
		badge();
		if (!panel) { return; }
		try { panel.webview.postMessage({ type: 'model', model: await handler.model() }); }
		catch (err) { panel.webview.postMessage({ type: 'error', message: err.message }); }
	}
	async function perform(a) {
		if (a.type === 'open') { const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(a.path)); const ed = await vscode.window.showTextDocument(doc, { preview: false }); if (a.line) { const p = new vscode.Position(Math.max(0, a.line - 1), 0); ed.selection = new vscode.Selection(p, p); ed.revealRange(new vscode.Range(p, p)); } }
		else if (a.type === 'notify') { vscode.window.showInformationMessage(a.text); }
		else if (a.type === 'refresh') { await post(); }
		else if (a.type === 'session' && deps.openSession) { deps.openSession(a.projectDir, a.sessionId); }
	}
	async function onMessage(m) {
		if (!m || typeof m !== 'object') { return; }
		const r = await handler.message(m);
		if (r.reply && panel) { panel.webview.postMessage(r.reply); }
		for (const a of r.actions || []) { await perform(a); }
		badge();
	}
	function start() {
		if (timer) { return; }
		const kick = debounce(post, 400);
		try { watcher = fs.watch(jobsDir(home), { persistent: false }, kick); watcher.on('error', () => { /* folder not made yet: the interval still refreshes */ }); } catch { /* no jobs folder yet */ }
		timer = setInterval(post, 15000);
	}
	function show() {
		if (panel) { panel.reveal(); post(); return; }
		panel = vscode.window.createWebviewPanel('vsClaude.awayScreen', 'Away inbox', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
		if (deps.tabIcon) { panel.iconPath = deps.tabIcon('away'); }
		panel.webview.html = renderAwayHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: cfg().get('motion', 'rich') });
		panel.webview.onDidReceiveMessage(onMessage, undefined, context.subscriptions);
		panel.onDidDispose(() => { panel = undefined; }, undefined, context.subscriptions);
	}
	start();
	post();
	context.subscriptions.push(vscode.commands.registerCommand('vsClaude.openAway', () => (cfg().get('useCoreViews', false) === true ? vscode.commands.executeCommand('vsClaude.core.openAway') : show())));
	context.subscriptions.push({ dispose: () => { clearInterval(timer); timer = undefined; if (watcher) { watcher.close(); } handler.dispose(); } });
	return { show, update: post, badgeCount: badge };
}

module.exports = { register };
