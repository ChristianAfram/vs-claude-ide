'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createInstaller, cleanMessage } = require('../src/onboarding/installClaudeCode');
const W = require('../src/onboarding/welcomeState');
const { renderWelcomeHtml, JS } = require('../src/onboarding/welcomeHtml');

const ID = 'anthropic.claude-code';
const fast = { sleep: async () => { /* no real waiting */ }, waitVisibleMs: 1000, retryDelayMs: 0 };

test('installs from the gallery by id, reports installing then installed, and the extension must be visible afterwards', async () => {
	let visible = false; const calls = []; const seen = [];
	const inst = createInstaller({ id: ID, execute: async (cmd, id) => { calls.push([cmd, id]); visible = true; }, isInstalled: () => visible, onChange: () => seen.push(inst.state().status), ...fast });
	assert.deepStrictEqual(inst.state(), { status: 'idle', message: '' });
	await inst.start();
	assert.deepStrictEqual(calls, [['workbench.extensions.installExtension', ID]]);
	assert.deepStrictEqual(seen, ['installing', 'installed']);
	assert.strictEqual(inst.state().status, 'installed');
	await inst.start();                                              // already installed: no second install
	assert.strictEqual(calls.length, 1);
});

test('already installed at the start: nothing is run', async () => {
	let ran = false;
	const inst = createInstaller({ id: ID, execute: async () => { ran = true; }, isInstalled: () => true, ...fast });
	assert.strictEqual(inst.state().status, 'installed');
	await inst.start(); assert.strictEqual(ran, false);
});

test('a failing install is shown as failed with a clean one-line reason, and can be retried', async () => {
	let n = 0, visible = false;
	const inst = createInstaller({ id: ID, execute: async () => { if (++n <= 2) { throw new Error('Unable to find\n<extension> `x`'); } visible = true; }, isInstalled: () => visible, ...fast });
	await inst.start();
	assert.strictEqual(n, 2, 'one automatic retry, not more');
	assert.deepStrictEqual(inst.state(), { status: 'failed', message: 'Unable to find extension x' });
	await inst.start();
	assert.strictEqual(inst.state().status, 'installed');
});

test('a one-off error ("Cannot read the extension from ...") is retried once and then succeeds', async () => {
	let n = 0, visible = false;
	const inst = createInstaller({ id: ID, execute: async () => { if (++n === 1) { throw new Error('Cannot read the extension from /x/y'); } visible = true; }, isInstalled: () => visible, ...fast });
	await inst.start();
	assert.strictEqual(n, 2);
	assert.strictEqual(inst.state().status, 'installed');
});

test('when the first try failed but the extension landed anyway, no second install is started', async () => {
	let n = 0, visible = false;
	const inst = createInstaller({ id: ID, execute: async () => { n++; visible = true; throw new Error('late error'); }, isInstalled: () => visible, ...fast });
	await inst.start();
	assert.strictEqual(n, 1);
	assert.strictEqual(inst.state().status, 'installed');
});

test('another label names the other extension in the messages', async () => {
	const inst = createInstaller({ id: 'h1dr0n.claude-theme', label: 'the Claude themes', execute: async () => { /* ok */ }, isInstalled: () => false, ...fast });
	await inst.start();
	assert.match(inst.state().message, /the Claude themes is not visible yet/);
});

test('two starts at once run one install; a command that returns but never shows the extension fails with the reload hint', async () => {
	let n = 0, release;
	const gate = new Promise(r => { release = r; });
	const inst = createInstaller({ id: ID, execute: async () => { n++; await gate; }, isInstalled: () => false, ...fast });
	const a = inst.start(), b = inst.start();
	assert.strictEqual(a, b);
	release(); await a;
	assert.strictEqual(n, 1);
	assert.strictEqual(inst.state().status, 'failed');
	assert.match(inst.state().message, /Reload the window/);
});

test('a hanging download times out (once, no retry) and leaves nothing pending', { timeout: 5000 }, async () => {
	let n = 0;
	const inst = createInstaller({ id: ID, execute: () => { n++; return new Promise(() => { /* never */ }); }, isInstalled: () => false, installTimeoutMs: 20, ...fast });
	await inst.start();
	assert.strictEqual(n, 1);
	assert.strictEqual(inst.state().status, 'failed'); assert.match(inst.state().message, /longer than 3 minutes/);
});

test('cleanMessage: one line, no markup characters, capped', () => {
	assert.strictEqual(cleanMessage('a\n<b>`c`'), 'a b c');
	assert.strictEqual(cleanMessage('x'.repeat(500)).length, 240);
	assert.strictEqual(cleanMessage(undefined), '');
});

test('the welcome model carries the install state (installed always wins; junk becomes idle)', () => {
	assert.deepStrictEqual(W.buildModel({ claudeCodeInstalled: false, install: { status: 'failed', message: 'No network\n<x>' } }).install, { status: 'failed', message: 'No network x' });
	assert.deepStrictEqual(W.buildModel({ claudeCodeInstalled: true, install: { status: 'failed', message: 'old' } }).install, { status: 'installed', message: '' });
	assert.deepStrictEqual(W.buildModel({ claudeCodeInstalled: false, install: { status: 'hax' } }).install, { status: 'idle', message: '' });
	assert.deepStrictEqual(W.buildModel({ claudeCodeInstalled: false }).install, { status: 'idle', message: '' });
});

test('the page has the install states and the fallback buttons; nothing is bundled any more', () => {
	for (const word of ["'install'", "'openExtensions'", "'openVsx'", 'Installing Claude Code from Open VSX', 'Try again', 'role', 'progressbar']) { assert.ok(JS.includes(word), word); }
	assert.match(renderWelcomeHtml({ nonce: 'n' }), /<script nonce="n">/);
	const root = path.join(__dirname, '..', '..', '..');
	const product = JSON.parse(fs.readFileSync(path.join(root, 'product.json'), 'utf8'));
	assert.ok(!product.builtInExtensions.some(e => /claude-code/i.test(e.name)), 'product.json must not list Claude Code as built in');
	assert.ok(!fs.existsSync(path.join(root, 'scripts', 'vs-claude-fetch-claude-code.mjs')));
	assert.ok(product.extensionsGallery.serviceUrl.startsWith('https://open-vsx.org/'));
});
