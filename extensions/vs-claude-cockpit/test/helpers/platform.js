'use strict';
// Platform guards for the tests. A skipped test prints its reason, so a Windows or macOS run shows exactly what was not run and why.
//   posix(reason)       skip reason (string) on Windows, else false:  test('x', { skip: P.posix('file modes') }, ...)
//   linuxOnly(reason)   skip reason off Linux, else false
//   skipFileUnlessLinux(reason)   at the top of a file: registers ONE skipped test with the reason and returns true off Linux
//                       (use: `if (require('./helpers/platform').skipFileUnlessLinux('...')) { return; }`)
const WIN = process.platform === 'win32';
const LINUX = process.platform === 'linux';

const posix = reason => (WIN ? `POSIX only: ${reason}` : false);
const linuxOnly = reason => (LINUX ? false : `Linux only: ${reason}`);

function skipFileUnlessLinux(reason) {
	if (LINUX) { return false; }
	require('node:test').test(require('path').basename(require.main ? require.main.filename : 'suite') + ' (whole file)', { skip: `Linux only: ${reason}` }, () => { /* skipped */ });
	return true;
}

module.exports = { posix, linuxOnly, skipFileUnlessLinux, WIN, LINUX };
