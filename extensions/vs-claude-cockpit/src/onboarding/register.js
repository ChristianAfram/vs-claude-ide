'use strict';
// Registers the welcome: command vsClaude.setup (also the Home button), one webview tab, shown by itself on the first launch
// until the owner finished or skipped it (flag in globalState, never in a file). Called as register(context, vscode, deps).
//   deps = { tabIcon?, claudeDir: () => string, onSettings?: () => void, onClosed?: (finished: boolean) => void }
// register() returns { show, pending } : pending() is true while the first-run welcome has not been finished or skipped (Home waits for it).
// Claude Code is NOT bundled: on first run the welcome installs it from Open VSX (the gallery in product.json) with the workbench command
// `workbench.extensions.installExtension`, once per window automatically, and again on the page's button; then the Claude theme pack the
// same way (one install after the other). Both publishers are in product.json trustedExtensionPublishers, so no trust dialog appears.
// How the setup prompt reaches the chat: the Claude Code command `claude-vscode.sidebar.open` takes { prompt } and fills the input of the
// chat in the side panel (it never opens a second chat tab in the editor area). The prompt is also copied to the clipboard every time,
// so when the chat does not take it the page says "Ctrl+V".
const fs = require('fs');
const path = require('path');
const { makeNonce } = require('../home/homeHtml');
const { renderWelcomeHtml } = require('./welcomeHtml');
const W = require('./welcomeState');
const { createInstaller } = require('./installClaudeCode');
const T = require('./themes');

const CLAUDE_CODE_ID = 'anthropic.claude-code';
const SHOW_DELAY_MS = 1500;
const OPEN_VSX_PAGE = 'https://open-vsx.org/extension/Anthropic/claude-code';

function register(context, vscode, deps = {}) {
	let panel;
	const cfg = () => vscode.workspace.getConfiguration('vsClaude');
	const templatesDir = path.join(__dirname, '..', '..', 'claude-setup');
	const getState = () => W.normalizeState(context.globalState.get(W.STATE_KEY));
	const setState = s => context.globalState.update(W.STATE_KEY, s);
	const installed = () => !!vscode.extensions.getExtension(CLAUDE_CODE_ID);
	let autoTried = false;
	const execute = (cmd, id) => vscode.commands.executeCommand(cmd, id);
	const installer = createInstaller({ id: CLAUDE_CODE_ID, execute, isInstalled: installed, onChange: () => post() });
	const themeInstalled = () => !!vscode.extensions.getExtension(T.THEME_PACK_ID);
	const themeInstaller = createInstaller({ id: T.THEME_PACK_ID, label: 'the Claude themes', execute, isInstalled: themeInstalled, onChange: () => post() });
	// One install at a time: every start joins the chain, so a second click or a second window event never starts a parallel download.
	let chain = Promise.resolve();
	const queue = (title, inst) => {
		const job = chain.then(() => Promise.resolve(vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title }, () => inst.start())).catch(() => { /* the page shows the failure */ }));
		chain = job;
		return job;
	};
	// Install now, with a progress notification as well as the page's own bar. `auto` runs at most once per window.
	function installClaudeCode(auto) {
		if (installed() || (auto && autoTried)) { return Promise.resolve(); }
		if (auto) { autoTried = true; }
		return queue('Installing Claude Code from Open VSX', installer);
	}
	let themesTried = false;
	function installThemes(auto) {
		if (themeInstalled() || (auto && themesTried)) { return Promise.resolve(); }
		if (auto) { themesTried = true; }
		return queue('Installing the Claude themes from Open VSX', themeInstaller);
	}
	if (vscode.extensions.onDidChange) { context.subscriptions.push(vscode.extensions.onDidChange(() => post())); }

	function model() {
		return W.buildModel({ state: getState(), claudeCodeInstalled: installed(), userName: cfg().get('userName', ''), notesDir: cfg().get('vaultPath', ''), templatesOk: fs.existsSync(path.join(templatesDir, 'CLAUDE.md')), install: installer.state(), theme: vscode.workspace.getConfiguration('workbench').get('colorTheme', ''), themeInstall: themeInstaller.state(), themePackInstalled: themeInstalled() });
	}
	const post = () => { if (panel) { panel.webview.postMessage({ type: 'model', model: model() }); } };
	async function apply(action) { await setState(W.reduce(getState(), action)); post(); }

	function buildPrompt() {
		return W.buildSetupPrompt({ templatesDir, claudeDir: deps.claudeDir ? deps.claudeDir() : path.join(require('os').homedir(), '.claude'), userName: cfg().get('userName', ''), notesDir: cfg().get('vaultPath', ''), binDir: path.join(__dirname, '..', '..', 'bin') });
	}
	// The "Copy prompt" button: the full prompt goes to the clipboard through the extension host (a webview has no reliable clipboard).
	async function copyPrompt() {
		try { await vscode.env.clipboard.writeText(buildPrompt()); return true; } catch { return false; }
	}

	async function sendPrompt() {
		const prompt = buildPrompt();
		await vscode.env.clipboard.writeText(prompt);
		if (!installed()) { return 'failed'; }
		try {
			await vscode.commands.executeCommand('claude-vscode.sidebar.open', { prompt });
			return 'prefilled';
		} catch { /* the command may not take a prompt in this version: open the chat and use the clipboard */ }
		try { await vscode.commands.executeCommand('claude-vscode.sidebar.open'); return 'clipboard'; } catch { return 'failed'; }
	}

	async function onMessage(m) {
		if (!m || typeof m !== 'object') { return; }
		try {
			switch (m.type) {
				case 'ready': post(); installClaudeCode(true).then(() => installThemes(true)); break;
				case 'recheck': post(); break;
				case 'install': installClaudeCode(false); break;
				case 'installThemes': installThemes(false); break;
				case 'pickTheme': {
					const label = T.themeLabel(m.label);
					if (!label) { break; }
					await vscode.workspace.getConfiguration('workbench').update('colorTheme', label, vscode.ConfigurationTarget.Global);
					await apply({ type: 'themePicked' });
					break;
				}
				case 'openExtensions': await vscode.commands.executeCommand('workbench.extensions.search', '@id:anthropic.claude-code'); break;
				case 'openVsx': await vscode.env.openExternal(vscode.Uri.parse(OPEN_VSX_PAGE)); break;
				case 'openClaude':
					try { await vscode.commands.executeCommand('claude-vscode.sidebar.open'); } catch { vscode.window.showInformationMessage('Claude Code is not installed yet. See step 1.'); }
					break;
				case 'signedIn': await apply({ type: 'signedIn', value: m.value === true }); break;
				case 'goto': case 'next': case 'back': await apply({ type: m.type, step: m.step }); break;
				case 'pickFolder': {
					const r = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false, openLabel: 'Use this folder' });
					if (r && r[0] && panel) { panel.webview.postMessage({ type: 'folder', path: r[0].fsPath }); }
					break;
				}
				case 'saveProfile': {
					const g = vscode.ConfigurationTarget.Global;
					await cfg().update('userName', W.cleanName(m.name), g);
					await cfg().update('vaultPath', W.cleanFolder(m.notes), g);
					if (deps.onSettings) { deps.onSettings(); }
					post();
					break;
				}
				case 'sendPrompt': { const mode = await sendPrompt(); if (panel) { panel.webview.postMessage({ type: 'promptResult', mode }); } break; }
				case 'copyPrompt': { const ok = await copyPrompt(); if (panel) { panel.webview.postMessage({ type: 'promptCopied', ok }); } break; }
				case 'getPrompt': if (panel) { panel.webview.postMessage({ type: 'promptText', text: buildPrompt() }); } break;
				case 'finish': await apply({ type: 'done' }); if (panel) { panel.dispose(); } break;
				case 'skip': await apply({ type: 'skip' }); if (panel) { panel.dispose(); } break;
			}
		} catch (err) { console.log('[vs-claude welcome]', err && err.message); }
	}

	function show() {
		if (panel) { panel.reveal(); post(); return; }
		panel = vscode.window.createWebviewPanel('vsClaude.welcome', 'Set up VS Claude', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
		if (deps.tabIcon) { panel.iconPath = deps.tabIcon('home'); }
		panel.webview.html = renderWelcomeHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: cfg().get('motion', 'rich') });
		panel.webview.onDidReceiveMessage(onMessage, undefined, context.subscriptions);
		panel.onDidDispose(() => { panel = undefined; if (deps.onClosed) { deps.onClosed(!W.shouldAutoShow(context.globalState.get(W.STATE_KEY))); } }, undefined, context.subscriptions);
	}

	context.subscriptions.push(vscode.commands.registerCommand('vsClaude.setup', show));
	if (W.shouldAutoShow(context.globalState.get(W.STATE_KEY))) {
		const t = setTimeout(() => { if (W.shouldAutoShow(context.globalState.get(W.STATE_KEY))) { show(); } }, SHOW_DELAY_MS);
		context.subscriptions.push({ dispose: () => clearTimeout(t) });
	}
	return { show, pending: () => W.shouldAutoShow(context.globalState.get(W.STATE_KEY)) };
}

module.exports = { register, CLAUDE_CODE_ID };
