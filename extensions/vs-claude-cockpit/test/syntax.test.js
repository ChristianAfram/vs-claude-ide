'use strict';
// Guard: every cockpit source file must parse, so a bad merge cannot stay green.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const SRC = path.join(__dirname, '..', 'src');

function listJs(dir) {
	const out = [];
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		const p = path.join(dir, e.name);
		if (e.isDirectory()) { out.push(...listJs(p)); }
		else if (e.name.endsWith('.js')) { out.push(p); }
	}
	return out;
}

test('every file under src parses (node --check)', () => {
	const files = listJs(SRC);
	assert.ok(files.length > 0);
	const bad = [];
	for (const f of files) {
		const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
		if (r.status !== 0) { bad.push(`${path.relative(SRC, f)}: ${(r.stderr || '').split('\n').find(l => /Error/.test(l)) || 'failed'}`); }
	}
	assert.deepStrictEqual(bad, []);
});
