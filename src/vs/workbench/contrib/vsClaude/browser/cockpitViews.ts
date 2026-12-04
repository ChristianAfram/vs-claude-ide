/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as dom from '../../../../base/browser/dom.js';
import { IconLabel } from '../../../../base/browser/ui/iconLabel/iconLabel.js';
import { IListVirtualDelegate } from '../../../../base/browser/ui/list/list.js';
import { ITreeNode, ITreeRenderer, ObjectTreeElementCollapseState, IObjectTreeElement } from '../../../../base/browser/ui/tree/tree.js';
import { toAction } from '../../../../base/common/actions.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { DisposableStore, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { localize } from '../../../../nls.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IHoverService } from '../../../../platform/hover/browser/hover.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { WorkbenchObjectTree } from '../../../../platform/list/browser/listService.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { ICockpitNode, ICockpitUsage, IVsClaudeService } from '../../../../platform/vsClaude/common/vsClaude.js';
import { IViewPaneOptions, ViewPane } from '../../../browser/parts/views/viewPane.js';
import { IViewDescriptorService } from '../../../common/views.js';
import { BRAIN_VIEW_ID, SESSIONS_VIEW_ID, USAGE_VIEW_ID, WORK_VIEW_ID } from './cockpitCommands.js';
import { CockpitKind, ICockpitStore } from './cockpitStore.js';

interface IRowTemplate { readonly row: HTMLElement; readonly icon: HTMLElement; readonly label: IconLabel; readonly store: DisposableStore }

class NodeDelegate implements IListVirtualDelegate<ICockpitNode> {
	getHeight(): number { return 22; }
	getTemplateId(): string { return 'vsClaudeNode'; }
}

class NodeRenderer implements ITreeRenderer<ICockpitNode, void, IRowTemplate> {
	readonly templateId = 'vsClaudeNode';
	renderTemplate(container: HTMLElement): IRowTemplate {
		const row = dom.append(container, dom.$('.vsclaude-row'));
		row.style.display = 'flex';
		row.style.alignItems = 'center';
		row.style.gap = '6px';
		row.style.height = '100%';
		const icon = dom.append(row, dom.$('span'));
		icon.style.flex = '0 0 auto';
		const labelContainer = dom.append(row, dom.$('.vsclaude-label'));
		labelContainer.style.minWidth = '0';
		labelContainer.style.flex = '1 1 auto';
		const store = new DisposableStore();
		return { row, icon, label: store.add(new IconLabel(labelContainer, { supportIcons: false })), store };
	}
	renderElement(node: ITreeNode<ICockpitNode, void>, _index: number, t: IRowTemplate): void {
		const n = node.element;
		t.icon.className = n.icon ? `codicon ${ThemeIcon.asClassName(ThemeIcon.fromId(n.icon))}` : '';
		t.icon.style.display = n.icon ? '' : 'none';
		t.label.setLabel(n.label, n.description, { title: n.tooltip ?? n.label });
	}
	disposeTemplate(t: IRowTemplate): void { t.store.dispose(); }
}

function toElements(nodes: readonly ICockpitNode[]): IObjectTreeElement<ICockpitNode>[] {
	return nodes.map(n => ({
		element: n,
		children: n.children ? toElements(n.children) : undefined,
		collapsible: !!n.children,
		collapsed: n.expanded ? ObjectTreeElementCollapseState.PreserveOrExpanded : ObjectTreeElementCollapseState.PreserveOrCollapsed,
	}));
}

/**
 * A side view that draws a tree built in the shared process (`load`). It reloads when the store says its data changed,
 * but only while it is visible; a hidden view reloads when it is shown again.
 */
abstract class CockpitTreeView extends ViewPane {

	protected tree!: WorkbenchObjectTree<ICockpitNode, void>;
	private nodes: readonly ICockpitNode[] = [];
	private readonly watching = this._register(new MutableDisposable());

	protected abstract readonly kind: CockpitKind;
	protected abstract load(): Promise<readonly ICockpitNode[]>;

	constructor(
		options: IViewPaneOptions,
		@IKeybindingService keybindingService: IKeybindingService,
		@IContextMenuService contextMenuService: IContextMenuService,
		@IConfigurationService configurationService: IConfigurationService,
		@IContextKeyService contextKeyService: IContextKeyService,
		@IViewDescriptorService viewDescriptorService: IViewDescriptorService,
		@IInstantiationService instantiationService: IInstantiationService,
		@IOpenerService openerService: IOpenerService,
		@IThemeService themeService: IThemeService,
		@IHoverService hoverService: IHoverService,
		@ICommandService private readonly commandService: ICommandService,
		@ICockpitStore protected readonly store: ICockpitStore,
	) {
		super(options, keybindingService, contextMenuService, configurationService, contextKeyService, viewDescriptorService, instantiationService, openerService, themeService, hoverService);
	}

	protected override renderBody(container: HTMLElement): void {
		super.renderBody(container);
		this.tree = this._register(this.instantiationService.createInstance(
			WorkbenchObjectTree<ICockpitNode, void>, `VsClaude.${this.id}`, container, new NodeDelegate(), [new NodeRenderer()],
			{
				identityProvider: { getId: (n: ICockpitNode) => n.id },
				accessibilityProvider: { getAriaLabel: (n: ICockpitNode) => n.description ? `${n.label}, ${n.description}` : n.label, getWidgetAriaLabel: () => this.title },
				multipleSelectionSupport: false,
			}
		));
		this._register(this.tree.onDidOpen(e => { if (e.element) { this.activate(e.element); } }));
		this._register(this.tree.onContextMenu(e => {
			const s = e.element?.session;
			if (!s) { return; }
			this.contextMenuService.showContextMenu({
				getAnchor: () => e.anchor,
				getActions: () => [toAction({ id: 'vsClaude.core.copyResume', label: localize('vsClaude.copyResume.menu', "Copy resume command"), run: () => this.commandService.executeCommand('vsClaude.core.copyResume', { cwd: s.cwd, id: s.id }) })],
			});
		}));
		this._register(this.store.onDidChange(k => { if (k === this.kind) { this.markDirty(); } }));
		this._register(this.onDidChangeBodyVisibility(visible => this.onVisible(visible)));
		this.onVisible(this.isBodyVisible());
	}

	private onVisible(visible: boolean): void {
		if (visible) {
			this.watching.value = this.store.watch(this.kind);
			// Nothing watched this view while it was hidden, so it always reloads when shown.
			void this.reload();
		} else {
			this.watching.clear();
		}
	}

	private markDirty(): void {
		if (this.isBodyVisible()) { void this.reload(); }
	}

	private seq = 0;

	private async reload(): Promise<void> {
		const mine = ++this.seq;
		let nodes: readonly ICockpitNode[];
		try {
			nodes = await this.load();
		} catch (error) {
			nodes = [{ id: 'error', label: localize('vsClaude.readError', "Could not read: {0}", error instanceof Error ? error.message : String(error)), icon: 'info' }];
		}
		if (mine !== this.seq) { return; } // a newer reload is on its way
		this.nodes = nodes;
		this.tree.setChildren(null, toElements(this.nodes));
	}

	protected activate(node: ICockpitNode): void {
		if (node.open) {
			void this.commandService.executeCommand('vsClaude.core.openFile', node.open.path, node.open.line);
		} else if (node.session) {
			void this.commandService.executeCommand('vsClaude.core.openSession', node.session);
		}
	}

	/** Select and expand a root node by id (used by Home's brain tiles). */
	revealNode(id: string): void {
		const el = this.nodes.find(n => n.id === id);
		if (!el || !this.tree) { return; }
		this.tree.expand(el);
		this.tree.reveal(el, 0);
		this.tree.setSelection([el]);
		this.tree.setFocus([el]);
		this.tree.domFocus();
	}

	protected override layoutBody(height: number, width: number): void {
		super.layoutBody(height, width);
		this.tree?.layout(height, width);
	}

	override focus(): void {
		super.focus();
		this.tree?.domFocus();
	}
}

export class BrainView extends CockpitTreeView {
	static readonly ID = BRAIN_VIEW_ID;
	protected readonly kind = 'brain';
	protected load() { return this.instantiationService.invokeFunction(a => a.get(IVsClaudeService).getBrainTree(this.store.claudeDir)); }
	revealGroup(group: string): void { this.revealNode(`group:${group}`); }
}

export class WorkView extends CockpitTreeView {
	static readonly ID = WORK_VIEW_ID;
	protected readonly kind = 'work';
	protected load() { return this.instantiationService.invokeFunction(a => a.get(IVsClaudeService).getWorkTree(this.store.vaultDir)); }
}

export class SessionsView extends CockpitTreeView {
	static readonly ID = SESSIONS_VIEW_ID;
	protected readonly kind = 'sessions';
	protected load() { return this.instantiationService.invokeFunction(a => a.get(IVsClaudeService).getSessionsTree(this.store.claudeDir)); }
}

export class UsageView extends CockpitTreeView {
	static readonly ID = USAGE_VIEW_ID;
	protected readonly kind = 'usage';
	protected async load(): Promise<readonly ICockpitNode[]> {
		const u: ICockpitUsage = await this.instantiationService.invokeFunction(a => a.get(IVsClaudeService).getUsage(this.store.claudeDir));
		return u.nodes;
	}
}

export const COCKPIT_ICON = Codicon.robot;
