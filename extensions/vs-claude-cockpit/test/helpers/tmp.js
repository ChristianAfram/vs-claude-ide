'use strict';
// Shared temp-folder helper for the tests. Every folder a test makes is created inside ONE private root under os.tmpdir()
// (mkdtemp) and the whole root is removed when the test process ends (normal exit, SIGINT or SIGTERM), so a run leaves nothing
// behind. Works on Linux, macOS and Windows: only os.tmpdir() and path.join are used.
//   tmp(prefix)    a new empty folder inside the root
//   short(prefix)  a new folder with a SHORT path (unix sockets are limited to about 108 characters): directly in /tmp on
//                  POSIX when that exists, else in os.tmpdir(); removed at the end like the rest
const fs = require('fs');
const os = require('os');
const path = require('path');

const roots = [];
let hooked = false;

function removeTree(dir) {
	try { fs.rmSync(dir, { recursive: true, force: true }); return; } catch { /* maybe read-only entries: fall through */ }
	const loosen = d => {
		let list = [];
		try { fs.chmodSync(d, 0o700); list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
		for (const e of list) { if (e.isDirectory()) { loosen(path.join(d, e.name)); } else { try { fs.chmodSync(path.join(d, e.name), 0o600); } catch { /* gone */ } } }
	};
	loosen(dir);
	try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
}

function cleanup() { while (roots.length) { removeTree(roots.pop()); } }

function hook() {
	if (hooked) { return; }
	hooked = true;
	process.on('exit', cleanup);
	for (const sig of ['SIGINT', 'SIGTERM']) { process.on(sig, () => { cleanup(); process.exit(1); }); }
}

function makeRoot(base) {
	hook();
	const r = fs.mkdtempSync(path.join(base, 'vscc-test-'));
	roots.push(r);
	return r;
}

let mainRoot;
/** A new empty folder (real path) inside this process's private root. */
function tmp(prefix = 't-') {
	if (!mainRoot) { mainRoot = makeRoot(os.tmpdir()); }
	return fs.mkdtempSync(path.join(mainRoot, prefix));
}

let shortRoot;
/** Like tmp(), with a short absolute path (for unix socket folders). */
function short(prefix = 's-') {
	if (!shortRoot) { shortRoot = makeRoot(process.platform !== 'win32' && fs.existsSync('/tmp') ? '/tmp' : os.tmpdir()); }
	return fs.mkdtempSync(path.join(shortRoot, prefix));
}

module.exports = { tmp, short, cleanup };
