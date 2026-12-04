/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Codicon } from '../../../../base/common/codicons.js';
import { DisposableStore, toDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { Schemas } from '../../../../base/common/network.js';
import { generateUuid } from '../../../../base/common/uuid.js';
import { localize } from '../../../../nls.js';
import { IClipboardService } from '../../../../platform/clipboard/common/clipboardService.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IVsClaudeScreenAction, IVsClaudeService, IVsClaudeSettings, VsClaudeScreenId } from '../../../../platform/vsClaude/common/vsClaude.js';
import { EditorInputCapabilities, IEditorSerializer, IUntypedEditorInput } from '../../../common/editor.js';
import { EditorInput } from '../../../common/editor/editorInput.js';
import { ITerminalService } from '../../terminal/browser/terminal.js';
import { IOverlayWebview, IWebviewService, WebviewContentPurpose } from '../../webview/browser/webview.js';
import { webviewGenericCspSource } from '../../webview/common/webview.js';
import { CockpitKind, ICockpitStore } from './cockpitStore.js';

interface IScreenSpec {
	readonly title: string;
	readonly icon: ThemeIcon;
	/** Which side-view data changes make this screen reload. */
	readonly watch: readonly CockpitKind[];
	/** Ask the host for a fresh model this often (ms) while the tab is open; for screens with no folder to watch. */
	readonly pollMs?: number;
}

/** Tab titles and icons as in the extension's panels (the icons are the codicons the launchers use, same shapes as the tab SVGs). */
export const SCREEN_SPECS: Readonly<Record<VsClaudeScreenId, IScreenSpec>> = {
	skills: { title: localize('vsClaude.screen.skills', "Skills"), icon: Codicon.wand, watch: ['brain'] },
	tasks: { title: localize('vsClaude.screen.tasks', "Tasks"), icon: Codicon.tasklist, watch: ['work'] },
	sessions: { title: localize('vsClaude.screen.sessions', "Sessions"), icon: Codicon.history, watch: ['sessions'] },
	memory: { title: localize('vsClaude.screen.memory', "Memory & Soul"), icon: Codicon.heart, watch: ['brain', 'sessions'] },
	knowledge: { title: localize('vsClaude.screen.knowledge', "Knowledge"), icon: Codicon.library, watch: ['brain'] },
	usage: { title: localize('vsClaude.screen.usage', "Usage"), icon: Codicon.graph, watch: ['usage', 'sessions'] },
	radar: { title: localize('vsClaude.screen.radar', "Agent radar"), icon: Codicon.pulse, watch: [] },   // the page polls itself, only while visible
	away: { title: localize('vsClaude.screen.away', "Away inbox"), icon: Codicon.inbox, watch: [], pollMs: 15000 },
	focus: { title: localize('vsClaude.screen.focus', "Focus"), icon: Codicon.target, watch: ['work'] },
	brain: { title: localize('vsClaude.screen.brain', "Ask my brain"), icon: Codicon.search, watch: [] },
};

export const SCREEN_IDS = Object.keys(SCREEN_SPECS) as VsClaudeScreenId[];

const TICKS_KEY = 'vsClaude.core.tickedToday';

/**
 * One of the six cockpit screens (Skills, Tasks, Sessions, Memory & Soul, Knowledge, Usage) as a core editor. Like the
 * Home input it owns one overlay webview that hosts the extension's page unchanged. The page's messages go to the
 * shared process (`IVsClaudeService.screenMessage`), which checks them against the last model it sent and runs the
 * extension's own modules; the renderer only performs the fixed list of actions that come back.
 */
export class ScreenEditorInput extends EditorInput {

	static readonly ID = 'workbench.editors.vsClaude.screenInput';
	static readonly EDITOR_ID = 'workbench.editors.vsClaude.screenEditor';

	static resourceFor(screen: VsClaudeScreenId): URI {
		return URI.from({ scheme: Schemas.walkThrough, authority: `vsclaude_${screen}` });
	}

	private readonly instanceId = generateUuid();
	private readonly watchers = this._register(new DisposableStore());
	private _group: number | undefined;
	private ready = false;
	private pendingQuery = '';

	readonly webview: IOverlayWebview;

	override get typeId(): string { return ScreenEditorInput.ID; }
	override get editorId(): string | undefined { return ScreenEditorInput.EDITOR_ID; }
	override get resource(): URI { return ScreenEditorInput.resourceFor(this.screen); }
	override get capabilities(): EditorInputCapabilities { return EditorInputCapabilities.Readonly | EditorInputCapabilities.Singleton; }

	constructor(
		readonly screen: VsClaudeScreenId,
		@IWebviewService webviewService: IWebviewService,
		@IVsClaudeService private readonly vsClaude: IVsClaudeService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@ICommandService private readonly commandService: ICommandService,
		@ILogService private readonly logService: ILogService,
		@IStorageService private readonly storageService: IStorageService,
		@IClipboardService private readonly clipboardService: IClipboardService,
		@INotificationService private readonly notificationService: INotificationService,
		@ITerminalService private readonly terminalService: ITerminalService,
		@ICockpitStore private readonly store: ICockpitStore,
	) {
		super();
		this.webview = this._register(webviewService.createWebviewOverlay({
			title: SCREEN_SPECS[screen].title,
			options: { purpose: WebviewContentPurpose.CustomEditor, retainContextWhenHidden: true },
			contentOptions: { allowScripts: true },
			extension: undefined,
		}));
		this._register(this.webview.onMessage(e => this.onMessage(e.message)));
		this._register(this.vsClaude.onDidScreenReply(r => {
			if (r.instanceId === this.instanceId && !this.isDisposed()) { this.webview.postMessage(r.message); }
		}));
		this.loadPage();
	}

	override getName(): string { return SCREEN_SPECS[this.screen].title; }
	override getIcon(): ThemeIcon { return SCREEN_SPECS[this.screen].icon; }
	override toUntyped(): IUntypedEditorInput { return { resource: this.resource, options: { override: ScreenEditorInput.EDITOR_ID, pinned: false } }; }
	override matches(other: EditorInput | IUntypedEditorInput): boolean {
		return super.matches(other) || (other instanceof ScreenEditorInput && other.screen === this.screen);
	}

	get group(): number | undefined { return this._group; }
	updateGroup(group: number): void { this._group = group; }

	private async loadPage(): Promise<void> {
		try {
			const html = await this.vsClaude.getScreenHtml(this.screen, generateUuid().replace(/-/g, ''), webviewGenericCspSource, this.configurationService.getValue<string>('vsClaude.motion') || 'rich', this.awayEnabled());
			if (!this.isDisposed()) { this.webview.setHtml(html); }
		} catch (error) {
			this.logService.error(`VS claude ${this.screen}: could not load the page`, error);
		}
	}

	private awayEnabled(): boolean { return this.configurationService.getValue<boolean>('vsClaude.away.enabled') === true; }

	private settings(): IVsClaudeSettings {
		return {
			awayEnabled: this.awayEnabled(),
			claudeDir: this.configurationService.getValue<string>('vsClaude.claudeDir') || undefined,
			vaultDir: this.configurationService.getValue<string>('vsClaude.vaultPath') || undefined,
			graphPath: this.configurationService.getValue<string>('vsClaude.graphPath') || undefined,
			ticks: this.screen === 'tasks' || this.screen === 'focus' ? this.readTicks() : undefined,
			sounds: this.configurationService.getValue<boolean>('vsClaude.sounds') !== false,
		};
	}

	/** Items ticked today (the board shows them for the rest of the day); the renderer keeps them, the host gets them with every message. */
	private readTicks(): { path: string; body: string }[] {
		try {
			const s = JSON.parse(this.storageService.get(TICKS_KEY, StorageScope.PROFILE, '{}')) as { day?: string; items?: { path: string; body: string }[] };
			return s.day === new Date().toDateString() && Array.isArray(s.items) ? s.items : [];
		} catch { return []; }
	}

	private async send(message: unknown): Promise<void> {
		try {
			const actions = await this.vsClaude.screenMessage(this.instanceId, this.screen, message, this.settings());
			for (const action of actions) { await this.perform(action); }
			if (this.screen === 'away' && this.awayEnabled()) { void this.commandService.executeCommand('vsClaude.core.refreshAwayBadge'); }
		} catch (error) {
			this.logService.warn(`VS claude ${this.screen}: message failed`, error);
		}
	}

	private onMessage(message: unknown): void {
		if (!this.ready && message && typeof message === 'object' && (message as { type?: string }).type === 'ready') {
			this.ready = true;
			this.startWatching();
			void this.send(message).then(() => this.flushQuery());
			return;
		}
		void this.send(message);
	}

	/** Ask my brain: fill the search box (from the Home search box or the keyboard). Held until the page has said it is ready. */
	prefill(query: string): void {
		this.pendingQuery = query.slice(0, 200);
		if (this.ready) { this.flushQuery(); }
	}

	private flushQuery(): void {
		if (this.pendingQuery && !this.isDisposed()) { this.webview.postMessage({ type: 'prefill', q: this.pendingQuery }); }
		this.pendingQuery = '';
	}

	/** The Agent radar polls only while it is shown: tell the page when its tab is visible or hidden. */
	setVisible(visible: boolean): void {
		if (this.screen === 'radar' && !this.isDisposed()) { this.webview.postMessage({ type: 'visibility', visible }); }
	}

	/** The page asked for its data, so the screen is in use: watch the folders behind it until the tab is closed. */
	private startWatching(): void {
		const spec = SCREEN_SPECS[this.screen];
		for (const kind of spec.watch) { this.watchers.add(this.store.watch(kind)); }
		if (spec.pollMs) {
			const timer = setInterval(() => { if (!this.isDisposed()) { void this.send({ type: '__refresh' }); } }, spec.pollMs);
			this.watchers.add(toDisposable(() => clearInterval(timer)));
		}
		this.watchers.add(this.store.onDidChange(kind => {
			if (spec.watch.includes(kind) && !this.isDisposed()) { void this.send({ type: '__refresh' }); }
		}));
	}

	private async perform(action: IVsClaudeScreenAction): Promise<void> {
		switch (action.kind) {
			case 'open':
				await this.commandService.executeCommand('vsClaude.core.openFile', action.path, action.line ?? 0);
				break;
			case 'preview':
				await this.commandService.executeCommand('markdown.showPreview', URI.file(action.path));
				break;
			case 'reveal':
				await this.commandService.executeCommand('revealFileInOS', URI.file(action.path));
				break;
			case 'session':
				await this.commandService.executeCommand('vsClaude.core.openSession', action.session);
				break;
			case 'copy':
				await this.clipboardService.writeText(action.text);
				this.notificationService.status(localize('vsClaude.screen.copied', "Resume command copied"), { hideAfter: 3000 });
				break;
			case 'terminal': {
				const instance = await this.terminalService.createTerminal({ config: { name: action.name, cwd: action.cwd } });
				this.terminalService.setActiveInstance(instance);
				await this.terminalService.revealActiveTerminal();
				await instance.sendText(action.text, true);
				break;
			}
			case 'notify':
				this.notificationService.info(action.text);
				break;
			case 'ticks':
				this.storageService.store(TICKS_KEY, JSON.stringify({ day: new Date().toDateString(), items: action.items }), StorageScope.PROFILE, StorageTarget.MACHINE);
				break;
		}
	}

	override dispose(): void {
		void this.vsClaude.screenClosed(this.instanceId).catch(() => undefined);
		super.dispose();
	}
}

/** Restores a screen tab after a restart. The only state is which screen; the page rebuilds itself from the data channel. */
export class ScreenEditorInputSerializer implements IEditorSerializer {
	canSerialize(editorInput: EditorInput): boolean { return editorInput instanceof ScreenEditorInput; }
	serialize(editorInput: EditorInput): string | undefined { return editorInput instanceof ScreenEditorInput ? JSON.stringify({ screen: editorInput.screen }) : undefined; }
	deserialize(instantiationService: IInstantiationService, serializedEditor: string): EditorInput | undefined {
		try {
			const { screen } = JSON.parse(serializedEditor) as { screen?: string };
			return screen && (SCREEN_IDS as string[]).includes(screen) ? instantiationService.createInstance(ScreenEditorInput, screen as VsClaudeScreenId) : undefined;
		} catch { return undefined; }
	}
}
