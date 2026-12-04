/*---------------------------------------------------------------------------------------------
 *  VS claude glass window. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { IConfigurationService } from '../../configuration/common/configuration.js';
import { VS_CLAUDE_GLASS_THEME_LABEL, vsClaudeWantsGlassWindow } from '../../window/common/window.js';

/** Ids of windows that were created transparent: their background colour must never be set later. */
const glassWindowIds = new Set<number>();

/** Label of the colour theme that switches the glass look on; also the fork's default theme. */
export const GLASS_THEME_LABEL = VS_CLAUDE_GLASS_THEME_LABEL;

/**
 * Whether new main windows should be created transparent, so the compositor can blur the desktop behind them.
 * True only while the stored colour theme is the glass theme (unset means the fork default, which is the glass theme)
 * and both glass settings are on (they default to true). Read when a window is created; a change needs a restart.
 */
export function wantsGlassWindow(configurationService: IConfigurationService): boolean {
	return vsClaudeWantsGlassWindow(configurationService);
}

export function markGlassWindow(windowId: number): void {
	glassWindowIds.add(windowId);
}

export function isGlassWindow(windowId: number): boolean {
	return glassWindowIds.has(windowId);
}
