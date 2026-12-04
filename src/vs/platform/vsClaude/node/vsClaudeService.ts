/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createRequire } from 'module';
import { homedir } from 'os';
import { join } from '../../../base/common/path.js';
import { Emitter } from '../../../base/common/event.js';
import { ICockpitNode, ICockpitPaths, ICockpitUsage, IVsClaudeHomeArgs, IVsClaudeScreenAction, IVsClaudeScreenReply, IVsClaudeService, IVsClaudeSettings, VsClaudeScreenId } from '../common/vsClaude.js';
import { createScreenHost, IScreenHost, renderScreenPage } from './vsClaudeScreens.js';

interface IHomeDataModule { buildHome(o: IVsClaudeHomeArgs & { awayEnabled?: boolean }): unknown }
interface IHomeHtmlModule { renderHomeHtml(o: { nonce: string; cspSource: string }): string }
interface ISessionsModule { resumeCommand(cwd: string, id: string): string; loadProjects(dir: string, cache: Map<string, unknown>): IProject[] }
interface IBrainItem { label: string; description?: string; path: string; children?: IBrainItem[] }
interface IBrainGroup { id: string; label: string; emptyText: string; count: number; items: IBrainItem[] }
interface IProject { label: string; path: string; lastTs: number; sessions: { id: string; file: string; title: string; lastTs: number }[] }
interface IUtil { expandHome(p: string): string; formatWhen(ms: number, now?: number): string; stripMarkdown(s: string): string }
interface ITimer { unit: string; activates: string; nextMs: number; lastMs: number }
interface IUsageResult { ok: boolean; message?: string; statusText?: string; rows?: { label: string }[]; stale?: boolean }

/** The built-in extension folder holds the pure CommonJS data modules; its package.json has no "type", so `.js` there is CommonJS. */
export const COCKPIT_EXTENSION_DIR = join('extensions', 'vs-claude-cockpit', 'src');

/**
 * Serves the cockpit models from the shared process. Loads the extension's data modules unchanged with
 * `createRequire`; nothing is copied, so the extension and the core read the same code.
 */
export class VsClaudeService implements IVsClaudeService {

	declare readonly _serviceBrand: undefined;

	private readonly srcDir: string;
	private readonly load: (name: string) => unknown;

	/**
	 * @param appRoot the application root (dev: the repo; packaged: resources/app)
	 * @param requireModule test hook; defaults to Node's require rooted at the cockpit folder
	 */
	constructor(appRoot: string, requireModule?: (file: string) => unknown) {
		this.srcDir = join(appRoot, COCKPIT_EXTENSION_DIR);
		this.load = requireModule ?? createRequire(join(this.srcDir, 'extension.js'));
	}

	async getHomeModel(args: IVsClaudeHomeArgs): Promise<unknown> {
		const { buildHome } = this.load(join(this.srcDir, 'data', 'home.js')) as IHomeDataModule;
		return buildHome({ ...(args?.awayEnabled === true ? { awayEnabled: true } : {}), claudeDir: args?.claudeDir || undefined, vaultDir: args?.vaultDir || undefined, graphPath: args?.graphPath || undefined, userName: args?.userName || undefined });
	}

	async getHomeHtml(nonce: string, cspSource: string): Promise<string> {
		const { renderHomeHtml } = this.load(join(this.srcDir, 'home', 'homeHtml.js')) as IHomeHtmlModule;
		return renderHomeHtml({ nonce, cspSource });
	}

	async getResumeCommand(cwd: string, id: string): Promise<string> {
		const { resumeCommand } = this.load(join(this.srcDir, 'data', 'sessions.js')) as ISessionsModule;
		return resumeCommand(cwd, id);
	}

	// ----- Phase 3: the six screens as core editors (see vsClaudeScreens.ts) -----

	private readonly _onDidScreenReply = new Emitter<IVsClaudeScreenReply>();
	readonly onDidScreenReply = this._onDidScreenReply.event;
	private readonly hosts = new Map<string, IScreenHost>();

	private readonly screenLoad = (...parts: string[]) => this.load(join(this.srcDir, ...parts));

	async getScreenHtml(screen: VsClaudeScreenId, nonce: string, cspSource: string, motion: string, awayEnabled?: boolean): Promise<string> {
		if (screen === 'away' && awayEnabled !== true) {
			return (this.screenLoad('ui', 'lockedScreen.js') as { renderLockedHtml(o: object): string }).renderLockedHtml({ nonce, cspSource, motion: motion || 'rich' });
		}
		return renderScreenPage(this.screenLoad, screen, nonce, cspSource, motion || 'rich');
	}

	async screenMessage(instanceId: string, screen: VsClaudeScreenId, message: unknown, settings: IVsClaudeSettings): Promise<readonly IVsClaudeScreenAction[]> {
		if (typeof instanceId !== 'string' || !instanceId) { return []; }
		let host = this.hosts.get(instanceId);
		if (!host) {
			host = createScreenHost(screen, this.screenLoad, m => this._onDidScreenReply.fire({ instanceId, message: m }), this.srcDir);
			this.hosts.set(instanceId, host);
		}
		return host.handle(message, settings);
	}

	async getAwayBadge(_claudeDir?: string, awayEnabled?: boolean): Promise<number> {
		// The runner reads no settings: the record ~/.claude/away/enabled follows vsClaude.away.enabled (true writes it, false removes it). Asked every 20 s and when the setting changes.
		if (typeof awayEnabled === 'boolean') { try { (this.screenLoad('data', 'awayEnable.js') as { syncEnabled(home: string, on: boolean): boolean }).syncEnabled(homedir(), awayEnabled); } catch { /* the runner stays off */ } }
		try { return Number((this.screenLoad('data', 'away.js') as { badgeCount(home: string): number }).badgeCount(homedir())) || 0; } catch { return 0; }
	}

	async screenClosed(instanceId: string): Promise<void> {
		this.hosts.get(instanceId)?.dispose();
		this.hosts.delete(instanceId);
	}

	// ----- Side views: finished trees, so the renderer only draws them -----

	private readonly sessionCache = new Map<string, unknown>();

	private mod<T>(...parts: string[]): T {
		return this.load(join(this.srcDir, ...parts)) as T;
	}

	private dirs(claudeDir: string | undefined, vaultDir?: string | undefined): ICockpitPaths {
		const { expandHome } = this.mod<IUtil>('data', 'util.js');
		return { claudeDir: expandHome(claudeDir || '~/.claude'), vaultDir: expandHome(vaultDir || '~/Notes') };
	}

	async getPaths(claudeDir: string | undefined, vaultDir: string | undefined): Promise<ICockpitPaths> {
		return this.dirs(claudeDir, vaultDir);
	}

	async getBrainTree(claudeDir: string | undefined): Promise<readonly ICockpitNode[]> {
		const { loadBrain } = this.mod<{ loadBrain(dir: string): IBrainGroup[] }>('data', 'brain.js');
		const icons: Record<string, string> = { soul: 'heart', memory: 'book', skills: 'wand', knowledge: 'library', agents: 'robot', hooks: 'plug' };
		const item = (i: IBrainItem, icon: string, parent: string): ICockpitNode => {
			const id = `${parent}/${i.path ?? i.label}`;
			return i.children
				? { id, label: i.label, description: i.description, icon: 'folder', children: i.children.map(c => item(c, icon, id)) }
				: { id, label: i.label, description: i.description, icon, tooltip: i.path, open: { path: i.path } };
		};
		return loadBrain(this.dirs(claudeDir).claudeDir).map((g): ICockpitNode => {
			const id = `group:${g.id}`;
			if (g.id === 'soul' && g.count === 1) {
				return { id, label: g.label, description: String(g.count), icon: icons.soul, open: { path: g.items[0].path } };
			}
			return {
				id, label: g.label, description: String(g.count), icon: icons[g.id],
				children: g.items.length ? g.items.map(i => item(i, icons[g.id], id)) : [message(`${id}/empty`, g.emptyText)],
			};
		});
	}

	async getWorkTree(vaultDir: string | undefined): Promise<readonly ICockpitNode[]> {
		const vault = this.dirs(undefined, vaultDir).vaultDir;
		const { loadPlans, loadTasks } = this.mod<{ loadPlans(v: string): { label: string; path: string }[]; loadTasks(v: string): { label: string; path: string; tasks: { text: string; line: number }[] }[] }>('data', 'vault.js');
		const { loadTimers, timerDescription } = this.mod<{ loadTimers(): Promise<ITimer[]>; timerDescription(t: ITimer, now: number): string }>('data', 'timers.js');
		const { stripMarkdown } = this.mod<IUtil>('data', 'util.js');
		const plans = loadPlans(vault), tasks = loadTasks(vault), timers = await loadTimers();
		const taskTotal = tasks.reduce((n, g) => n + g.tasks.length, 0);
		const now = Date.now();
		return [
			{
				id: 'work:plans', label: 'Plans', description: String(plans.length), icon: 'notebook', expanded: true,
				children: plans.length ? plans.map(p => ({ id: `plan:${p.path}`, label: p.label, icon: 'note', open: { path: p.path } })) : [message('work:plans/empty', `No plans found in ${vault}`)],
			},
			{
				id: 'work:tasks', label: 'Tasks', description: String(taskTotal), icon: 'checklist', expanded: true,
				children: tasks.length ? tasks.map(g => ({
					id: `taskgroup:${g.path}`, label: g.label, description: String(g.tasks.length), icon: 'note', expanded: true,
					children: g.tasks.map(t => ({ id: `task:${g.path}:${t.line}`, label: stripMarkdown(t.text), icon: 'circle-outline', open: { path: g.path, line: t.line } })),
				})) : [message('work:tasks/empty', 'No open tasks')],
			},
			{
				id: 'work:timers', label: 'Routines', description: String(timers.length), icon: 'clock', expanded: true,
				children: timers.length ? timers.map(t => ({ id: `timer:${t.unit}`, label: t.unit.replace(/\.timer$/, ''), description: timerDescription(t, now), tooltip: t.activates, icon: 'watch' })) : [message('work:timers/empty', 'none yet')],
			},
		];
	}

	async getSessionsTree(claudeDir: string | undefined): Promise<readonly ICockpitNode[]> {
		const dir = this.dirs(claudeDir).claudeDir;
		const { loadProjects } = this.mod<ISessionsModule>('data', 'sessions.js');
		const { formatWhen } = this.mod<IUtil>('data', 'util.js');
		const projects = loadProjects(join(dir, 'projects'), this.sessionCache);
		if (!projects.length) {
			return [message('sessions:none', 'No sessions found in ~/.claude/projects')];
		}
		return projects.map((p): ICockpitNode => ({
			id: `project:${p.path}`, label: p.label, description: formatWhen(p.lastTs), icon: 'folder', tooltip: p.path,
			children: p.sessions.map(s => ({
				id: `session:${s.id}`, label: s.title, description: formatWhen(s.lastTs), icon: 'comment-discussion', tooltip: `${s.id}\n${p.path}`,
				session: { file: s.file, id: s.id, cwd: p.path, title: s.title },
			})),
		}));
	}

	async getUsage(claudeDir: string | undefined): Promise<ICockpitUsage> {
		const { loadUsage } = this.mod<{ loadUsage(file: string): IUsageResult }>('data', 'usage.js');
		const u = loadUsage(join(this.dirs(claudeDir).claudeDir, 'usage', 'latest.json'));
		if (!u.ok) {
			return { ok: false, nodes: [message('usage:none', u.message ?? '')], statusText: 'usage: no data', tooltip: u.message ?? '' };
		}
		const icons = ['pulse', 'calendar', u.stale ? 'warning' : 'history'];
		const rows = u.rows ?? [];
		return { ok: true, nodes: rows.map((r, i) => ({ id: `usage:${i}`, label: r.label, icon: icons[i] })), statusText: u.statusText ?? '', tooltip: rows.map(r => r.label).join('\n') };
	}
}

function message(id: string, label: string): ICockpitNode {
	return { id, label, icon: 'info' };
}
