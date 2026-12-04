/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Event } from '../../../base/common/event.js';
import { createDecorator } from '../../instantiation/common/instantiation.js';

/** Name of the shared-process channel that serves the cockpit data. */
export const VsClaudeChannelName = 'vsClaude';

export interface IVsClaudeHomeArgs {
	/** Raw values of the vsClaude.* settings; undefined means "use the module default". */
	readonly claudeDir?: string;
	readonly vaultDir?: string;
	readonly graphPath?: string;
	/** The setting vsClaude.userName: shown in the Home greeting; empty means no name. */
	readonly userName?: string;
	/** The setting vsClaude.away.enabled (default false): while false the Away inbox is locked. */
	readonly awayEnabled?: boolean;
}

/** One row of a side view. The shared process builds the whole tree (labels, relative times) so the renderer only draws it. */
export interface ICockpitNode {
	readonly id: string;
	readonly label: string;
	readonly description?: string;
	/** Codicon id without the `$(...)`. */
	readonly icon?: string;
	readonly tooltip?: string;
	/** Click opens this file (at a 0-based line). */
	readonly open?: { readonly path: string; readonly line?: number };
	/** Click opens the session summary; the context menu copies the resume command. */
	readonly session?: { readonly file: string; readonly id: string; readonly cwd: string; readonly title: string };
	readonly children?: readonly ICockpitNode[];
	readonly expanded?: boolean;
}

export interface ICockpitUsage {
	readonly ok: boolean;
	readonly nodes: readonly ICockpitNode[];
	/** Text of the status bar item, without the codicon. */
	readonly statusText: string;
	readonly tooltip: string;
}

/** Folders the file watcher needs, with `~` expanded. */
export interface ICockpitPaths {
	readonly claudeDir: string;
	readonly vaultDir: string;
}

/**
 * The cockpit screens that run as core editors (Home has its own input). The first six have their message handling ported
 * into `vsClaudeScreens.ts`; radar, away, focus and brain are served generically by loading their own `handler.js`.
 */
export type VsClaudeScreenId = 'skills' | 'tasks' | 'sessions' | 'memory' | 'knowledge' | 'usage' | 'radar' | 'away' | 'focus' | 'brain';

/** Settings the shared process needs; raw values, `~` is expanded there. */
export interface IVsClaudeSettings {
	readonly claudeDir?: string;
	readonly vaultDir?: string;
	readonly graphPath?: string;
	/** Tasks and Focus: items ticked today, kept by the renderer (storage key vsClaude.core.tickedToday) and sent along. */
	readonly ticks?: ReadonlyArray<{ path: string; body: string }>;
	/** The setting vsClaude.sounds (undefined means on). */
	readonly sounds?: boolean;
	/** The setting vsClaude.away.enabled (default false). While false the host refuses EVERY message for the Away screen. */
	readonly awayEnabled?: boolean;
}

/** A message the shared-process screen host sends to a page (a model, a toggle result, ...). */
export interface IVsClaudeScreenReply {
	readonly instanceId: string;
	readonly message: unknown;
}

/**
 * What the renderer has to do for a screen after a page message. A fixed set: the shared process has already checked
 * every path and id against the last model it sent, the renderer never takes a command or a path from the page.
 */
export type IVsClaudeScreenAction =
	| { readonly kind: 'open'; readonly path: string; readonly line?: number }
	| { readonly kind: 'preview'; readonly path: string }
	| { readonly kind: 'reveal'; readonly path: string }
	| { readonly kind: 'session'; readonly session: { readonly file: string; readonly id: string; readonly cwd: string; readonly title: string } }
	| { readonly kind: 'copy'; readonly text: string; readonly message: string }
	| { readonly kind: 'terminal'; readonly cwd: string; readonly text: string; readonly name: string }
	| { readonly kind: 'notify'; readonly text: string }
	| { readonly kind: 'ticks'; readonly items: ReadonlyArray<{ path: string; body: string }> };

/**
 * Cockpit data for the workbench. The implementation runs in the shared process (it needs Node: fs, os) and
 * reuses the extension's pure CommonJS modules unchanged, so there is one copy of the logic.
 * The renderer only ever receives finished models and HTML, never file contents by path.
 */
export interface IVsClaudeService {
	readonly _serviceBrand: undefined;

	/** The Home view-model (`buildHome` of the extension's data/home.js). Plain JSON. */
	getHomeModel(args: IVsClaudeHomeArgs): Promise<unknown>;

	/** The Home page (`renderHomeHtml` of the extension's home/homeHtml.js). */
	getHomeHtml(nonce: string, cspSource: string): Promise<string>;

	/** The shell line that resumes a session (`resumeCommand` of data/sessions.js). */
	getResumeCommand(cwd: string, id: string): Promise<string>;

	/** `~` expanded settings (for watching). */
	getPaths(claudeDir: string | undefined, vaultDir: string | undefined): Promise<ICockpitPaths>;
	getBrainTree(claudeDir: string | undefined): Promise<readonly ICockpitNode[]>;
	getWorkTree(vaultDir: string | undefined): Promise<readonly ICockpitNode[]>;
	getSessionsTree(claudeDir: string | undefined): Promise<readonly ICockpitNode[]>;
	getUsage(claudeDir: string | undefined): Promise<ICockpitUsage>;

	// ----- Phase 3: the six screens as core editors. The page HTML, the model building and every write run here,
	// in the extension's own CommonJS modules; one host (with its own "last model sent" state) per open editor instance. -----

	/** The page of a screen (`render<Name>Html` of the extension). */
	getScreenHtml(screen: VsClaudeScreenId, nonce: string, cspSource: string, motion: string, awayEnabled?: boolean): Promise<string>;
	/** A message from the page, or `{ type: '__refresh' }` from the renderer when data changed. Replies come through `onDidScreenReply`. */
	screenMessage(instanceId: string, screen: VsClaudeScreenId, message: unknown, settings: IVsClaudeSettings): Promise<readonly IVsClaudeScreenAction[]>;
	/** The editor was closed: drop its state. */
	screenClosed(instanceId: string): Promise<void>;
	readonly onDidScreenReply: Event<IVsClaudeScreenReply>;

	/** Number of finished away jobs he has not opened yet (the badge on the Away launcher). Never throws. */
	getAwayBadge(claudeDir: string | undefined, awayEnabled?: boolean): Promise<number>;
}

export const IVsClaudeService = createDecorator<IVsClaudeService>('vsClaudeService');
