#!/usr/bin/env node
'use strict';
// Read-only audit of a Claude folder. Usage: node check.js [claudeDir]. Exit 1 when there are findings. Plain Node, no dependencies.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', '..'));
const findings = [];
const bad = (file, msg) => findings.push(`${file}: ${msg}`);
const read = rel => { try { return fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n'); } catch { return null; } };
const list = (rel, test) => { try { return fs.readdirSync(path.join(root, rel), { withFileTypes: true }).filter(test); } catch { return []; } };
const walk = rel => list(rel, () => true).flatMap(e => (e.isDirectory() ? walk(path.join(rel, e.name)) : [path.join(rel, e.name)]));
const git = (...a) => spawnSync('git', ['-C', root, ...a], { encoding: 'utf8' });
const DATE = /\b20\d\d-\d\d-\d\d\b/;
const SECRET = /(sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|xox[abp]-[A-Za-z0-9-]{10,})/;

const index = read('CLAUDE.md');
if (index === null) { bad('CLAUDE.md', 'missing'); } else {
	for (const f of ['SOUL.md', 'MEMORY.md']) { if (!new RegExp('^@~/\\.claude/' + f.replace('.', '\\.'), 'm').test(index)) { bad('CLAUDE.md', `does not import ${f}`); } }
	const rows = index.split('\n').filter(l => /^\|\s*`/.test(l));
	for (const row of rows) {
		const p = (row.match(/`([^`]+)`/) || [])[1];
		const rel = p && p.replace(/^~\/\.claude\//, '');
		if (rel && !rel.includes('{{') && !fs.existsSync(path.join(root, rel))) { bad('CLAUDE.md', `index row points to a missing path: ${p}`); }
	}
	const named = f => index.includes(f.split(path.sep).join('/'));
	const owned = [
		...walk('knowledge').filter(f => f.endsWith('.md') && path.basename(f) !== 'README.md'),
		...list('skills', e => e.isDirectory()).map(e => path.join('skills', e.name, 'SKILL.md')),
		...list('agents', e => e.isFile() && e.name.endsWith('.md') && e.name !== 'README.md').map(e => path.join('agents', e.name)),
		...list('hooks', e => e.isFile()).map(e => path.join('hooks', e.name)),
	];
	for (const f of owned) { if (!named(f)) { bad('CLAUDE.md', `no index row names ${f.split(path.sep).join('/')}`); } }
}

const memory = read('MEMORY.md');
if (memory !== null) {
	memory.split('\n').forEach((l, i) => { if (/^- /.test(l) && !DATE.test(l)) { bad('MEMORY.md', `line ${i + 1}: bullet has no dated source`); } });
}
for (const f of walk('knowledge').filter(x => x.endsWith('.md'))) { if (!DATE.test(read(f) || '')) { bad(f, 'carries no date'); } }

for (const e of list('skills', e => e.isDirectory())) {
	const rel = path.join('skills', e.name, 'SKILL.md');
	const t = read(rel);
	if (t === null) { bad(rel, 'missing'); continue; }
	const fm = (t.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
	const name = (fm.match(/^name:\s*(.+)$/m) || [])[1];
	if (!name) { bad(rel, 'frontmatter has no name'); } else if (name.trim() !== e.name) { bad(rel, `name "${name.trim()}" differs from the folder`); }
	if (!/^description:\s*\S/m.test(fm)) { bad(rel, 'frontmatter has no description'); }
}
for (const e of list('agents', e => e.isFile() && e.name.endsWith('.md') && e.name !== 'README.md')) {
	const rel = path.join('agents', e.name);
	const fm = ((read(rel) || '').match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
	for (const k of ['name', 'description', 'model']) { if (!new RegExp('^' + k + ':\\s*\\S', 'm').test(fm)) { bad(rel, `frontmatter has no ${k}`); } }
}

const text = [...['CLAUDE.md', 'SOUL.md', 'MEMORY.md'], ...walk('knowledge'), ...walk('skills'), ...walk('agents'), ...walk('hooks')].filter(f => /\.(md|js|json|txt)$/.test(f));
for (const f of text) {
	const t = read(f) || '';
	if (/\{\{[^}]+\}\}/.test(t) && !f.endsWith('check.js') && !/settings-snippet/.test(f)) { bad(f, 'an open {{placeholder}} is left'); }
	if (!f.endsWith('check.js') && SECRET.test(t)) { bad(f, 'looks like it holds a secret'); }
}

if (!fs.existsSync(path.join(root, '.git'))) { bad('.git', 'not a git repository (SOUL.md says: commit after each change)'); } else if (git('--version').status === 0) {
	if (git('remote').stdout.trim()) { bad('.git', 'has a remote; this folder should stay local'); }
	if (git('status', '--porcelain').stdout.trim()) { bad('.git', 'has uncommitted changes'); }
}

if (findings.length === 0) { console.log(`system-review: no findings in ${root} (${os.platform()})`); process.exit(0); }
console.log(`system-review: ${findings.length} finding(s) in ${root}`);
findings.forEach(f => console.log('- ' + f));
process.exit(1);
