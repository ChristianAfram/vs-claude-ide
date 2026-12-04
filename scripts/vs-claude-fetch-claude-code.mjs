// Downloads the Claude Code extension (Anthropic, proprietary) for one platform from Open VSX into
// resources/vs-claude-defaults/vsix/claude-code.vsix, the file product.json's built-in extension entry points to.
// The file is never committed (see the .gitignore next to it) and never redistributed from this repository.
//   node scripts/vs-claude-fetch-claude-code.mjs [targetPlatform]
// targetPlatform: linux-x64, linux-arm64, linux-armhf, alpine-x64, win32-x64, win32-arm64, darwin-x64, darwin-arm64.
// Default: the platform this runs on. The version comes from product.json. Needs network access.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const product = JSON.parse(fs.readFileSync(path.join(root, 'product.json'), 'utf8'));
const ext = product.builtInExtensions.find(e => e.name === 'Anthropic.claude-code');
if (!ext) { throw new Error('product.json has no Anthropic.claude-code entry'); }

const osName = { linux: 'linux', win32: 'win32', darwin: 'darwin' }[process.platform];
const arch = { x64: 'x64', arm64: 'arm64', arm: 'armhf' }[process.env.VSCODE_ARCH || process.arch];
const target = process.argv[2] || (osName && arch ? `${osName}-${arch}` : '');
if (!target) { throw new Error('Unknown platform: pass the target platform as the first argument'); }

const [namespace, name] = ext.name.split('.');
const meta = await (await fetch(`https://open-vsx.org/api/${namespace}/${name}/${target}/${ext.version}`)).json();
const url = meta && meta.files && meta.files.download;
if (!url) { throw new Error(`Open VSX has no ${ext.name} ${ext.version} for ${target}: ${JSON.stringify(meta).slice(0, 200)}`); }
const res = await fetch(url);
if (!res.ok) { throw new Error(`Download failed: HTTP ${res.status}`); }
const buf = Buffer.from(await res.arrayBuffer());
const sha = crypto.createHash('sha256').update(buf).digest('hex');
if (target === 'linux-x64' && sha !== ext.sha256) { throw new Error(`sha256 mismatch for linux-x64: got ${sha}, product.json has ${ext.sha256}`); }
const out = path.join(root, ext.vsix);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, buf);
console.log(`${ext.name} ${ext.version} (${target}) -> ${path.relative(root, out)}  sha256 ${sha}`);
