#!/usr/bin/env node
'use strict';
// Runs every test/*.test.js with node:test. Away needs Linux namespaces and bubblewrap, so its sandbox suites run only on Linux;
// elsewhere they are skipped with the reason printed. awaySupport.test.js (the gate itself) runs everywhere.
// Usage: node scripts/run-tests.js [--concurrency=4]
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const dir = path.join(__dirname, '..', 'test');
const LINUX_ONLY = /^away(?!Support)[A-Za-z0-9]*\.test\.js$/;
const arg = process.argv.find(a => a.startsWith('--concurrency='));
const files = fs.readdirSync(dir).filter(f => f.endsWith('.test.js')).sort();
const skipped = process.platform === 'linux' ? [] : files.filter(f => LINUX_ONLY.test(f));
if (skipped.length) { console.log(`Skipped on ${process.platform} (Away's sandbox needs Linux with bubblewrap): ${skipped.join(', ')}`); }
const run = files.filter(f => !skipped.includes(f)).map(f => path.join('test', f));
const r = spawnSync(process.execPath, ['--test', `--test-concurrency=${arg ? arg.split('=')[1] : 4}`, ...run], { cwd: path.join(__dirname, '..'), stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
