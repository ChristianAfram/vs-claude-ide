/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Codicon } from '../../../../base/common/codicons.js';
import { URI } from '../../../../base/common/uri.js';
import { isAbsolute } from '../../../../base/common/path.js';
import { ILocalizedString } from '../../../../platform/action/common/action.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, MenuId, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { IClipboardService } from '../../../../platform/clipboard/common/clipboardService.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { KeyCode, KeyMod } from '../../../../base/common/keyCodes.js';
import { KeybindingWeight } from '../../../../platform/keybinding/common/keybindingsRegistry.js';
import { ContextKeyExpr } from '../../../../platform/contextkey/common/contextkey.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IVsClaudeService, VsClaudeScreenId } from '../../../../platform/vsClaude/common/vsClaude.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { IViewsService } from '../../../services/views/common/viewsService.js';
import { ICockpitStore } from './cockpitStore.js';
import { ScreenEditorInput } from './screenEditorInput.js';

export const CORE_CONFIG_KEY = 'vsClaude.useCoreViews';
export const BRAIN_VIEW_ID = 'vsClaude.core.brain';
export const WORK_VIEW_ID = 'vsClaude.core.work';
export const SESSIONS_VIEW_ID = 'vsClaude.core.sessions';
export const USAGE_VIEW_ID = 'vsClaude.core.usage';

const category = localize2('vsClaude.category', "VS claude");

/**
 * The screens that still live in the extension. The core forwards to the extension's command when the extension host
 * has registered it, and says so quietly when it has not (extensions disabled, host not started yet).
 */
export const SCREENS = [
	{ coreId: 'vsClaude.core.openSkills', extId: 'vsClaude.openSkills', title: localize2('vsClaude.skills', "Skills"), icon: Codicon.wand },
	{ coreId: 'vsClaude.core.openKnowledge', extId: 'vsClaude.openKnowledge', title: localize2('vsClaude.knowledge', "Knowledge library"), icon: Codicon.library },
	{ coreId: 'vsClaude.core.openMemory', extId: 'vsClaude.openMemory', title: localize2('vsClaude.memory', "Memory & Soul"), icon: Codicon.heart },
	{ coreId: 'vsClaude.core.openGraph', extId: 'vsClaude.openGraph', title: localize2('vsClaude.graph', "Knowledge map"), icon: Codicon.typeHierarchy },
	{ coreId: 'vsClaude.core.openUsage', extId: 'vsClaude.openUsage', title: localize2('vsClaude.usageScreen', "Usage screen"), icon: Codicon.graph },
	{ coreId: 'vsClaude.core.openTasks', extId: 'vsClaude.openTasks', title: localize2('vsClaude.tasks', "Tasks board"), icon: Codicon.tasklist },
	{ coreId: 'vsClaude.core.openSessions', extId: 'vsClaude.openSessions', title: localize2('vsClaude.sessions', "Sessions browser"), icon: Codicon.history },
	{ coreId: 'vsClaude.core.openRadar', extId: 'vsClaude.openRadar', title: localize2('vsClaude.radar', "Agent radar"), icon: Codicon.pulse },
	{ coreId: 'vsClaude.core.openAway', extId: 'vsClaude.openAway', title: localize2('vsClaude.away', "Away inbox"), icon: Codicon.inbox },
	{ coreId: 'vsClaude.core.openFocus', extId: 'vsClaude.openFocus', title: localize2('vsClaude.focus', "Focus"), icon: Codicon.target },
	{ coreId: 'vsClaude.core.openBrain', extId: 'vsClaude.openBrain', title: localize2('vsClaude.brain', "Ask my brain"), icon: Codicon.search },
] as const;

/** Phase 3: these six screens are core editors; the setting `vsClaude.useCoreViews` false brings back the extension's panels. */
const CORE_SCREENS: Readonly<Record<string, VsClaudeScreenId>> = {
	'vsClaude.core.openSkills': 'skills',
	'vsClaude.core.openKnowledge': 'knowledge',
	'vsClaude.core.openMemory': 'memory',
	'vsClaude.core.openUsage': 'usage',
	'vsClaude.core.openTasks': 'tasks',
	'vsClaude.core.openSessions': 'sessions',
	'vsClaude.core.openRadar': 'radar',
	'vsClaude.core.openAway': 'away',
	'vsClaude.core.openFocus': 'focus',
	'vsClaude.core.openBrain': 'brain',
};

/** One tab per screen: reveal the open one, otherwise create it (a second input would leak its webview). */
export async function openCoreScreen(accessor: ServicesAccessor, screen: VsClaudeScreenId): Promise<ScreenEditorInput> {
	const editorService = accessor.get(IEditorService);
	const instantiationService = accessor.get(IInstantiationService);
	const [existing] = editorService.findEditors(ScreenEditorInput.resourceFor(screen));
	if (existing) {
		await editorService.openEditor(existing.editor, { pinned: true }, existing.groupId);
		return existing.editor as ScreenEditorInput;
	}
	const input = instantiationService.createInstance(ScreenEditorInput, screen);
	await editorService.openEditor(input, { pinned: true });
	return input;
}

export async function forwardToExtension(accessor: ServicesAccessor, extId: string, title: string, ...args: unknown[]): Promise<void> {
	if (CommandsRegistry.getCommand(extId)) {
		await accessor.get(ICommandService).executeCommand(extId, ...args);
		return;
	}
	accessor.get(INotificationService).status(localize('vsClaude.needsHost', "{0} needs the extension host, which is not running.", title), { hideAfter: 6000 });
}

const viewTitle = (viewId: string, order: number) => ({ id: MenuId.ViewTitle, when: ContextKeyExpr.equals('view', viewId), group: 'navigation', order });

/** Buttons shown in the title bar of the side views, as in the extension. */
const TITLE_BUTTONS: Record<string, { viewId: string; order: number }[]> = {
	'vsClaude.core.home': [{ viewId: BRAIN_VIEW_ID, order: 0 }],
	'vsClaude.core.openSkills': [{ viewId: BRAIN_VIEW_ID, order: 1 }],
	'vsClaude.core.openKnowledge': [{ viewId: BRAIN_VIEW_ID, order: 2 }],
	'vsClaude.core.openMemory': [{ viewId: BRAIN_VIEW_ID, order: 3 }],
	'vsClaude.core.openGraph': [{ viewId: BRAIN_VIEW_ID, order: 4 }],
	'vsClaude.core.openUsage': [{ viewId: USAGE_VIEW_ID, order: 0 }],
	'vsClaude.core.openTasks': [{ viewId: WORK_VIEW_ID, order: 0 }],
	'vsClaude.core.openSessions': [{ viewId: SESSIONS_VIEW_ID, order: 0 }],
};

export function titleMenus(id: string) {
	return (TITLE_BUTTONS[id] ?? []).map(b => viewTitle(b.viewId, b.order));
}

export function registerCockpitCommands(): void {

	for (const screen of SCREENS) {
		registerAction2(class extends Action2 {
			constructor() {
				super({
					id: screen.coreId, title: screen.title, category, icon: screen.icon, f1: false, menu: titleMenus(screen.coreId),
					// Ask my brain from anywhere. Stock Code uses Ctrl+Shift+Space for Trigger Parameter Hints (editor focus, lower weight, so this one
					// wins there) and for voice input inside the chat box (workbench weight too: we step aside when focus is in a chat input).
					keybinding: screen.coreId === 'vsClaude.core.openBrain' ? { weight: KeybindingWeight.WorkbenchContrib + 10, primary: KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.Space, when: ContextKeyExpr.not('inChatInput') } : undefined,
				});
			}
			async run(accessor: ServicesAccessor, arg?: unknown): Promise<void> {
				const core = CORE_SCREENS[screen.coreId];
				if (core && accessor.get(IConfigurationService).getValue<boolean>(CORE_CONFIG_KEY) !== false) {
					const input = await openCoreScreen(accessor, core);
					if (core === 'brain' && typeof arg === 'string' && arg) { input.prefill(arg); }
					return;
				}
				return forwardToExtension(accessor, screen.extId, (screen.title as ILocalizedString).value, ...(typeof arg === 'string' ? [arg] : []));
			}
		});
	}

	registerAction2(class extends Action2 {
		constructor() {
			super({ id: 'vsClaude.core.newTask', title: localize2('vsClaude.newTask', "New task"), category, icon: Codicon.add, f1: false, menu: [viewTitle(WORK_VIEW_ID, 1)] });
		}
		run(accessor: ServicesAccessor): Promise<void> {
			return forwardToExtension(accessor, 'vsClaude.newTask', localize('vsClaude.newTask.name', "New task"));
		}
	});

	registerAction2(class extends Action2 {
		constructor() {
			super({ id: 'vsClaude.core.openSession', title: localize2('vsClaude.openSession', "Open session summary"), category, f1: false });
		}
		run(accessor: ServicesAccessor, session?: { file: string; id: string; cwd: string; title: string }): Promise<void> | void {
			if (!session) { return; }
			return forwardToExtension(accessor, 'vsClaude.openSession', localize('vsClaude.openSession.name', "The session summary"), session);
		}
	});

	// Open a file, optionally at a 0-based line. Used by Home and the side views; only absolute paths.
	registerAction2(class extends Action2 {
		constructor() {
			super({ id: 'vsClaude.core.openFile', title: localize2('vsClaude.openFile', "Open file at line"), category, f1: false });
		}
		async run(accessor: ServicesAccessor, path?: string, line?: number): Promise<void> {
			if (typeof path !== 'string' || !isAbsolute(path)) { return; }
			const l = typeof line === 'number' && Number.isInteger(line) && line >= 0 ? line : 0;
			await accessor.get(IEditorService).openEditor({ resource: URI.file(path), options: { pinned: true, selection: { startLineNumber: l + 1, startColumn: 1 } } });
		}
	});

	registerAction2(class extends Action2 {
		constructor() {
			super({ id: 'vsClaude.core.copyResume', title: localize2('vsClaude.copyResume', "Copy resume command"), category, icon: Codicon.copy, f1: false });
		}
		async run(accessor: ServicesAccessor, session?: { cwd: string; id: string }): Promise<void> {
			if (!session || typeof session.cwd !== 'string' || typeof session.id !== 'string') { return; }
			// The accessor is only valid until the first await: take every service first.
			const vsClaude = accessor.get(IVsClaudeService), clipboard = accessor.get(IClipboardService), notifications = accessor.get(INotificationService);
			const text = await vsClaude.getResumeCommand(session.cwd, session.id);
			await clipboard.writeText(text);
			notifications.status(localize('vsClaude.copied', "Resume command copied"), { hideAfter: 3000 });
		}
	});

	// Focus the Brain view; with a group id ("skills", "memory", ...) also select that group.
	registerAction2(class extends Action2 {
		constructor() {
			super({ id: 'vsClaude.core.focusBrain', title: localize2('vsClaude.focusBrain', "Focus Brain"), category, f1: true });
		}
		async run(accessor: ServicesAccessor, group?: string): Promise<void> {
			const view = await accessor.get(IViewsService).openView(BRAIN_VIEW_ID, true) as { revealGroup?(id: string): void } | null;
			if (view && typeof group === 'string' && view.revealGroup) { view.revealGroup(group); }
		}
	});

	registerAction2(class extends Action2 {
		constructor() {
			super({
				id: 'vsClaude.core.refresh', title: localize2('vsClaude.refresh', "Refresh"), category, icon: Codicon.refresh, f1: true,
				menu: [{ id: MenuId.ViewTitle, when: ContextKeyExpr.regex('view', /^vsClaude\.core\./), group: 'navigation', order: 9 }],
			});
		}
		run(accessor: ServicesAccessor): void {
			accessor.get(ICockpitStore).refreshAll();
		}
	});
}
