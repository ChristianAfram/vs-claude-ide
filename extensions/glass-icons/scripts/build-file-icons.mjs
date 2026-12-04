// Generates file-icons/icons/*.svg and file-icons/glass-files-icon-theme.json. Own artwork, MIT (see LICENSE).
// Shared grid: 16x16, page 10x13 with 2px corners, folder 13x10.5 with 1.5px corners, glyph stroke 1.25 round.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'file-icons');
const out = join(root, 'icons');
mkdirSync(out, { recursive: true });

// Palette: calm, sits with graphite #2A2A2C and coral #D97757.
const C = { coral: '#D97757', sand: '#E8C46D', amber: '#E0A25C', sage: '#8FB996', teal: '#6FB8B0', sky: '#7DAAD6', blue: '#6FA3E0',
	lilac: '#A99BD9', rose: '#D98FA3', red: '#D96B63', slate: '#9AA0A8', copper: '#C9805F' };
const INK = '#1F1F21';

const mix = (hex, t) => { const n = parseInt(hex.slice(1), 16); const f = c => Math.round(c + (255 - c) * t).toString(16).padStart(2, '0');
	return '#' + f(n >> 16) + f((n >> 8) & 255) + f(n & 255); };
const defs = (id, c) => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(c, 0.32)}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">${body}</svg>\n`;

// Stroke glyph shapes on a box of 3.6 x 5 (letters) or free-form (marks).
const L = {
	T: 'M0 0H3.6M1.8 0V5', S: 'M3.3 .6C2.9 .1 .3 .1 .3 1.4C.3 3 3.4 2 3.4 3.7C3.4 5.2 .6 5 .2 4.4',
	J: 'M3.4 0V3.5Q3.4 5 2 5Q.6 5 .3 3.8', M: 'M0 5V0L1.8 2.7L3.6 0V5', P: 'M0 5V0H1.9Q3.3 0 3.3 1.3Q3.3 2.6 1.9 2.6H0',
	Y: 'M0 0L1.8 2.6L3.6 0M1.8 2.6V5', R: 'M0 5V0H1.9Q3.3 0 3.3 1.3Q3.3 2.6 1.9 2.6H0M1.9 2.6L3.5 5', A: 'M0 5L1.8 0L3.6 5M.7 3.4H2.9',
	D: 'M0 0V5H1.5Q3.5 5 3.5 2.5Q3.5 0 1.5 0Z', E: 'M3.2 0H0V5H3.2M0 2.5H2.6', C: 'M3.4 .9Q2.6 0 1.8 0Q0 0 0 2.5Q0 5 1.8 5Q2.6 5 3.4 4.1',
	H: 'M0 0V5M3.4 0V5M0 2.5H3.4', N: 'M0 5V0L3.4 5V0', X: 'M0 0L3.4 5M3.4 0L0 5', V: 'M0 0L1.7 5L3.4 0', G: 'M3.4 .9Q2.6 0 1.8 0Q0 0 0 2.5Q0 5 1.8 5Q3.4 5 3.4 3.2H1.8',
	O: 'M1.8 0Q0 0 0 2.5Q0 5 1.8 5Q3.6 5 3.6 2.5Q3.6 0 1.8 0Z',
};
const letters = (s) => { const w = 3.6, gap = 1.3; const total = s.length * w + (s.length - 1) * gap; let x = 8 - total / 2;
	return s.split('').map(ch => { const p = `<path transform="translate(${x.toFixed(2)} 7.2)" d="${L[ch]}"/>`; x += w + gap; return p; }).join(''); };
const MARKS = {
	sh: 'M4.6 7.2L7 9.7L4.6 12.2M8.4 12.4H11.4',
	html: 'M6.4 7.4L4.2 9.8L6.4 12.2M9.6 7.4L11.8 9.8L9.6 12.2',
	json: 'M6.6 7.2Q5.4 7.2 5.4 8.4V9Q5.4 9.8 4.6 9.8Q5.4 9.8 5.4 10.6V11.2Q5.4 12.4 6.6 12.4M9.4 7.2Q10.6 7.2 10.6 8.4V9Q10.6 9.8 11.4 9.8Q10.6 9.8 10.6 10.6V11.2Q10.6 12.4 9.4 12.4',
	css: 'M7 7.2L6.6 12.2M9.6 7.2L9.2 12.2M5.4 8.8H11M5.2 10.6H10.8',
	md: 'M5 12.2V7.4L6.9 9.6L8.8 7.4V12.2M11 8.4V11.4M9.9 10.4L11 11.5L12.1 10.4',
	lines: 'M5.4 7.6H10.6M5.4 9.8H10.6M5.4 12H8.4',
	lock: 'M6.2 9V8.2Q6.2 6.9 8 6.9Q9.8 6.9 9.8 8.2V9M5.6 9H10.4V12.4H5.6Z',
	key: 'M8 8.4m-1.4 0a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0M8 9.8V12.4M8 11.3H9.3',
	image: 'M5 12.2L7.4 8.8L9 10.8L10 9.6L11.2 12.2ZM9.8 7.8m-.5 0a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0',
	svg: 'M5 11.6Q6 7.6 8 9.8T11.4 7.8M5 11.6m-.4 0a.4.4 0 1 0 .8 0a.4.4 0 1 0-.8 0M11.4 7.8m-.4 0a.4.4 0 1 0 .8 0a.4.4 0 1 0-.8 0',
	git: 'M6 7.4V12.2M6 9.2Q6 8.4 7 8.4H9.2M10.2 8.4m-.8 0a.8.8 0 1 0 1.6 0a.8.8 0 1 0-1.6 0M6 7.2m-.1 0M6 12.4m-.1 0',
	pkg: 'M8 6.8L11.2 8.4V11.6L8 13.2L4.8 11.6V8.4ZM4.8 8.4L8 10L11.2 8.4M8 10V13.2',
	gear: 'M8 8.2m-1.2 0a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0M8 6.6V7M8 9.4V9.8',
	rocket: 'M8 6.8L10 10.6H6ZM6.6 11.8L8 12.6L9.4 11.8',
};
const wrap = (g) => (g && !g.startsWith('<') ? `<path d="${g}"/>` : g);
const page = (id, color, glyph, fill = false) => svg(
	defs(id, color) +
	`<path d="M5 1.5H9.5Q10.2 1.5 10.7 2L12.5 3.8Q13 4.3 13 5V12.5A2 2 0 0 1 11 14.5H5A2 2 0 0 1 3 12.5V3.5A2 2 0 0 1 5 1.5Z" fill="url(#${id})" stroke="#fff" stroke-opacity=".22" stroke-width=".6"/>` +
	`<path d="M9.4 1.9V3.6Q9.4 4.6 10.4 4.6H12.7Z" fill="#fff" fill-opacity=".38"/>` +
	`<g stroke="${INK}" stroke-opacity=".82" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" fill="none">${wrap(glyph)}</g>`);
const folder = (id, color, glyph, open) => svg(
	defs(id, color) +
	`<path d="M1 4.2A1.7 1.7 0 0 1 2.7 2.5H6Q6.6 2.5 7 2.9L8 3.9H13.3A1.7 1.7 0 0 1 15 5.6V11.8A1.7 1.7 0 0 1 13.3 13.5H2.7A1.7 1.7 0 0 1 1 11.8Z" fill="${color}" fill-opacity=".55"/>` +
	(open
		? `<path d="M3.5 5.9H14.3Q15.6 5.9 15.3 7.2L14 12.2Q13.7 13.5 12.4 13.5H1.9Q.6 13.5 .9 12.2L2.2 7.1Q2.5 5.9 3.5 5.9Z" fill="url(#${id})" stroke="#fff" stroke-opacity=".25" stroke-width=".6"/>`
		: `<path d="M1 7.2A1.6 1.6 0 0 1 2.6 5.6H13.4A1.6 1.6 0 0 1 15 7.2V11.9A1.6 1.6 0 0 1 13.4 13.5H2.6A1.6 1.6 0 0 1 1 11.9Z" fill="url(#${id})" stroke="#fff" stroke-opacity=".25" stroke-width=".6"/>`) +
	(glyph ? `<g transform="translate(${open ? 0.6 : 0} 0) translate(8 9.9) scale(1.35) translate(-8 -9.9)" stroke="${INK}" stroke-opacity=".78" stroke-width=".95" stroke-linecap="round" stroke-linejoin="round" fill="none">${wrap(glyph)}</g>` : ''));

const FG = {
	src: 'M6.7 8.2L5.2 9.8L6.7 11.4M9.3 8.2L10.8 9.8L9.3 11.4',
	claude: 'M8 8.2V11.6M6.5 9.05L9.5 10.75M9.5 9.05L6.5 10.75',
	docs: 'M5.8 8.2H10.2M5.8 9.9H10.2M5.8 11.4H8.2',
	test: 'M6 9.9L7.5 11.3L10.2 8.2',
	nm: 'M8 7.7L10.3 8.9V11.2L8 12.4L5.7 11.2V8.9ZM5.7 8.9L8 10.1L10.3 8.9',
	git: 'M6.4 8V11.6M6.4 9.2Q6.4 8.6 7.2 8.6H9.4M6.4 11.6m-.1 0M9.8 8.6m-.5 0a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0',
	pub: 'M8 9.8m-2.3 0a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0M5.7 9.8H10.3M8 7.5Q9.2 9.8 8 12.1Q6.8 9.8 8 7.5',
	assets: 'M5.6 11.6L7.5 8.8L8.9 10.6L9.8 9.6L10.6 11.6Z',
};
const files = {
	default: [C.slate, MARKS.lines], md: [C.sky, MARKS.md], ts: [C.blue, letters('TS')], js: [C.sand, letters('JS')], json: [C.amber, MARKS.json],
	css: [C.lilac, MARKS.css], html: [C.coral, MARKS.html], astro: [C.rose, letters('A') + ''], py: [C.teal, letters('PY')], rs: [C.copper, letters('RS')],
	sh: [C.sage, MARKS.sh], yml: [C.rose, letters('Y')], toml: [C.slate, letters('T')], svg: [C.sand, MARKS.svg], image: [C.sage, MARKS.image],
	pdf: [C.red, letters('PD')], lock: [C.slate, MARKS.lock], env: [C.sage, MARKS.key], gitignore: [C.slate, MARKS.git], pkg: [C.sage, MARKS.pkg],
	ts_config: [C.blue, MARKS.gear],
};
const folders = {
	default: [C.sky, ''], src: [C.sage, FG.src], claude: [C.coral, FG.claude], docs: [C.sand, FG.docs], test: [C.lilac, FG.test],
	node_modules: [C.rose, FG.nm], git: [C.slate, FG.git], public: [C.teal, FG.pub], assets: [C.rose, FG.assets],
};
const iconDefinitions = {};
for (const [k, [c, g]] of Object.entries(files)) { writeFileSync(join(out, `file-${k}.svg`), page('g', c, g)); iconDefinitions[`file-${k}`] = { iconPath: `./icons/file-${k}.svg` }; }
for (const [k, [c, g]] of Object.entries(folders)) {
	writeFileSync(join(out, `folder-${k}.svg`), folder('g', c, g, false)); writeFileSync(join(out, `folder-${k}-open.svg`), folder('g', c, g, true));
	iconDefinitions[`folder-${k}`] = { iconPath: `./icons/folder-${k}.svg` }; iconDefinitions[`folder-${k}-open`] = { iconPath: `./icons/folder-${k}-open.svg` };
}
const ext = (names, key) => Object.fromEntries(names.map(n => [n, `file-${key}`]));
const fileExtensions = {
	...ext(['md', 'markdown', 'mdx'], 'md'), ...ext(['ts', 'tsx', 'mts', 'cts'], 'ts'), ...ext(['js', 'jsx', 'mjs', 'cjs'], 'js'), ...ext(['json', 'jsonc', 'json5'], 'json'),
	...ext(['css', 'scss', 'less'], 'css'), ...ext(['html', 'htm'], 'html'), ...ext(['astro'], 'astro'), ...ext(['py', 'pyi'], 'py'), ...ext(['rs'], 'rs'),
	...ext(['sh', 'bash', 'zsh', 'fish'], 'sh'), ...ext(['yml', 'yaml'], 'yml'), ...ext(['toml'], 'toml'), ...ext(['svg'], 'svg'),
	...ext(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico', 'bmp'], 'image'), ...ext(['pdf'], 'pdf'), ...ext(['lock'], 'lock'), ...ext(['env'], 'env'),
	...ext(['gitignore', 'gitattributes'], 'gitignore'),
};
const fileNames = {
	'package.json': 'file-pkg', 'package-lock.json': 'file-lock', 'pnpm-lock.yaml': 'file-lock', 'yarn.lock': 'file-lock', 'cargo.lock': 'file-lock',
	'.gitignore': 'file-gitignore', '.gitattributes': 'file-gitignore', '.env': 'file-env', '.env.local': 'file-env', '.env.example': 'file-env', '.env.production': 'file-env',
	'tsconfig.json': 'file-ts_config', 'jsconfig.json': 'file-ts_config', 'cargo.toml': 'file-toml', 'readme.md': 'file-md',
};
const fn = {}, fnx = {};
const fold = (names, key) => names.forEach(n => { fn[n] = `folder-${key}`; fnx[n] = `folder-${key}-open`; });
fold(['src', 'source', 'lib'], 'src'); fold(['.claude'], 'claude'); fold(['docs', 'doc', 'documentation'], 'docs'); fold(['test', 'tests', '__tests__', 'spec', 'e2e'], 'test');
fold(['node_modules'], 'node_modules'); fold(['.git', '.github'], 'git'); fold(['public', 'static'], 'public'); fold(['assets', 'images', 'img', 'media'], 'assets');
const theme = { iconDefinitions, file: 'file-default', folder: 'folder-default', folderExpanded: 'folder-default-open', rootFolder: 'folder-default', rootFolderExpanded: 'folder-default-open',
	fileExtensions, fileNames, folderNames: fn, folderNamesExpanded: fnx,
	languageIds: { markdown: 'file-md', typescript: 'file-ts', typescriptreact: 'file-ts', javascript: 'file-js', javascriptreact: 'file-js', json: 'file-json', jsonc: 'file-json', css: 'file-css', scss: 'file-css', html: 'file-html', python: 'file-py', rust: 'file-rs', shellscript: 'file-sh', yaml: 'file-yml', toml: 'file-toml' } };
writeFileSync(join(root, 'glass-files-icon-theme.json'), JSON.stringify(theme, null, 1));
console.log(Object.keys(files).length, 'file icons,', Object.keys(folders).length * 2, 'folder icons');
