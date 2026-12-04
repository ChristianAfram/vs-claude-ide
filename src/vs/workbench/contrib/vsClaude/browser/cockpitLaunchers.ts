/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as dom from '../../../../base/browser/dom.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { localize, localize2 } from '../../../../nls.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { IContextMenuService } from '../../../../platform/contextview/browser/contextView.js';
import { IHoverService } from '../../../../platform/hover/browser/hover.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IKeybindingService } from '../../../../platform/keybinding/common/keybinding.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { IOpenerService } from '../../../../platform/opener/common/opener.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IThemeService } from '../../../../platform/theme/common/themeService.js';
import { IViewPaneOptions, ViewPane } from '../../../browser/parts/views/viewPane.js';
import { ViewPaneContainer } from '../../../browser/parts/views/viewPaneContainer.js';
import { Extensions as ViewExtensions, IViewContainersRegistry, IViewDescriptorService, IViewsRegistry, ViewContainerLocation, WindowEnablement } from '../../../common/views.js';
import { IWorkbenchLayoutService, Parts } from '../../../services/layout/browser/layoutService.js';
import { IActivityService, NumberBadge } from '../../../services/activity/common/activity.js';
import { IWorkbenchContribution } from '../../../common/contributions.js';
import { MutableDisposable, Disposable } from '../../../../base/common/lifecycle.js';
import { CommandsRegistry } from '../../../../platform/commands/common/commands.js';
import { IVsClaudeService } from '../../../../platform/vsClaude/common/vsClaude.js';
import { ILifecycleService, LifecyclePhase } from '../../../services/lifecycle/common/lifecycle.js';

/**
 * One activity bar icon per cockpit screen. The activity bar only holds view containers, so each icon is a container
 * with one tiny view. When that view is shown it runs the screen's command and puts the side bar away again, so a
 * click on the icon opens the screen as an editor tab and never leaves an empty side bar behind.
 * The icons keep the normal activity bar behaviour: right-click to hide, drag to reorder, order is remembered.
 */
const LAUNCHERS = [
	{ id: 'home', title: localize2('vsClaude.launch.home', "VS claude: Home"), icon: Codicon.home, command: 'vsClaude.core.home' },
	{ id: 'skills', title: localize2('vsClaude.launch.skills', "VS claude: Skills"), icon: Codicon.wand, command: 'vsClaude.core.openSkills' },
	{ id: 'tasks', title: localize2('vsClaude.launch.tasks', "VS claude: Tasks"), icon: Codicon.tasklist, command: 'vsClaude.core.openTasks' },
	{ id: 'sessions', title: localize2('vsClaude.launch.sessions', "VS claude: Sessions"), icon: Codicon.history, command: 'vsClaude.core.openSessions' },
	{ id: 'memory', title: localize2('vsClaude.launch.memory', "VS claude: Memory & Soul"), icon: Codicon.heart, command: 'vsClaude.core.openMemory' },
	{ id: 'knowledge', title: localize2('vsClaude.launch.knowledge', "VS claude: Knowledge"), icon: Codicon.library, command: 'vsClaude.core.openKnowledge' },
	{ id: 'usage', title: localize2('vsClaude.launch.usage', "VS claude: Usage"), icon: Codicon.graph, command: 'vsClaude.core.openUsage' },
	{ id: 'radar', title: localize2('vsClaude.launch.radar', "VS claude: Agent radar"), icon: Codicon.pulse, command: 'vsClaude.core.openRadar' },
	{ id: 'away', title: localize2('vsClaude.launch.away', "VS claude: Away inbox"), icon: Codicon.inbox, command: 'vsClaude.core.openAway' },
	{ id: 'focus', title: localize2('vsClaude.launch.focus', "VS claude: Focus"), icon: Codicon.target, command: 'vsClaude.core.openFocus' },
	{ id: 'brain', title: localize2('vsClaude.launch.brain', "VS claude: Ask my brain"), icon: Codicon.search, command: 'vsClaude.core.openBrain' },
] as const;

const AWAY_CONTAINER_ID = 'workbench.view.vsClaudeLaunch.away';

class LauncherView extends ViewPane {

	private launched = false;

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
		@IWorkbenchLayoutService private readonly layoutService: IWorkbenchLayoutService,
		@ILifecycleService private readonly lifecycleService: ILifecycleService,
	) {
		super(options, keybindingService, contextMenuService, configurationService, contextKeyService, viewDescriptorService, instantiationService, openerService, themeService, hoverService);
	}

	protected override renderBody(container: HTMLElement): void {
		super.renderBody(container);
		const hint = dom.append(container, dom.$('.vsclaude-launch-hint'));
		hint.style.padding = '12px';
		hint.style.opacity = '0.7';
		hint.textContent = localize('vsClaude.launch.hint', "Opens in the editor.");
		this._register(this.onDidChangeBodyVisibility(visible => this.onVisible(visible)));
		this.onVisible(this.isBodyVisible());
	}

	private onVisible(visible: boolean): void {
		if (!visible) { this.launched = false; return; }
		// A side bar restored at start-up must not open an editor by itself.
		if (this.launched || this.lifecycleService.phase < LifecyclePhase.Restored) { return; }
		this.launched = true;
		const command = LAUNCHERS.find(l => l.id === this.id.replace('vsClaude.launch.', ''))?.command;
		if (!command) { return; }
		void this.commandService.executeCommand(command).finally(() => this.layoutService.setPartHidden(true, Parts.SIDEBAR_PART));
	}
}

export function registerLaunchers(): void {
	const containers = Registry.as<IViewContainersRegistry>(ViewExtensions.ViewContainersRegistry);
	const views = Registry.as<IViewsRegistry>(ViewExtensions.ViewsRegistry);
	LAUNCHERS.forEach((l, i) => {
		const containerId = `workbench.view.vsClaudeLaunch.${l.id}`;
		const viewId = `vsClaude.launch.${l.id}`;
		const container = containers.registerViewContainer({
			id: containerId,
			title: l.title,
			icon: l.icon,
			order: 11 + i,
			ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [containerId, { mergeViewWithContainerWhenSingleView: true }]),
			storageId: `${containerId}.state`,
			windowEnablement: WindowEnablement.Both,
		}, ViewContainerLocation.Sidebar);
		views.registerViews([{
			id: viewId,
			name: l.title,
			containerIcon: l.icon,
			ctorDescriptor: new SyncDescriptor(LauncherView),
			canToggleVisibility: false,
			canMoveView: false,
			order: 0,
			windowEnablement: WindowEnablement.Both,
		}], container);
	});
}


/**
 * The number of finished away jobs he has not opened yet, as a badge on the Away launcher. Asked from the shared process every
 * 20 s and right after the Away screen handled a message. A shared process without the call (an old window next to a new one)
 * simply shows no badge.
 */
export class AwayBadgeContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.vsClaudeAwayBadge';

	private readonly badge = this._register(new MutableDisposable());
	private shown = -1;

	constructor(
		@IActivityService private readonly activityService: IActivityService,
		@IVsClaudeService private readonly vsClaude: IVsClaudeService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
	) {
		super();
		this._register(CommandsRegistry.registerCommand('vsClaude.core.refreshAwayBadge', () => this.refresh()));
		this._register(this.configurationService.onDidChangeConfiguration(e => { if (e.affectsConfiguration('vsClaude.away.enabled')) { void this.refresh(); } }));   // also keeps the runner's enabled record in step
		const timer = setInterval(() => this.refresh(), 20000);
		this._register({ dispose: () => clearInterval(timer) });
		this.refresh();
	}

	private async refresh(): Promise<void> {
		let n = 0;
		const enabled = this.configurationService.getValue<boolean>('vsClaude.away.enabled') === true;
		try { n = await this.vsClaude.getAwayBadge(this.configurationService.getValue<string>('vsClaude.claudeDir') || undefined, enabled); } catch { n = 0; }
		if (!enabled) { n = 0; }
		if (n === this.shown || this._store.isDisposed) { return; }
		this.shown = n;
		this.badge.value = n > 0 ? this.activityService.showViewContainerActivity(AWAY_CONTAINER_ID, { badge: new NumberBadge(n, num => localize('vsClaude.away.badge', "{0} finished away jobs to look at", num)) }) : undefined;
	}
}
