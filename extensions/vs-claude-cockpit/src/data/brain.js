'use strict';
const fs = require('fs');
const path = require('path');
const { isSecretName, firstSentence, safeReaddir, safeRead } = require('./util');

/** Value of `description:` in YAML frontmatter (plain, quoted, or folded across lines). */
function parseFrontmatterDescription(text) {
	const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text || '');
	if (!m) { return ''; }
	const lines = m[1].split(/\r?\n/);
	const i = lines.findIndex(l => /^description\s*:/.test(l));
	if (i < 0) { return ''; }
	let v = lines[i].replace(/^description\s*:\s*/, '');
	if (/^[>|][+-]?$/.test(v) || v === '') {
		const parts = [];
		for (let j = i + 1; j < lines.length && /^\s+\S/.test(lines[j]); j++) { parts.push(lines[j].trim()); }
		v = parts.join(' ');
	}
	return v.replace(/^(["'])(.*)\1$/, '$2');
}

function fileItem(file, label, description) {
	return { label, description: description || '', path: file };
}

function listSkills(dir) {
	const out = [];
	for (const e of safeReaddir(dir)) {
		if (!e.isDirectory() || e.name === 'synced' || e.name.startsWith('.') || isSecretName(e.name)) { continue; }
		const file = path.join(dir, e.name, 'SKILL.md');
		const text = safeRead(file);
		if (text === undefined) { continue; }
		out.push(fileItem(file, e.name, firstSentence(parseFrontmatterDescription(text), 80)));
	}
	return out.sort((a, b) => a.label.localeCompare(b.label));
}

/** Folders become nodes with children; files are leaves. Folders first. */
function listTree(dir, ext) {
	const out = [];
	for (const e of safeReaddir(dir)) {
		if (e.name.startsWith('.') || isSecretName(e.name)) { continue; }
		const full = path.join(dir, e.name);
		if (e.isDirectory()) {
			const children = listTree(full, ext);
			if (children.length) { out.push({ label: e.name, description: `${countLeaves(children)} files`, children }); }
		} else if (!ext || e.name.endsWith(ext)) {
			out.push(fileItem(full, e.name));
		}
	}
	return out.sort((a, b) => (!!b.children - !!a.children) || a.label.localeCompare(b.label));
}

function countLeaves(items) {
	return items.reduce((n, i) => n + (i.children ? countLeaves(i.children) : 1), 0);
}

function listFlat(dir, ext) {
	return safeReaddir(dir)
		.filter(e => e.isFile() && !e.name.startsWith('.') && !isSecretName(e.name) && (!ext || e.name.endsWith(ext)))
		.map(e => fileItem(path.join(dir, e.name), e.name))
		.sort((a, b) => a.label.localeCompare(b.label));
}

function listMemory(claudeDir) {
	const items = [];
	const top = path.join(claudeDir, 'MEMORY.md');
	if (fs.existsSync(top)) { items.push(fileItem(top, 'MEMORY.md', 'global')); }
	const projects = path.join(claudeDir, 'projects');
	for (const e of safeReaddir(projects)) {
		if (!e.isDirectory()) { continue; }
		const file = path.join(projects, e.name, 'memory', 'MEMORY.md');
		if (fs.existsSync(file)) { items.push(fileItem(file, e.name.replace(/^-home-[^-]+-?/, '') || '~', 'project memory')); }
	}
	return items;
}

/** Brain groups. Each group: { id, label, emptyText, items }. */
function loadBrain(claudeDir) {
	const soul = path.join(claudeDir, 'SOUL.md');
	const skills = listSkills(path.join(claudeDir, 'skills'));
	const knowledge = listTree(path.join(claudeDir, 'knowledge'), '.md');
	const agents = listFlat(path.join(claudeDir, 'agents'), '.md');
	const hooks = listFlat(path.join(claudeDir, 'hooks'));
	const memory = listMemory(claudeDir);
	return [
		{ id: 'soul', label: 'Soul', emptyText: 'No SOUL.md in ~/.claude', items: fs.existsSync(soul) ? [fileItem(soul, 'SOUL.md')] : [] },
		{ id: 'memory', label: 'Memory', emptyText: 'No MEMORY.md found', items: memory },
		{ id: 'skills', label: 'Skills', emptyText: 'No skills found in ~/.claude/skills', items: skills },
		{ id: 'knowledge', label: 'Knowledge', emptyText: 'No knowledge files found in ~/.claude/knowledge', items: knowledge },
		{ id: 'agents', label: 'Agents', emptyText: 'No agents found in ~/.claude/agents', items: agents },
		{ id: 'hooks', label: 'Hooks', emptyText: 'No hooks found in ~/.claude/hooks', items: hooks },
	].map(g => ({ ...g, count: countLeaves(g.items) }));
}

module.exports = { loadBrain, parseFrontmatterDescription, listSkills, listTree, countLeaves };
