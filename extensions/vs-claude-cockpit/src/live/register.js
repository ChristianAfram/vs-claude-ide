'use strict';
// Claude live: opens the file Claude just wrote and types it out over the real file, with
// decorations only. The document is never edited and never dirty.
// register(context, vscode, { claudeDir }) -> { dispose-able stuff is pushed to context.subscriptions }
const fs = require('fs');
const path = require('path');
const { Tailer } = require('./events');
const { locateEdits, matchEol } = require('./locate');
const { resolveSpeed } = require('./speed');
const { buildPlan, frameAt, followTarget } = require('./reveal');

const CORAL = '#D97757';
const MAX_BYTES = 1024 * 1024;   // bigger files just open
const SYNC_WAIT_MS = 2000;       // wait for the editor to reload the file from disk
const FRAME_MS = 16;
const SCROLL_MS = 40;            // least time between two follow scrolls
const OWN_SCROLL_MS = 600;       // visible-range changes this soon after our own scroll are ours
const STALE_MS = 30000;          // ignore events older than this

function register(context, vscode, deps) {
	const cfg = () => vscode.workspace.getConfiguration('vsClaude.live');
	const enabled = () => cfg().get('enabled', true) !== false;
	const liveDir = () => path.join(deps.claudeDir(), 'live');
	const logFile = () => path.join(liveDir(), 'events.jsonl');

	const hiddenType = vscode.window.createTextEditorDecorationType({ opacity: '0' });
	const typedType = vscode.window.createTextEditorDecorationType({ backgroundColor: 'rgba(217,119,87,0.10)', borderRadius: '2px' });
	const caretType = vscode.window.createTextEditorDecorationType({
		after: { contentText: '​', textDecoration: `none; border-left: 2px solid ${CORAL}; margin-left: -1px; box-shadow: 0 0 6px 1px rgba(217,119,87,.75)` },
	});
	const ghostType = vscode.window.createTextEditorDecorationType({});
	context.subscriptions.push(hiddenType, typedType, caretType, ghostType);

	/** key (fsPath) -> running animation */
	const anims = new Map();
	/** key -> token of the newest event being prepared (older ones give up) */
	const pending = new Map();
	let timer;
	let tailer;
	let poller;
	const lensEmitter = new vscode.EventEmitter();

	// ----- status bar toggle
	const bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 99);
	bar.command = 'vsClaude.live.toggle';
	const drawBar = () => {
		const on = enabled();
		bar.text = on ? '$(pulse) Live' : '$(circle-slash) Live';
		bar.color = on ? CORAL : new vscode.ThemeColor('statusBarItem.foreground');
		bar.tooltip = on ? 'Claude live is on: files Claude writes open and type out here. Click to turn off.' : 'Claude live is off. Click to turn on.';
		bar.show();
	};
	context.subscriptions.push(bar);

	// ----- animation
	const toRange = (doc, a, b) => new vscode.Range(doc.positionAt(a), doc.positionAt(b));

	function clearEditor(editor) {
		editor.setDecorations(hiddenType, []); editor.setDecorations(typedType, []);
		editor.setDecorations(caretType, []); editor.setDecorations(ghostType, []);
	}
	function clearDoc(doc) {
		for (const ed of vscode.window.visibleTextEditors) { if (ed.document === doc) { clearEditor(ed); } }
	}
	function finish(key) {
		const a = anims.get(key);
		if (!a) { return; }
		anims.delete(key);
		clearDoc(a.doc);
		lensEmitter.fire();
		if (!anims.size && timer) { clearInterval(timer); timer = undefined; }
	}
	const finishAll = () => { for (const k of [...anims.keys()]) { finish(k); } pending.clear(); };

	function paint(a, editor, fr) {
		const doc = a.doc;
		const sig = `${fr.hidden.map(h => h.join('-')).join(',')}|${fr.typed ? fr.typed.join('-') : ''}|${fr.caret}|${fr.ghost ? fr.ghost.text : ''}`;
		if (a.sigs.get(editor) === sig) { return; }
		a.sigs.set(editor, sig);
		editor.setDecorations(hiddenType, fr.hidden.map(h => toRange(doc, h[0], h[1])));
		editor.setDecorations(typedType, fr.typed ? [toRange(doc, fr.typed[0], fr.typed[1])] : []);
		editor.setDecorations(caretType, fr.caret === null ? [] : [toRange(doc, fr.caret, fr.caret)]);
		editor.setDecorations(ghostType, fr.ghost ? [{
			range: toRange(doc, fr.ghost.at, fr.ghost.at),
			renderOptions: { before: { contentText: fr.ghost.text, color: '#F85149', backgroundColor: 'rgba(248,81,73,0.16)', textDecoration: 'line-through', margin: '0 2px 0 0' } },
		}] : []);
	}

	function follow(a, editor, fr, now) {
		if (fr.caret === null || now - a.lastScroll < SCROLL_MS) { return; }
		const vis = editor.visibleRanges;
		if (!vis.length) { return; }
		const l = a.doc.positionAt(fr.caret).line;
		a.caretLine = l;
		const t = followTarget(l, vis[0].start.line, vis[vis.length - 1].end.line, a.doc.lineCount, a.away === true);
		if (!t) { return; }
		a.lastScroll = now;
		a.ownUntil = now + OWN_SCROLL_MS;
		editor.revealRange(new vscode.Range(t.line, 0, t.line, 0), t.center ? vscode.TextEditorRevealType.InCenterIfOutsideViewport : vscode.TextEditorRevealType.Default);
	}

	function tick() {
		const now = Date.now();
		for (const [key, a] of [...anims]) {
			const fr = frameAt(a.plan, now - a.t0, i => a.doc.getText(new vscode.Range(a.doc.positionAt(i), a.doc.positionAt(i + 1))).charCodeAt(0));
			if (fr.done) { finish(key); continue; }
			for (const ed of vscode.window.visibleTextEditors) {
				if (ed.document !== a.doc) { continue; }
				paint(a, ed, fr); follow(a, ed, fr, now);
			}
		}
	}

	function start(a) {
		anims.get(a.key) && finish(a.key);
		anims.set(a.key, a);
		lensEmitter.fire();
		if (!timer) { timer = setInterval(tick, FRAME_MS); }
		tick();
	}

	// ----- one event
	let seq = 0;
	let focusChain = Promise.resolve();
	async function handle(ev) {
		if (!enabled()) { return; }
		if (ev.ts && Date.now() - ev.ts > STALE_MS) { return; }
		const fp = ev.filePath;
		if (fp.startsWith(liveDir() + path.sep)) { return; }
		let st;
		try { st = await fs.promises.stat(fp); } catch { return; }
		if (!st.isFile()) { return; }
		const token = ++seq;
		pending.set(fp, token);
		finish(fp);
		// focus moves in event order, so the newest event ends up in front
		const before = focusChain;
		let release;
		focusChain = new Promise(r => { release = r; });
		const uri = vscode.Uri.file(fp);
		let doc;
		try {
			try { doc = await vscode.workspace.openTextDocument(uri); } catch {
				await before;
				try { await vscode.commands.executeCommand('vscode.open', uri); } catch { /* not openable */ }
				return;
			}
			await before;
			if (pending.get(fp) !== token || !enabled()) { return; }
			const active = vscode.window.activeTextEditor;
			await vscode.window.showTextDocument(doc, { viewColumn: active ? active.viewColumn : vscode.ViewColumn.One, preview: false, preserveFocus: false });
		} finally { release(); }
		if (ev.tool === 'NotebookEdit' || st.size > MAX_BYTES || doc.isDirty) { return; }

		// wait until the editor shows what is on disk now
		let disk;
		try { disk = (await fs.promises.readFile(fp, 'utf8')).replace(/\r\n/g, '\n'); } catch { return; }
		const t1 = Date.now();
		while (doc.getText().replace(/\r\n/g, '\n') !== disk) {
			if (Date.now() - t1 > SYNC_WAIT_MS || pending.get(fp) !== token || doc.isDirty) { return; }
			await new Promise(r => setTimeout(r, 40));
		}
		if (pending.get(fp) !== token || !enabled()) { return; }
		const text = doc.getText();
		let segments;
		if (ev.full) { segments = text.length ? [{ start: 0, end: text.length, old: '' }] : []; }
		else { segments = locateEdits(text, matchEol(text, ev.edits), { replaceAll: ev.replaceAll }).segments; }
		if (!segments.length) { return; }
		const cps = resolveSpeed(cfg().get('speed', 'real'), ev.speedCps);
		const plan = buildPlan(segments, cps);
		const a = { key: fp, doc, plan, t0: Date.now(), sigs: new Map(), lastScroll: 0 };
		start(a);
		const first = segments[0].start;
		for (const ed of vscode.window.visibleTextEditors) {
			if (ed.document === doc) { const p = doc.positionAt(first); ed.revealRange(new vscode.Range(p, p), vscode.TextEditorRevealType.InCenterIfOutsideViewport); }
		}
	}

	// ----- tail on/off
	function startTail() {
		stopTail();
		if (!enabled()) { return; }
		tailer = new Tailer(logFile(), ev => { handle(ev).catch(() => { /* never surface */ }); });
		poller = setInterval(() => tailer && tailer.poll(), 100);
	}
	function stopTail() { if (poller) { clearInterval(poller); poller = undefined; } tailer = undefined; }
	context.subscriptions.push({ dispose() { stopTail(); finishAll(); if (timer) { clearInterval(timer); timer = undefined; } } });

	// ----- the owner types in, or closes, an animated document: stop at once
	context.subscriptions.push(vscode.workspace.onDidChangeTextDocument(e => {
		if (!e.contentChanges.length) { return; }
		for (const [key, a] of anims) { if (a.doc === e.document) { finish(key); } }
	}));
	context.subscriptions.push(vscode.workspace.onDidCloseTextDocument(doc => {
		for (const [key, a] of anims) { if (a.doc === doc) { finish(key); } }
	}));
	// the owner scrolls by hand while the caret is out of view: stop following until it is in view again
	context.subscriptions.push(vscode.window.onDidChangeTextEditorVisibleRanges(e => {
		const vis = e.visibleRanges;
		if (!vis.length) { return; }
		const now = Date.now();
		for (const a of anims.values()) {
			if (a.doc !== e.textEditor.document || typeof a.caretLine !== 'number') { continue; }
			const inView = a.caretLine >= vis[0].start.line && a.caretLine <= vis[vis.length - 1].end.line;
			if (inView) { a.away = false; } else if (now > (a.ownUntil || 0)) { a.away = true; }
		}
	}));
	// a tab that becomes visible mid-animation gets its decorations at once
	context.subscriptions.push(vscode.window.onDidChangeVisibleTextEditors(() => { if (anims.size) { tick(); } }));

	// ----- commands, setting, code lens
	context.subscriptions.push(vscode.commands.registerCommand('vsClaude.live.toggle', async () => {
		await cfg().update('enabled', !enabled(), vscode.ConfigurationTarget.Global);
	}));
	context.subscriptions.push(vscode.commands.registerCommand('vsClaude.live.skip', () => {
		const ed = vscode.window.activeTextEditor;
		const mine = ed && [...anims.entries()].find(([, a]) => a.doc === ed.document);
		if (mine) { finish(mine[0]); } else { finishAll(); }
	}));
	context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => {
		if (!e.affectsConfiguration('vsClaude.live.enabled') && !e.affectsConfiguration('vsClaude.live.speed')) { return; }
		if (e.affectsConfiguration('vsClaude.live.enabled')) {
			drawBar();
			if (enabled()) { startTail(); } else { stopTail(); finishAll(); }
		}
	}));
	context.subscriptions.push(vscode.languages.registerCodeLensProvider({ scheme: 'file' }, {
		onDidChangeCodeLenses: lensEmitter.event,
		provideCodeLenses(doc) {
			if (![...anims.values()].some(a => a.doc === doc)) { return []; }
			return [new vscode.CodeLens(new vscode.Range(0, 0, 0, 0), { title: '$(pulse) Claude is writing  ·  Skip', command: 'vsClaude.live.skip' })];
		},
	}));
	context.subscriptions.push(lensEmitter);

	drawBar();
	startTail();
	return { finishAll };
}

module.exports = { register };
