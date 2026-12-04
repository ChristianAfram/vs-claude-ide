#!/usr/bin/env node
'use strict';
// Runs every test/*.test.js with node:test (same as `node --test`, with a fixed concurrency).
// Tests that need Linux (Away's bubblewrap sandbox, the Radar screen's /proc) or POSIX features (file modes, symlinks, bash)
// skip THEMSELVES elsewhere and print the reason (see test/helpers/platform.js). All temp folders are made through
// test/helpers/tmp.js and removed when each test process ends.
// Usage: node scripts/run-tests.js [--concurrency=4]
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const dir = path.join(__dirname, '..', 'test');
const arg = process.argv.find(a => a.startsWith('--concurrency='));
const files = fs.readdirSync(dir).filter(f => f.endsWith('.test.js')).sort().map(f => path.join('test', f));
const r = spawnSync(process.execPath, ['--test', `--test-concurrency=${arg ? arg.split('=')[1] : 4}`, ...files], { cwd: path.join(__dirname, '..'), stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
