'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('manifest has the required fields and files exist', () => {
	assert.strictEqual(pkg.main, './src/extension.js');
	assert.match(pkg.engines.vscode, /^\^1\.94\.0$/);
	assert.ok(fs.existsSync(path.join(root, pkg.main)));
	assert.ok(fs.existsSync(path.join(root, pkg.contributes.viewsContainers.activitybar[0].icon)));
	assert.ok(!pkg.dependencies);
});

test('four views in one container, ids per contract', () => {
	assert.strictEqual(pkg.contributes.viewsContainers.activitybar[0].id, 'vsClaude');
	assert.deepStrictEqual(pkg.contributes.views.vsClaude.map(v => v.id), ['vsClaude.brain', 'vsClaude.work', 'vsClaude.sessions', 'vsClaude.usage']);
});

test('every menu command is declared and every command is implemented', () => {
	const declared = new Set(pkg.contributes.commands.map(c => c.command));
	for (const list of Object.values(pkg.contributes.menus)) { for (const m of list) { assert.ok(declared.has(m.command), m.command); } }
	const src = fs.readFileSync(path.join(root, pkg.main), 'utf8') + fs.readFileSync(path.join(root, 'src/live/register.js'), 'utf8');
	for (const c of declared) { assert.ok(src.includes(`'${c}'`), `not registered: ${c}`); }
});

test('configuration and defaults per contract', () => {
	assert.deepStrictEqual(Object.keys(pkg.contributes.configuration.properties).sort(), ['vsClaude.away.enabled', 'vsClaude.checkForUpdates', 'vsClaude.claudeDir', 'vsClaude.graphPath', 'vsClaude.live.enabled', 'vsClaude.live.speed', 'vsClaude.sounds', 'vsClaude.usage.poll', 'vsClaude.userName', 'vsClaude.vaultPath']);
	assert.deepStrictEqual(pkg.contributes.configurationDefaults, {
		'chat.disableAIFeatures': true, 'chat.commandCenter.enabled': false, 'claudeCode.preferredLocation': 'sidebar', 'workbench.startupEditor': 'none', 'workbench.colorTheme': 'Claude Classic Dark', 'workbench.secondarySideBar.defaultVisibility': 'visible',
	});
});

test('the extension never writes except through appendTask', () => {
	const files = [path.join(root, 'src/extension.js'), ...fs.readdirSync(path.join(root, 'src/data')).map(f => path.join(root, 'src/data', f))];
	for (const f of files) {
		const src = fs.readFileSync(f, 'utf8');
		const writes = src.match(/writeFile|appendFile|unlink|rmSync|rename|mkdirSync|copyFile/g) || [];
		if (!WRITERS[path.basename(f)]) { assert.deepStrictEqual(writes, [], f); }
	}
});

// The only files that may write, and why (docs/ARCHITECTURE.md, allowed writes). Everything else in src/ must stay read-only.
const WRITERS = {
	'vault.js': 'allowed write 1: append a task line',
	'taskWrite.js': 'allowed write 2: tick one byte in place',
	'away.js': 'allowed write 4: job store under ~/.claude/away (temp + rename, 0600)',
	'awayEnable.js': 'allowed write 4: the runner enabled record ~/.claude/away/enabled, written while vsClaude.away.enabled is true and removed when false',
	'usagePoll.js': 'allowed write 5: <claudeDir>/usage/latest.json, log.csv and poll-status.txt (the same files bin/vsc-statusline.js writes), 0600, temp + rename for latest.json',
	'awayClean.js': 'allowed write 4: Drop removes jobs/<id>/ (checked path, never through a link, never outside the store)',
	'awayRun.js': 'allowed write 4: worktrees, job folders, Keep (merge) and Drop, only under ~/.claude/away and the job project\'s away/<id> branch',
};

test('away writers stay inside their lane: no other src/away file writes, and the write paths all come from the away store', () => {
	for (const f of fs.readdirSync(path.join(root, 'src/away'))) {
		const src = fs.readFileSync(path.join(root, 'src/away', f), 'utf8');
		const writes = src.match(/writeFile|appendFile|unlink|rmSync|rename|mkdirSync|copyFile/g) || [];
		if (f !== 'framerGuard.js') { assert.deepStrictEqual(writes, [], f); }   // framerGuard writes one file inside the job folder it is given
	}
	const run = fs.readFileSync(path.join(root, 'src/data/awayRun.js'), 'utf8');
	assert.ok(!/(?:writeFileSync|renameSync|rmSync|unlinkSync|appendFileSync|copyFileSync)\(\s*(?:path\.join\(home|process\.env)/.test(run), 'awayRun never writes to a path built straight from home');
	assert.ok(!/rmSync|unlinkSync/.test(run + fs.readFileSync(path.join(root, 'src/data/away.js'), 'utf8')), 'the away modules delete nothing with fs: Drop goes through git worktree remove, or the checked remover in awayClean');
});

test('taskWrite is the only other writer: in place, one byte, no temp file and no rename', () => {
	const src = fs.readFileSync(path.join(root, 'src/data/taskWrite.js'), 'utf8');
	assert.match(src, /'r\+'/);
	assert.match(src, /fsyncSync/);
	assert.ok(!/renameSync|rmSync|unlinkSync|writeFileSync|appendFile|copyFile|mkdirSync/.test(src));
	for (const f of fs.readdirSync(path.join(root, 'src/tasks'))) { assert.ok(!/writeFile|rename|appendFile|unlink/.test(fs.readFileSync(path.join(root, 'src/tasks', f), 'utf8')), f); }
	assert.deepStrictEqual(pkg.capabilities.untrustedWorkspaces, { supported: 'limited', restrictedConfigurations: ['vsClaude.claudeDir', 'vsClaude.vaultPath', 'vsClaude.graphPath', 'vsClaude.away.enabled'] });
});

test('tasks board command and menu entry exist', () => {
	assert.ok(pkg.contributes.commands.some(c => c.command === 'vsClaude.openTasks'));
	assert.ok(pkg.contributes.menus['view/title'].some(m => m.command === 'vsClaude.openTasks' && m.when === 'view == vsClaude.work'));
});

test('sessions browser command, title button and Home message are wired', () => {
	assert.ok(pkg.contributes.commands.some(c => c.command === 'vsClaude.openSessions'));
	assert.ok(pkg.contributes.menus['view/title'].some(m => m.command === 'vsClaude.openSessions' && m.when === 'view == vsClaude.sessions'));
	const src = fs.readFileSync(path.join(root, pkg.main), 'utf8');
	assert.ok(src.includes("case 'openSessions'"));
	assert.ok(src.includes('createTerminal({ name: plan.name, cwd: plan.cwd })'));
});

test('extension.js parses', () => {
	new (require('vm').Script)(fs.readFileSync(path.join(root, pkg.main), 'utf8'));
});

test('path and enable settings cannot come from a workspace: application scope and restricted', () => {
	for (const k of ['vsClaude.claudeDir', 'vsClaude.vaultPath', 'vsClaude.graphPath', 'vsClaude.away.enabled']) {
		const p = pkg.contributes.configuration.properties[k];
		assert.strictEqual(p.scope, 'application', k); assert.strictEqual(p.restricted, true, k);
		assert.ok(pkg.capabilities.untrustedWorkspaces.restrictedConfigurations.includes(k), k);
	}
});
