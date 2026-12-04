/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Disposable, DisposableStore, MutableDisposable } from '../../../../base/common/lifecycle.js';
import { localize } from '../../../../nls.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IVsClaudeService } from '../../../../platform/vsClaude/common/vsClaude.js';
import { IWorkbenchContribution } from '../../../common/contributions.js';
import { IStatusbarEntry, IStatusbarEntryAccessor, IStatusbarService, StatusbarAlignment } from '../../../services/statusbar/browser/statusbar.js';
import { CORE_CONFIG_KEY } from './cockpitCommands.js';
import { ICockpitStore } from './cockpitStore.js';

/** The "5h x% · week y%" item on the left of the status bar. Click opens the Usage screen (forwarded to the extension). */
export class UsageStatusBarContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.vsClaudeUsageStatusBar';

	private readonly active = this._register(new MutableDisposable<DisposableStore>());
	private entry: IStatusbarEntryAccessor | undefined;

	constructor(
		@IStatusbarService private readonly statusbarService: IStatusbarService,
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@ICockpitStore private readonly store: ICockpitStore,
		@IVsClaudeService private readonly vsClaude: IVsClaudeService,
	) {
		super();
		this.apply();
		this._register(this.configurationService.onDidChangeConfiguration(e => { if (e.affectsConfiguration(CORE_CONFIG_KEY)) { this.apply(); } }));
	}

	private apply(): void {
		this.active.clear();
		this.entry = undefined;
		if (!this.configurationService.getValue<boolean>(CORE_CONFIG_KEY)) { return; }
		const store = new DisposableStore();
		this.active.value = store;
		store.add(this.store.watch('usage'));
		store.add(this.store.onDidChange(k => { if (k === 'usage') { void this.refresh(store); } }));
		void this.refresh(store);
	}

	private async refresh(owner: DisposableStore): Promise<void> {
		let props: IStatusbarEntry;
		try {
			const u = await this.vsClaude.getUsage(this.store.claudeDir);
			props = this.props(u.statusText, u.tooltip);
		} catch {
			props = this.props('usage: no data', '');
		}
		if (owner.isDisposed) { return; }
		if (this.entry) {
			this.entry.update(props);
		} else {
			this.entry = owner.add(this.statusbarService.addEntry(props, 'vsClaude.usage', StatusbarAlignment.LEFT, 100));
		}
	}

	private props(text: string, tooltip: string): IStatusbarEntry {
		return {
			name: localize('vsClaude.usage.name', "VS claude usage"),
			text: `$(pulse) ${text}`,
			ariaLabel: localize('vsClaude.usage.aria', "VS claude usage: {0}", text),
			tooltip: tooltip || undefined,
			command: 'vsClaude.core.openUsage',
		};
	}
}
