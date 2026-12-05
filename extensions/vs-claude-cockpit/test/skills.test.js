'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const vm = require('vm');
const { listSkillFiles, splitDescription, shortPurpose, scanUsage, createUsageCache, buildSkillsModel, resolveSkill } = require('../src/data/skills');
const { TOPICS, topicFor } = require('../src/data/skillTopics');
const { renderSkillsHtml, JS } = require('../src/skills/skillsHtml');
const { stripMarkdown } = require('../src/data/util');
const { parseTask } = require('../src/data/home');

const tmp = p => T.tmp(p);
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };

function makeClaude() {
	const c = tmp('skills-');
	write(path.join(c, 'skills/framer-mcp-design/SKILL.md'), '---\nname: framer-mcp-design\ndescription: Build UI in Framer. Use when the user shares a link, and for canvas work.\n---\n# T\nline\n');
	write(path.join(c, 'skills/framer-mcp-design/references/a.md'), 'x');
	write(path.join(c, 'skills/photocraft/SKILL.md'), '---\nname: photocraft\ndescription: "Drive PhotoCraft, the image editor, headlessly through a CLI. Use this whenever PhotoCraft is named."\n---\n');
	write(path.join(c, 'skills/mystery/SKILL.md'), '---\nname: mystery\n---\nno description\n');
	write(path.join(c, 'skills/synced/x/SKILL.md'), 'skip');
	write(path.join(c, 'skills/empty-folder/readme.txt'), 'no skill file');
	return c;
}

test('splitDescription and shortPurpose', () => {
	assert.deepStrictEqual(splitDescription('Does a. Use when b. More.'), { purpose: 'Does a.', whenToUse: 'Use when b. More.' });
	assert.deepStrictEqual(splitDescription('Only purpose'), { purpose: 'Only purpose', whenToUse: '' });
	assert.strictEqual(splitDescription('Use for any question about code.').purpose, '');
	assert.strictEqual(shortPurpose('Drive X, the app, headlessly through y.'), 'Drive X, the app');
	const long = shortPurpose('word '.repeat(60));
	assert.ok(long.length <= 150 && long.endsWith('…'));
});

test('listSkillFiles: fields, synced and folders without SKILL.md skipped, missing folder safe', () => {
	const c = makeClaude();
	const r = listSkillFiles(c);
	assert.strictEqual(r.ok, true);
	assert.deepStrictEqual(r.skills.map(s => s.name), ['framer-mcp-design', 'mystery', 'photocraft']);
	const f = r.skills[0];
	assert.strictEqual(f.hasReferences, true);
	assert.strictEqual(f.lines, 6);
	assert.strictEqual(f.topic, 'sites');
	assert.strictEqual(f.short, 'Build UI in Framer');
	assert.match(f.whenToUse, /^Use when the user shares a link/);
	assert.match(f.changed, /^[A-Z][a-z]{2} \d{1,2}$/);
	assert.strictEqual(r.skills[1].description, '');
	assert.strictEqual(r.skills[1].topic, 'other');
	assert.strictEqual(r.skills[2].topic, 'pictures');
	assert.strictEqual(r.skills[2].hasReferences, false);
	const none = listSkillFiles(path.join(c, 'nope'));
	assert.deepStrictEqual([none.ok, none.skills], [false, []]);
	const m = buildSkillsModel({ claudeDir: path.join(c, 'nope') });
	assert.strictEqual(m.ok, false);
	assert.match(m.message, /No skills found/);
});

test('topics: derived from name and description (no hard-coded skill names), every skill lands in a real topic', () => {
	assert.deepStrictEqual(TOPICS.map(t => t.label), ['Websites & design', 'Search & listings', 'Selling & business', 'Writing', 'Pictures & media', 'Code & agents', 'Other']);
	assert.strictEqual(topicFor('anything-new'), 'other');
	assert.strictEqual(topicFor('my-seo-checker', 'Audit a site'), 'seo');
	assert.strictEqual(topicFor('x', 'Edit photographs and retouch pictures'), 'pictures');
	assert.strictEqual(topicFor('x', 'Build a landing page in HTML'), 'sites');
	assert.strictEqual(topicFor('blog-helper', ''), 'writing');
	assert.strictEqual(topicFor('x', 'Price a package and write the offer'), 'selling');
	assert.strictEqual(topicFor('x', 'Review code before it ships'), 'system');
	assert.ok(!/framer-mcp-design|photo-edit-and-grade|local-seo-pass/.test(fs.readFileSync(path.join(__dirname, '../src/data/skillTopics.js'), 'utf8')), 'no skill names in the topic file');
	const real = path.join(os.homedir(), '.claude');
	for (const s of listSkillFiles(real).skills) { assert.ok(TOPICS.some(t => t.id === s.topic), s.name); }
});

test('buildSkillsModel: grouped, counts null while scanning, filled afterwards', () => {
	const c = makeClaude();
	const m = buildSkillsModel({ claudeDir: c });
	assert.strictEqual(m.total, 3);
	assert.deepStrictEqual(m.topics.map(t => t.id), ['sites', 'pictures', 'other']);
	assert.strictEqual(m.usageReady, false);
	assert.strictEqual(m.topics[0].skills[0].uses, null);
	const m2 = buildSkillsModel({ claudeDir: c, counts: new Map([['photocraft', 3]]) });
	assert.strictEqual(m2.usageReady, true);
	assert.deepStrictEqual(m2.topics.flatMap(t => t.skills).map(s => s.uses), [0, 3, 0]);
	assert.ok(resolveSkill(c, 'photocraft').path.endsWith(path.join('photocraft', 'SKILL.md')));
	assert.strictEqual(resolveSkill(c, '../../etc/passwd'), null);
});

const call = (id, skill, extra = '') => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Skill', input: { ...(extra ? { args: extra } : {}), skill } }] } });
const definition = '{"name":"Skill","description":"Invoke a skill.","input_schema":{"properties":{"skill":{"type":"string"}}}}';

test('scanUsage: counts real calls, de-duplicates ids, ignores tool definitions and old files', async () => {
	const p = tmp('proj-');
	write(path.join(p, 'a/one.jsonl'), [call('toolu_1', 'graphify'), call('toolu_2', 'graphify', 'x'), definition, call('toolu_3', 'dataviz')].join('\n') + '\n');
	write(path.join(p, 'b/copy.jsonl'), [call('toolu_1', 'graphify'), call('toolu_4', 'graphify')].join('\n') + '\n');
	write(path.join(p, 'b/note.txt'), call('toolu_9', 'graphify'));
	write(path.join(p, 'b/old.jsonl'), call('toolu_8', 'graphify') + '\n');
	const old = new Date(Date.now() - 40 * 86400000);
	fs.utimesSync(path.join(p, 'b/old.jsonl'), old, old);
	const r = await scanUsage(p);
	assert.strictEqual(r.counts.get('graphify'), 3);
	assert.strictEqual(r.counts.get('dataviz'), 1);
	assert.strictEqual(r.files, 2);
	assert.deepStrictEqual((await scanUsage(path.join(p, 'nope'))).files, 0);
});

test('scanUsage: a call that straddles a chunk boundary is still found once', async () => {
	const p = tmp('proj-');
	write(path.join(p, 'a/big.jsonl'), 'x'.repeat((1 << 20) - 40) + call('toolu_77', 'code-mode') + '\n');
	assert.strictEqual((await scanUsage(p)).counts.get('code-mode'), 1);
});

test('usage cache: first get scans, fresh cache is reused, stale after 10 minutes', async () => {
	let t = 1000, scans = 0;
	const cache = createUsageCache({ projectsDir: 'x', now: () => t, scan: async () => { scans++; return { counts: new Map([['a', scans]]), ms: 5 }; } });
	assert.deepStrictEqual(cache.peek(), { counts: null, ready: false, ms: 0 });
	assert.strictEqual(cache.isStale(), true);
	await Promise.all([cache.refreshIfStale(), cache.refreshIfStale()]);
	assert.strictEqual(scans, 1);
	assert.strictEqual(cache.peek().counts.get('a'), 1);
	t += 9 * 60 * 1000; await cache.refreshIfStale(); assert.strictEqual(scans, 1);
	t += 61 * 1000; assert.strictEqual(cache.isStale(), true);
	await cache.refreshIfStale(); assert.strictEqual(scans, 2);
});

test('usage cache: a failing scan keeps the old numbers and does not throw', async () => {
	let ok = true;
	const cache = createUsageCache({ projectsDir: 'x', scan: async () => { if (!ok) { throw new Error('boom'); } return { counts: new Map([['a', 1]]), ms: 1 }; }, ttl: 0 });
	await cache.refreshIfStale(); ok = false; await cache.refreshIfStale();
	assert.strictEqual(cache.peek().counts.get('a'), 1);
});

test('html: strict CSP with nonce, no external resources, no HTML injection paths, parses', () => {
	const html = renderSkillsHtml({ nonce: 'abc123', cspSource: 'vscode-resource:' });
	assert.match(html, /Content-Security-Policy[^>]*default-src 'none'/);
	assert.match(html, /script-src 'nonce-abc123'/);
	assert.match(html, /<style nonce="abc123">/);
	assert.ok(!/(src|href)=["']https?:/.test(html));
	assert.ok(!/https?:\/\//.test(JS.replace('http://www.w3.org/2000/svg', '')));
	assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(JS));
	assert.doesNotThrow(() => new vm.Script(JS));
	assert.match(JS, /prefers-reduced-motion|inert/);
	assert.match(html, /prefers-reduced-motion: reduce/);
});

test('stripMarkdown: emphasis and code markers go, snake_case and file names stay', () => {
	assert.strictEqual(stripMarkdown('**14:00 · 20 min** · 👀 Look at `code` and *this* and __that__'), '14:00 · 20 min · 👀 Look at code and this and that');
	assert.strictEqual(stripMarkdown('keep snake_case and my_file_name.md and 2 * 3 * 4'), 'keep snake_case and my_file_name.md and 2 * 3 * 4');
	assert.strictEqual(stripMarkdown('cut off **bold te'), 'cut off bold te');
	assert.strictEqual(stripMarkdown('a `half'), 'a half');
	assert.strictEqual(stripMarkdown('[Plan](http://x.y) and ~~old~~'), 'Plan and old');
	assert.strictEqual(stripMarkdown(''), '');
	assert.strictEqual(parseTask('**14:00 · 20 min** · 👀 Look at `x`').text, '👀 Look at x');
});
