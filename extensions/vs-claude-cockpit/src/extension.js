'use strict';
// Thin vscode layer. All parsing lives in ./data/*. Read-only except vault "VS claude/Tasks.md".
const fs = require('fs');
const path = require('path');
const os = require('os');
const vscode = require('vscode');
const { expandHome, formatWhen, stripMarkdown } = require('./data/util');
const { loadBrain } = require('./data/brain');
const { loadPlans, loadTasks, appendTask } = require('./data/vault');
const { loadTimers, timerDescription } = require('./data/timers');
const { loadProjects, summarizeSession, renderSummary, resumeCommand } = require('./data/sessions');
const { loadUsage, usageSeverity } = require('./data/usage');
const { buildHome } = require('./data/home');
const { renderHomeHtml, makeNonce } = require('./home/homeHtml');
const { graphRootRefusal, graphPageHtml } = require('./data/graphPage');
const { buildSkillsModel, resolveSkill, createUsageCache } = require('./data/skills');
const { renderSkillsHtml } = require('./skills/skillsHtml');
const { buildMemory } = require('./data/memory');
const { renderMemoryHtml } = require('./memory/memoryHtml');
const { indexAll, buildSessionsModel, planResume, isSessionId } = require('./data/sessionIndex');
const { renderSessionsHtml } = require('./sessions/sessionsHtml');
const { buildBoard, knownNotePaths, isKnownNote } = require('./data/tasks');
const { toggleTask, parseTaskLine } = require('./data/taskWrite');
const { renderTasksHtml } = require('./tasks/tasksHtml');
const registerKnowledge = require('./knowledge/register').register;
const registerUsage = require('./usage/register').register;
const { startPoller: startUsagePoller } = require('./data/usagePoll');
const registerLive = require('./live/register').register;
const registerRadar = require('./radar/register').register;
const registerAway = require('./away/register').register;
const registerFocus = require('./focus/register').register;
const registerAwayLocked = require('./ui/lockedScreen').registerLocked;
const registerBrain = require('./brain/register').register;
const registerUpdateCheck = require('./update/register').register;
const registerWelcome = require('./onboarding/register').register;
const { claimedTasks } = require('./data/away');
const { syncEnabled: syncAwayEnabled } = require('./data/awayEnable');

const SESSION_SCHEME = 'vsclaude-session';

/** Tab icon for a screen: media/tabs/<name>-light.svg and -dark.svg (the editor picks by theme). */
function tabIcon(context, name) {
	const f = tone => vscode.Uri.joinPath(context.extensionUri, 'media', 'tabs', `${name}-${tone}.svg`);
	return { light: f('light'), dark: f('dark') };
}

const cfg = () => vscode.workspace.getConfiguration('vsClaude');
const claudeDir = () => expandHome(cfg().get('claudeDir') || '~/.claude');
const vaultDir = () => expandHome(cfg().get('vaultPath') || '~/Notes');

class Node extends vscode.TreeItem {
	constructor(label, state = vscode.TreeItemCollapsibleState.None) { super(label, state); }
}

const message = text => Object.assign(new Node(text), { iconPath: new vscode.ThemeIcon('info') });
const open = (file, selection) => ({ command: 'vscode.open', title: 'Open', arguments: [vscode.Uri.file(file), selection ? { selection } : undefined] });

/** Base provider: children(element) returns Node[]; refresh() fires a change. */
class Provider {
	constructor(children) { this._children = children; this._emitter = new vscode.EventEmitter(); this.onDidChangeTreeData = this._emitter.event; }
	refresh() { this._emitter.fire(); }
	getTreeItem(e) { return e; }
	getParent() { return undefined; }
	async getChildren(e) {
		try { return await this._children(e); } catch (err) { return [message(`Could not read: ${err.message}`)]; }
	}
}

function brainNode(item, icon) {
	const n = new Node(item.label, item.children ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
	n.description = item.description;
	n.icon = icon;
	if (item.children) { n.iconPath = vscode.ThemeIcon.Folder; n.kids = item.children; }
	else { n.resourceUri = vscode.Uri.file(item.path); n.command = open(item.path); n.tooltip = item.path; n.iconPath = new vscode.ThemeIcon(icon); }
	return n;
}

function brainProvider() {
	const icons = { soul: 'heart', memory: 'book', skills: 'wand', knowledge: 'library', agents: 'robot', hooks: 'plug' };
	return new Provider(e => {
		if (e && e.kids) { return e.kids.map(k => brainNode(k, e.icon)); }
		if (e && e.group) {
			return e.group.items.length ? e.group.items.map(i => brainNode(i, icons[e.group.id])) : [message(e.group.emptyText)];
		}
		return loadBrain(claudeDir()).map(g => {
			const n = new Node(g.label, g.id === 'soul' && g.count === 1 ? vscode.TreeItemCollapsibleState.None : vscode.TreeItemCollapsibleState.Collapsed);
			n.description = String(g.count);
			n.iconPath = new vscode.ThemeIcon(icons[g.id]);
			n.group = g;
			n.id = `group:${g.id}`;
			if (g.id === 'soul' && g.count === 1) { n.command = open(g.items[0].path); n.group = undefined; }
			return n;
		});
	});
}

function workProvider() {
	const folder = (label, icon, count) => Object.assign(new Node(label, vscode.TreeItemCollapsibleState.Expanded), { description: String(count), iconPath: new vscode.ThemeIcon(icon) });
	return new Provider(async e => {
		const vault = vaultDir();
		if (!e) {
			const plans = loadPlans(vault), tasks = loadTasks(vault), timers = await loadTimers();
			const n1 = folder('Plans', 'notebook', plans.length); n1.kind = 'plans'; n1.data = plans;
			const taskTotal = tasks.reduce((n, g) => n + g.tasks.length, 0);
			const n2 = folder('Tasks', 'checklist', taskTotal); n2.kind = 'tasks'; n2.data = tasks;
			const n3 = folder('Routines', 'clock', timers.length); n3.kind = 'timers'; n3.data = timers;
			return [n1, n2, n3];
		}
		if (e.kind === 'plans') {
			return e.data.length ? e.data.map(p => Object.assign(new Node(p.label), { command: open(p.path), iconPath: new vscode.ThemeIcon('note'), resourceUri: undefined }))
				: [message(`No plans found in ${vault}`)];
		}
		if (e.kind === 'tasks') {
			return e.data.length ? e.data.map(g => Object.assign(new Node(g.label, vscode.TreeItemCollapsibleState.Expanded), { description: String(g.tasks.length), iconPath: new vscode.ThemeIcon('note'), taskGroup: g }))
				: [message('No open tasks')];
		}
		if (e.kind === 'timers') {
			return e.data.length ? e.data.map(t => Object.assign(new Node(t.unit.replace(/\.timer$/, '')), { description: timerDescription(t, Date.now()), tooltip: t.activates, iconPath: new vscode.ThemeIcon('watch') }))
				: [message('none yet')];
		}
		if (e.taskGroup) {
			return e.taskGroup.tasks.map(t => Object.assign(new Node(stripMarkdown(t.text)), {
				iconPath: new vscode.ThemeIcon('circle-outline'),
				command: open(e.taskGroup.path, new vscode.Range(t.line, 0, t.line, 0)),
			}));
		}
		return [];
	});
}

function sessionsProvider() {
	const cache = new Map();
	return new Provider(e => {
		if (e && e.project) {
			return e.project.sessions.map(s => {
				const n = new Node(s.title);
				n.description = formatWhen(s.lastTs);
				n.tooltip = `${s.id}\n${e.project.path}`;
				n.iconPath = new vscode.ThemeIcon('comment-discussion');
				n.contextValue = 'session';
				n.session = { file: s.file, id: s.id, cwd: e.project.path, title: s.title };
				n.command = { command: 'vsClaude.openSession', title: 'Open summary', arguments: [n.session] };
				return n;
			});
		}
		const projects = loadProjects(path.join(claudeDir(), 'projects'), cache);
		if (!projects.length) { return [message('No sessions found in ~/.claude/projects')]; }
		return projects.map(p => Object.assign(new Node(p.label, vscode.TreeItemCollapsibleState.Collapsed), {
			description: formatWhen(p.lastTs), iconPath: vscode.ThemeIcon.Folder, project: p, tooltip: p.path,
		}));
	});
}

function usageProvider(state) {
	return new Provider(() => {
		const u = loadUsage(path.join(claudeDir(), 'usage', 'latest.json'));
		state.last = u;
		if (!u.ok) { return [message(u.message)]; }
		const icons = ['pulse', 'calendar', u.stale ? 'warning' : 'history'];
		return u.rows.map((r, i) => Object.assign(new Node(r.label), { iconPath: new vscode.ThemeIcon(icons[i]) }));
	});
}

function debounce(fn, ms) { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; }

function watch(dir, recursive, onChange, subs) {
	try {
		const w = fs.watch(dir, { recursive }, onChange);
		w.on('error', () => { /* folder vanished: the 60 s tick still refreshes */ });
		subs.push({ dispose: () => w.close() });
	} catch { /* missing folder or no recursive support: skip */ }
}

/** The ticked-today list, ONE store for the Tasks board and Focus (the core keeps the same list in profile storage under vsClaude.core.tickedToday). */
function createTickStore(context) {
	const KEY = 'vsClaude.tickedToday';
	const today = () => new Date().toDateString();
	const get = () => { const s = context.globalState.get(KEY); return s && s.day === today() ? s.items : []; };
	const set = items => context.globalState.update(KEY, { day: today(), items });
	return { get, set, add(item) { set(get().filter(t => !(t.path === item.path && t.body === item.body)).concat([item])); } };
}

function activate(context) {
	const usageState = {};
	const ticks = createTickStore(context);
	const brain = brainProvider(), work = workProvider(), sessions = sessionsProvider(), usage = usageProvider(usageState);
	const reg = (id, p) => context.subscriptions.push(vscode.window.createTreeView(id, { treeDataProvider: p, showCollapseAll: id !== 'vsClaude.usage' }));
	const brainView = vscode.window.createTreeView('vsClaude.brain', { treeDataProvider: brain, showCollapseAll: true });
	context.subscriptions.push(brainView); reg('vsClaude.work', work); reg('vsClaude.sessions', sessions); reg('vsClaude.usage', usage);

	const bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
	bar.command = 'vsClaude.openUsage';
	context.subscriptions.push(bar);
	// The core draws the usage item when vsClaude.useCoreViews is on (default in VS claude); stock VS Code has no such setting.
	const coreDrawsBar = () => cfg().get('useCoreViews', false) === true;
	const refreshBar = () => {
		if (coreDrawsBar()) { bar.hide(); return; }
		const u = loadUsage(path.join(claudeDir(), 'usage', 'latest.json'));
		if (!u.ok) { bar.text = '$(pulse) usage: no data'; bar.tooltip = u.message; }
		else {
			const sev = usageSeverity(u);
			bar.text = `$(pulse) ${u.statusText}`; bar.tooltip = sev.tooltip;
			bar.backgroundColor = sev.background ? new vscode.ThemeColor(sev.background) : undefined;
		}
		if (!u.ok) { bar.backgroundColor = undefined; }
		bar.show();
	};
	refreshBar();
	context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('vsClaude.useCoreViews')) { refreshBar(); } }));

	const refreshUsage = () => { usage.refresh(); refreshBar(); homePanel.update(); usageScreen.update(); };
	const homePanel = createHome(context, brainView, brain);
	const skillsPanel = createSkills(context);
	const tasksPanel = createTasks(context, ticks, () => { work.refresh(); homePanel.update(); });
	const sessionsPanel = createSessionsBrowser(context);
	const memoryPanel = createMemory(context);
	const knowledge = registerKnowledge(context, vscode, { claudeDir, tabIcon: n => tabIcon(context, n) });
	const usageScreen = registerUsage(context, vscode, { claudeDir, tabIcon: n => tabIcon(context, n) });
	// Usage numbers on every OS: ask Anthropic's usage endpoint every few minutes while the app is open (src/data/usagePoll.js); off with vsClaude.usage.poll.
	const usagePoller = startUsagePoller({ get claudeDir() { return claudeDir(); }, enabled: () => cfg().get('usage.poll', true) === true, onResult: r => { if (r.ok) { refreshUsage(); } } });
	context.subscriptions.push({ dispose: () => usagePoller.stop() });
	registerLive(context, vscode, { claudeDir });
	registerUpdateCheck(context, vscode);
	const tab = n => tabIcon(context, n);
	registerRadar(context, vscode, { claudeDir, vaultPath: () => vaultDir(), tabIcon: tab, log: m => console.log('[vs-claude radar]', m) });
	const awaySup = require('./data/awaySupport').awaySupport();
	const awayOn = cfg().get('away.enabled', false) === true && awaySup.supported;   // locked until the runner's safety review is done
	// The runner (systemd timers) never reads settings: it starts jobs only while this record exists. Written now and on every change of the setting (the screen itself needs a window reload).
	const writeAwayRecord = () => syncAwayEnabled(os.homedir(), cfg().get('away.enabled', false) === true);
	writeAwayRecord();
	context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('vsClaude.away.enabled')) { writeAwayRecord(); } }));
	const awayScreen = !awayOn ? registerAwayLocked(context, vscode, { tabIcon: tab, unsupported: awaySup.supported ? '' : awaySup.reason }) : registerAway(context, vscode, {
		vaultPath: () => vaultDir(), tabIcon: tab,
		onBadge: n => { brainView.badge = n > 0 ? { value: n, tooltip: `${n} finished away ${n === 1 ? 'job' : 'jobs'} to look at` } : undefined; homePanel.update(); },
	});
	const focus = registerFocus(context, vscode, {
		vaultDir, tabIcon: tab,
		onWritten: () => { work.refresh(); tasksPanel.update(); homePanel.update(); },
		onTicked: item => ticks.add(item),
		wrap: require('./data/hostCaps').memoryScope(2),
	});
	registerBrain(context, vscode, { claudeDir, vaultPath: () => vaultDir(), tabIcon: tab });
	// First run: the welcome is the front editor; Home stays closed until the welcome is finished or skipped, then it opens (when nothing else is open).
	const welcome = registerWelcome(context, vscode, {
		claudeDir: () => claudeDir(), tabIcon: tab, onSettings: () => { homePanel.update(); tasksPanel.update(); },
		onClosed: () => { if (!welcome.pending() && vscode.window.tabGroups.all.every(g => g.tabs.length === 0)) { homePanel.show(); } },
	});
	const refreshAll = () => { brain.refresh(); work.refresh(); sessions.refresh(); refreshUsage(); skillsPanel.update(); tasksPanel.update(); sessionsPanel.update(); memoryPanel.update(); knowledge.update(); usageScreen.update(); focus.update(); awayScreen.update(); };

	// Content for the read-only session summary tab.
	context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(SESSION_SCHEME, {
		async provideTextDocumentContent(uri) {
			const file = decodeURIComponent(uri.query);
			try { return renderSummary(await summarizeSession(file)); } catch (err) { return `# Could not read session\n\n${err.message}\n`; }
		},
	}));

	const reg2 = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, fn));
	reg2('vsClaude.refresh', refreshAll);
	reg2('vsClaude.openSession', async s => {
		const uri = vscode.Uri.from({ scheme: SESSION_SCHEME, path: `/${s.title.replace(/[\\/]/g, ' ')}.md`, query: encodeURIComponent(s.file) });
		await vscode.commands.executeCommand('markdown.showPreview', uri);
	});
	reg2('vsClaude.copyResume', async node => {
		const s = node && node.session;
		if (!s) { return; }
		await vscode.env.clipboard.writeText(resumeCommand(s.cwd, s.id));
		vscode.window.setStatusBarMessage('Resume command copied', 3000);
	});
	reg2('vsClaude.newTask', async () => {
		const text = await vscode.window.showInputBox({ prompt: 'New task (one line)', placeHolder: 'What needs doing?' });
		if (!text || !text.trim()) { return; }
		try {
			const file = appendTask(vaultDir(), text);
			work.refresh(); tasksPanel.update();
			vscode.window.setStatusBarMessage(`Task added to ${path.basename(file)}`, 4000);
		} catch (err) { vscode.window.showErrorMessage(`Could not add the task: ${err.message}`); }
	});
	reg2('vsClaude.openGraph', () => openGraph(context));
	reg2('vsClaude.home', () => homePanel.show());
	// With vsClaude.useCoreViews on (the default in VS claude) the six screens are core editors: these commands hand over to
	// the core ones, so the palette and the extension's own buttons never open a second copy. Off (or stock VS Code): the panels here.
	const viaCore = (coreId, show) => () => (cfg().get('useCoreViews', false) === true ? vscode.commands.executeCommand(coreId) : show());
	reg2('vsClaude.openSkills', viaCore('vsClaude.core.openSkills', () => skillsPanel.show()));
	reg2('vsClaude.openTasks', viaCore('vsClaude.core.openTasks', () => tasksPanel.show()));
	reg2('vsClaude.openSessions', viaCore('vsClaude.core.openSessions', () => sessionsPanel.show()));
	reg2('vsClaude.openMemory', viaCore('vsClaude.core.openMemory', () => memoryPanel.show()));
	// Open Home on start, but only when no other editor is open (give restored editors a moment to appear).
	setTimeout(() => { if (!welcome.pending() && vscode.window.tabGroups.all.every(g => g.tabs.length === 0)) { homePanel.show(); } }, 1500);

	// Watchers (debounced) and the 60 s tick.
	const subs = context.subscriptions;
	const dir = claudeDir();
	const onBrain = debounce(() => { brain.refresh(); skillsPanel.update(); memoryPanel.update(); knowledge.update(); }, 1000);
	watch(dir, false, onBrain, subs);
	['skills', 'knowledge', 'agents', 'hooks'].forEach(d => watch(path.join(dir, d), true, onBrain, subs));
	watch(path.join(dir, 'projects'), false, debounce(() => sessions.refresh(), 2000), subs);
	watch(path.join(dir, 'projects'), true, debounce(() => sessionsPanel.update(), 4000), subs);
	watch(path.join(dir, 'projects'), true, debounce(() => memoryPanel.update(), 3000), subs);
	watch(path.join(dir, 'usage'), false, debounce(refreshUsage, 500), subs);
	watch(vaultDir(), true, debounce(() => { work.refresh(); tasksPanel.update(); focus.update(); }, 800), subs);
	watch(path.join(vaultDir(), 'VS claude'), false, debounce(() => { tasksPanel.update(); focus.update(); }, 150), subs);   // Claude's task log: a livelier tick on the board
	const tick = setInterval(() => { refreshUsage(); sessions.refresh(); }, 60000);
	subs.push({ dispose: () => clearInterval(tick) });
}

/** The Home dashboard: one webview panel, fed a view-model by postMessage; clicks come back as messages. */
function createHome(context, brainView, brainProvider) {
	let panel;
	let model;
	const build = () => buildHome({ claudeDir: claudeDir(), vaultDir: vaultDir(), graphPath: cfg().get('graphPath'), userName: cfg().get('userName') || '', awayEnabled: cfg().get('away.enabled', false) === true });
	const post = () => {
		if (!panel) { return; }
		try { model = build(); panel.webview.postMessage({ type: 'model', model }); } catch (err) { console.error('VS claude Home:', err); }
	};
	// Only things that are in the current model may be opened: the webview is not trusted with arbitrary paths.
	const known = {
		task: (p, line) => model && (model.tasks.some(t => t.path === p && (t.line === line || line === 0)) || (model.hero && model.hero.task.path === p && model.hero.task.line === line)),
		session: id => model && model.sessions.find(s => s.id === id),
	};
	async function onMessage(m) {
		if (!m || typeof m !== 'object') { return; }
		switch (m.type) {
			case 'ready': post(); break;
			case 'openTask': {
				if (!known.task(m.path, m.line)) { return; }
				const line = Number.isInteger(m.line) ? m.line : 0;
				await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(m.path), { selection: new vscode.Range(line, 0, line, 0) });
				break;
			}
			case 'openSession': {
				const s = known.session(m.id);
				if (s) { await vscode.commands.executeCommand('vsClaude.openSession', { file: s.file, id: s.id, cwd: s.cwd, title: s.title }); }
				break;
			}
			case 'copyResume': {
				const s = known.session(m.id);
				if (s) { await vscode.env.clipboard.writeText(resumeCommand(s.cwd, s.id)); }
				break;
			}
			case 'revealBrain': {
				if (!['skills', 'knowledge', 'memory', 'agents'].includes(m.group)) { return; }
				await vscode.commands.executeCommand('vsClaude.brain.focus');
				const roots = await brainProvider.getChildren();
				const node = roots.find(n => n.id === `group:${m.group}`);
				if (node) { try { await brainView.reveal(node, { expand: true, focus: true, select: true }); } catch { /* view not ready */ } }
				break;
			}
			case 'openGraph': await vscode.commands.executeCommand('vsClaude.openGraph'); break;
			case 'openSkills': await vscode.commands.executeCommand('vsClaude.openSkills'); break;
			case 'openSessions': await vscode.commands.executeCommand('vsClaude.openSessions'); break;
			case 'openMemory': await vscode.commands.executeCommand('vsClaude.openMemory'); break;
			case 'openTasks': await vscode.commands.executeCommand('vsClaude.openTasks'); break;
			case 'openKnowledge': await vscode.commands.executeCommand('vsClaude.openKnowledge'); break;
			case 'openUsage': await vscode.commands.executeCommand('vsClaude.openUsage'); break;
			case 'openFocus': await vscode.commands.executeCommand('vsClaude.openFocus'); break;
			case 'openAway': await vscode.commands.executeCommand('vsClaude.openAway'); break;
			case 'openSetup': await vscode.commands.executeCommand('vsClaude.setup'); break;
			case 'openRadar': await vscode.commands.executeCommand('vsClaude.openRadar'); break;
			case 'openBrain': await vscode.commands.executeCommand('vsClaude.openBrain', typeof m.q === 'string' ? m.q.slice(0, 200) : ''); break;
		}
	}
	return {
		update: post,
		show() {
			if (panel) { panel.reveal(); post(); return; }
			panel = vscode.window.createWebviewPanel('vsClaude.home', 'Home', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
			panel.iconPath = tabIcon(context, 'home');
			panel.webview.html = renderHomeHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: vscode.workspace.getConfiguration('vsClaude').get('motion', 'rich') });
			panel.webview.onDidReceiveMessage(onMessage, undefined, context.subscriptions);
			panel.onDidDispose(() => { panel = undefined; }, undefined, context.subscriptions);
		},
	};
}

/** The Skills screen: a webview tab. The page sends only a skill name; the path comes from our own list. */
function createSkills(context) {
	let panel;
	const cache = createUsageCache({ projectsDir: path.join(claudeDir(), 'projects') });
	const post = () => {
		if (!panel) { return; }
		try {
			const model = buildSkillsModel({ claudeDir: claudeDir(), counts: cache.peek().counts });
			panel.webview.postMessage({ type: 'model', model });
		} catch (err) { panel.webview.postMessage({ type: 'error', message: err.message }); }
	};
	// The scan runs after the first paint; the page shows "..." until it is done, then gets the numbers.
	const scan = () => { if (cache.isStale()) { cache.refreshIfStale().then(post, () => { /* keep "..." */ }); } };
	async function onMessage(m) {
		if (!m || typeof m !== 'object' || typeof m.name !== 'string') {
			if (m && m.type === 'ready') { post(); setTimeout(scan, 50); }
			return;
		}
		const skill = resolveSkill(claudeDir(), m.name);
		if (!skill) { return; }
		if (m.type === 'openSkill') { await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(skill.path)); }
		if (m.type === 'revealSkill') { await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(skill.path)); }
	}
	return {
		update: post,
		show() {
			if (panel) { panel.reveal(); post(); scan(); return; }
			panel = vscode.window.createWebviewPanel('vsClaude.skills', 'Skills', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
			panel.iconPath = tabIcon(context, 'skills');
			panel.webview.html = renderSkillsHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: vscode.workspace.getConfiguration('vsClaude').get('motion', 'rich') });
			panel.webview.onDidReceiveMessage(onMessage, undefined, context.subscriptions);
			panel.onDidDispose(() => { panel = undefined; }, undefined, context.subscriptions);
		},
	};
}

/**
 * The Memory & Soul screen: a webview tab on MEMORY.md, SOUL.md and every project memory. The page names things by id
 * only; the file and line come from the map built together with the last model we sent. Read-only: "Open at line"
 * opens the file in a normal editor tab.
 */
function createMemory(context) {
	let panel;
	let targets = new Map();          // id -> { file, line } of the last model sent
	const post = () => {
		if (!panel) { return; }
		try {
			const built = buildMemory({ claudeDir: claudeDir() });
			targets = built.targets;
			panel.webview.postMessage({ type: 'model', model: built.model });
		} catch (err) { panel.webview.postMessage({ type: 'error', message: err.message }); }
	};
	async function onMessage(m) {
		if (!m || typeof m !== 'object') { return; }
		if (m.type === 'ready') { post(); return; }
		if (m.type !== 'openAt' || typeof m.id !== 'string') { return; }
		const t = targets.get(m.id);
		if (!t) { return; }
		const line = Math.max(0, t.line - 1);
		await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(t.file), { selection: new vscode.Range(line, 0, line, 0), preview: false });
	}
	return {
		update: post,
		show() {
			if (panel) { panel.reveal(); post(); return; }
			panel = vscode.window.createWebviewPanel('vsClaude.memory', 'Memory & Soul', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
			panel.iconPath = tabIcon(context, 'memory');
			panel.webview.html = renderMemoryHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: vscode.workspace.getConfiguration('vsClaude').get('motion', 'rich') });
			panel.webview.onDidReceiveMessage(onMessage, undefined, context.subscriptions);
			panel.onDidDispose(() => { panel = undefined; }, undefined, context.subscriptions);
		},
	};
}

/**
 * The Sessions browser: a webview tab on a light index of every session file. The scan runs after the first paint,
 * is cached per file (mtime and size) and is repeated when the files change. The page names a session by id only;
 * the file and folder come from the last model we sent.
 */
function createSessionsBrowser(context) {
	let panel;
	let known = new Map();            // id -> { file, cwd, title } of the last model sent
	const cache = new Map();
	let running = false, again = false, lastPost = 0;
	const send = msg => panel && panel.webview.postMessage(msg);
	const model = (entries, progress) => {
		const m = buildSessionsModel(entries, { progress });
		known = new Map(m.sessions.map(s => [s.id, { file: s.file, cwd: s.cwd, title: s.title }]));
		return m;
	};
	async function refresh() {
		if (!panel) { return; }
		if (running) { again = true; return; }
		running = true;
		try {
			const entries = await indexAll(path.join(claudeDir(), 'projects'), cache, (done, total, soFar) => {
				const t = Date.now();
				if (done < total && t - lastPost > 700) { lastPost = t; send({ type: 'model', model: model(soFar, { done, total }) }); }
			});
			send({ type: 'model', model: model(entries) });
		} catch (err) { send({ type: 'error', message: err.message }); }
		running = false;
		if (again) { again = false; refresh(); }
	}
	async function onMessage(m) {
		if (!m || typeof m !== 'object') { return; }
		if (m.type === 'ready') { refresh(); return; }
		const s = typeof m.id === 'string' ? known.get(m.id) : undefined;
		if (!s) { return; }
		switch (m.type) {
			case 'copyResume':
				await vscode.env.clipboard.writeText(resumeCommand(s.cwd, m.id));
				vscode.window.setStatusBarMessage('Resume command copied', 3000);
				break;
			case 'openSummary':
				await vscode.commands.executeCommand('vsClaude.openSession', { file: s.file, id: m.id, cwd: s.cwd, title: s.title });
				break;
			case 'resume': {
				const plan = planResume({ id: m.id, cwd: s.cwd, title: s.title });
				if (!plan.ok || !isSessionId(m.id)) { send({ type: 'resumeResult', id: m.id, ok: false, message: plan.message }); break; }
				const term = vscode.window.createTerminal({ name: plan.name, cwd: plan.cwd });
				term.show();
				term.sendText(plan.text);
				send({ type: 'resumeResult', id: m.id, ok: true, message: 'Opened a terminal in the project folder.' });
				break;
			}
		}
	}
	return {
		update: refresh,
		show() {
			if (panel) { panel.reveal(); refresh(); return; }
			panel = vscode.window.createWebviewPanel('vsClaude.sessionsBrowser', 'Sessions', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
			panel.iconPath = tabIcon(context, 'sessions');
			panel.webview.html = renderSessionsHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: vscode.workspace.getConfiguration('vsClaude').get('motion', 'rich') });
			panel.webview.onDidReceiveMessage(onMessage, undefined, context.subscriptions);
			panel.onDidDispose(() => { panel = undefined; }, undefined, context.subscriptions);
		},
	};
}

/**
 * The Tasks board: a webview tab on the vault's task lines. The page names a task by path and line plus the
 * raw line it saw; the write itself (data/taskWrite.js) refuses anything that no longer matches.
 */
function createTasks(context, tickStore, onWritten) {
	let panel;
	let known = new Set();            // note paths of the last model we sent: the only files the page may name
	const getTicks = tickStore.get, setTicks = tickStore.set;
	const build = () => buildBoard({ vaultDir: vaultDir(), ticks: getTicks(), claims: claimedTasks(os.homedir()), sounds: cfg().get('sounds', true) !== false });
	const post = () => {
		if (!panel) { return; }
		try {
			const model = build();
			known = knownNotePaths(model);
			panel.webview.postMessage({ type: 'model', model });
		} catch (err) { panel.webview.postMessage({ type: 'error', message: err.message }); }
	};
	const reply = (m, extra) => panel && panel.webview.postMessage({ ...extra, type: m });
	const isKnown = p => isKnownNote(known, p);

	async function onMessage(m) {
		if (!m || typeof m !== 'object') { return; }
		switch (m.type) {
			case 'ready': case 'refresh': post(); break;
			case 'openTask': {
				if (!isKnown(m.path)) { return; }
				const line = Number.isInteger(m.line) && m.line >= 0 ? m.line : 0;
				await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(m.path), { selection: new vscode.Range(line, 0, line, 0) });
				break;
			}
			case 'toggle': {
				if (!isKnown(m.path) || typeof m.id !== 'string') { return reply('toggleResult', { id: m.id, ok: false, message: 'Unknown note' }); }
				const r = toggleTask({ vault: vaultDir(), file: m.path, line: m.line, expectedRaw: m.raw, done: m.done });
				if (r.ok) {
					const parsed = parseTaskLine(r.raw);
					if (parsed) {
						const items = getTicks().filter(t => !(t.path === m.path && t.body === parsed.body));
						if (m.done) { items.push({ path: m.path, body: parsed.body }); }
						setTicks(items);
					}
					reply('toggleResult', { id: m.id, ok: true });
					onWritten();
				} else {
					reply('toggleResult', { id: m.id, ok: false, reason: r.reason, message: r.reason === 'changed' ? 'That line changed in the note. The board is up to date again.' : r.message });
				}
				post();
				break;
			}
			case 'add': {
				try { appendTask(vaultDir(), String(m.text || '')); reply('addResult', { ok: true }); onWritten(); }
				catch (err) { reply('addResult', { ok: false, message: `Could not add the task: ${err.message}` }); }
				post();
				break;
			}
		}
	}
	return {
		update: post,
		show() {
			if (panel) { panel.reveal(); post(); return; }
			panel = vscode.window.createWebviewPanel('vsClaude.tasks', 'Tasks', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
			panel.iconPath = tabIcon(context, 'tasks');
			panel.webview.html = renderTasksHtml({ nonce: makeNonce(), cspSource: panel.webview.cspSource, motion: vscode.workspace.getConfiguration('vsClaude').get('motion', 'rich') });
			panel.webview.onDidReceiveMessage(onMessage, undefined, context.subscriptions);
			panel.onDidDispose(() => { panel = undefined; }, undefined, context.subscriptions);
		},
	};
}

function openGraph(context) {
	const file = expandHome(cfg().get('graphPath'));
	let html;
	try { html = fs.readFileSync(file, 'utf8'); } catch { /* handled below */ }
	if (html === undefined) {
		vscode.window.showInformationMessage(`No knowledge map yet: ${file} not found.`);
		return;
	}
	const refusal = graphRootRefusal(file);
	if (refusal) { vscode.window.showWarningMessage(refusal); return; }
	// only the graph's own folder is readable by the page, and the page runs under graphPageHtml's strict policy (no network, one pinned script)
	const root = vscode.Uri.file(path.dirname(file));
	const panel = vscode.window.createWebviewPanel('vsClaude.graph', 'Knowledge map', vscode.ViewColumn.Active, {
		enableScripts: true, localResourceRoots: [root], retainContextWhenHidden: true,
	});
	panel.iconPath = tabIcon(context, 'graph');
	panel.webview.html = graphPageHtml(html, { cspSource: panel.webview.cspSource, nonce: makeNonce(), baseHref: `${panel.webview.asWebviewUri(root)}/` });
	context.subscriptions.push(panel);
}

function deactivate() { }

module.exports = { activate, deactivate };
