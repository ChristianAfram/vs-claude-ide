'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('./helpers/tmp');
const { buildBoard } = require('../src/data/tasks');
const { buildHome } = require('../src/data/home');
const { renderShell } = require('../src/ui/glassStyles');
const { createHandler } = require('../src/focus/handler');

const tmp = () => T.tmp('vsc-integ-');
const vaultWith = body => { const v = tmp(); fs.mkdirSync(path.join(v, 'Today'), { recursive: true }); fs.writeFileSync(path.join(v, 'Today', 'Mon.md'), body); return v; };

test('claimed tasks get the chip flag, only while open and only for the same file and text', () => {
	const v = vaultWith('- [ ] Write the offer for the florist\n- [ ] Other thing\n- [x] Write the offer for the florist, done\n');
	const claims = [{ vaultFile: 'Today/Mon.md', text: 'Write the offer for the florist', jobId: 'a' }];
	const m = buildBoard({ vaultDir: v, claims });
	const all = m.open.flatMap(g => g.tasks);
	assert.deepStrictEqual(all.map(t => [t.text.slice(0, 5), t.claimed]), [['Write', true], ['Other', false]]);
	assert.strictEqual(buildBoard({ vaultDir: v, claims: [{ ...claims[0], vaultFile: 'Other.md' }] }).open[0].tasks[0].claimed, false);
	assert.strictEqual(buildBoard({ vaultDir: v }).sounds, true);
	assert.strictEqual(buildBoard({ vaultDir: v, sounds: false }).sounds, false);
});

test('Home model has the four tool cards and never throws on an empty home', () => {
	const m = buildHome({ claudeDir: path.join(tmp(), '.claude'), vaultDir: tmp() });
	assert.ok(m.tools && m.tools.focus && m.tools.away && m.tools.radar);
	assert.strictEqual(m.tools.away.review, 0);
});

test('every page shell carries the crab and the sound runtime, without inline styles in the markup', () => {
	const html = renderShell({ nonce: 'n', js: '' });
	assert.ok(html.includes('VSC_CRAB') && html.includes('VSC_SOUND') && html.includes('vcrab-svg'));
	assert.ok(!/<[a-z]+[^>]*\sstyle="/.test(html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '')));
});

test('the crab never ships in the Graphite Glass pack', () => {
	const pack = path.join(__dirname, '..', '..', 'graphite-glass');
	if (!fs.existsSync(pack)) { return; }
	const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
	for (const f of walk(pack)) { assert.ok(!/crab/i.test(f) && !/vcrab/.test(fs.readFileSync(f, 'utf8').slice(0, 200000)), f); }
});

test('Focus Done reports the ticked line through env.onTicked', async () => {
	const v = vaultWith('- [ ] **14:00 · 20 min** one task\n');
	fs.renameSync(path.join(v, 'Today', 'Mon.md'), path.join(v, 'Plan 2026-12-04.md'));
	const ticked = [];
	const h = createHandler({ home: tmp(), vaultPath: v, now: () => new Date(2026, 11, 4, 10, 0).getTime(), onTicked: t => ticked.push(t) });
	const m = (await h.message({ type: 'ready' })).reply.model;
	assert.strictEqual(m.state, 'task');
	const r = await h.message({ type: 'done', id: m.task.id });
	assert.strictEqual(r.reply.ok, true);
	assert.strictEqual(ticked.length, 1);
	assert.ok(ticked[0].path.endsWith('Plan 2026-12-04.md') && ticked[0].body.includes('one task'));
	h.dispose();
});

test('Away stays locked by default: the Home tile does not read jobs and the locked page says why', () => {
	const m = buildHome({ claudeDir: path.join(tmp(), '.claude'), vaultDir: tmp() });
	assert.strictEqual(m.tools.away.locked, true);
	const { renderLockedHtml } = require('../src/ui/lockedScreen');
	assert.ok(renderLockedHtml({ nonce: 'n' }).includes('Away opens after its safety review'));
	assert.strictEqual(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).contributes.configuration.properties['vsClaude.away.enabled'].default, false);
	assert.ok(!buildHome({ claudeDir: path.join(tmp(), '.claude'), vaultDir: tmp(), awayEnabled: true, awaySupportFn: () => ({ supported: true, reason: '' }) }).tools.away.locked);
});

test('crab-buddy port: every take renders, nothing inline, notice and licence kept, tools map to moods', () => {
	const art = require('../src/ui/clawd/art');
	const moods = require('../src/ui/clawd/moods');
	let n = 0;
	for (const m of Object.keys(moods.MEANING)) {
		for (let t = 0; t < moods.takes(m); t++) {
			const svg = art.crabArt(m, t);
			assert.ok(svg.startsWith('<svg') && svg.includes('</svg>') && !/\sstyle=/.test(svg), `${m}${t}`);
			n++;
		}
	}
	assert.strictEqual(n, 122);
	for (const s of ['friday', 'weekend', 'sundayNight']) { for (let t = 4; t <= 10; t++) { assert.ok(art.crabArt('idle', t, s).includes('<svg')); } }
	assert.ok(art.crabImage('doze', 0, { still: true }).startsWith('data:image/svg+xml'));
	assert.deepStrictEqual(['Read', 'Edit', 'Write', 'WebFetch', 'Task', 'AskUserQuestion'].map(x => moods.classify(x)), ['read', 'build', 'build', 'web', 'sub', 'ask']);
	assert.strictEqual(moods.classify('Bash', 'npm test'), 'test');
	assert.strictEqual(moods.classify('Bash', 'ls -la'), 'read');
	assert.strictEqual(moods.season(new Date(2026, 11, 24, 12).getTime()), 'christmas');
	const root = path.join(__dirname, '..');
	const notice = fs.readFileSync(path.join(root, 'THIRD_PARTY_NOTICES'), 'utf8');
	assert.ok(notice.includes('MIT License') && notice.includes('Copyright (c) 2026 pvjbuilds'));
	for (const f of ['art.js', 'moods.js']) { assert.ok(fs.readFileSync(path.join(root, 'src/ui/clawd', f), 'utf8').includes('Copyright (c) 2026 pvjbuilds')); }
	assert.ok(!fs.existsSync(path.join(root, '..', 'graphite-glass', 'src', 'ui', 'clawd')));
});
