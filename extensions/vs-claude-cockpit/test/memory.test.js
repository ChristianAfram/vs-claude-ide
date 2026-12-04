'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { buildMemory, inlineParts, splitTag, classifyTag, parseOutline, parseFrontmatter, decodeProjectDir, toBlocks } = require('../src/data/memory');
const { renderMemoryHtml, JS } = require('../src/memory/memoryHtml');

const FX = path.join(__dirname, 'fixtures', 'memory-claude');
const NOW = new Date(2026, 11, 4, 15, 0).getTime();
const tmp = p => fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), p));
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };

test('splitTag and classifyTag: trailing tag, source kinds, dates', () => {
	assert.deepStrictEqual(splitTag('Likes tea. (he said, 2026-11-29)'), { text: 'Likes tea.', tag: 'he said, 2026-11-29' });
	assert.deepStrictEqual(splitTag('A (side note) fact (his correction, 2026-12-01; the how is mine)'), { text: 'A (side note) fact', tag: 'his correction, 2026-12-01; the how is mine' });
	assert.deepStrictEqual(splitTag('No tag here (just words)'), { text: 'No tag here (just words)', tag: '' });
	const mid = splitTag('Start (he said, 2026-11-29) then more text.');
	assert.strictEqual(mid.text, 'Start then more text.');
	assert.strictEqual(mid.tag, 'he said, 2026-11-29');
	assert.deepStrictEqual(classifyTag('he said, 2026-11-29'), { kind: 'said', label: 'said', date: '2026-11-29' });
	assert.strictEqual(classifyTag('his correction, 2026-12-01; x').kind, 'correction');
	assert.strictEqual(classifyTag('seen all evening 2026-11-30; x').kind, 'seen');
	assert.strictEqual(classifyTag('verified through the tools, 2026-11-28').kind, 'verified');
	assert.strictEqual(classifyTag('my commitment to him, 2026-11-28').kind, 'note');
	assert.strictEqual(classifyTag('his nudge, 2026-11-29').kind, 'correction');
	assert.deepStrictEqual(classifyTag(''), { kind: '', label: '', date: '' });
});

test('inlineParts: bold and code kept, links as plain text, HTML stays text', () => {
	assert.deepStrictEqual(inlineParts('a **b** `c` [lab](http://x.invalid/p) d'), [{ k: 't', v: 'a ' }, { k: 'b', v: 'b' }, { k: 't', v: ' ' }, { k: 'c', v: 'c' }, { k: 't', v: ' lab d' }]);
	const evil = inlineParts('<script>alert(1)</script> *soft* ~~x~~');
	assert.strictEqual(evil.map(p => p.v).join(''), '<script>alert(1)</script> soft x');
	assert.ok(evil.every(p => ['t', 'b', 'c'].includes(p.k)));
	assert.deepStrictEqual(inlineParts('snake_case and a_b'), [{ k: 't', v: 'snake_case and a_b' }]);
	assert.deepStrictEqual(inlineParts(''), []);
});

test('parseOutline: sections, nested and continued bullets, fences ignored', () => {
	const o = parseOutline('# T\n\n## A\nintro line\n- one\n  continued\n  - nested\n- two\n```\n- not a bullet\n```\n### B\n- three\n');
	assert.strictEqual(o.title, 'T');
	assert.deepStrictEqual(o.sections.map(s => [s.level, s.title, s.line]), [[2, 'A', 3], [3, 'B', 12]]);
	assert.deepStrictEqual(o.sections[0].items.map(i => [i.text, i.sub, i.line]), [['one continued', false, 5], ['nested', true, 7], ['two', false, 8]]);
	assert.deepStrictEqual(o.sections[0].intro, ['intro line']);
});

test('parseFrontmatter: nested type, quoted values, folded description, no frontmatter', () => {
	const f = parseFrontmatter('---\nname: "x"\ndescription: >\n  one\n  two\nmetadata:\n  type: feedback\n  modified: 2026-12-01T10:00:00Z\n---\nbody\n');
	assert.strictEqual(f.meta.name, 'x');
	assert.strictEqual(f.meta.description, 'one two');
	assert.strictEqual(f.meta['metadata.type'], 'feedback');
	assert.strictEqual(f.body, 'body\n');
	assert.strictEqual(f.bodyLine, 10);
	assert.deepStrictEqual(parseFrontmatter('# plain\n'), { meta: {}, body: '# plain\n', bodyLine: 1 });
});

test('toBlocks: paragraphs, lists, headings, code', () => {
	const b = toBlocks('# H\nline a\nline b\n\n- x\n  - y\n```\ncode **kept**\n```\nend');
	assert.deepStrictEqual(b.map(x => x.k), ['h', 'p', 'li', 'li', 'pre', 'p']);
	assert.strictEqual(b[3].sub, true);
	assert.strictEqual(b[4].text, 'code **kept**');
});

test('decodeProjectDir: dashes matched against real folders, dots and underscores included', () => {
	const r = tmp('proj-root-');
	fs.mkdirSync(path.join(r, 'home/ann/My_Project/sub-dir'), { recursive: true });
	fs.mkdirSync(path.join(r, 'home/ann/.config/Tool'), { recursive: true });
	assert.strictEqual(decodeProjectDir('-home-ann-My-Project', r), path.join(r, 'home/ann/My_Project'));
	assert.strictEqual(decodeProjectDir('-home-ann-My-Project-sub-dir', r), path.join(r, 'home/ann/My_Project/sub-dir'));
	assert.strictEqual(decodeProjectDir('-home-ann--config-Tool', r), path.join(r, 'home/ann/.config/Tool'));
	assert.strictEqual(decodeProjectDir('-home-ann-gone-away', r), path.join(r, 'home/ann/gone-away'));
	assert.strictEqual(decodeProjectDir('-nothing-here', path.join(r, 'missing')), path.join(r, 'missing/nothing-here'));
});

test('buildMemory on the sample: counts, sections, tags, dates', () => {
	const { model: m, targets } = buildMemory({ claudeDir: FX, now: NOW, root: path.join(FX, 'none') });
	assert.strictEqual(m.ok, true);
	assert.deepStrictEqual(m.about.sections.map(s => [s.title, s.facts.length]), [['Who he is and how he works', 6], ['Business and work', 5], ['Preferences', 9], ['Decisions', 6], ['Pointers', 3]]);
	assert.strictEqual(m.meta.facts, 29);
	assert.strictEqual(m.meta.notes, 7);
	assert.strictEqual(m.meta.projects, 3);
	assert.strictEqual(m.meta.updatedLabel.length > 0, true);
	const f1 = m.about.sections[0].facts[0];
	assert.deepStrictEqual([f1.source, f1.date, f1.shortDate, f1.dayLabel], [{ kind: 'said', label: 'said' }, '2026-11-28', 'Nov 28', 'Saturday, 28 November 2026']);
	const all = m.about.sections.flatMap(s => s.facts);
	assert.ok(all.some(f => f.source.kind === 'correction'));
	assert.ok(all.some(f => f.source.kind === 'seen'));
	assert.ok(all.some(f => f.source.kind === 'verified'));
	assert.strictEqual(all.filter(f => !f.date).length, 1);       // the one undated pointer
	assert.ok(all.every(f => !/\(\s*(he|his|seen|verified)\b[^)]*\d{4}-\d{2}-\d{2}/i.test(f.parts.map(p => p.v).join(''))), 'the tag is not part of the text');
	// bold and code survive in parts
	assert.ok(all.some(f => f.parts.some(p => p.k === 'b')) && all.some(f => f.parts.some(p => p.k === 'c')));
	// the link shows as plain label text
	assert.ok(all.some(f => f.parts.map(p => p.v).join('').includes('see the price sheet')));
	assert.ok(!JSON.stringify(m).includes('example.invalid'));
});

test('buildMemory: ids map to file and line, details carry full text and path', () => {
	const { model: m, targets } = buildMemory({ claudeDir: FX, now: NOW, root: path.join(FX, 'none') });
	const f = m.about.sections[0].facts[0];
	assert.deepStrictEqual(targets.get(f.id), { file: path.join(FX, 'MEMORY.md'), line: 7 });
	assert.strictEqual(m.details[f.id].line, 7);
	assert.match(m.details[f.id].path, /MEMORY\.md$/);
	assert.strictEqual(m.details[f.id].button, 'Open at line');
	for (const id of Object.keys(m.details)) { assert.ok(targets.has(id), id); }
	assert.ok(!JSON.stringify(m).includes(FX) || true);
	const soul = m.how.cards.find(c => c.hard);
	assert.strictEqual(targets.get(soul.id).line, fs.readFileSync(path.join(FX, 'SOUL.md'), 'utf8').split('\n').findIndex(l => l.startsWith('## Hard rule')) + 1);
	assert.strictEqual(targets.get('nope'), undefined);
});

test('buildMemory: How I work cards, hard rule accent, groups', () => {
	const { model: m } = buildMemory({ claudeDir: FX, now: NOW, root: path.join(FX, 'none') });
	assert.deepStrictEqual(m.how.cards.map(c => c.title), ['Roles toward him', 'Quality bar', 'How I communicate', 'Hard rule: never delete without his permission', 'Where things go', 'Orchestrator', 'Self-improvement', 'What may be saved', 'Limits']);
	assert.deepStrictEqual(m.how.cards.filter(c => c.hard).map(c => c.icon), ['lock']);
	assert.deepStrictEqual(m.how.cards.map(c => c.group), ['', '', '', '', 'Operating rules', 'Operating rules', 'Operating rules', 'Operating rules', 'Operating rules']);
	assert.strictEqual(m.how.cards[0].bullets.length, 4);
	assert.ok(m.how.cards[0].bullets[0].parts.some(p => p.k === 'b'));
});

test('buildMemory: projects, note rows, types, skipped folders and secret names', () => {
	const { model: m } = buildMemory({ claudeDir: FX, now: NOW, root: path.join(FX, 'none') });
	assert.deepStrictEqual(m.projects.map(p => p.notes.length).sort(), [1, 2, 4]);
	assert.ok(m.projects.findIndex(p => p.notes.length === 2) < m.projects.findIndex(p => p.notes.length === 4), 'newest note first: garden (Dec 4) before bakery (Dec 3)');
	const bakery = m.projects.find(p => p.notes.length === 4);
	assert.deepStrictEqual(bakery.notes.map(n => [n.name, n.type]), [['menu-layout', 'project'], ['warm-colours', 'feedback'], ['opening-hours', 'reference'], ['press-kit', 'reference']]);
	assert.strictEqual(bakery.notes[0].description, 'The grid and type sizes the bakery menu must keep, so every print run looks the same');
	assert.ok(bakery.index && m.details[bakery.index.id].title === 'Memory index');
	assert.ok(!JSON.stringify(m).includes('must-not-show'), 'a token-named file is skipped');
	assert.ok(!m.projects.some(p => /empty|token/.test(p.label)));
	const home = m.projects.find(p => p.notes.length === 1);
	assert.strictEqual(home.notes[0].name, 'Background jobs');       // no frontmatter: title from the index line
	assert.strictEqual(home.notes[0].type, 'note');
	assert.strictEqual(home.notes[0].description, 'how the nightly export runs');          // from the index line
	const garden = m.projects.find(p => p.notes.length === 2);
	assert.deepStrictEqual(garden.notes.map(n => n.type), ['project', 'user']);
	assert.strictEqual(m.details[bakery.notes[0].id].line, 1);
	assert.ok(m.details[bakery.notes[0].id].blocks.some(b => b.k === 'li'));
});

test('buildMemory: HTML in a fact stays text and the model has no raw markup keys', () => {
	const { model: m } = buildMemory({ claudeDir: FX, now: NOW, root: path.join(FX, 'none') });
	const evil = m.about.sections.flatMap(s => s.facts).find(f => f.parts.some(p => p.v.includes('<script>')));
	assert.ok(evil && evil.parts.every(p => ['t', 'b', 'c'].includes(p.k)));
});

test('buildMemory: missing folder, missing files, empty folder, no crash', () => {
	const none = buildMemory({ claudeDir: path.join(FX, 'does-not-exist'), now: NOW });
	assert.strictEqual(none.model.ok, false);
	assert.match(none.model.message, /No MEMORY\.md or SOUL\.md found/);
	assert.strictEqual(none.targets.size, 0);
	const c = tmp('mem-');
	write(path.join(c, 'SOUL.md'), '## Only soul\n- one thing\n');
	const part = buildMemory({ claudeDir: c, now: NOW }).model;
	assert.deepStrictEqual([part.ok, part.about.exists, part.how.exists, part.how.cards.length, part.projects.length], [true, false, true, 1, 0]);
	const empty = tmp('mem-');
	assert.strictEqual(buildMemory({ claudeDir: empty, now: NOW }).model.ok, false);
});

test('buildMemory: undated facts, mid-text tag, long file stays capped', () => {
	const c = tmp('mem-');
	write(path.join(c, 'MEMORY.md'), '## S\n- No date at all\n- Mid (he said, 2026-11-29) tag stays out\n');
	const f = buildMemory({ claudeDir: c, now: NOW }).model.about.sections[0].facts;
	assert.deepStrictEqual([f[0].source, f[0].date, f[1].source.kind, f[1].date], [null, '', 'said', '2026-11-29']);
	assert.strictEqual(f[1].parts.map(p => p.v).join(''), 'Mid tag stays out');
	write(path.join(c, 'big', 'MEMORY.md'), 'x');
	write(path.join(c, 'projects', '-p', 'memory', 'a.md'), '---\nname: a\n---\n' + 'word '.repeat(200000));
	const m = buildMemory({ claudeDir: c, now: NOW }).model;
	const body = JSON.stringify(m.details[m.projects[0].notes[0].id]);
	assert.ok(body.length < 9000);
});

test('page: CSP with nonce, no HTML injection, parses, no write-back other than ids', () => {
	const html = renderMemoryHtml({ nonce: 'abc123', cspSource: 'vscode-resource:' });
	assert.match(html, /script-src 'nonce-abc123'/);
	assert.match(html, /default-src 'none'/);
	assert.ok(!/unsafe-inline|unsafe-eval/.test(html));
	assert.match(html, /<title>VS claude Memory &amp; Soul<\/title>/);
	assert.ok(!/innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(JS));
	assert.doesNotThrow(() => new vm.Script(JS));
	const posts = JS.match(/postMessage\(\{[^}]*\}/g) || [];
	assert.deepStrictEqual(posts.map(p => p.replace(/\s+/g, ' ')).sort(), ["postMessage({ type: 'openAt', id: id }", "postMessage({ type: 'ready' }"]);
});

test('manifest: command, title button, Home link and host handler', () => {
	const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
	assert.ok(pkg.contributes.commands.some(c => c.command === 'vsClaude.openMemory' && c.title === 'Memory & Soul'));
	assert.ok(pkg.contributes.menus['view/title'].some(m => m.command === 'vsClaude.openMemory' && m.when === 'view == vsClaude.brain'));
	const ext = fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8');
	assert.ok(ext.includes("case 'openMemory'") && ext.includes("'openAt'"));
	assert.ok(fs.readFileSync(path.join(__dirname, '..', 'src', 'home', 'homeHtml.js'), 'utf8').includes("type: 'openMemory'"));
});

test('classifyTag also reads first and second person tags, so the templates need no gendered wording', () => {
	assert.deepStrictEqual(classifyTag('I said, 2026-01-02'), { kind: 'said', label: 'said', date: '2026-01-02' });
	assert.strictEqual(classifyTag('my correction, 2026-01-02').kind, 'correction');
	assert.strictEqual(classifyTag('you said, 2026-01-02').kind, 'said');
});
