/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Codicon } from '../../../../base/common/codicons.js';
import { localize, localize2 } from '../../../../nls.js';
import { ILocalizedString } from '../../../../platform/action/common/action.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ConfigurationScope, Extensions as ConfigurationExtensions, IConfigurationRegistry } from '../../../../platform/configuration/common/configurationRegistry.js';
import { ContextKeyExpr } from '../../../../platform/contextkey/common/contextkey.js';
import { SyncDescriptor } from '../../../../platform/instantiation/common/descriptors.js';
import { InstantiationType, registerSingleton } from '../../../../platform/instantiation/common/extensions.js';
import { IInstantiationService, ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { EditorPaneDescriptor, IEditorPaneRegistry } from '../../../browser/editor.js';
import { ViewPaneContainer } from '../../../browser/parts/views/viewPaneContainer.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { EditorExtensions, IEditorFactoryRegistry } from '../../../common/editor.js';
import { Extensions as ViewExtensions, IViewContainersRegistry, IViewsRegistry, ViewContainerLocation, WindowEnablement } from '../../../common/views.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { BRAIN_VIEW_ID, CORE_CONFIG_KEY, registerCockpitCommands, SESSIONS_VIEW_ID, titleMenus, USAGE_VIEW_ID, WORK_VIEW_ID } from './cockpitCommands.js';
import { CockpitStore, ICockpitStore } from './cockpitStore.js';
import { AwayBadgeContribution, registerLaunchers } from './cockpitLaunchers.js';
import { BrainView, SessionsView, UsageView, WorkView } from './cockpitViews.js';
import { HomeEditor } from './homeEditor.js';
import { HomeEditorInput, HomeEditorInputSerializer } from './homeEditorInput.js';
import { ScreenEditor } from './screenEditor.js';
import { ScreenEditorInput, ScreenEditorInputSerializer } from './screenEditorInput.js';
import { UsageStatusBarContribution } from './usageStatusBar.js';

// ----- Home: editor pane and the serializer that brings the tab back after a restart -----
Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(
	EditorPaneDescriptor.create(HomeEditor, HomeEditor.ID, localize('vsClaude.homeEditor', "VS claude Home")),
	[new SyncDescriptor(HomeEditorInput)]
);
Registry.as<IEditorFactoryRegistry>(EditorExtensions.EditorFactory).registerEditorSerializer(HomeEditorInput.ID, HomeEditorInputSerializer);

// ----- Phase 3: Skills, Tasks, Sessions, Memory & Soul, Knowledge, Usage: one pane class, the input says which screen -----
Registry.as<IEditorPaneRegistry>(EditorExtensions.EditorPane).registerEditorPane(
	EditorPaneDescriptor.create(ScreenEditor, ScreenEditor.ID, localize('vsClaude.screenEditor', "VS claude screen")),
	[new SyncDescriptor(ScreenEditorInput)]
);
Registry.as<IEditorFactoryRegistry>(EditorExtensions.EditorFactory).registerEditorSerializer(ScreenEditorInput.ID, ScreenEditorInputSerializer);

// The extension's own "VS claude: Home" stays next to it until the two have been compared.
registerAction2(class OpenHomeCoreAction extends Action2 {
	constructor() {
		super({
			id: 'vsClaude.core.home',
			title: localize2('vsClaude.core.home', "Home (core)"),
			category: localize2('vsClaude.category', "VS claude"),
			icon: Codicon.home,
			f1: true,
			menu: titleMenus('vsClaude.core.home'),
		});
	}
	async run(accessor: ServicesAccessor): Promise<void> {
		const editorService = accessor.get(IEditorService);
		// One Home tab: reveal the open one, otherwise create it (a second input would leak its webview).
		const [existing] = editorService.findEditors(HomeEditorInput.RESOURCE);
		if (existing) {
			await editorService.openEditor(existing.editor, { pinned: true }, existing.groupId);
			return;
		}
		await editorService.openEditor(accessor.get(IInstantiationService).createInstance(HomeEditorInput), { pinned: true });
	}
});

// ----- Setting: the core views replace the extension's views and status bar item -----
Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration).registerConfiguration({
	id: 'vsClaude',
	title: localize('vsClaude.config.title', "VS claude"),
	type: 'object',
	properties: {
		[CORE_CONFIG_KEY]: {
			type: 'boolean',
			default: true,
			scope: ConfigurationScope.APPLICATION,
			description: localize('vsClaude.config.useCoreViews', "Show the VS claude side views, the six screens (Skills, Tasks, Sessions, Memory & Soul, Knowledge, Usage) and the usage status bar item from the editor core. Turn off to use the cockpit extension's own copies (reload the window afterwards)."),
		},
	},
});

// ----- Side views (Brain, Work, Sessions, Usage) -----
registerSingleton(ICockpitStore, CockpitStore, InstantiationType.Delayed);
registerCockpitCommands();

const CONTAINER_ID = 'workbench.view.vsClaudeCore';
const container = Registry.as<IViewContainersRegistry>(ViewExtensions.ViewContainersRegistry).registerViewContainer({
	id: CONTAINER_ID,
	title: localize2('vsClaude.container', "VS claude"),
	icon: Codicon.robot,
	order: 10,
	hideIfEmpty: true,
	ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [CONTAINER_ID, { mergeViewWithContainerWhenSingleView: false }]),
	storageId: `${CONTAINER_ID}.state`,
	windowEnablement: WindowEnablement.Both,
}, ViewContainerLocation.Sidebar);

const useCore = ContextKeyExpr.has(`config.${CORE_CONFIG_KEY}`);
const view = (id: string, name: ILocalizedString, ctor: new (...args: never[]) => unknown, order: number, collapsed = false) => ({
	id, name, containerIcon: Codicon.robot, ctorDescriptor: new SyncDescriptor(ctor), when: useCore,
	order, canToggleVisibility: true, canMoveView: true, collapsed, windowEnablement: WindowEnablement.Both,
});
Registry.as<IViewsRegistry>(ViewExtensions.ViewsRegistry).registerViews([
	view(BRAIN_VIEW_ID, localize2('vsClaude.view.brain', "Brain"), BrainView, 0),
	view(WORK_VIEW_ID, localize2('vsClaude.view.work', "Work"), WorkView, 1),
	view(SESSIONS_VIEW_ID, localize2('vsClaude.view.sessions', "Sessions"), SessionsView, 2),
	view(USAGE_VIEW_ID, localize2('vsClaude.view.usage', "Usage"), UsageView, 3),
], container);

registerWorkbenchContribution2(UsageStatusBarContribution.ID, UsageStatusBarContribution, WorkbenchPhase.AfterRestored);

// ----- One activity bar icon per screen -----
registerLaunchers();
registerWorkbenchContribution2(AwayBadgeContribution.ID, AwayBadgeContribution, WorkbenchPhase.AfterRestored);

// ----- Fork defaults (the glass theme itself is set in vsClaudeGlass): the icon themes and no workspace-trust prompts -----
Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration).registerDefaultConfigurations([{
	overrides: {
		'workbench.productIconTheme': 'graphite-glass-product-icons',
		'workbench.iconTheme': 'graphite-glass-file-icons',
		'security.workspace.trust.enabled': false,
	},
}]);
