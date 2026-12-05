/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { spawn } from 'child_process';
import { homedir } from 'os';
import { isAbsolute, join, sep } from '../../../base/common/path.js';
import { IVsClaudeScreenAction, IVsClaudeSettings, VsClaudeScreenId } from '../common/vsClaude.js';

/**
 * Host side of the six cockpit screens that run as core editors. One `ScreenHost` per open editor instance keeps what
 * the extension's `createXxx` closures kept: the ids and paths of the LAST model sent (the page may only name those),
 * scan caches and a "running" flag. Every model, every page and every write comes from the extension's own CommonJS
 * modules (data/*.js, <screen>/*Html.js); this file only wires them together, there is no second copy of the logic
 * and no new write path (the task tick is `toggleTask`, the append is `appendTask`).
 */

type Load = (...parts: string[]) => unknown;
export type Reply = (message: unknown) => void;
type Fn = (o?: unknown, ...rest: unknown[]) => unknown;
type Mod = Record<string, Fn>;

export interface IScreenHost {
	/** A page message (or the renderer's `__refresh`); resolves with what the renderer has to do. */
	handle(message: unknown, settings: IVsClaudeSettings): Promise<IVsClaudeScreenAction[]>;
	dispose(): void;
}

const DEFAULT_CLAUDE = '~/.claude';
const DEFAULT_VAULT = '~/Notes';

/** The HTML builder of each screen: [folder, file, function]. */
const PAGES: Record<VsClaudeScreenId, [string, string, string]> = {
	skills: ['skills', 'skillsHtml.js', 'renderSkillsHtml'],
	tasks: ['tasks', 'tasksHtml.js', 'renderTasksHtml'],
	sessions: ['sessions', 'sessionsHtml.js', 'renderSessionsHtml'],
	memory: ['memory', 'memoryHtml.js', 'renderMemoryHtml'],
	knowledge: ['knowledge', 'knowledgeHtml.js', 'renderKnowledgeHtml'],
	usage: ['usage', 'usageHtml.js', 'renderUsageHtml'],
	radar: ['radar', 'radarHtml.js', 'renderRadarHtml'],
	away: ['away', 'awayHtml.js', 'renderAwayHtml'],
	focus: ['focus', 'focusHtml.js', 'renderFocusHtml'],
	brain: ['brain', 'brainHtml.js', 'renderBrainHtml'],
};

/** Screens served by their own pure `handler.js` (a fixed list: the file name never comes from the renderer). */
const HANDLER_SCREENS: readonly VsClaudeScreenId[] = ['radar', 'away', 'focus', 'brain'];

export function renderScreenPage(load: Load, screen: VsClaudeScreenId, nonce: string, cspSource: string, motion: string): string {
	const spec = PAGES[screen];
	if (!spec) { throw new Error(`Unknown screen: ${screen}`); }
	const mod = load(spec[0], spec[1]) as Mod;
	return String(mod[spec[2]]({ nonce, cspSource, motion }));
}

export function createScreenHost(screen: VsClaudeScreenId, load: Load, reply: Reply, srcDir = ''): IScreenHost {
	switch (screen) {
		case 'skills': return new SkillsHost(load, reply);
		case 'tasks': return new TasksHost(load, reply);
		case 'sessions': return new SessionsHost(load, reply);
		case 'memory': return new MemoryHost(load, reply);
		case 'knowledge': return new KnowledgeHost(load, reply);
		case 'usage': return new UsageHost(load, reply);
		case 'radar': case 'away': case 'focus': case 'brain': return new HandlerHost(screen, load, reply, srcDir);
		default: throw new Error(`Unknown screen: ${screen}`);
	}
}

abstract class BaseHost implements IScreenHost {

	protected closed = false;
	protected settings: IVsClaudeSettings = {};
	protected readonly util: Mod;

	constructor(protected readonly load: Load, protected readonly send: Reply) {
		this.util = load('data', 'util.js') as Mod;
	}

	protected get claudeDir(): string { return String(this.util.expandHome(this.settings.claudeDir || DEFAULT_CLAUDE)); }
	protected get vaultDir(): string { return String(this.util.expandHome(this.settings.vaultDir || DEFAULT_VAULT)); }

	protected post(message: unknown): void {
		if (!this.closed) { this.send(message); }
	}

	async handle(message: unknown, settings: IVsClaudeSettings): Promise<IVsClaudeScreenAction[]> {
		this.settings = settings ?? {};
		if (!message || typeof message !== 'object') { return []; }
		try {
			return await this.onMessage(message as { type?: string;[k: string]: unknown }) ?? [];
		} catch (error) {
			this.post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
			return [];
		}
	}

	protected abstract onMessage(m: { type?: string;[k: string]: unknown }): Promise<IVsClaudeScreenAction[] | void> | IVsClaudeScreenAction[] | void;

	dispose(): void { this.closed = true; }
}

// ----- Skills: the page sends a skill name; the path comes from our own list -----
class SkillsHost extends BaseHost {
	private cache: { peek(): { counts: unknown }; isStale(): boolean; refreshIfStale(): Promise<unknown> } | undefined;

	private getCache() {
		if (!this.cache) {
			const { createUsageCache } = this.load('data', 'skills.js') as { createUsageCache(o: unknown): NonNullable<SkillsHost['cache']> };
			this.cache = createUsageCache({ projectsDir: join(this.claudeDir, 'projects') });
		}
		return this.cache;
	}

	private postModel(): void {
		const { buildSkillsModel } = this.load('data', 'skills.js') as Mod;
		try {
			this.post({ type: 'model', model: buildSkillsModel({ claudeDir: this.claudeDir, counts: this.getCache().peek().counts }) });
		} catch (error) { this.post({ type: 'error', message: (error as Error).message }); }
	}

	// The scan runs after the first paint; the page shows "..." until it is done, then gets the numbers.
	private scan(): void {
		const cache = this.getCache();
		if (cache.isStale()) { cache.refreshIfStale().then(() => this.postModel(), () => { /* keep "..." */ }); }
	}

	protected onMessage(m: { type?: string; name?: unknown }): IVsClaudeScreenAction[] {
		if (m.type === '__refresh') { this.postModel(); this.scan(); return []; }
		if (typeof m.name !== 'string') {
			if (m.type === 'ready') { this.postModel(); setTimeout(() => this.scan(), 50); }
			return [];
		}
		const { resolveSkill } = this.load('data', 'skills.js') as Mod;
		const skill = resolveSkill(this.claudeDir, m.name) as { path: string } | null;
		if (!skill) { return []; }
		if (m.type === 'openSkill') { return [{ kind: 'open', path: skill.path }]; }
		if (m.type === 'revealSkill') { return [{ kind: 'reveal', path: skill.path }]; }
		return [];
	}
}

// ----- Memory & Soul: read-only; the page names an id, the file and line come from the last model -----
class MemoryHost extends BaseHost {
	private targets = new Map<string, { file: string; line: number }>();

	private postModel(): void {
		const { buildMemory } = this.load('data', 'memory.js') as Mod;
		try {
			const built = buildMemory({ claudeDir: this.claudeDir }) as { model: unknown; targets: Map<string, { file: string; line: number }> };
			this.targets = built.targets;
			this.post({ type: 'model', model: built.model });
		} catch (error) { this.post({ type: 'error', message: (error as Error).message }); }
	}

	protected onMessage(m: { type?: string; id?: unknown }): IVsClaudeScreenAction[] {
		if (m.type === 'ready' || m.type === '__refresh') { this.postModel(); return []; }
		if (m.type !== 'openAt' || typeof m.id !== 'string') { return []; }
		const t = this.targets.get(m.id);
		return t ? [{ kind: 'open', path: t.file, line: Math.max(0, t.line - 1) }] : [];
	}
}

// ----- Knowledge: the page names a file by id (a path below knowledge/) and a line; both are checked against the last model -----
class KnowledgeHost extends BaseHost {
	private known = new Map<string, { path: string; lines: number }>();

	private postModel(): void {
		const { buildKnowledgeModel, listKnowledgeFiles } = this.load('data', 'knowledge.js') as Mod;
		try {
			const dir = this.claudeDir;
			const model = buildKnowledgeModel({ claudeDir: dir }) as { topics: { files: { id: string; lines: number }[] }[] };
			const paths = new Map((listKnowledgeFiles(dir) as { rel: string; abs: string }[]).map(f => [f.rel, f.abs]));
			this.known = new Map();
			for (const t of model.topics) { for (const f of t.files) { if (paths.has(f.id)) { this.known.set(f.id, { path: paths.get(f.id)!, lines: f.lines }); } } }
			this.post({ type: 'model', model });
		} catch (error) { this.post({ type: 'error', message: (error as Error).message }); }
	}

	protected onMessage(m: { type?: string; id?: unknown; line?: unknown }): IVsClaudeScreenAction[] {
		if (m.type === 'ready' || m.type === '__refresh') { this.postModel(); return []; }
		const f = typeof m.id === 'string' ? this.known.get(m.id) : undefined;
		if (!f) { return []; }
		if (m.type === 'open') {
			const line = typeof m.line === 'number' && Number.isInteger(m.line) ? Math.min(Math.max(m.line, 1), Math.max(f.lines, 1)) : 1;
			return [{ kind: 'open', path: f.path, line: line - 1 }];
		}
		if (m.type === 'preview') { return [{ kind: 'preview', path: f.path }]; }
		return [];
	}
}

// ----- Usage: latest.json, log.csv and a cached scan of the session files; read-only -----
class UsageHost extends BaseHost {
	private readonly cache = new Map<string, unknown>();
	private entries: unknown = null;
	private scanning = false;
	private dirty = false;

	private postModel(): void {
		try {
			const { loadUsageLog, buildUsageModel } = this.load('data', 'usageHistory.js') as Mod;
			const { safeRead } = this.load('data', 'util.js') as Mod;
			const dir = this.claudeDir;
			this.post({
				type: 'model',
				model: buildUsageModel({
					usageText: safeRead(join(dir, 'usage', 'latest.json')),
					points: loadUsageLog(join(dir, 'usage', 'log.csv')),
					activityEntries: this.entries,
				}),
			});
		} catch (error) { this.post({ type: 'error', message: (error as Error).message }); }
	}

	// The scan runs after the first paint and is cached; a request during a scan is remembered and run once afterwards.
	private async scan(): Promise<void> {
		if (this.scanning) { this.dirty = true; return; }
		this.scanning = true;
		try {
			const { scanActivity } = this.load('data', 'usageHistory.js') as Mod;
			do {
				this.dirty = false;
				this.entries = await scanActivity(join(this.claudeDir, 'projects'), this.cache);
				this.postModel();
			} while (this.dirty && !this.closed);
		} catch {
			this.entries = this.entries || [];
			this.postModel();
		} finally { this.scanning = false; }
	}

	protected onMessage(m: { type?: string }): void {
		if (m.type === 'ready' || m.type === 'refresh' || m.type === '__refresh') { this.postModel(); void this.scan(); }
	}
}

// ----- Sessions browser: a light index of every session file, cached per file; the page names a session by id -----
class SessionsHost extends BaseHost {
	private known = new Map<string, { file: string; cwd: string; title: string }>();
	private readonly cache = new Map<string, unknown>();
	private running = false;
	private again = false;
	private lastPost = 0;

	private model(entries: unknown, progress?: unknown): unknown {
		const { buildSessionsModel } = this.load('data', 'sessionIndex.js') as Mod;
		const m = buildSessionsModel(entries, { progress }) as { sessions: { id: string; file: string; cwd: string; title: string }[] };
		this.known = new Map(m.sessions.map(s => [s.id, { file: s.file, cwd: s.cwd, title: s.title }]));
		return m;
	}

	private async refresh(): Promise<void> {
		if (this.running) { this.again = true; return; }
		this.running = true;
		try {
			const { indexAll } = this.load('data', 'sessionIndex.js') as Mod;
			const entries = await indexAll(join(this.claudeDir, 'projects'), this.cache, ((done: number, total: number, soFar: unknown) => {
				const t = Date.now();
				if (done < total && t - this.lastPost > 700) { this.lastPost = t; this.post({ type: 'model', model: this.model(soFar, { done, total }) }); }
			}) as unknown as undefined);
			this.post({ type: 'model', model: this.model(entries) });
		} catch (error) { this.post({ type: 'error', message: (error as Error).message }); }
		this.running = false;
		if (this.again && !this.closed) { this.again = false; void this.refresh(); }
	}

	protected onMessage(m: { type?: string; id?: unknown }): IVsClaudeScreenAction[] {
		if (m.type === 'ready' || m.type === '__refresh') { void this.refresh(); return []; }
		const s = typeof m.id === 'string' ? this.known.get(m.id) : undefined;
		if (!s || typeof m.id !== 'string') { return []; }
		const id = m.id;
		const { planResume, isSessionId } = this.load('data', 'sessionIndex.js') as Mod;
		const sessions = this.load('data', 'sessions.js') as Mod;
		switch (m.type) {
			case 'copyResume':
				return [{ kind: 'copy', text: String(sessions.resumeCommand(s.cwd, id)), message: 'Resume command copied' }];
			case 'openSummary':
				return [{ kind: 'session', session: { file: s.file, id, cwd: s.cwd, title: s.title } }];
			case 'resume': {
				const plan = planResume({ id, cwd: s.cwd, title: s.title }) as { ok: boolean; message?: string; name: string; cwd: string; text: string };
				if (!plan.ok || !isSessionId(id)) { this.post({ type: 'resumeResult', id, ok: false, message: plan.message }); return []; }
				this.post({ type: 'resumeResult', id, ok: true, message: 'Opened a terminal in the project folder.' });
				return [{ kind: 'terminal', cwd: plan.cwd, text: plan.text, name: plan.name }];
			}
		}
		return [];
	}
}

// ----- Tasks board: the only screen that writes (one byte per tick, one appended line), through the extension's own modules -----
class TasksHost extends BaseHost {
	private known = new Set<string>();   // note paths of the last model: the only files the page may name
	private ticks: { path: string; body: string }[] = [];

	private tasks() { return this.load('data', 'tasks.js') as Mod; }

	private postModel(): void {
		try {
			let claims: unknown = [];
			try { claims = (this.load('data', 'away.js') as Mod).claimedTasks(homedir()); } catch { /* no away folder yet */ }
			const model = this.tasks().buildBoard({ vaultDir: this.vaultDir, ticks: this.ticks, claims, sounds: this.settings.sounds !== false });
			this.known = this.tasks().knownNotePaths(model) as Set<string>;
			this.post({ type: 'model', model });
		} catch (error) { this.post({ type: 'error', message: (error as Error).message }); }
	}

	private reply(type: string, extra: object): void { this.post({ ...extra, type }); }

	protected onMessage(m: { type?: string; path?: unknown; line?: unknown; id?: unknown; raw?: unknown; done?: unknown; text?: unknown }): IVsClaudeScreenAction[] {
		if (Array.isArray(this.settings.ticks)) { this.ticks = [...this.settings.ticks]; }
		const actions: IVsClaudeScreenAction[] = [];
		const isKnown = (p: unknown) => this.tasks().isKnownNote(this.known, p) as boolean;
		switch (m.type) {
			case 'ready': case 'refresh': case '__refresh': this.postModel(); break;
			case 'openTask': {
				if (!isKnown(m.path)) { break; }
				const line = typeof m.line === 'number' && Number.isInteger(m.line) && m.line >= 0 ? m.line : 0;
				actions.push({ kind: 'open', path: m.path as string, line });
				break;
			}
			case 'toggle': {
				if (!isKnown(m.path) || typeof m.id !== 'string') { this.reply('toggleResult', { id: m.id, ok: false, message: 'Unknown note' }); break; }
				const { toggleTask, parseTaskLine } = this.load('data', 'taskWrite.js') as Mod;
				const r = toggleTask({ vault: this.vaultDir, file: m.path, line: m.line, expectedRaw: m.raw, done: m.done }) as { ok: boolean; raw?: string; reason?: string; message?: string };
				if (r.ok) {
					const parsed = parseTaskLine(r.raw) as { body: string } | null;
					if (parsed) {
						const items = this.ticks.filter(t => !(t.path === m.path && t.body === parsed.body));
						if (m.done) { items.push({ path: m.path as string, body: parsed.body }); }
						this.ticks = items;
						actions.push({ kind: 'ticks', items });
					}
					this.reply('toggleResult', { id: m.id, ok: true });
				} else {
					this.reply('toggleResult', { id: m.id, ok: false, reason: r.reason, message: r.reason === 'changed' ? 'That line changed in the note. The board is up to date again.' : r.message });
				}
				this.postModel();
				break;
			}
			case 'add': {
				try {
					const { appendTask } = this.load('data', 'vault.js') as Mod;
					appendTask(this.vaultDir, String(m.text || ''));
					this.reply('addResult', { ok: true });
				} catch (error) { this.reply('addResult', { ok: false, message: `Could not add the task: ${(error as Error).message}` }); }
				this.postModel();
				break;
			}
		}
		return actions;
	}
}

// ----- Radar, Away, Focus, Brain: each has a pure `handler.js` (createHandler(env) -> { model, message, dispose }); nothing is ported -----
interface IHandlerResult { reply?: unknown; actions?: { type?: string; path?: unknown; line?: unknown; text?: unknown; projectDir?: unknown; sessionId?: unknown; title?: unknown }[] }
interface IHandler { message(m: unknown): Promise<IHandlerResult | undefined>; dispose(): void }

/** Lines in handler actions: Focus counts from 0 (like the Tasks board), Radar, Away and Brain from 1. The core `open` action takes 0-based. */
const ONE_BASED: ReadonlySet<VsClaudeScreenId> = new Set<VsClaudeScreenId>(['radar', 'away', 'brain']);

class HandlerHost extends BaseHost {
	private handler: IHandler | undefined;
	private tickAdds: { path: string; body: string }[] = [];

	constructor(private readonly screen: VsClaudeScreenId, load: Load, send: Reply, private readonly srcDir: string) {
		super(load, send);
		if (!HANDLER_SCREENS.includes(screen)) { throw new Error(`Unknown screen: ${screen}`); }
	}

	private get home(): string { return homedir(); }

	private ensureHandler(): IHandler {
		if (this.handler) { return this.handler; }
		const host = this;
		const { createHandler } = this.load(this.screen, 'handler.js') as { createHandler(env: object): IHandler };
		this.handler = createHandler({
			home: this.home,
			get vaultPath(): string { return host.vaultDir; },
			now: () => Date.now(),
			log: () => { /* quiet */ },
			sounds: () => host.settings.sounds !== false,
			onTicked: (t: { path: string; body: string }) => { host.tickAdds.push(t); },
			// Focus: the one `claude -p` call runs in a capped scope when systemd-run exists, like the extension does (hostCaps.memoryScope); else it runs unwrapped.
			wrap: this.memoryScope(2),
			// Away: the handler's own kick() spawns process.execPath, which is Electron in the shared process, not node.
			kick: () => this.kickRunner(),
		});
		return this.handler;
	}

	/** The extension's own hostCaps.memoryScope(): the systemd-run prefix when systemd-run is on this machine, an empty list otherwise (or when the module cannot be loaded). */
	private memoryScope(maxGb: number): string[] {
		try {
			const caps = this.load('data', 'hostCaps.js') as { memoryScope(maxGb: number): string[] };
			const wrap = caps.memoryScope(maxGb);
			return Array.isArray(wrap) ? wrap : [];
		} catch {
			return [];
		}
	}

	private kickRunner(): void {
		try {
			const child = spawn(process.execPath, [join(this.srcDir, '..', 'bin', 'vsc-away.js'), 'tick'], {
				detached: true, stdio: 'ignore',
				env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', VSC_AWAY_HOME: this.home },
			});
			child.on('error', () => { /* the timer will do it */ });
			child.unref();
		} catch { /* the timer will do it */ }
	}

	protected async onMessage(m: { type?: string;[k: string]: unknown }): Promise<IVsClaudeScreenAction[]> {
		// The runner reads no settings: its enabled record follows the setting (written while true, removed while false).
		if (this.screen === 'away') { try { (this.load('data', 'awayEnable.js') as { syncEnabled(home: string, on: boolean): boolean }).syncEnabled(this.home, this.settings.awayEnabled === true); } catch { /* the runner stays off */ } }
		// Away is locked until its runner has passed the safety review: no handler is even created, so nothing can add, start, kick, keep, drop or stop.
		if (this.screen === 'away' && this.settings.awayEnabled !== true) { return []; }
		const handler = this.ensureHandler();
		this.tickAdds = [];
		const msg = m.type === '__refresh' ? { type: 'refresh' } : m;
		const actions: IVsClaudeScreenAction[] = [];
		let out = await handler.message(msg);
		for (let round = 0; round < 2 && out; round++) {
			if (out.reply) { this.post(out.reply); }
			let again = false;
			for (const a of out.actions ?? []) {
				if (a.type === 'refresh') { again = true; continue; }
				const mapped = this.mapAction(a);
				if (mapped) { actions.push(mapped); }
			}
			out = again && round === 0 ? await handler.message({ type: 'refresh' }) : undefined;
		}
		if (this.tickAdds.length) {
			const keep = (Array.isArray(this.settings.ticks) ? [...this.settings.ticks] : []).filter(t => !this.tickAdds.some(a => a.path === t.path && a.body === t.body));
			actions.push({ kind: 'ticks', items: [...keep, ...this.tickAdds] });
		}
		return actions;
	}

	private mapAction(a: NonNullable<IHandlerResult['actions']>[number]): IVsClaudeScreenAction | undefined {
		if (a.type === 'notify' && typeof a.text === 'string') { return { kind: 'notify', text: a.text.slice(0, 300) }; }
		if (a.type === 'open' && typeof a.path === 'string' && isAbsolute(a.path)) {
			const line = typeof a.line === 'number' && Number.isInteger(a.line) && a.line >= 0 ? a.line : 0;
			return { kind: 'open', path: a.path, line: ONE_BASED.has(this.screen) ? Math.max(0, line - 1) : line };
		}
		if (a.type === 'session') { return this.session(a.projectDir, a.sessionId, a.title); }
		return undefined;
	}

	/** Radar sends a folder name, Brain a full path; both are turned into the session file and refused unless it lies below <claudeDir>/projects. */
	private session(projectDir: unknown, sessionId: unknown, title: unknown): IVsClaudeScreenAction | undefined {
		if (typeof projectDir !== 'string' || typeof sessionId !== 'string' || !/^[\w-]+$/.test(sessionId)) { return undefined; }
		const base = join(this.claudeDir, 'projects');
		const dir = isAbsolute(projectDir) ? projectDir : join(base, projectDir);
		if (!/^[\w.-]+$/.test(isAbsolute(projectDir) ? dir.slice(base.length + 1) : projectDir) || !dir.startsWith(base + sep) || dir.includes('..')) { return undefined; }
		const file = join(dir, `${sessionId}.jsonl`);
		let cwd = this.home, name = typeof title === 'string' && title ? title : `Session ${sessionId.slice(0, 8)}`;
		try {
			const info = (this.load('data', 'sessions.js') as Mod).scanSession(file) as { cwd?: string; title?: string };
			if (info.cwd) { cwd = info.cwd; }
			if (info.title && !(typeof title === 'string' && title)) { name = info.title; }
		} catch { /* keep the fallbacks */ }
		return { kind: 'session', session: { file, id: sessionId, cwd, title: name } };
	}

	override dispose(): void {
		this.handler?.dispose();
		this.handler = undefined;
		super.dispose();
	}
}
