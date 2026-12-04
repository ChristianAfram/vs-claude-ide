'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const T = require('./helpers/tmp');
const { settingsPaths, stripJsonc, readSetting } = require('../src/data/appSettings');

const BIN = path.join(__dirname, '..', 'bin', 'vsc-task.js');

test('settingsPaths: one per OS, VSC_SETTINGS_FILE wins', () => {
	const home = path.join('h', 'u');
	assert.deepStrictEqual(settingsPaths({ env: {}, platform: 'linux', home }), [path.join(home, '.config', 'VS Claude', 'User', 'settings.json')]);
	assert.deepStrictEqual(settingsPaths({ env: { XDG_CONFIG_HOME: path.join('x', 'cfg') }, platform: 'linux', home }), [path.join('x', 'cfg', 'VS Claude', 'User', 'settings.json')]);
	assert.deepStrictEqual(settingsPaths({ env: {}, platform: 'darwin', home }), [path.join(home, 'Library', 'Application Support', 'VS Claude', 'User', 'settings.json')]);
	assert.deepStrictEqual(settingsPaths({ env: { APPDATA: path.join('a', 'Roaming') }, platform: 'win32', home }), [path.join('a', 'Roaming', 'VS Claude', 'User', 'settings.json')]);
	assert.deepStrictEqual(settingsPaths({ env: { VSC_SETTINGS_FILE: 'f.json' }, platform: 'linux', home }), ['f.json']);
});

test('stripJsonc: comments and trailing commas go, strings stay', () => {
	const text = '﻿{\n // note\n "a": "http://x/*not a comment*/", /* c */\n "b": [1, 2,],\n "c": "q\\"//",\n}';
	assert.deepStrictEqual(JSON.parse(stripJsonc(text)), { a: 'http://x/*not a comment*/', b: [1, 2], c: 'q"//' });
});

test('readSetting: value, missing key, missing file, broken file', () => {
	const d = T.tmp('set-'), f = path.join(d, 'settings.json');
	const env = { VSC_SETTINGS_FILE: f };
	assert.strictEqual(readSetting('vsClaude.vaultPath', { env }), undefined);
	fs.writeFileSync(f, '{ // c\n "vsClaude.vaultPath": "/n/notes", "other": 1, }');
	assert.strictEqual(readSetting('vsClaude.vaultPath', { env }), '/n/notes');
	assert.strictEqual(readSetting('nope', { env }), undefined);
	fs.writeFileSync(f, '{ broken');
	assert.strictEqual(readSetting('vsClaude.vaultPath', { env }), undefined);
});

test('vsc-task finds the vault: VSC_VAULT first, then the vsClaude.vaultPath setting, then ~/Notes', () => {
	const d = T.tmp('vault-order-');
	const fromEnv = path.join(d, 'env'), fromSetting = path.join(d, 'setting'), home = path.join(d, 'home');
	for (const p of [fromEnv, fromSetting, path.join(home, 'Notes')]) { fs.mkdirSync(p, { recursive: true }); }
	const settings = path.join(d, 'settings.json');
	fs.writeFileSync(settings, JSON.stringify({ 'vsClaude.vaultPath': fromSetting }));
	const base = { PATH: process.env.PATH, VSC_SETTINGS_FILE: settings, HOME: home, USERPROFILE: home };
	const run = env => spawnSync(process.execPath, [BIN, 'add', 'x'], { env: { ...base, ...env }, encoding: 'utf8' });
	assert.strictEqual(run({ VSC_VAULT: fromEnv }).status, 0);
	assert.ok(fs.existsSync(path.join(fromEnv, 'VS claude', 'Claude.md')) && !fs.existsSync(path.join(fromSetting, 'VS claude')));
	assert.strictEqual(run({}).status, 0);
	assert.ok(fs.existsSync(path.join(fromSetting, 'VS claude', 'Claude.md')) && !fs.existsSync(path.join(home, 'Notes', 'VS claude')));
	fs.writeFileSync(settings, '{}');
	assert.strictEqual(run({}).status, 0);
	assert.ok(fs.existsSync(path.join(home, 'Notes', 'VS claude', 'Claude.md')));
});
