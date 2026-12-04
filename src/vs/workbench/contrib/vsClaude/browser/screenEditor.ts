/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as DOM from '../../../../base/browser/dom.js';
import { CancellationToken } from '../../../../base/common/cancellation.js';
import { generateUuid } from '../../../../base/common/uuid.js';
import { IContextKeyService, IScopedContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { IEditorOptions } from '../../../../platform/editor/common/editor.js';
import { IStorageService } from '../../../../platform/storage/common/storage.js';
import { ITelemetryService } from '../../../../platform/telemetry/common/telemetry.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { MutableDisposable } from '../../../../base/common/lifecycle.js';
import { EditorPane } from '../../../browser/parts/editor/editorPane.js';
import { Part } from '../../../browser/part.js';
import { IEditorOpenContext } from '../../../common/editor.js';
import { EditorInput } from '../../../common/editor/editorInput.js';
import { IWorkbenchLayoutService, Parts } from '../../../services/layout/browser/layoutService.js';
import { IEditorGroup, IEditorGroupsService } from '../../../services/editor/common/editorGroupsService.js';
import { ScreenEditorInput } from './screenEditorInput.js';

/**
 * Editor pane for the six cockpit screens (one pane class, the input says which screen). The webview belongs to the input (so switching tabs does not reload the page);
 * the pane claims it while visible and keeps it anchored to the pane's element, as the built-in webview editor does.
 */
export class ScreenEditor extends EditorPane {

	static readonly ID = 'workbench.editor.vsClaude.screen';

	private element: HTMLElement | undefined;
	private editorVisible = false;
	private paneDisposed = false;
	private readonly scopedContextKeyService_ = this._register(new MutableDisposable<IScopedContextKeyService>());

	constructor(
		group: IEditorGroup,
		@ITelemetryService telemetryService: ITelemetryService,
		@IThemeService themeService: IThemeService,
		@IStorageService storageService: IStorageService,
		@IContextKeyService private readonly contextKeyService: IContextKeyService,
		@IWorkbenchLayoutService private readonly layoutService: IWorkbenchLayoutService,
		@IEditorGroupsService private readonly editorGroupsService: IEditorGroupsService,
	) {
		super(ScreenEditor.ID, group, telemetryService, themeService, storageService);
	}

	private get screenInput(): ScreenEditorInput | undefined {
		return this.input instanceof ScreenEditorInput ? this.input : undefined;
	}

	protected createEditor(parent: HTMLElement): void {
		const element = document.createElement('div');
		element.id = `vsclaude-screen-editor-${generateUuid()}`;
		parent.appendChild(element);
		this.element = element;
		this.scopedContextKeyService_.value = this._register(this.contextKeyService.createScoped(element));
	}

	override get scopedContextKeyService(): IContextKeyService | undefined {
		return this.scopedContextKeyService_.value;
	}

	override layout(dimension: DOM.Dimension): void {
		this.setEditorVisible(dimension.width > 0 && dimension.height > 0);
		if (this.editorVisible) {
			this.anchor();
		}
	}

	override focus(): void {
		super.focus();
		this.screenInput?.webview.focus();
	}

	protected override setEditorVisible(visible: boolean): void {
		if (visible !== this.editorVisible) {
			this.editorVisible = visible;
			const input = this.screenInput;
			if (input) {
				if (visible) {
					this.claim(input);
				} else {
					input.webview.release(this);
				}
				input.setVisible(visible);
			}
		}
		super.setEditorVisible(visible);
	}

	override clearInput(): void {
		this.screenInput?.webview.release(this);
		super.clearInput();
	}

	override async setInput(input: EditorInput, options: IEditorOptions | undefined, context: IEditorOpenContext, token: CancellationToken): Promise<void> {
		if (this.input && input.matches(this.input)) {
			return;
		}
		const previous = this.screenInput;
		if (previous && previous !== input) {
			previous.webview.release(this);
		}
		await super.setInput(input, options, context, token);
		if (token.isCancellationRequested || this.paneDisposed || !(input instanceof ScreenEditorInput)) {
			return;
		}
		input.updateGroup(this.group.id);
		this.claim(input);
	}

	private claim(input: ScreenEditorInput): void {
		input.webview.claim(this, this.window, this.scopedContextKeyService);
		if (this.element) {
			this.element.setAttribute('aria-flowto', input.webview.container.id);
			DOM.setParentFlowTo(input.webview.container, this.element);
		}
		this.anchor();
	}

	private anchor(): void {
		const input = this.screenInput;
		if (!input || !this.element?.isConnected) {
			return;
		}
		const part = this.editorGroupsService.getPart(this.group);
		const clipping = (part instanceof Part ? part.getContainer() : undefined) ?? this.layoutService.getContainer(this.window, Parts.EDITOR_PART);
		input.webview.setAnchorElement(this.element.parentElement!, clipping);
	}

	override dispose(): void {
		this.paneDisposed = true;
		this.element?.remove();
		this.element = undefined;
		super.dispose();
	}
}
