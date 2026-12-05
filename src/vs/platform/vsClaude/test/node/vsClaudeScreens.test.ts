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
import { IVsClaudeScreenReply } from '../../common/vsClaude.js';
import { VsClaudeService } from '../../node/vsClaudeService.js';
import { createScreenHost } from '../../node/vsClaudeScreens.js';

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..', '..', '..', '..', '..');

suite('VsClaudeService screens (real extension modules, temp folders)', function () {

	const store = ensureNoDisposablesAreLeakedInTestSuite();

	let tmp: string;
	setup(function () {
		if (!fs.existsSync(join(REPO_ROOT, 'extensions', 'vs-claude-cockpit', 'src'))) { return this.skip(); }
		tmp = fs.mkdtempSync(join(os.tmpdir(), 'vsclaude-screens-'));
	});
	// The temp folders are small and left to the OS temp cleaning: no delete calls in this test.

	test('every screen page renders with the nonce', async () => {
		const service = new VsClaudeService(REPO_ROOT);
		for (const screen of ['skills', 'tasks', 'sessions', 'memory', 'knowledge', 'usage'] as const) {
			const html = await service.getScreenHtml(screen, 'n0nce', 'https://csp.test', 'rich');
			assert.ok(html.startsWith('<!DOCTYPE html>') && html.includes('nonce-n0nce'), screen);
		}
	});

	test('tasks: ticking writes exactly one byte, and only a note from the last model', async () => {
		const vault = join(tmp, 'vault');
		fs.mkdirSync(vault);
		const note = join(vault, 'Plan.md');
		const before = '# Plan\n\n- [ ] write the thing\n- [ ] second\n';
		fs.writeFileSync(note, before);
		const service = new VsClaudeService(REPO_ROOT);
		const replies: IVsClaudeScreenReply[] = [];
		store.add(service.onDidScreenReply(r => replies.push(r)));
		const settings = { claudeDir: join(tmp, 'claude'), vaultDir: vault };

		await service.screenMessage('i1', 'tasks', { type: 'ready' }, settings);
		const model = replies.find(r => (r.message as { type: string }).type === 'model')!.message as { model: unknown };
		const text = JSON.stringify(model);
		assert.ok(text.includes('write the thing'));

		// an id the model did not list is refused and nothing changes
		await service.screenMessage('i1', 'tasks', { type: 'toggle', id: 'x', path: join(tmp, 'other.md'), line: 2, raw: '- [ ] write the thing', done: true }, settings);
		assert.strictEqual(fs.readFileSync(note, 'utf8'), before);

		const actions = await service.screenMessage('i1', 'tasks', { type: 'toggle', id: 'x', path: note, line: 2, raw: '- [ ] write the thing', done: true }, settings);
		const after = fs.readFileSync(note, 'utf8');
		assert.strictEqual(after, before.replace('- [ ] write', '- [x] write'));
		assert.deepStrictEqual(actions.map(a => a.kind), ['ticks']);
		await service.screenClosed('i1');
	});

	test('sessions copy and open actions come only for ids in the last model', async () => {
		const service = new VsClaudeService(REPO_ROOT);
		const settings = { claudeDir: join(tmp, 'claude') };
		assert.deepStrictEqual(await service.screenMessage('i2', 'sessions', { type: 'copyResume', id: 'nope' }, settings), []);
		await service.screenClosed('i2');
	});

	test('radar, away, focus and brain pages render', async () => {
		const service = new VsClaudeService(REPO_ROOT);
		for (const screen of ['radar', 'away', 'focus', 'brain'] as const) {
			const html = await service.getScreenHtml(screen, 'n0nce', 'https://csp.test', 'rich');
			assert.ok(html.startsWith('<!DOCTYPE html>') && html.includes('nonce-n0nce') && html.includes('VSC_CRAB'), screen);
		}
	});

	test('focus (generic handler host): model, Done ticks one byte and reports the tick; a foreign id changes nothing', async () => {
		const vault = join(tmp, 'vault');
		fs.mkdirSync(vault);
		const note = join(vault, 'Plan 2026-12-04.md');
		const before = '# Plan\n\n- [ ] only task\n';
		fs.writeFileSync(note, before);
		const service = new VsClaudeService(REPO_ROOT);
		const replies: IVsClaudeScreenReply[] = [];
		store.add(service.onDidScreenReply(r => replies.push(r)));
		const settings = { claudeDir: join(tmp, 'claude'), vaultDir: vault, ticks: [], sounds: false };

		await service.screenMessage('f1', 'focus', { type: 'ready' }, settings);
		const m = (replies.find(r => (r.message as { type: string }).type === 'model')!.message as { model: { state: string; sounds: boolean; task: { id: string } } }).model;
		assert.strictEqual(m.state, 'task');
		assert.strictEqual(m.sounds, false);

		assert.deepStrictEqual(await service.screenMessage('f1', 'focus', { type: 'done', id: 'not-an-id' }, settings), []);
		assert.strictEqual(fs.readFileSync(note, 'utf8'), before);

		const actions = await service.screenMessage('f1', 'focus', { type: 'done', id: m.task.id }, settings);
		assert.strictEqual(fs.readFileSync(note, 'utf8'), before.replace('- [ ] only', '- [x] only'));
		const ticks = actions.find(a => a.kind === 'ticks') as { items: readonly { path: string; body: string }[] } | undefined;
		assert.ok(ticks && ticks.items.length === 1 && ticks.items[0].path === note);
		await service.screenClosed('f1');
	});


	test('brain: a session action outside the projects folder is dropped', async () => {
		const service = new VsClaudeService(REPO_ROOT);
		const settings = { claudeDir: join(tmp, 'claude'), vaultDir: join(tmp, 'vault') };
		// an unknown id yields a notify at most, never a session or an open
		const actions = await service.screenMessage('b1', 'brain', { type: 'open', id: '../../etc/passwd' }, settings);
		assert.ok(actions.every(a => a.kind === 'notify'));
		await service.screenClosed('b1');
	});

	test('away is locked while vsClaude.away.enabled is false: create, start, kick, keep, drop and the rest are refused by the host', async () => {
		const service = new VsClaudeService(REPO_ROOT);
		const replies: IVsClaudeScreenReply[] = [];
		store.add(service.onDidScreenReply(r => replies.push(r)));
		for (const settings of [{ claudeDir: join(tmp, 'claude'), vaultDir: join(tmp, 'vault') }, { claudeDir: join(tmp, 'claude'), vaultDir: join(tmp, 'vault'), awayEnabled: false }]) {
			for (const type of ['ready', 'add', 'create', 'start', 'kick', 'runNow', 'setting', 'keep', 'drop', 'stop']) {
				assert.deepStrictEqual(await service.screenMessage('a1', 'away', { type, id: 'x', title: 't', prompt: 'p', value: true }, settings), [], type);
			}
		}
		assert.deepStrictEqual(replies, []);
		assert.ok(!fs.existsSync(join(tmp, 'claude')));
		const locked = await service.getScreenHtml('away', 'n0nce', 'https://csp.test', 'rich');
		assert.ok(locked.includes('Away opens after its safety review'));
		await service.screenClosed('a1');
	});

	test('focus: the claude call is wrapped in systemd-run only when hostCaps finds it; without it (or without hostCaps) it runs unwrapped', async () => {
		const wraps: unknown[] = [];
		for (const caps of [() => ['systemd-run', '--user', '--scope', '--'], () => [], undefined]) {
			const load = (...parts: string[]): unknown => {
				const file = parts.join('/');
				if (file === 'data/util.js') { return { expandHome: (p: string) => p }; }
				if (file === 'data/hostCaps.js') { if (!caps) { throw new Error('no hostCaps'); } return { memoryScope: caps }; }
				if (file === 'focus/handler.js') { return { createHandler: (env: { wrap: unknown }) => { wraps.push(env.wrap); return { message: async () => ({}), dispose: () => { } }; } }; }
				throw new Error(`unexpected load ${file}`);
			};
			const host = createScreenHost('focus', load, () => { });
			await host.handle({ type: 'ready' }, {});
			host.dispose();
		}
		assert.deepStrictEqual(wraps, [['systemd-run', '--user', '--scope', '--'], [], []]);
	});
});
