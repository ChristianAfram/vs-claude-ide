'use strict';
// Shared by the preview scripts: which colour theme to render under, and an optional busy fake backdrop.
// Flags: --theme=glass|dark|light (default glass)   --backdrop (glass only: a colourful blurred wallpaper behind the translucent screen)
//        --pane=0.62 (alpha of the editor-pane layer under the screen; default .92 = alpha-editor)
//        --freeze (entrance animations paused; set --t on <html> to seek, for keyframe shots)
//        --motion=rich|subtle|off (default rich)
// "glass" sets body[data-vscode-theme-name="Graphite Glass"] before the page script runs, so the page's own theme detection is what is tested.
// The backdrop stands in for the desktop under the transparent window: blur 10px and brightness .6 are the compositor values from docs/LOOK.md.
// The pane layer (rgb(42 42 44 / alpha-editor)) stands in for the editor background the theme paints under a webview.
const DARK = `:root { --vscode-editor-background:#1b1b1a; --vscode-sideBar-background:#21211f; --vscode-foreground:#e8e6e3;
 --vscode-descriptionForeground:#9a9792; --vscode-button-background:#d97757; --vscode-widget-border:#2e2d2b; --vscode-focusBorder:#d97757;
 --vscode-list-hoverBackground:#2a2927; --vscode-errorForeground:#f48771; --vscode-editorWarning-foreground:#cca700;
 --vscode-button-secondaryBackground:#2f2e2c; --vscode-button-secondaryForeground:#e8e6e3; --vscode-button-secondaryHoverBackground:#3a3936;
 --vscode-editorWidget-background:#2a2927; --vscode-button-foreground:#ffffff; --vscode-button-hoverBackground:#e08566;
 --vscode-font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }\n`;
const LIGHT = `:root { --vscode-editor-background:#ffffff; --vscode-sideBar-background:#f6f5f3; --vscode-foreground:#2b2a28;
 --vscode-descriptionForeground:#5f5c57; --vscode-button-background:#c4623f; --vscode-widget-border:#dcd9d4; --vscode-focusBorder:#c4623f;
 --vscode-list-hoverBackground:#ebe9e5; --vscode-errorForeground:#c0392b; --vscode-editorWarning-foreground:#8a6d00;
 --vscode-button-secondaryBackground:#ebe9e5; --vscode-button-secondaryForeground:#2b2a28; --vscode-button-secondaryHoverBackground:#dedbd6;
 --vscode-editorWidget-background:#ffffff; --vscode-button-foreground:#ffffff; --vscode-button-hoverBackground:#b3562f;
 --vscode-font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }\n`;
const WALL = `radial-gradient(520px 420px at 12% 18%, #ff3d81 0%, transparent 70%), radial-gradient(560px 460px at 78% 12%, #2f7bff 0%, transparent 70%),
 radial-gradient(520px 520px at 90% 78%, #ffd23d 0%, transparent 65%), radial-gradient(640px 460px at 20% 85%, #26e0a0 0%, transparent 70%),
 radial-gradient(360px 300px at 52% 50%, #ffffff 0%, transparent 70%), linear-gradient(135deg, #7a2cff, #ff8a2c)`;

module.exports = function previewTheme(args) {
	const val = f => { const a = args.find(x => x.startsWith(f + '=')); return a ? a.slice(f.length + 1) : ''; };
	const theme = ['glass', 'dark', 'light'].includes(val('--theme')) ? val('--theme') : 'glass';
	const backdrop = args.includes('--backdrop') && theme === 'glass';
	const motion = ['rich', 'subtle', 'off'].includes(val('--motion')) ? val('--motion') : 'rich';
	const freeze = args.includes('--freeze') ? 'html .rise { animation-play-state: paused !important; animation-delay: calc(var(--i, 0) * 20ms - var(--t, 0ms)) !important; }\n' : '';
	const bd = freeze + (backdrop ? `html::before { content: ""; position: fixed; inset: -40px; z-index: -5; background: ${WALL}; filter: blur(10px) brightness(.6); }
#root { background: rgb(42 42 44 / ${val('--pane') || '.92'}); min-height: 100vh; }\n` : '');
	return {
		theme, motion, backdrop,
		css: dark => (theme === 'light' ? LIGHT : dark || DARK) + bd,
		pre: theme === 'glass' ? `document.body.setAttribute('data-vscode-theme-name', 'Graphite Glass'); document.body.className = 'vscode-dark';\n` : theme === 'light' ? `document.body.setAttribute('data-vscode-theme-name', 'Light Modern'); document.body.className = 'vscode-light';\n` : `document.body.setAttribute('data-vscode-theme-name', 'Claude Classic Dark'); document.body.className = 'vscode-dark';\n`,
	};
};
