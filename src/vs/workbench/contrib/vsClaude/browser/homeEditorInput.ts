/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Codicon } from '../../../../base/common/codicons.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { URI } from '../../../../base/common/uri.js';
import { Schemas } from '../../../../base/common/network.js';
import { localize } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { generateUuid } from '../../../../base/common/uuid.js';
import { EditorInputCapabilities, IEditorSerializer, IUntypedEditorInput } from '../../../common/editor.js';
import { EditorInput } from '../../../common/editor/editorInput.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { ILogService } from '../../../../platform/log/common/log.js';
import { IVsClaudeService } from '../../../../platform/vsClaude/common/vsClaude.js';
import { IOverlayWebview, IWebviewService, WebviewContentPurpose } from '../../webview/browser/webview.js';
import { webviewGenericCspSource } from '../../webview/common/webview.js';

/** The page names tasks and sessions by what is in the last model; anything else is ignored. */
interface IHomeModel {
	readonly tasks?: ReadonlyArray<{ readonly path: string; readonly line: number }>;
	readonly hero?: { readonly task: { readonly path: string; readonly line: number } } | null;
	readonly sessions?: ReadonlyArray<{ readonly id: string; readonly file: string; readonly cwd: string; readonly title: string }>;
}

/** Messages that open another cockpit screen: command ids are fixed here, never taken from the page. */
const SCREEN_COMMANDS: Readonly<Record<string, string>> = {
	openGraph: 'vsClaude.core.openGraph',
	openSkills: 'vsClaude.core.openSkills',
	openSessions: 'vsClaude.core.openSessions',
	openMemory: 'vsClaude.core.openMemory',
	openTasks: 'vsClaude.core.openTasks',
	openKnowledge: 'vsClaude.core.openKnowledge',
	openUsage: 'vsClaude.core.openUsage',
	openRadar: 'vsClaude.core.openRadar',
	openAway: 'vsClaude.core.openAway',
	openFocus: 'vsClaude.core.openFocus',
	openSetup: 'vsClaude.setup',
};

const BRAIN_GROUPS = ['skills', 'knowledge', 'memory', 'agents'];

/**
 * The Home screen as a core editor. It owns one overlay webview that hosts the extension's Home page
 * unchanged, and the host side of its message protocol (the same protocol as the extension version).
 */
export class HomeEditorInput extends EditorInput {

	static readonly ID = 'workbench.editors.vsClaude.homeInput';
	static readonly EDITOR_ID = 'workbench.editors.vsClaude.homeEditor';
	static readonly RESOURCE = URI.from({ scheme: Schemas.walkThrough, authority: 'vsclaude_home' });

	private model: IHomeModel | undefined;
	private _group: number | undefined;

	readonly webview: IOverlayWebview;

	override get typeId(): string { return HomeEditorInput.ID; }
	override get editorId(): string | undefined { return HomeEditorInput.EDITOR_ID; }
	override get resource(): URI | undefined { return HomeEditorInput.RESOURCE; }
	override get capabilities(): EditorInputCapabilities { return EditorInputCapabilities.Readonly | EditorInputCapabilities.Singleton; }

	constructor(
		@IWebviewService webviewService: IWebviewService,
		@IVsClaudeService private readonly vsClaude: IVsClaudeService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@ICommandService private readonly commandService: ICommandService,
		@ILogService private readonly logService: ILogService,
	) {
		super();
		this.webview = this._register(webviewService.createWebviewOverlay({
			title: localize('vsClaude.home', "Home"),
			options: { purpose: WebviewContentPurpose.CustomEditor, retainContextWhenHidden: true },
			contentOptions: { allowScripts: true },
			extension: undefined,
		}));
		this._register(this.webview.onMessage(e => this.onMessage(e.message)));
		this.loadPage();
	}

	override getName(): string { return localize('vsClaude.home', "Home"); }
	override getIcon(): ThemeIcon { return Codicon.home; }
	override toUntyped(): IUntypedEditorInput { return { resource: HomeEditorInput.RESOURCE, options: { override: HomeEditorInput.EDITOR_ID, pinned: false } }; }
	override matches(other: EditorInput | IUntypedEditorInput): boolean { return super.matches(other) || other instanceof HomeEditorInput; }

	get group(): number | undefined { return this._group; }
	updateGroup(group: number): void { this._group = group; }

	private async loadPage(): Promise<void> {
		try {
			const html = await this.vsClaude.getHomeHtml(generateNonce(), webviewGenericCspSource);
			if (!this.isDisposed()) {
				this.webview.setHtml(html);
			}
		} catch (error) {
			this.logService.error('VS claude Home: could not load the page', error);
		}
	}

	private async postModel(): Promise<void> {
		try {
			const model = await this.vsClaude.getHomeModel({
				claudeDir: this.configurationService.getValue<string>('vsClaude.claudeDir'),
				vaultDir: this.configurationService.getValue<string>('vsClaude.vaultPath'),
				graphPath: this.configurationService.getValue<string>('vsClaude.graphPath'),
				userName: this.configurationService.getValue<string>('vsClaude.userName'),
				awayEnabled: this.configurationService.getValue<boolean>('vsClaude.away.enabled') === true,
			}) as IHomeModel;
			this.model = model;
			if (!this.isDisposed()) {
				this.webview.postMessage({ type: 'model', model });
			}
		} catch (error) {
			this.logService.error('VS claude Home: could not build the model', error);
		}
	}

	private isKnownTask(path: unknown, line: unknown): boolean {
		const m = this.model;
		if (!m || typeof path !== 'string') { return false; }
		return !!(m.tasks?.some(t => t.path === path && (t.line === line || line === 0)) || (m.hero && m.hero.task.path === path && m.hero.task.line === line));
	}

	private knownSession(id: unknown) {
		return typeof id === 'string' ? this.model?.sessions?.find(s => s.id === id) : undefined;
	}

	/** Same protocol as the extension's Home, so the page runs unchanged. */
	private async onMessage(m: unknown): Promise<void> {
		if (!m || typeof m !== 'object') { return; }
		const msg = m as { type?: string; path?: string; line?: number; id?: string; group?: string; q?: unknown };
		try {
			switch (msg.type) {
				case 'ready':
					await this.postModel();
					break;
				case 'openTask': {
					if (!this.isKnownTask(msg.path, msg.line)) { return; }
					const line = Number.isInteger(msg.line) && msg.line! >= 0 ? msg.line! : 0;
					await this.commandService.executeCommand('vsClaude.core.openFile', msg.path, line);
					break;
				}
				case 'openSession': {
					const s = this.knownSession(msg.id);
					if (s) { await this.commandService.executeCommand('vsClaude.core.openSession', { file: s.file, id: s.id, cwd: s.cwd, title: s.title }); }
					break;
				}
				case 'copyResume': {
					const s = this.knownSession(msg.id);
					if (s) { await this.commandService.executeCommand('vsClaude.core.copyResume', { cwd: s.cwd, id: s.id }); }
					break;
				}
				case 'revealBrain':
					if (msg.group && BRAIN_GROUPS.includes(msg.group)) { await this.commandService.executeCommand('vsClaude.core.focusBrain', msg.group); }
					break;
				case 'openBrain':
					await this.commandService.executeCommand('vsClaude.core.openBrain', typeof msg.q === 'string' ? msg.q.slice(0, 200) : '');
					break;
				default:
					if (msg.type && Object.prototype.hasOwnProperty.call(SCREEN_COMMANDS, msg.type)) {
						await this.commandService.executeCommand(SCREEN_COMMANDS[msg.type]);
					}
			}
		} catch (error) {
			this.logService.warn(`VS claude Home: "${msg.type}" failed`, error);
		}
	}

	override dispose(): void {
		super.dispose();
	}
}

function generateNonce(): string {
	return generateUuid().replace(/-/g, '');
}

/** Restores the Home tab after a restart. There is no state to keep: the page rebuilds itself from the data channel. */
export class HomeEditorInputSerializer implements IEditorSerializer {
	canSerialize(editorInput: EditorInput): boolean { return editorInput instanceof HomeEditorInput; }
	serialize(editorInput: EditorInput): string | undefined { return editorInput instanceof HomeEditorInput ? '{}' : undefined; }
	deserialize(instantiationService: IInstantiationService, _serializedEditor: string): EditorInput {
		return instantiationService.createInstance(HomeEditorInput);
	}
}
