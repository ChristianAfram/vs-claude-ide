/*---------------------------------------------------------------------------------------------
 *  VS claude cockpit. Part of the VS claude fork (not upstream).
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import { join } from '../../../../base/common/path.js';
import { fileURLToPath } from 'url';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { VsClaudeService } from '../../node/vsClaudeService.js';

/** The repo root, found from this file's place in `out/vs/platform/vsClaude/test/node/` (the real extension modules live next to `out/`). */
const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..', '..', '..', '..', '..');

suite('VsClaudeService', () => {

	ensureNoDisposablesAreLeakedInTestSuite();

	test('passes settings through and maps empty strings to the module default', async () => {
		const calls: unknown[] = [];
		const service = new VsClaudeService('/app', () => ({ buildHome: (o: unknown) => { calls.push(o); return { ok: true }; } }));
		assert.deepStrictEqual(await service.getHomeModel({ claudeDir: '/c', vaultDir: '', graphPath: undefined }), { ok: true });
		assert.deepStrictEqual(calls, [{ claudeDir: '/c', vaultDir: undefined, graphPath: undefined, userName: undefined }]);
	});

	test('loads the modules from <appRoot>/extensions/vs-claude-cockpit/src', async () => {
		const requested: string[] = [];
		const service = new VsClaudeService('/app', file => { requested.push(file); return { renderHomeHtml: () => '<html>', resumeCommand: () => 'cmd' }; });
		await service.getHomeHtml('n', 'csp');
		await service.getResumeCommand('/p', 'id');
		assert.deepStrictEqual(requested, ['/app/extensions/vs-claude-cockpit/src/home/homeHtml.js', '/app/extensions/vs-claude-cockpit/src/data/sessions.js']);
	});

	test('the real, unchanged CommonJS modules load in this ESM process and build a model', async function () {
		const appRoot = REPO_ROOT;
		const src = join(appRoot, 'extensions', 'vs-claude-cockpit', 'src');
		if (!fs.existsSync(src)) {
			return this.skip();
		}
		const tmp = fs.mkdtempSync(join(os.tmpdir(), 'vsclaude-core-'));
		try {
			const service = new VsClaudeService(appRoot);
			const model = await service.getHomeModel({ claudeDir: join(tmp, 'claude'), vaultDir: join(tmp, 'vault') }) as { greeting: string; tasks: unknown[]; usage: { ok: boolean } };
			assert.ok(model.greeting.length > 0);
			assert.deepStrictEqual(model.tasks, []);
			assert.strictEqual(model.usage.ok, false);

			const html = await service.getHomeHtml('abc123', 'https://x.test');
			assert.ok(html.includes(`nonce-abc123`) && html.includes('https://x.test') && html.startsWith('<!DOCTYPE html>'));
			assert.ok((await service.getResumeCommand('/tmp/p', '11111111-2222-3333-4444-555555555555')).includes('11111111-2222-3333-4444-555555555555'));
		} finally {
			fs.rmSync(tmp, { recursive: true, force: true });
		}
	});

	suite('side view trees (real modules, temp folders)', function () {

		const appRoot = REPO_ROOT;
		let tmp: string;
		let service: VsClaudeService;

		setup(function () {
			if (!fs.existsSync(join(appRoot, 'extensions', 'vs-claude-cockpit', 'src'))) {
				return this.skip();
			}
			tmp = fs.mkdtempSync(join(os.tmpdir(), 'vsclaude-trees-'));
			service = new VsClaudeService(appRoot);
		});

		teardown(() => {
			if (tmp) { fs.rmSync(tmp, { recursive: true, force: true }); }
		});

		test('brain: groups with counts, soul as a leaf, folders for nested knowledge, empty text for missing groups', async () => {
			const claude = join(tmp, 'claude');
			fs.mkdirSync(join(claude, 'skills', 'alpha'), { recursive: true });
			fs.writeFileSync(join(claude, 'skills', 'alpha', 'SKILL.md'), '---\nname: alpha\ndescription: Does alpha things. More text.\n---\n');
			fs.mkdirSync(join(claude, 'knowledge', 'sub'), { recursive: true });
			fs.writeFileSync(join(claude, 'knowledge', 'sub', 'a.md'), 'x');
			fs.writeFileSync(join(claude, 'SOUL.md'), 's');
			const roots = await service.getBrainTree(claude);
			assert.deepStrictEqual(roots.map(r => r.id), ['group:soul', 'group:memory', 'group:skills', 'group:knowledge', 'group:agents', 'group:hooks']);
			const soul = roots[0];
			assert.strictEqual(soul.open?.path, join(claude, 'SOUL.md'));
			assert.strictEqual(soul.children, undefined);
			const skills = roots[2];
			assert.strictEqual(skills.description, '1');
			assert.strictEqual(skills.children?.[0].label, 'alpha');
			assert.strictEqual(skills.children?.[0].open?.path, join(claude, 'skills', 'alpha', 'SKILL.md'));
			const knowledge = roots[3].children![0];
			assert.strictEqual(knowledge.label, 'sub');
			assert.strictEqual(knowledge.children?.[0].label, 'a.md');
			assert.ok(roots[4].children?.[0].label.startsWith('No agents'));
			const ids = new Set<string>();
			const walk = (ns: readonly { id: string; children?: readonly never[] }[]) => ns.forEach(n => { assert.ok(!ids.has(n.id), `duplicate id ${n.id}`); ids.add(n.id); walk((n.children ?? []) as never); });
			walk(roots as never);
		});

		test('work: plans, open tasks with 0-based line, expanded folders', async () => {
			const vault = join(tmp, 'vault');
			fs.mkdirSync(vault, { recursive: true });
			fs.writeFileSync(join(vault, 'Plan today.md'), '# Plan\n- [ ] first **task**\n- [x] done\n');
			const roots = await service.getWorkTree(vault);
			assert.deepStrictEqual(roots.map(r => r.id), ['work:plans', 'work:tasks', 'work:timers']);
			assert.strictEqual(roots[0].children?.[0].label, 'Plan today');
			const group = roots[1].children![0];
			assert.strictEqual(roots[1].description, '1');
			assert.strictEqual(group.children?.[0].label, 'first task');
			assert.deepStrictEqual(group.children?.[0].open, { path: join(vault, 'Plan today.md'), line: 1 });
			assert.ok(roots.every(r => r.expanded));
		});

		test('sessions: a message when there are none, projects with session rows otherwise', async () => {
			const claude = join(tmp, 'claude');
			fs.mkdirSync(claude, { recursive: true });
			assert.strictEqual((await service.getSessionsTree(claude))[0].id, 'sessions:none');
			const dir = join(claude, 'projects', '-tmp-demo');
			fs.mkdirSync(dir, { recursive: true });
			const id = '11111111-2222-3333-4444-555555555555';
			fs.writeFileSync(join(dir, `${id}.jsonl`), JSON.stringify({ type: 'user', cwd: '/tmp/demo', timestamp: new Date().toISOString(), message: { role: 'user', content: 'hello there' } }) + '\n');
			const tree = await service.getSessionsTree(claude);
			assert.strictEqual(tree.length, 1);
			const s = tree[0].children![0];
			assert.strictEqual(s.session?.id, id);
			assert.strictEqual(s.session?.file, join(dir, `${id}.jsonl`));
		});

		test('usage: no data, then a status text and three rows', async () => {
			const claude = join(tmp, 'claude');
			fs.mkdirSync(join(claude, 'usage'), { recursive: true });
			const none = await service.getUsage(claude);
			assert.strictEqual(none.ok, false);
			assert.strictEqual(none.statusText, 'usage: no data');
			fs.writeFileSync(join(claude, 'usage', 'latest.json'), JSON.stringify({ five_hour_pct: 12, seven_day_pct: 34, at: Math.floor(Date.now() / 1000) }));
			const u = await service.getUsage(claude);
			assert.strictEqual(u.ok, true);
			assert.ok(u.statusText.startsWith('5h 12%'));
			assert.strictEqual(u.nodes.length, 3);
		});

		test('getPaths expands ~ and falls back to the defaults', async () => {
			const p = await service.getPaths('~/x', undefined);
			assert.strictEqual(p.claudeDir, join(os.homedir(), 'x'));
			assert.ok(p.vaultDir.startsWith(os.homedir()));
		});
	});
});
