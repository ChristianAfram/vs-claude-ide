'use strict';
// The calm "locked" state of the Away inbox while vsClaude.away.enabled is false (default). Lives outside src/away/ on purpose.
// renderLockedHtml -> page; registerLocked -> the extension's vsClaude.openAway command showing it. Nothing here reads or writes jobs.
const { renderShell } = require('./glassStyles');
const { makeNonce } = require('../home/homeHtml');

const CSS = `.locked { min-height: 70vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; text-align: center; }
.locked h1 { font-size: 24px; } .locked p { margin: 0; color: var(--dim); max-width: 420px; }
.locked .vcrab { display: block; }`;
const JS = `(function () {
  var root = document.getElementById('root'); var box = document.createElement('div'); box.className = 'page locked';
  var pet = VSC_CRAB.make('doze', 90); var h = document.createElement('h1'); h.textContent = window.__locked ? 'Away needs Linux with bubblewrap' : 'Away opens after its safety review';
  var p = document.createElement('p'); p.textContent = window.__locked || 'Nothing can be queued or started yet. It turns on with the setting vsClaude.away.enabled once the review is done.';
  box.appendChild(pet); box.appendChild(h); box.appendChild(p); root.appendChild(box);
})();`;

function renderLockedHtml({ nonce, cspSource = "'self'", motion = 'rich', glass, unsupported = '' } = {}) {
	const pre = `window.__locked = ${JSON.stringify(String(unsupported)).replace(/</g, '\\u003c')};`;
	return renderShell({ nonce, cspSource, title: 'VS claude Away inbox (locked)', css: CSS, js: JS, preamble: pre, motion, glass });
}

function registerLocked(context, vscode, deps = {}) {
	let panel;
	const cfg = () => vscode.workspace.getConfiguration('vsClaude');
	function show() {
		if (panel) { panel.reveal(); return; }
		panel = vscode.window.createWebviewPanel('vsClaude.awayScreen', 'Away inbox', vscode.ViewColumn.Active, { enableScripts: true });
		if (deps.tabIcon) { panel.iconPath = deps.tabIcon('away'); }
		panel.webview.html = renderLockedHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: cfg().get('motion', 'rich'), unsupported: deps.unsupported || '' });
		panel.onDidDispose(() => { panel = undefined; }, undefined, context.subscriptions);
	}
	context.subscriptions.push(vscode.commands.registerCommand('vsClaude.openAway', () => (cfg().get('useCoreViews', false) === true ? vscode.commands.executeCommand('vsClaude.core.openAway') : show())));
	return { show, update() { /* nothing to refresh */ }, badgeCount: () => 0 };
}

module.exports = { renderLockedHtml, registerLocked };
