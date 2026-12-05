'use strict';
// Registers the Knowledge library: the command vsClaude.openKnowledge and its webview tab.
// The page names a file by id (a path below knowledge/) and a line number; both are checked against the last model sent.
const path = require('path');
const { buildKnowledgeModel, listKnowledgeFiles } = require('../data/knowledge');
const { renderKnowledgeHtml } = require('./knowledgeHtml');
const { makeNonce } = require('../home/homeHtml');
const fs = require('fs');
const { expandHome, neutralizeMarkdown } = require('../data/util');

// The Markdown preview shows a neutralised copy (no images, no raw HTML), so a knowledge file with web content in it loads nothing when previewed.
const PREVIEW_SCHEME = 'vsclaude-knowledge';

/**
 * @param context  the extension context
 * @param vscode   the vscode module
 * @param deps     optional: { claudeDir: () => string }  (default: setting vsClaude.claudeDir or ~/.claude)
 * @returns {{ show(): void, update(): void }}  update() re-sends the model (call it when ~/.claude/knowledge changes)
 */
function register(context, vscode, deps = {}) {
	const claudeDir = deps.claudeDir || (() => expandHome(vscode.workspace.getConfiguration('vsClaude').get('claudeDir') || '~/.claude'));
	let panel;
	let known = new Map();        // id -> { path, lines } of the last model sent
	context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(PREVIEW_SCHEME, {
		provideTextDocumentContent(uri) {
			const f = known.get(decodeURIComponent(uri.query));
			if (!f) { return '# Not available\n\nReopen the Knowledge tab and try again.\n'; }
			try { return neutralizeMarkdown(fs.readFileSync(f.path, 'utf8')); } catch (err) { return `# Could not read the file\n\n${neutralizeMarkdown(err.message)}\n`; }
		},
	}));

	function post() {
		if (!panel) { return; }
		try {
			const dir = claudeDir();
			const model = buildKnowledgeModel({ claudeDir: dir });
			const paths = new Map(listKnowledgeFiles(dir).map(f => [f.rel, f.abs]));
			known = new Map();
			for (const t of model.topics) { for (const f of t.files) { if (paths.has(f.id)) { known.set(f.id, { path: paths.get(f.id), lines: f.lines }); } } }
			panel.webview.postMessage({ type: 'model', model });
		} catch (err) { panel.webview.postMessage({ type: 'error', message: err.message }); }
	}

	async function onMessage(m) {
		if (!m || typeof m !== 'object') { return; }
		if (m.type === 'ready') { post(); return; }
		const f = typeof m.id === 'string' ? known.get(m.id) : undefined;
		if (!f) { return; }
		const uri = vscode.Uri.file(f.path);
		if (m.type === 'open') {
			const line = Number.isInteger(m.line) ? Math.min(Math.max(m.line, 1), Math.max(f.lines, 1)) : 1;
			const pos = new vscode.Position(line - 1, 0);
			await vscode.commands.executeCommand('vscode.open', uri, { selection: new vscode.Range(pos, pos), preview: false });
		} else if (m.type === 'preview') {
			await vscode.commands.executeCommand('markdown.showPreview', vscode.Uri.from({ scheme: PREVIEW_SCHEME, path: '/' + path.basename(f.path), query: encodeURIComponent(m.id) }));
		}
	}

	function show() {
		if (panel) { panel.reveal(); post(); return; }
		panel = vscode.window.createWebviewPanel('vsClaude.knowledge', 'Knowledge', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
		if (deps.tabIcon) { panel.iconPath = deps.tabIcon('knowledge'); }
		panel.webview.html = renderKnowledgeHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: vscode.workspace.getConfiguration('vsClaude').get('motion', 'rich') });
		panel.webview.onDidReceiveMessage(onMessage, undefined, context.subscriptions);
		panel.onDidDispose(() => { panel = undefined; known = new Map(); }, undefined, context.subscriptions);
	}

	context.subscriptions.push(vscode.commands.registerCommand('vsClaude.openKnowledge', () => (vscode.workspace.getConfiguration('vsClaude').get('useCoreViews', false) === true ? vscode.commands.executeCommand('vsClaude.core.openKnowledge') : show())));
	return { show, update: post };
}

module.exports = { register, PREVIEW_SCHEME };
