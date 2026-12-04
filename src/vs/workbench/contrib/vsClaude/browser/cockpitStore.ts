/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { RunOnceScheduler } from '../../../../base/common/async.js';
import { Emitter, Event } from '../../../../base/common/event.js';
import { Disposable, DisposableStore, IDisposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { URI } from '../../../../base/common/uri.js';
import { extUri } from '../../../../base/common/resources.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { FileChangesEvent, IFileService } from '../../../../platform/files/common/files.js';
import { createDecorator } from '../../../../platform/instantiation/common/instantiation.js';
import { IVsClaudeService } from '../../../../platform/vsClaude/common/vsClaude.js';

export type CockpitKind = 'brain' | 'work' | 'sessions' | 'usage';

export interface ICockpitStore {
	readonly _serviceBrand: undefined;
	/** Fires when the data behind a side view may have changed (file change, the 60 s tick, or a refresh). */
	readonly onDidChange: Event<CockpitKind>;
	/** Keep the watchers for this kind alive until the returned handle is disposed. */
	watch(kind: CockpitKind): IDisposable;
	refreshAll(): void;
	/** Raw settings, passed to the shared process, which expands `~`. */
	readonly claudeDir: string | undefined;
	readonly vaultDir: string | undefined;
}
export const ICockpitStore = createDecorator<ICockpitStore>('vsClaudeCockpitStore');

interface IWatchSpec { readonly kind: CockpitKind; readonly sub: string; readonly root: 'claude' | 'vault'; readonly recursive: boolean; readonly delay: number }

/** Where each kind of data lives. Recursive watchers only for the small folders; sessions rely on the tick for the big ones. */
const WATCHES: readonly IWatchSpec[] = [
	{ kind: 'usage', root: 'claude', sub: 'usage', recursive: false, delay: 500 },
	{ kind: 'brain', root: 'claude', sub: '', recursive: false, delay: 1000 },
	{ kind: 'brain', root: 'claude', sub: 'skills', recursive: true, delay: 1000 },
	{ kind: 'brain', root: 'claude', sub: 'knowledge', recursive: true, delay: 1000 },
	{ kind: 'brain', root: 'claude', sub: 'agents', recursive: true, delay: 1000 },
	{ kind: 'brain', root: 'claude', sub: 'hooks', recursive: true, delay: 1000 },
	{ kind: 'sessions', root: 'claude', sub: 'projects', recursive: false, delay: 2000 },
	{ kind: 'work', root: 'vault', sub: '', recursive: true, delay: 800 },
];

const TICK_MS = 60_000;

/**
 * Tells the side views and the status bar item when to reload. File watching goes through IFileService; a 60 s tick
 * covers what is not watched (relative times, new sessions) and any folder where watching is not available.
 */
export class CockpitStore extends Disposable implements ICockpitStore {

	declare readonly _serviceBrand: undefined;

	private readonly _onDidChange = this._register(new Emitter<CockpitKind>());
	readonly onDidChange = this._onDidChange.event;

	private readonly refs = new Map<CockpitKind, number>();
	private readonly schedulers = new Map<CockpitKind, RunOnceScheduler>();
	private readonly active = new Map<IWatchSpec, { uri: URI; store: DisposableStore }>();
	private tick: ReturnType<typeof setInterval> | undefined;

	constructor(
		@IFileService private readonly fileService: IFileService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IVsClaudeService private readonly vsClaude: IVsClaudeService,
	) {
		super();
		this._register(this.fileService.onDidFilesChange(e => this.onFiles(e)));
		this._register(this.configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration('vsClaude.claudeDir') || e.affectsConfiguration('vsClaude.vaultPath')) {
				this.rewatch();
				this.refreshAll();
			}
		}));
		this._register(toDisposable(() => this.stopAll()));
	}

	get claudeDir(): string | undefined { return this.configurationService.getValue<string>('vsClaude.claudeDir') || undefined; }
	get vaultDir(): string | undefined { return this.configurationService.getValue<string>('vsClaude.vaultPath') || undefined; }

	watch(kind: CockpitKind): IDisposable {
		this.refs.set(kind, (this.refs.get(kind) ?? 0) + 1);
		this.rewatch();
		let done = false;
		return toDisposable(() => {
			if (done) { return; }
			done = true;
			this.refs.set(kind, (this.refs.get(kind) ?? 1) - 1);
			this.rewatch();
		});
	}

	refreshAll(): void {
		// Every kind: a hidden view only marks itself stale, and reloads when it is shown.
		for (const kind of ['brain', 'work', 'sessions', 'usage'] as const) { this._onDidChange.fire(kind); }
	}

	private wanted(kind: CockpitKind): boolean { return (this.refs.get(kind) ?? 0) > 0; }

	private async rewatch(): Promise<void> {
		this.stopWatchers();
		const anyWanted = [...this.refs.values()].some(n => n > 0);
		if (!anyWanted) {
			if (this.tick) { clearInterval(this.tick); this.tick = undefined; }
			return;
		}
		if (!this.tick) { this.tick = setInterval(() => this.refreshAll(), TICK_MS); }

		const generation = ++this.generation;
		let paths;
		try {
			paths = await this.vsClaude.getPaths(this.claudeDir, this.vaultDir);
		} catch {
			return; // no data channel: the tick keeps trying
		}
		if (generation !== this.generation) { return; }
		for (const spec of WATCHES) {
			if (!this.wanted(spec.kind)) { continue; }
			const base = spec.root === 'claude' ? paths.claudeDir : paths.vaultDir;
			const uri = spec.sub ? URI.file(base).with({ path: URI.file(base).path + '/' + spec.sub }) : URI.file(base);
			const store = new DisposableStore();
			try {
				store.add(this.fileService.watch(uri, { recursive: spec.recursive, excludes: spec.recursive ? ['**/.git/**', '**/.obsidian/**', '**/node_modules/**'] : [] }));
			} catch { /* folder missing or not watchable: the tick covers it */ }
			this.active.set(spec, { uri, store });
		}
	}

	private generation = 0;

	private stopWatchers(): void {
		this.generation++;
		for (const { store } of this.active.values()) { store.dispose(); }
		this.active.clear();
	}

	private stopAll(): void {
		this.stopWatchers();
		if (this.tick) { clearInterval(this.tick); this.tick = undefined; }
		for (const s of this.schedulers.values()) { s.dispose(); }
		this.schedulers.clear();
	}

	private onFiles(e: FileChangesEvent): void {
		const raw = [...e.rawAdded, ...e.rawUpdated, ...e.rawDeleted];
		for (const [spec, { uri }] of this.active) {
			const hit = raw.some(r => spec.recursive ? extUri.isEqualOrParent(r, uri) : extUri.isEqual(extUri.dirname(r), uri));
			if (hit) { this.schedule(spec.kind, spec.delay); }
		}
	}

	private schedule(kind: CockpitKind, delay: number): void {
		let s = this.schedulers.get(kind);
		if (!s) {
			s = new RunOnceScheduler(() => this._onDidChange.fire(kind), delay);
			this.schedulers.set(kind, s);
		}
		if (!s.isScheduled()) { s.schedule(delay); }
	}
}
