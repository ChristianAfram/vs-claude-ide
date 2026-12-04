/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { registerSharedProcessRemoteService } from '../../../../platform/ipc/electron-browser/services.js';
import { IVsClaudeService, VsClaudeChannelName } from '../../../../platform/vsClaude/common/vsClaude.js';
import '../browser/vsClaude.contribution.js';

// Data channel: the renderer gets a typed proxy to the service that runs in the shared process.
registerSharedProcessRemoteService(IVsClaudeService, VsClaudeChannelName);
