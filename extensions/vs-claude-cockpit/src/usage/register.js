'use strict';
// Registers the Usage screen: command vsClaude.openUsage, one webview editor tab, refresh on file change and every 60 s.
// Called from extension.js as register(context, vscode, { claudeDir }) and returns { show, update }.
// Read-only: it reads latest.json, log.csv and the session files, nothing else.
const fs = require('fs');
const path = require('path');
const { loadUsageLog, scanActivity, buildUsageModel } = require('../data/usageHistory');
const { safeRead } = require('../data/util');
const { renderUsageHtml } = require('./usageHtml');
const { makeNonce } = require('../home/homeHtml');

function debounce(fn, ms) { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; }

/**
 * @param {object} context vscode.ExtensionContext
 * @param {object} vscode the vscode module
 * @param {{claudeDir: () => string}} deps
 */
function register(context, vscode, deps) {
	const claudeDir = deps.claudeDir;
	const cache = new Map();          // session file -> activity entry (until mtime or size changes)
	let panel, entries = null, scanning = false, dirty = false, timer;

	const model = () => {
		const dir = claudeDir();
		return buildUsageModel({
			usageText: safeRead(path.join(dir, 'usage', 'latest.json')),
			points: loadUsageLog(path.join(dir, 'usage', 'log.csv')),
			activityEntries: entries,
		});
	};
	const post = () => {
		if (!panel) { return; }
		try { panel.webview.postMessage({ type: 'model', model: model() }); }
		catch (err) { panel.webview.postMessage({ type: 'error', message: err.message }); }
	};
	// The scan runs after the first paint and is cached; a request during a scan is remembered and run once afterwards.
	async function scan() {
		if (scanning) { dirty = true; return; }
		scanning = true;
		try {
			do {
				dirty = false;
				entries = await scanActivity(path.join(claudeDir(), 'projects'), cache);
				post();
			} while (dirty);
		} catch (err) { entries = entries || []; post(); }
		finally { scanning = false; }
	}
	const update = () => { post(); };

	function watchAll() {
		const subs = [];
		const onUsage = debounce(update, 500), onProjects = debounce(scan, 5000);
		const w = (dir, recursive, fn) => {
			try { const x = fs.watch(dir, { recursive }, fn); x.on('error', () => { /* folder vanished: the 60 s tick still refreshes */ }); subs.push(x); } catch { /* missing folder: skip */ }
		};
		w(path.join(claudeDir(), 'usage'), false, onUsage);
		w(path.join(claudeDir(), 'projects'), true, onProjects);
		timer = setInterval(update, 60000);
		return () => { subs.forEach(x => x.close()); clearInterval(timer); };
	}

	let stopWatching;
	function show() {
		if (panel) { panel.reveal(); post(); return; }
		panel = vscode.window.createWebviewPanel('vsClaude.usageScreen', 'Usage', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
		if (deps.tabIcon) { panel.iconPath = deps.tabIcon('usage'); }
		panel.webview.html = renderUsageHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: vscode.workspace.getConfiguration('vsClaude').get('motion', 'rich') });
		panel.webview.onDidReceiveMessage(m => {
			if (!m || typeof m !== 'object') { return; }
			if (m.type === 'ready') { post(); scan(); }
			if (m.type === 'refresh') { post(); scan(); }
		}, undefined, context.subscriptions);
		stopWatching = watchAll();
		panel.onDidDispose(() => { panel = undefined; if (stopWatching) { stopWatching(); stopWatching = undefined; } }, undefined, context.subscriptions);
	}

	context.subscriptions.push(vscode.commands.registerCommand('vsClaude.openUsage', () => (vscode.workspace.getConfiguration('vsClaude').get('useCoreViews', false) === true ? vscode.commands.executeCommand('vsClaude.core.openUsage') : show())));
	context.subscriptions.push({ dispose: () => { if (stopWatching) { stopWatching(); } } });
	return { show, update };
}

module.exports = { register };
