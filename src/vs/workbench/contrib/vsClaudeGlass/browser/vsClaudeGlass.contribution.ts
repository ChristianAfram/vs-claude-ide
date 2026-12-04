/*---------------------------------------------------------------------------------------------
 *  VS claude glass look. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { getWindow } from '../../../../base/browser/dom.js';
import { Disposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { localize } from '../../../../nls.js';
import { IAccessibilityService } from '../../../../platform/accessibility/common/accessibility.js';
import { ConfigurationScope, Extensions as ConfigurationExtensions, IConfigurationRegistry } from '../../../../platform/configuration/common/configurationRegistry.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IWorkbenchContribution, registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { IWorkbenchThemeService } from '../../../services/themes/common/workbenchThemeService.js';
import './media/glass.css';

/** The colour theme that switches the glass look on. Keep in sync with `GLASS_THEME_LABEL` in the main process. */
const GLASS_THEME_LABEL = 'Graphite Glass';

const SETTING_ENABLED = 'vsClaude.glass.enabled';
const SETTING_WINDOW_TRANSPARENT = 'vsClaude.glass.windowTransparent';
const SETTING_MOTION = 'vsClaude.motion';

// ----- Settings -----
Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration).registerConfiguration({
	id: 'vsClaudeGlass',
	order: 99,
	title: localize('vsClaudeGlass.title', "VS claude glass"),
	type: 'object',
	properties: {
		[SETTING_ENABLED]: {
			type: 'boolean',
			default: true,
			scope: ConfigurationScope.APPLICATION,
			markdownDescription: localize('vsClaudeGlass.enabled', "Master switch for the glass look. It only shows while the \"{0}\" colour theme is active. Off gives the stock look with every theme.", GLASS_THEME_LABEL)
		},
		[SETTING_WINDOW_TRANSPARENT]: {
			type: 'boolean',
			default: true,
			scope: ConfigurationScope.APPLICATION,
			markdownDescription: localize('vsClaudeGlass.windowTransparent', "Make the window itself see-through so the desktop blur shows behind it. Read when a window is created: restart after changing it.")
		},
		[SETTING_MOTION]: {
			type: 'string',
			enum: ['rich', 'subtle', 'off'],
			default: 'rich',
			scope: ConfigurationScope.APPLICATION,
			enumDescriptions: [
				localize('vsClaudeGlass.motion.rich', "Everything that appears enters with a short rise or scale; hover and press give feedback."),
				localize('vsClaudeGlass.motion.subtle', "Hover, press and tab feedback only."),
				localize('vsClaudeGlass.motion.off', "No animation from the glass look.")
			],
			markdownDescription: localize('vsClaudeGlass.motion', "How much motion the glass look adds. `workbench.reduceMotion` is always respected.")
		}
	}
});

// ----- Fork defaults: the glass theme and the opinionated editor settings. A theme must not force these on others. -----
Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration).registerDefaultConfigurations([{
	overrides: {
		'workbench.colorTheme': GLASS_THEME_LABEL,
		'editor.lineHeight': 1.6,
		'editor.cursorStyle': 'line',
		'editor.cursorWidth': 2,
		'editor.cursorBlinking': 'smooth',
		'editor.cursorSmoothCaretAnimation': 'on',
		'editor.smoothScrolling': true,
		'workbench.list.smoothScrolling': true,
		'editor.bracketPairColorization.enabled': true,
		'editor.guides.bracketPairs': 'active',
		'editor.guides.indentation': true,
		'editor.guides.highlightActiveIndentation': true,
		'editor.minimap.renderCharacters': false,
		'editor.minimap.maxColumn': 60,
		'editor.minimap.showSlider': 'mouseover',
		'editor.stickyScroll.enabled': true,
		'editor.inlayHints.fontSize': 11,
		'editor.padding.top': 12,
		'editor.scrollBeyondLastLine': false,
		'editor.roundedSelection': true,
		'editor.renderLineHighlight': 'line'
	}
}]);

const GAP_DEFAULTS = [{ overrides: { 'workbench.sizeCustomizations': { 'panels.spacing': 8 } } }];

const ACTIVE_CLASS = 'vsc-glass';
const OPAQUE_CLASS = 'vsc-glass-opaque';
const BODY_CLASS = 'vsc-glass-window';
const SOLID_BODY_CLASS = 'vsc-glass-solid';
const MOTION_CLASSES = ['vsc-motion-rich', 'vsc-motion-subtle'];

export class VsClaudeGlassContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.vsClaudeGlass';

	private active = false;
	/** Whether this window was created transparent. The main process decides that once, at creation, with the same rule. */
	private readonly windowIsTransparent: boolean;
	private gapRegistered = false;
	private readonly indicators = new Map<HTMLElement, HTMLElement>();
	private indicatorFrame: number | undefined;
	private observer: MutationObserver | undefined;

	constructor(
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IWorkbenchLayoutService private readonly layoutService: IWorkbenchLayoutService,
		@IWorkbenchThemeService private readonly themeService: IWorkbenchThemeService,
		@IAccessibilityService private readonly accessibilityService: IAccessibilityService,
	) {
		super();

		this.windowIsTransparent = this.configurationService.getValue<boolean>(SETTING_ENABLED) !== false
			&& this.configurationService.getValue<boolean>(SETTING_WINDOW_TRANSPARENT) !== false
			&& this.configurationService.getValue<string>('workbench.colorTheme') === GLASS_THEME_LABEL;

		this._register(this.configurationService.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration(SETTING_ENABLED) || e.affectsConfiguration(SETTING_MOTION)) {
				this.update();
			}
		}));
		this._register(this.themeService.onDidColorThemeChange(() => this.update()));
		this._register(this.accessibilityService.onDidChangeReducedTransparency(() => this.update()));
		this._register(this.layoutService.onDidAddContainer(({ container, disposables }) => {
			this.applyTo(container);
			disposables.add(toDisposable(() => this.clear(container)));
		}));
		this._register(toDisposable(() => this.teardown()));

		this.update();
	}

	private isGlassTheme(): boolean {
		const theme = this.themeService.getColorTheme();
		return theme.label === GLASS_THEME_LABEL || theme.settingsId === GLASS_THEME_LABEL;
	}

	private update(): void {
		this.active = this.configurationService.getValue<boolean>(SETTING_ENABLED) !== false && this.isGlassTheme();
		for (const container of this.layoutService.containers) {
			this.applyTo(container);
		}
		this.setGap(this.active);
		this.setIndicators(this.active && this.getMotion() !== 'off');
	}

	private getMotion(): string {
		const value = this.configurationService.getValue<string>(SETTING_MOTION);
		return value === 'subtle' || value === 'off' ? value : 'rich';
	}

	private applyTo(container: HTMLElement): void {
		const body = container.ownerDocument.body;
		container.classList.toggle(ACTIVE_CLASS, this.active);
		const solid = this.active && (!this.windowIsTransparent || this.accessibilityService.isTransparencyReduced());
		container.classList.toggle(OPAQUE_CLASS, solid);
		body.classList.toggle(BODY_CLASS, this.active);
		body.classList.toggle(SOLID_BODY_CLASS, solid);
		const motion = this.active ? this.getMotion() : 'off';
		for (const c of MOTION_CLASSES) {
			container.classList.toggle(c, c === `vsc-motion-${motion}`);
		}
	}

	private clear(container: HTMLElement): void {
		container.classList.remove(ACTIVE_CLASS, OPAQUE_CLASS, ...MOTION_CLASSES);
		container.ownerDocument.body.classList.remove(BODY_CLASS, SOLID_BODY_CLASS);
	}

	/** Gap between the floating cards is 8 px while the glass look is on (code mirrors this value, so it goes through the size setting). */
	private setGap(on: boolean): void {
		const registry = Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration);
		if (on && !this.gapRegistered) {
			registry.registerDefaultConfigurations(GAP_DEFAULTS);
			this.gapRegistered = true;
		} else if (!on && this.gapRegistered) {
			registry.deregisterDefaultConfigurations(GAP_DEFAULTS);
			this.gapRegistered = false;
		}
	}

	// ----- Sliding active-tab indicator: one absolutely positioned line per tab row, moved with transform only. -----

	private setIndicators(on: boolean): void {
		if (!on) {
			this.teardown();
			return;
		}
		if (this.observer) {
			return;
		}
		const root = this.layoutService.mainContainer;
		const win = getWindow(root);
		const schedule = () => {
			if (this.indicatorFrame === undefined) {
				this.indicatorFrame = win.requestAnimationFrame(() => { this.indicatorFrame = undefined; this.placeIndicators(root); });
			}
		};
		this.observer = new MutationObserver(schedule);
		this.observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
		const onScroll = (e: Event) => {
			if ((e.target as HTMLElement | null)?.closest?.('.tabs-and-actions-container')) {
				schedule();
			}
		};
		root.addEventListener('scroll', onScroll, true);
		win.addEventListener('resize', schedule);
		this.cleanupListeners = () => { root.removeEventListener('scroll', onScroll, true); win.removeEventListener('resize', schedule); };
		schedule();
	}

	private cleanupListeners: (() => void) | undefined;

	private placeIndicators(root: HTMLElement): void {
		const rows = new Set(root.querySelectorAll<HTMLElement>('.part.editor .tabs-and-actions-container'));
		for (const [row, el] of this.indicators) {
			if (!rows.has(row)) {
				el.remove();
				this.indicators.delete(row);
			}
		}
		for (const row of rows) {
			let el = this.indicators.get(row);
			if (!el) {
				el = row.ownerDocument.createElement('div');
				el.className = 'vsc-tab-indicator';
				el.setAttribute('aria-hidden', 'true');
				row.appendChild(el);
				this.indicators.set(row, el);
			}
			const tab = row.querySelector<HTMLElement>('.tab.active');
			if (!tab) {
				el.style.opacity = '0';
				continue;
			}
			const r = row.getBoundingClientRect();
			const t = tab.getBoundingClientRect();
			const left = t.left - r.left;
			// inside the row: hide when the tab is scrolled out of view
			const visible = t.width > 0 && t.right > r.left && t.left < r.right;
			el.style.opacity = visible ? '1' : '0';
			el.style.transform = `translateX(${left}px) scaleX(${t.width / 100})`;
		}
	}

	private teardown(): void {
		this.observer?.disconnect();
		this.observer = undefined;
		this.cleanupListeners?.();
		this.cleanupListeners = undefined;
		if (this.indicatorFrame !== undefined) {
			getWindow(this.layoutService.mainContainer).cancelAnimationFrame(this.indicatorFrame);
			this.indicatorFrame = undefined;
		}
		for (const el of this.indicators.values()) {
			el.remove();
		}
		this.indicators.clear();
	}

	override dispose(): void {
		this.active = false;
		for (const container of this.layoutService.containers) {
			this.clear(container);
		}
		this.setGap(false);
		super.dispose();
	}
}

registerWorkbenchContribution2(VsClaudeGlassContribution.ID, VsClaudeGlassContribution, WorkbenchPhase.BlockRestore);

