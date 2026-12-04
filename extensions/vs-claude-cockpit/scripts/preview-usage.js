'use strict';
// Renders the Usage screen with fixture data (a temp folder under the scratchpad, never the real ~/.claude) and fixed dark Claude colours.
// Usage: node scripts/preview-usage.js [out.html] [--now HH:MM] [--stale] [--nolog] [--fewlog] [--noactivity] [--loading] [--nocurrent] [--light] [--black] [--log file.csv]
process.env.HOME = '/home/u'; // fixture paths live under /home/u, so os.homedir() must match for the ~ display
const fs = require('fs');
const path = require('path');
const { renderUsageHtml } = require('../src/usage/usageHtml');
const { makeNonce } = require('../src/home/homeHtml');
const { parseUsageLog, buildUsageModel } = require('../src/data/usageHistory');

const args = process.argv.slice(2);
if (args.includes('--black') && !args.some(a => a.startsWith('--theme='))) { args.push('--theme=dark'); }
const T = require('./previewTheme')(args);
const SCRATCH = process.env.VSC_PREVIEW_DIR || require('os').tmpdir();
const val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : ''; };
const out = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--now' && args[i - 1] !== '--log') || path.join(SCRATCH, 'usage-preview.html');
const [hh, mm] = (val('--now') || '18:20').split(':').map(Number);
const now = new Date(2026, 11, 4, hh, mm).getTime();

// Fixture log: eight days, a work pattern with five-hour windows that fill and reset, and a weekly window.
const p2 = n => String(n).padStart(2, '0');
const fmt = ms => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };
function fixtureLog() {
	const lines = ['time,five_hour_pct,five_hour_resets,seven_day_pct,seven_day_resets'];
	let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
	const weekEnd = new Date(2026, 11, 8, 14, 0).getTime();
	let week = 6;
	for (let day = 8; day >= 0; day--) {
		const d0 = new Date(now); d0.setDate(d0.getDate() - day); d0.setHours(0, 0, 0, 0);
		// two work blocks per day
		for (const [start, end] of [[8.5, 13], [16, 22.5]]) {
			let winEnd = 0, five = 0;
			for (let t = d0.getTime() + start * 3600000; t < d0.getTime() + end * 3600000 && t <= now; t += (3 + Math.floor(rnd() * 6)) * 60000) {
				if (t >= winEnd) { winEnd = t + 5 * 3600000; five = 0; }
				five = Math.min(99, five + rnd() * 1.6); week = Math.min(97, week + rnd() * 0.12);
				if (week >= 96) { week = 3; }
				lines.push(`${fmt(t)},${Math.round(five)},${fmt(winEnd)},${Math.round(week)},${fmt(weekEnd)}`);
			}
		}
	}
	return lines.join('\n');
}
let points = args.includes('--nolog') ? [] : parseUsageLog(val('--log') ? fs.readFileSync(val('--log'), 'utf8') : fixtureLog());
if (args.includes('--fewlog')) { points = points.slice(-1); }

// Fixture activity: entries made directly (the scan itself is covered by the tests).
function fixtureEntries() {
	const projects = [['/home/u/Projects/vs-claude', 5], ['/home/u/Projects/demo-project', 3], ['/home/u/my-site', 4], ['/home/u', 1.5], ['/home/u/scratch/demo-bakery', 0.8], ['/home/u/Projects/notes-app', 1.2]];
	const entries = [];
	let seed = 11; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
	for (const [cwd, w] of projects) {
		const times = [];
		for (let day = 0; day < 90; day++) {
			const d0 = new Date(now); d0.setDate(d0.getDate() - day); d0.setHours(0, 0, 0, 0);
			const dow = d0.getDay();
			const base = (dow === 0 ? 0.4 : dow === 6 ? 0.7 : 1) * w * (0.4 + rnd() * 1.3);
			for (const [start, end, share] of [[8.5, 13, 0.4], [16, 22.5, 0.6], [23, 24, 0.05]]) {
				const n = Math.round(base * share * 30 * rnd());
				for (let i = 0; i < n; i++) { const t = d0.getTime() + (start + rnd() * (end - start)) * 3600000; if (t <= now) { times.push(t); } }
			}
		}
		entries.push({ dirName: cwd.replace(/\//g, '-'), cwd, times });
	}
	return entries;
}
const entries = args.includes('--loading') ? null : args.includes('--noactivity') ? [] : fixtureEntries();

// latest.json as the status line writes it. Fresh by default; --stale makes it three hours old.
const at = Math.floor((now - (args.includes('--stale') ? 3 * 3600000 + 20 * 60000 : 90000)) / 1000);
const five = points.length ? points[points.length - 1] : { five: 48, fiveReset: now + 2 * 3600000, week: 62, weekReset: new Date(2026, 11, 8, 14, 0).getTime() };
const usageText = args.includes('--nocurrent') ? undefined : JSON.stringify({ at, five_hour_pct: five.five ?? 48, five_hour_resets_at: String(Math.floor((five.fiveReset || now + 2 * 3600000) / 1000)), seven_day_pct: String(five.week ?? 62), seven_day_resets_at: String(Math.floor(new Date(2026, 11, 8, 14, 0).getTime() / 1000)) });
const model = buildUsageModel({ usageText, points, activityEntries: entries, now });

const dark = `:root { --vscode-editor-background:#1b1b1a; --vscode-sideBar-background:#21211f; --vscode-foreground:#e8e6e3;
 --vscode-descriptionForeground:#9a9792; --vscode-button-background:#d97757; --vscode-widget-border:#2e2d2b; --vscode-focusBorder:#d97757;
 --vscode-list-hoverBackground:#2a2927; --vscode-errorForeground:#f48771; --vscode-editorWarning-foreground:#cca700; --vscode-charts-blue:#6aa7e0;
 --vscode-button-secondaryBackground:#2f2e2c; --vscode-button-secondaryForeground:#e8e6e3; --vscode-button-secondaryHoverBackground:#3a3936;
 --vscode-editorWidget-background:#2a2927; --vscode-font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }\n`;
const black = dark.replace('#1b1b1a', '#000000').replace('#21211f', '#0b0b0b').replace('#2e2d2b', '#1f1f1e').replace('#2a2927', '#141414') + ':root { --vscode-descriptionForeground:#8a8782; }\n';
const light = `:root { --vscode-editor-background:#ffffff; --vscode-sideBar-background:#f6f5f3; --vscode-foreground:#2b2a28;
 --vscode-descriptionForeground:#6b6863; --vscode-button-background:#c4623f; --vscode-widget-border:#e2dfda; --vscode-focusBorder:#c4623f;
 --vscode-list-hoverBackground:#eeece8; --vscode-errorForeground:#c42b1c; --vscode-editorWarning-foreground:#9a6700; --vscode-charts-blue:#2f6fb5;
 --vscode-button-secondaryBackground:#eeece8; --vscode-button-secondaryForeground:#2b2a28; --vscode-editorWidget-background:#ffffff; --vscode-font-family: system-ui, sans-serif; }\n`;
const failure = args.includes('--error') ? 'The usage files could not be read (permission denied).' : '';
const preamble = `(function () {
  var state;
  window.acquireVsCodeApi = function () { return {
    getState: function () { return state; }, setState: function (s) { state = s; },
    postMessage: function (m) {
      window.__sent = (window.__sent || []).concat([m]);
      if (m.type === 'ready') { ${failure ? `window.postMessage({ type: 'error', message: ${JSON.stringify(failure)} }, '*');` : `window.postMessage({ type: 'model', model: ${JSON.stringify(model).replace(/</g, '\\u003c')} }, '*');`} }
    } }; };
})();`;
fs.writeFileSync(out, renderUsageHtml({ nonce: makeNonce(), extraCss: T.css(args.includes('--light') ? light : args.includes('--black') ? black : dark), preamble: T.pre + preamble, motion: T.motion }));
console.log('wrote', out, `points ${points.length}`, model.activity.loading ? 'activity loading' : `daily ${model.activity.daily.total} heat ${model.activity.heat.total}`);
