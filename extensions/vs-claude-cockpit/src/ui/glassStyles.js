'use strict';
// Shared look for every cockpit screen: tokens, components, motion runtime and the HTML shell.
// Two looks, one layout:
//  - Under the "Graphite Glass" colour theme the root gets class `glass`: --vsc-* tokens (docs/LOOK.md), translucent cards, blur.
//  - Under any other theme (dark or light) the same components fall back to the VS Code theme variables, solid backgrounds, no blur.
// Motion follows vsClaude.motion ("rich" | "subtle" | "off") and prefers-reduced-motion under every theme.
// Animated properties: transform and opacity. Exceptions (SVG stroke length, which the compositor cannot animate): the Tasks check mark, Usage line charts, the countdown ring.
// No vscode import: the preview scripts use this too. Plain strings only, so it works in the webview and in the core Home pane.

const { CRAB_CSS, CRAB_JS } = require('./crab');
const { SOUND_JS } = require('./sound');

const GLASS_LABEL = 'Graphite Glass';

const TOKENS_CSS = `
html { --ease: cubic-bezier(0.22, 1, 0.36, 1); --ease-exit: cubic-bezier(0.4, 0, 1, 1); --ease-out: var(--ease);
  --motion-fast: 100ms; --motion-base: 180ms; --motion-slow: 280ms; --rise: 8px; --lift: -2px; --press: .98; --stagger: 20ms;
  /* non-glass: VS Code theme variables */
  --accent: var(--vscode-button-background, #D97757); --line: var(--vscode-widget-border, rgba(128,128,128,.25)); --dim: var(--vscode-descriptionForeground, rgba(128,128,128,.9));
  --text: var(--vscode-foreground); --card: var(--vscode-sideBar-background, var(--vscode-editor-background)); --hov: var(--vscode-list-hoverBackground, rgba(128,128,128,.12));
  --screen: var(--vscode-editor-background); --pop: var(--vscode-editorWidget-background, var(--vscode-sideBar-background, var(--vscode-editor-background)));
  --btn-bg: var(--vscode-button-secondaryBackground, transparent); --btn-fg: var(--vscode-button-secondaryForeground, var(--vscode-foreground)); --btn-hov: var(--vscode-button-secondaryHoverBackground, var(--vscode-list-hoverBackground));
  --btn-on: var(--vscode-button-foreground, #fff); --btn-on-hov: var(--vscode-button-hoverBackground, var(--vscode-button-background));
  --field: var(--vscode-sideBar-background, var(--vscode-editor-background)); --focus: var(--vscode-focusBorder, var(--vscode-button-background));
  --accent-fg: color-mix(in srgb, var(--accent) 72%, var(--text)); --live-bg: color-mix(in srgb, var(--accent) 78%, #000); --r-ctl: 6px; --r-card: 8px; --r-pop: 8px; --gap: 8px;
  --hl: 0 0 0 0 transparent; --sh1: 0 0 0 0 transparent; --sh2: 0 4px 14px rgba(0,0,0,.18); --sh3: 0 8px 24px rgba(0,0,0,.35);
  --bf-in: none; --bf-pop: none; --scrim: rgba(0,0,0,.45); --fill: color-mix(in srgb, var(--text) 7%, transparent); }
html[data-motion="subtle"] { --rise: 0px; --lift: 0px; --press: 1; --stagger: 0ms; --motion-fast: 80ms; --motion-base: 120ms; --motion-slow: 180ms; }

/* Graphite Glass: the --vsc-* tokens, exactly as in docs/LOOK.md */
html.glass { color-scheme: dark;
  --vsc-radius-control: 8px; --vsc-radius-card: 14px; --vsc-radius-popup: 16px; --vsc-gap: 8px; --vsc-blur-in: 12px; --vsc-blur-pop: 20px;
  --vsc-alpha-chrome: .62; --vsc-alpha-editor: .92; --vsc-alpha-popup: .82; --vsc-base: #2A2A2C; --vsc-base-rgb: 42 42 44; --vsc-base-dark: #1F1F21; --vsc-base-light: #323235; --vsc-base-light-rgb: 50 50 53;
  --vsc-hairline: 1px solid rgba(255,255,255,0.08); --vsc-highlight: rgba(255,255,255,0.06);
  --vsc-shadow-1: 0 1px 2px rgba(0,0,0,.30), 0 2px 8px rgba(0,0,0,.18); --vsc-shadow-2: 0 4px 12px rgba(0,0,0,.28), 0 12px 32px rgba(0,0,0,.22); --vsc-shadow-3: 0 8px 24px rgba(0,0,0,.35), 0 24px 64px rgba(0,0,0,.30);
  --vsc-accent: #D97757; --vsc-text: rgba(255,255,255,.92); --vsc-text-2: rgba(255,255,255,.64); --vsc-text-3: rgba(255,255,255,.42);
  --vsc-motion-fast: 100ms; --vsc-motion-base: 180ms; --vsc-motion-slow: 280ms;
  --vsc-ease: cubic-bezier(0.22, 1, 0.36, 1); --vsc-ease-exit: cubic-bezier(0.4, 0, 1, 1);
  /* aliases the components read */
  --accent: var(--vsc-accent); --live-bg: var(--vsc-accent); --accent-fg: color-mix(in srgb, var(--vsc-accent) 78%, #fff); --line: rgba(255,255,255,0.08); --dim: var(--vsc-text-2); --text: var(--vsc-text);
  --card: rgb(var(--vsc-base-light-rgb) / var(--vsc-alpha-popup)); --hov: rgba(255,255,255,.06);
  --screen: transparent; --pop: rgb(var(--vsc-base-rgb) / var(--vsc-alpha-popup));
  --btn-bg: rgba(255,255,255,.06); --btn-fg: var(--vsc-text); --btn-hov: rgba(255,255,255,.11); --btn-on: #1F1F21; --btn-on-hov: #E58A6B;
  --field: rgba(31,31,33,.55); --focus: var(--vsc-accent);
  --r-ctl: var(--vsc-radius-control); --r-card: var(--vsc-radius-card); --r-pop: var(--vsc-radius-popup);
  --hl: inset 0 1px 0 var(--vsc-highlight); --sh1: var(--vsc-shadow-1); --sh2: var(--vsc-shadow-2); --sh3: var(--vsc-shadow-3);
  --bf-in: blur(var(--vsc-blur-in)) saturate(1.2); --bf-pop: blur(var(--vsc-blur-pop)) saturate(1.3); --scrim: rgba(0,0,0,.4); --fill: rgba(255,255,255,.07); }
`;

const BASE_CSS = `
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html { background: transparent; }
body { margin: 0; padding: 0 !important; width: auto !important; height: auto !important; background: transparent; color: var(--text);
  font-family: var(--vscode-font-family, system-ui, -apple-system, "Segoe UI", sans-serif); font-size: 13px; line-height: 1.5; font-variant-numeric: tabular-nums; }
html:not(.glass) body { background: var(--screen); }
html.glass body::before { content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none;
  background: radial-gradient(900px 420px at 12% -8%, color-mix(in srgb, var(--accent) 9%, transparent), transparent 70%), radial-gradient(700px 380px at 100% 0%, rgba(255,255,255,.035), transparent 70%); }
button, input { font: inherit; color: inherit; }
svg.ic { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; flex: none; }
.page { max-width: 1240px; margin: 0 auto; padding: 48px 32px 80px; }
.head { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; flex-wrap: wrap; }
h1 { margin: 0; font-size: 28px; font-weight: 600; letter-spacing: -0.01em; }
.sub { margin-top: 4px; color: var(--dim); font-size: 14px; }
.sub b { color: var(--text); font-weight: 600; }
:focus-visible { outline: 1px solid var(--focus); outline-offset: 2px; }

/* motion helpers */
@keyframes vsc-rise { from { opacity: 0; transform: translateY(var(--rise)) scale(.985); } to { opacity: 1; transform: none; } }
@keyframes vsc-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes vsc-pop { from { opacity: 0; transform: scale(.98) translateY(var(--rise)); } to { opacity: 1; transform: none; } }
.rise { animation: vsc-rise var(--motion-slow) var(--ease) backwards; animation-delay: calc(var(--i, 0) * var(--stagger)); }
html[data-motion="subtle"] .rise { animation-name: vsc-fade; }
html[data-motion="off"] *, html[data-motion="off"] *::before, html[data-motion="off"] *::after { animation: none !important; transition: none !important; }
@media (prefers-reduced-motion: reduce) { html *, html *::before, html *::after { animation: none !important; transition: none !important; } }

/* sticky bar and search */
.bar { position: sticky; top: 0; z-index: 5; margin: 24px -32px 0; padding: 16px 32px; background: var(--screen); border-bottom: 1px solid transparent; }
html.glass .bar { background: transparent; }
html.glass .bar.stuck { background: rgb(var(--vsc-base-rgb) / var(--vsc-alpha-popup)); -webkit-backdrop-filter: var(--bf-in); backdrop-filter: var(--bf-in); }
.bar.stuck { border-bottom-color: var(--line); }
.search { position: relative; display: flex; align-items: center; max-width: 520px; }
.search > svg.ic { position: absolute; left: 12px; color: var(--dim); pointer-events: none; }
.search input { width: 100%; height: 36px; padding: 0 40px 0 36px; border-radius: var(--r-ctl); border: 1px solid var(--line); background: var(--field); outline: none; box-shadow: var(--hl); transition: border-color var(--motion-base) var(--ease), box-shadow var(--motion-base) var(--ease); }
.search input::placeholder { color: var(--dim); }
.search input:focus { border-color: var(--accent); box-shadow: var(--hl), 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); }
.kbd { position: absolute; right: 8px; min-width: 20px; padding: 0 6px; line-height: 20px; text-align: center; font-size: 11px; color: var(--dim); border: 1px solid var(--line); border-radius: 4px; pointer-events: none; }
.search.has .kbd { display: none; }
.clear { position: absolute; right: 6px; width: 24px; height: 24px; display: none; align-items: center; justify-content: center; border: 0; border-radius: var(--r-ctl); background: transparent; color: var(--dim); cursor: pointer; }
.search.has .clear { display: inline-flex; }
.clear:hover { color: var(--text); background: var(--hov); }

/* chips, tabs and the sliding highlight */
.chips { position: relative; display: flex; flex-wrap: wrap; gap: 6px; margin-top: 16px; }
.tc { position: relative; z-index: 1; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: var(--text); cursor: pointer; font-size: 12px;
  transition: background-color var(--motion-base) var(--ease), border-color var(--motion-base) var(--ease), transform var(--motion-fast) var(--ease); }
.tc svg.ic { width: 14px; height: 14px; color: var(--accent-fg); }
.tc .n { color: var(--dim); font-size: 11px; }
.tc:hover { background: var(--hov); border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); }
.tc:active { transform: scale(var(--press)); }
.tc[aria-pressed="true"] { background: color-mix(in srgb, var(--accent) 18%, transparent); border-color: var(--accent); }
.tc[aria-pressed="true"] .n { color: var(--text); }
.tc.off { opacity: .4; }
.seg { position: relative; display: inline-flex; gap: 2px; padding: 3px; border: 1px solid var(--line); border-radius: calc(var(--r-ctl) + 2px); background: var(--card); box-shadow: var(--hl); }
.seg button, .tabs .tab { position: relative; z-index: 1; display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 12px; border: 0; border-radius: var(--r-ctl); background: transparent; color: var(--dim); cursor: pointer; font-size: 12.5px;
  transition: background-color var(--motion-base) var(--ease), color var(--motion-base) var(--ease), transform var(--motion-fast) var(--ease); }
.seg button svg.ic { width: 14px; height: 14px; }
.seg button .n { font-size: 11px; opacity: .92; }
.seg button:hover, .tabs .tab:hover { color: var(--text); background: var(--hov); }
.seg button:active, .tabs .tab:active { transform: scale(var(--press)); }
.seg button[aria-selected="true"], .seg button[aria-pressed="true"] { color: var(--text); background: color-mix(in srgb, var(--accent) 20%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 60%, transparent); }
.seg button[aria-selected="true"] svg.ic, .seg button[aria-pressed="true"] svg.ic { color: var(--accent-fg); }
.seg.small button { height: 24px; padding: 0 10px; font-size: 12px; }
.vsc-slide { position: absolute; left: 0; top: 0; z-index: 0; width: 0; height: 0; border-radius: var(--r-ctl); pointer-events: none; opacity: 0;
  background: color-mix(in srgb, var(--accent) 20%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 60%, transparent); transition: transform var(--motion-base) var(--ease), opacity var(--motion-base) var(--ease); }
.chips .vsc-slide { border-radius: 999px; }
.has-slide .vsc-slide { opacity: 1; }
.has-slide > [aria-selected="true"], .has-slide > [aria-pressed="true"] { background: transparent !important; box-shadow: none !important; border-color: transparent; }
.has-slide.chips > .tc[aria-pressed="true"] { border-color: transparent; }

/* sections and cards */
.sec { margin-top: 32px; }
.sec h2 { margin: 0 0 16px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); display: flex; align-items: center; }
.sec h2 .sign { margin-right: 8px; color: var(--accent-fg); display: inline-flex; }
.sec h2 svg.ic { width: 14px; height: 14px; }
.sec h2 .count { margin-left: 8px; font-weight: 400; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; }
.card { position: relative; isolation: isolate; display: flex; flex-direction: column; gap: 8px; min-height: 136px; padding: 16px; background: var(--card); border: 1px solid var(--line); border-radius: var(--r-card); box-shadow: var(--hl), var(--sh1); text-align: left;
  transition: transform var(--motion-base) var(--ease), border-color var(--motion-base) var(--ease), background-color var(--motion-base) var(--ease); }
.card::after, .row::after { content: ""; position: absolute; inset: 0; z-index: -1; border-radius: inherit; box-shadow: var(--sh2); opacity: 0; pointer-events: none; transition: opacity var(--motion-base) var(--ease); }
.card[role="button"], .row { cursor: pointer; }
@media (hover: hover) {
  .card[role="button"]:hover, .row:hover { transform: translateY(var(--lift)); border-color: color-mix(in srgb, var(--accent) 50%, var(--line)); background: color-mix(in srgb, var(--accent) 5%, var(--card)); }
  .card[role="button"]:hover::after, .row:hover::after { opacity: 1; }
}
.card[role="button"]:active, .row:active { transform: scale(var(--press)); transition-duration: var(--motion-fast); }
.card.sel { border-color: var(--accent); box-shadow: var(--hl), var(--sh1), inset 3px 0 0 var(--accent); background: color-mix(in srgb, var(--accent) 9%, var(--card)); }
.tile { flex: none; width: 32px; height: 32px; border-radius: var(--r-ctl); display: inline-flex; align-items: center; justify-content: center; color: var(--accent-fg); background: color-mix(in srgb, var(--accent) 14%, transparent); }
.chip { font-size: 11px; padding: 0 8px; line-height: 20px; border-radius: 999px; white-space: nowrap; background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--text); }
.chip.dim { background: transparent; border: 1px solid var(--line); color: var(--dim); line-height: 18px; }
.chip.live { background: var(--live-bg); color: var(--btn-on); font-weight: 600; }
.chip.soft { background: transparent; border: 1px solid var(--accent); color: var(--accent-fg); line-height: 18px; }

/* buttons */
.btn, .retry { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 36px; padding: 0 16px; border-radius: var(--r-ctl); cursor: pointer; font-weight: 500; border: 1px solid var(--line); box-shadow: var(--hl);
  background: var(--btn-bg); color: var(--btn-fg); transition: background-color var(--motion-fast) var(--ease), transform var(--motion-fast) var(--ease); }
.retry { height: 32px; margin-top: 16px; }
.btn:hover, .retry:hover { background: var(--btn-hov); }
.btn:active, .retry:active { transform: scale(var(--press)); }
.btn.primary { flex: 1; background: var(--live-bg); border-color: transparent; color: var(--btn-on); font-weight: 600; }
.btn.primary:hover { background: color-mix(in srgb, var(--live-bg) 88%, var(--btn-on)); }
.iconbtn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border: 1px solid var(--line); border-radius: var(--r-ctl); background: transparent; color: var(--dim); cursor: pointer; transition: background-color var(--motion-fast) var(--ease), transform var(--motion-fast) var(--ease); }
.iconbtn:hover { color: var(--text); background: var(--hov); }
.iconbtn:active { transform: scale(var(--press)); }
.iconbtn.spin svg { animation: vsc-spin 600ms var(--ease); }
@keyframes vsc-spin { to { transform: rotate(360deg); } }
.x { flex: none; width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: var(--r-ctl); background: transparent; color: var(--dim); cursor: pointer; }
.x:hover { color: var(--text); background: var(--hov); }

/* states and skeletons */
.state { margin-top: 48px; padding: 48px 24px; text-align: center; color: var(--dim); border: 1px dashed var(--line); border-radius: var(--r-card); }
.state .big { color: var(--text); font-size: 16px; font-weight: 600; margin-bottom: 8px; }
.state.err .big { color: var(--vscode-errorForeground, #f48771); }
.state .btn { margin-top: 16px; }
.skel { min-height: 136px; border-radius: var(--r-card); border: 1px solid var(--line); background: linear-gradient(100deg, var(--card) 30%, color-mix(in srgb, var(--text) 8%, var(--card)) 50%, var(--card) 70%) 0 0 / 300% 100%; animation: vsc-shimmer 1.6s linear infinite; }
@keyframes vsc-shimmer { to { background-position: -300% 0; } }

/* drawer, scrim, toast, tooltip: the blurred popovers */
.scrim { position: fixed; inset: 0; z-index: 20; background: var(--scrim); opacity: 0; pointer-events: none; transition: opacity var(--motion-slow) var(--ease); }
.scrim.on { opacity: 1; pointer-events: auto; }
.drawer { position: fixed; z-index: 21; top: 0; right: 0; bottom: 0; width: min(460px, 94vw); display: flex; flex-direction: column; background: var(--pop); border-left: 1px solid var(--line); box-shadow: var(--hl), var(--sh3);
  -webkit-backdrop-filter: var(--bf-pop); backdrop-filter: var(--bf-pop);
  transform: translateX(104%); visibility: hidden; transition: transform var(--motion-slow) var(--ease), visibility 0s linear var(--motion-slow); }
.drawer.on { transform: none; visibility: visible; transition: transform var(--motion-slow) var(--ease), visibility 0s; }
html.glass .drawer { border-radius: var(--r-pop) 0 0 var(--r-pop); }
.drawer:focus { outline: none; }
.d-head { display: flex; align-items: center; gap: 16px; padding: 24px 24px 16px; }
.d-head .tile { width: 40px; height: 40px; border-radius: 10px; }
.d-head .tile svg.ic { width: 20px; height: 20px; }
.d-title { flex: 1; min-width: 0; }
.d-title h2 { margin: 0; font-size: 18px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
.d-topic, .d-kick { margin-top: 4px; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--accent-fg); font-weight: 600; overflow-wrap: anywhere; }
.d-body { flex: 1; overflow-y: auto; padding: 0 24px 24px; }
.stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.stat { padding: 12px 16px; border: 1px solid var(--line); border-radius: var(--r-ctl); min-width: 0; background: var(--fill); }
.stat .k { display: flex; align-items: center; gap: 8px; color: var(--dim); font-size: 11px; letter-spacing: .04em; text-transform: uppercase; }
.stat .k svg.ic { width: 13px; height: 13px; color: var(--accent-fg); }
.stat .v { margin-top: 4px; font-size: 16px; font-weight: 600; }
.stat .v small { font-size: 12px; font-weight: 400; color: var(--dim); }
.d-sec { margin-top: 24px; }
.d-sec h3 { margin: 0 0 8px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); }
.d-sec p { margin: 0; line-height: 1.6; }
.when { padding: 16px; border-radius: var(--r-ctl); border-left: 3px solid var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent); }
.d-foot { display: flex; gap: 8px; padding: 16px 24px 24px; border-top: 1px solid var(--line); }
.toast { position: fixed; left: 50%; bottom: 24px; z-index: 30; transform: translate(-50%, 8px); opacity: 0; pointer-events: none; max-width: min(520px, calc(100vw - 32px)); padding: 8px 16px; border-radius: var(--r-pop); border: 1px solid var(--line);
  background: var(--pop); color: var(--text); box-shadow: var(--hl), var(--sh3); -webkit-backdrop-filter: var(--bf-pop); backdrop-filter: var(--bf-pop); transition: opacity var(--motion-base) var(--ease), transform var(--motion-base) var(--ease); }
.toast.on { opacity: 1; transform: translate(-50%, 0); }

/* progress bars animate by transform: width is 100%, the fill is scaled */
.vfill { width: 100%; transform-origin: 0 50%; transform: scaleX(var(--p, 0)); transition: transform 700ms var(--ease); border-radius: 0 !important; }

@media (max-width: 900px) {
  .page { padding: 32px 16px 64px; }
  .bar { position: static; margin: 24px -16px 0; padding: 0 16px; }
  .grid { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
}
`;

// Page-side runtime. Defines VSC. Must come before the screen script. No innerHTML, no network, no postMessage.
const MOTION_JS = `
var VSC = (function () {
  var de = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var firstDone = false;
  function level() { var m = de.getAttribute('data-motion') || 'rich'; if (mq.matches || m === 'off') { return 'off'; } return m === 'subtle' ? 'subtle' : 'rich'; }
  function isGlassTheme() {
    var f = de.getAttribute('data-glass');
    if (f === '1') { return true; }
    if (f === '0') { return false; }
    var b = document.body; if (!b) { return false; }
    var name = (b.getAttribute('data-vscode-theme-name') || '') + ' ' + (b.getAttribute('data-vscode-theme-id') || '');
    return /graphite[\\s_-]*glass/i.test(name);
  }
  function syncTheme() { de.classList.toggle('glass', isGlassTheme()); }
  syncTheme();
  if (window.MutationObserver && document.body) { new MutationObserver(syncTheme).observe(document.body, { attributes: true, attributeFilter: ['data-vscode-theme-name', 'data-vscode-theme-id', 'class'] }); }
  function first() { if (firstDone) { return false; } firstDone = true; return true; }
  function stagger(nodes) {
    if (level() === 'off') { return; }
    for (var i = 0; i < nodes.length; i++) { if (!nodes[i]) { continue; } nodes[i].style.setProperty('--i', String(Math.min(i, 8))); nodes[i].classList.add('rise'); }
  }
  function count(el, opts) {
    if (!el) { return; }
    var txt = el.textContent || ''; var m = /^(\\D*)(\\d[\\d.,]*)(.*)$/.exec(txt);
    if (!m || level() === 'off') { return; }
    var raw = m[2].replace(/,/g, ''); var to = parseFloat(raw); if (!isFinite(to)) { return; }
    var dec = raw.indexOf('.') >= 0 ? raw.split('.')[1].length : 0; var dur = (opts && opts.ms) || (level() === 'subtle' ? 350 : 800);
    var t0 = null; el.textContent = m[1] + (0).toFixed(dec) + m[3];
    function step(t) {
      if (t0 === null) { t0 = t; }
      var k = Math.min(1, (t - t0) / dur); var e = 1 - Math.pow(1 - k, 4);
      el.textContent = m[1] + (to * e).toFixed(dec) + m[3];
      if (k < 1) { requestAnimationFrame(step); } else { el.textContent = txt; }
    }
    requestAnimationFrame(step);
  }
  function fill(el, pct, animate) {
    el.classList.add('vfill'); var p = Math.max(0, Math.min(100, pct)) / 100;
    if (level() === 'off' || animate === false) { el.style.setProperty('--p', String(p)); return; }
    el.style.setProperty('--p', '0'); requestAnimationFrame(function () { requestAnimationFrame(function () { el.style.setProperty('--p', String(p)); }); });
  }
  var lastPos = {}, onceKeys = {};
  function once(key) { if (onceKeys[key]) { return false; } onceKeys[key] = true; return true; }
  // sliding highlight: one pill moves (transform) to the active item. key keeps the old position when the page rebuilds the box.
  function slide(box, sel, key) {
    var s = document.createElement('i'); s.className = 'vsc-slide'; s.setAttribute('aria-hidden', 'true'); box.insertBefore(s, box.firstChild);
    var pending = false, mo = null;
    function put(x, y, w, h) { s.style.width = w + 'px'; s.style.height = h + 'px'; s.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
    function place() {
      pending = false;
      var a = box.querySelector(sel); if (!a || !a.offsetWidth) { box.classList.remove('has-slide'); return; }
      var cur = { x: a.offsetLeft, y: a.offsetTop, w: a.offsetWidth, h: a.offsetHeight }, prev = key ? lastPos[key] : null;
      if (!s._placed) {
        s.style.transition = 'none';
        if (prev && level() !== 'off') { put(prev.x, prev.y, prev.w, prev.h); } else { put(cur.x, cur.y, cur.w, cur.h); }
        void s.offsetWidth; s.style.transition = ''; s._placed = true;
      }
      box.classList.add('has-slide'); put(cur.x, cur.y, cur.w, cur.h);
      if (key) { lastPos[key] = cur; }
    }
    function queue() { if (!pending) { pending = true; requestAnimationFrame(place); } }
    if (window.MutationObserver) { mo = new MutationObserver(queue); mo.observe(box, { attributes: true, subtree: true, attributeFilter: ['aria-selected', 'aria-pressed'] }); }
    if (window.ResizeObserver) { new ResizeObserver(queue).observe(box); }
    queue(); return queue;
  }
  function toast(el, msg, ms) { el.textContent = msg; el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('on'); }, ms || 2600); }
  return { level: level, first: first, once: once, stagger: stagger, count: count, fill: fill, slide: slide, toast: toast };
})();
`;

/**
 * The one HTML shell every screen uses.
 * motion: 'rich' | 'subtle' | 'off' (setting vsClaude.motion). glass: true / false forces the look; undefined detects it from the theme.
 */
function renderShell({ nonce, cspSource = "'self'", extraCss = '', preamble = '', title = 'VS claude', css = '', js = '', motion = 'rich', glass }) {
	const m = motion === 'subtle' || motion === 'off' ? motion : 'rich';
	const csp = `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; img-src ${cspSource} data:; font-src ${cspSource};`;
	const g = glass === true ? '1' : glass === false ? '0' : '';
	return `<!DOCTYPE html>
<html lang="en" data-motion="${m}" data-glass="${g}"${glass === true ? ' class="glass"' : ''}>
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${String(title).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</title>
<style nonce="${nonce}">${extraCss}${TOKENS_CSS}${BASE_CSS}${CRAB_CSS}${css}</style>
</head>
<body>
<div id="root"></div>
${preamble ? `<script nonce="${nonce}">${preamble}</script>\n` : ''}<script nonce="${nonce}">${SOUND_JS}${CRAB_JS}</script>
<script nonce="${nonce}">${js}</script>
</body>
</html>`;
}

module.exports = { GLASS_LABEL, TOKENS_CSS, BASE_CSS, MOTION_JS, renderShell };
