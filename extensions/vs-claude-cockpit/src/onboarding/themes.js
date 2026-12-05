'use strict';
// The Claude theme pack the welcome installs on first run (h1dr0n.claude-theme, MIT, Open VSX) and the swatches the theme step shows.
// Pure data, no vscode. `label` is the exact theme label (it is also the value of workbench.colorTheme); bg/fg/accent are the editor
// background, editor text and button colours read from the pack's own theme files, used only to paint the swatches.
// The pack's own order is kept out of it on purpose: Classic Dark first, then the other dark themes, then the light variants.
const THEME_PACK_ID = 'h1dr0n.claude-theme';
const DEFAULT_THEME = 'Claude Classic Dark';

const THEMES = [
	{ label: 'Claude Classic Dark', name: 'Classic Dark', dark: true, bg: '#1b1b1a', fg: '#e8e6dc', accent: '#d97757' },
	{ label: 'Claude Midnight (OLED Black)', name: 'Midnight (OLED Black)', dark: true, bg: '#000000', fg: '#e0e0e0', accent: '#da7756' },
	{ label: 'Claude Dusk (Deep Slate)', name: 'Dusk', dark: true, bg: '#1a1d23', fg: '#d1d7e0', accent: '#6a9bcc' },
	{ label: 'Claude Forest (Muted Moss)', name: 'Forest', dark: true, bg: '#171c19', fg: '#d1d7d3', accent: '#788c5d' },
	{ label: 'Claude Classic Light', name: 'Classic Light', dark: false, bg: '#f1efe7', fg: '#141413', accent: '#c96442' },
	{ label: 'Claude Dusk Light (Sunset Slate)', name: 'Dusk Light', dark: false, bg: '#f8fafc', fg: '#334155', accent: '#6a9bcc' },
	{ label: 'Claude Forest Light (Spring Meadow)', name: 'Forest Light', dark: false, bg: '#f0f4f0', fg: '#2d332d', accent: '#788c5d' },
	{ label: 'Claude Midnight Light (Pure High-Contrast)', name: 'Midnight Light', dark: false, bg: '#ffffff', fg: '#000000', accent: '#000000' },
];

/** The exact theme label for whatever the page sent, or '' when it is not one of ours (the host never trusts the page). */
function themeLabel(value) {
	const t = THEMES.find(x => x.label === value);
	return t ? t.label : '';
}

/** The label to preselect: the current setting when it is one of ours, else the default (Classic Dark). */
function selectedTheme(current) { return themeLabel(current) || DEFAULT_THEME; }

module.exports = { THEME_PACK_ID, DEFAULT_THEME, THEMES, themeLabel, selectedTheme };
