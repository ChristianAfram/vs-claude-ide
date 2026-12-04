'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { parseMarkdown, buildKnowledgeModel, resolveKnowledge, listKnowledgeFiles, dateText } = require('../src/data/knowledge');
const { renderKnowledgeHtml, JS } = require('../src/knowledge/knowledgeHtml');

const tmp = p => fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), p));
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };

function makeClaude() {
	const c = tmp('know-');
	write(path.join(c, 'knowledge/business.md'), '# Business\n\nWe build **websites** for clients. Second sentence.\n\nMore.\n\n## Pricing\nThree packages, `fixed` price.\n\n### Terms\nPay half first.\n\n## Market\nNL and DE.\n');
	write(path.join(c, 'knowledge/seo/01-google.md'), 'no heading here, just text.\n');
	write(path.join(c, 'knowledge/seo/secret-notes.md'), '# Hidden\n');
	write(path.join(c, 'knowledge/seo/readme.txt'), 'not markdown');
	write(path.join(c, 'knowledge/framer/deep/a.md'), '---\ntitle: x\n---\n# Deep\nBody\n');
	return c;
}

test('parseMarkdown: title, summary, chapters with lines and previews', () => {
	const p = parseMarkdown('# Business\n\nWe build **websites** for clients.\n\n## Pricing\nThree packages.\n\n### Terms\nPay half.\n', 'x');
	assert.strictEqual(p.title, 'Business');
	assert.strictEqual(p.summary, 'We build websites for clients.');
	assert.deepStrictEqual(p.chapters.map(c => [c.level, c.title, c.line]), [[2, 'Pricing', 5], [3, 'Terms', 8]]);
	assert.strictEqual(p.chapters[0].text, 'Three packages.');
});

test('parseMarkdown: headings in code fences are ignored, front matter skipped, fallback title', () => {
	const p = parseMarkdown('---\na: b\n---\nIntro line\n\n```\n## not a chapter\n```\n## Real\ntext\n', 'fallback');
	assert.strictEqual(p.title, 'fallback');
	assert.deepStrictEqual(p.chapters.map(c => c.title), ['Real']);
	assert.strictEqual(p.summary, 'Intro line');
});

test('parseMarkdown: chapter text is capped at 300 characters', () => {
	const p = parseMarkdown('# T\n## C\n' + 'word '.repeat(200), 'x');
	assert.ok(p.chapters[0].text.length <= 300);
});

test('model: folders become topics, secrets and non-md skipped, counts and reading time', () => {
	const m = buildKnowledgeModel({ claudeDir: makeClaude(), now: Date.now() });
	assert.strictEqual(m.ok, true);
	assert.strictEqual(m.total, 3);
	assert.deepStrictEqual(m.topics.map(t => t.id), ['_root', 'framer', 'seo']);
	assert.strictEqual(m.topics[0].label, 'Core');
	const b = m.topics[0].files[0];
	assert.strictEqual(b.title, 'Business');
	assert.strictEqual(b.chapterCount, 2);
	assert.strictEqual(b.readMin, 1);
	assert.ok(b.changed);
	assert.strictEqual(m.topics[2].files[0].title, '01-google');
	assert.strictEqual(m.topics[1].files[0].id, 'framer/deep/a.md');
	assert.ok(m.newest);
});

test('model: missing folder gives a calm empty model', () => {
	const m = buildKnowledgeModel({ claudeDir: '/nonexistent-claude-dir' });
	assert.strictEqual(m.ok, false);
	assert.strictEqual(m.total, 0);
	assert.ok(m.message);
});

test('resolveKnowledge accepts only ids that exist', () => {
	const c = makeClaude();
	assert.ok(resolveKnowledge(c, 'business.md').path.endsWith('business.md'));
	assert.strictEqual(resolveKnowledge(c, '../knowledge/business.md'), undefined);
	assert.strictEqual(resolveKnowledge(c, 'seo/secret-notes.md'), undefined);
	assert.strictEqual(resolveKnowledge(c, 5), undefined);
	assert.strictEqual(listKnowledgeFiles(c).length, 3);
});

test('dateText: month and day, year only when not this year', () => {
	const now = new Date(2026, 11, 4).getTime();
	assert.strictEqual(dateText(new Date(2026, 10, 30).getTime(), now), 'Nov 30');
	assert.strictEqual(dateText(new Date(2025, 0, 2).getTime(), now), 'Jan 2 2025');
});

test('page: strict CSP, script compiles, no innerHTML, only id and line sent back', () => {
	const html = renderKnowledgeHtml({ nonce: 'abc123' });
	assert.match(html, /script-src 'nonce-abc123'/);
	assert.match(html, /default-src 'none'/);
	assert.doesNotThrow(() => new vm.Script(JS));
	assert.ok(!/innerHTML|insertAdjacentHTML|eval\(/.test(JS));
	assert.match(JS, /type: 'open', id: id, line/);
	assert.match(JS, /type: 'preview'/);
});

test('real library (if present) indexes with small chapter text', () => {
	const dir = path.join(os.homedir(), '.claude');
	if (!fs.existsSync(path.join(dir, 'knowledge'))) { return; }
	const m = buildKnowledgeModel({ claudeDir: dir });
	assert.ok(m.total > 0);
	for (const t of m.topics) { for (const f of t.files) { for (const c of f.chapters) { assert.ok(c.text.length <= 300); } } }
});
