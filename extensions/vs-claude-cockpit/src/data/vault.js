'use strict';
const fs = require('fs');
const path = require('path');
const { safeReaddir, safeRead, isSecretName, truncate, toPosix } = require('./util');
const { scanTaskLines } = require('./taskWrite');

const SKIP_DIRS = new Set(['.obsidian', 'Files', '.trash', '.git', 'node_modules']);

/** All .md files under the vault (nested), skipping .obsidian and Files. */
function walkMarkdown(dir, out = []) {
	for (const e of safeReaddir(dir)) {
		if (e.isDirectory()) {
			if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) { walkMarkdown(path.join(dir, e.name), out); }
		} else if (e.name.endsWith('.md') && !isSecretName(e.name)) {
			out.push(path.join(dir, e.name));
		}
	}
	return out;
}

function mtime(file) {
	try { return fs.statSync(file).mtimeMs; } catch { return 0; }
}

/** Notes whose file name starts with "Plan", newest first. */
function loadPlans(vault) {
	return walkMarkdown(vault)
		.filter(f => path.basename(f).startsWith('Plan'))
		.map(f => ({ label: path.basename(f, '.md'), path: f, mtime: mtime(f) }))
		.sort((a, b) => b.mtime - a.mtime);
}

/** Open `- [ ]` lines grouped by note: [{ label, path, tasks:[{text, line}] }] (line is 0-based). Same matcher as the board. */
function loadTasks(vault) {
	const groups = [];
	for (const file of walkMarkdown(vault)) {
		const text = safeRead(file);
		if (!text || !text.includes('[ ]')) { continue; }
		const tasks = scanTaskLines(text).filter(t => !t.parsed.done).map(t => ({ text: truncate(t.parsed.body.trim(), 120), line: t.line }));
		if (tasks.length) { groups.push({ label: toPosix(path.relative(vault, file)).replace(/\.md$/, ''), path: file, tasks, mtime: mtime(file) }); }
	}
	return groups.sort((a, b) => b.mtime - a.mtime);
}

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Append one task line to <vault>/VS claude/Tasks.md. Refuses (throws) when the vault folder does not exist or the
 * target resolves outside the vault. Creates "VS claude/" and the file when missing; never rewrites existing lines;
 * uses the file's own line ending.
 */
function appendTask(vault, text, now = new Date()) {
	const clean = String(text || '').replace(/\s+/g, ' ').trim();
	if (!clean) { throw new Error('Empty task'); }
	let root;
	try { root = fs.realpathSync(vault); if (!fs.statSync(root).isDirectory()) { throw new Error('x'); } } catch { throw new Error(`The vault folder was not found: ${vault}`); }
	const inside = p => { const r = path.relative(root, p); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
	const dir = path.join(root, 'VS claude');
	if (fs.existsSync(dir)) {
		if (!inside(fs.realpathSync(dir)) || !fs.statSync(dir).isDirectory()) { throw new Error('"VS claude" is not a folder inside the vault'); }
	} else { fs.mkdirSync(dir); }
	const file = path.join(dir, 'Tasks.md');
	let prefix = '', eol = '\n';
	if (fs.existsSync(file)) {
		if (!inside(fs.realpathSync(file))) { throw new Error('Tasks.md points outside the vault'); }
		const existing = fs.readFileSync(file, 'latin1');
		const nl = existing.indexOf('\n');
		if (nl > 0 && existing[nl - 1] === '\r') { eol = '\r\n'; }
		if (existing.length && !existing.endsWith('\n')) { prefix = eol; }
	} else {
		prefix = `# VS claude tasks${eol}${eol}`;
	}
	fs.appendFileSync(file, `${prefix}- [ ] ${clean} (added ${ymd(now)})${eol}`);
	return path.join(vault, 'VS claude', 'Tasks.md');   // under the folder as given, not its resolved real path (macOS tmp lives behind /var -> /private/var)
}

module.exports = { loadPlans, loadTasks, appendTask, walkMarkdown };
