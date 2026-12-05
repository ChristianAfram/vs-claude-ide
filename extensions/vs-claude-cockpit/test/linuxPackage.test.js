'use strict';
// The Linux package scripts (resources/linux): only Microsoft's own builds (code, code-insiders) may add or remove Microsoft's apt repository and key.
// A renamed fork must never touch them, on install or on uninstall. Checked on the templates themselves, and on a dry run of the rendered scripts.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const P = require('./helpers/platform');
const T = require('./helpers/tmp');

const RES = path.join(__dirname, '..', '..', '..', 'resources', 'linux');
const MS = /packages\.microsoft\.com|microsoft\.gpg|vscode\.(list|sources)|add-microsoft-repo/;

/** Lines (1-based) that name the Microsoft repository or key outside a `case "@@NAME@@" in code|code-insiders) ... esac` block. */
function outsideAllowList(text) {
	const bad = []; let inside = false, pending = false;
	text.split('\n').forEach((ln, i) => {
		const t = ln.replace(/^#/, '').trim();
		if (/^case "@@NAME@@" in$/.test(t)) { pending = true; return; }
		if (pending) { inside = t === 'code|code-insiders)'; pending = false; return; }
		if (inside && t === 'esac') { inside = false; return; }
		if (!inside && MS.test(ln) && !/^\s*#/.test(ln.replace(/^#\t/, '\t#'))) { bad.push(i + 1); }
	});
	return bad;
}

test('linux packages: the Microsoft apt repository and key are only touched inside the code|code-insiders allow-list (deb postinst, postrm, rpm spec)', () => {
	const found = {};
	for (const f of ['debian/postinst.template', 'debian/postrm.template', 'rpm/code.spec.template']) {
		const s = fs.readFileSync(path.join(RES, f), 'utf8');
		found[f] = { outside: outsideAllowList(s), oldGuard: /"@@NAME@@" != "code-oss"/.test(s) };
	}
	assert.deepStrictEqual(found, {
		'debian/postinst.template': { outside: [], oldGuard: false },
		'debian/postrm.template': { outside: [], oldGuard: false },
		'rpm/code.spec.template': { outside: [], oldGuard: false },
	});
});

test('linux packages: rendered for a fork, postinst and postrm never reach the Microsoft block; rendered for code they do', { skip: P.posix('runs the package scripts in bash with stub commands') }, () => {
	const dir = T.tmp('linuxpkg-'), bin = path.join(dir, 'bin'), log = path.join(dir, 'calls.log');
	fs.mkdirSync(bin);
	// every command the scripts run is a stub that only logs its name and arguments; apt-config prints a sources folder inside the temp dir
	for (const c of ['rm', 'ln', 'update-alternatives', 'update-desktop-database', 'update-mime-database', 'gpg', 'grep']) { fs.writeFileSync(path.join(bin, c), `#!/bin/sh\necho "${c} $*" >> "${log}"\nexit 1\n`, { mode: 0o755 }); }
	fs.writeFileSync(path.join(bin, 'apt-config'), `#!/bin/sh\necho "apt-config $*" >> "${log}"\necho "APT_SOURCE_PARTS='${dir}/sources/'"\n`, { mode: 0o755 });
	const render = (f, name) => fs.readFileSync(path.join(RES, 'debian', f), 'utf8').replace(/@@NAME@@/g, name).replace(/@@COPILOT_LINK_HELPER@@/g, 'vscode_copilot_link() { :; }');
	const runAs = (f, name, arg) => {
		fs.writeFileSync(log, '');
		const script = path.join(dir, `${f}-${name}.sh`); fs.writeFileSync(script, render(f, name).replace(/\/usr\/share\/debconf\/confmodule/g, path.join(dir, 'no-debconf')));
		const r = spawnSync('bash', [script, arg], { encoding: 'utf8', env: { PATH: `${bin}:/usr/bin:/bin` } });
		return { status: r.status, msTouched: MS.test(fs.readFileSync(log, 'utf8')) || /apt-config/.test(fs.readFileSync(log, 'utf8')) };
	};
	assert.deepStrictEqual([runAs('postinst.template', 'vs-claude', 'configure'), runAs('postrm.template', 'vs-claude', 'remove'), runAs('postinst.template', 'code-oss', 'configure')].map(r => r.msTouched), [false, false, false]);
	assert.deepStrictEqual([runAs('postinst.template', 'code', 'configure').msTouched, runAs('postrm.template', 'code', 'remove').msTouched], [true, true], 'the allow-list still lets Microsoft\'s own build through');
	for (const f of ['postinst.template', 'postrm.template']) { assert.strictEqual(spawnSync('bash', ['-n', '-c', render(f, 'vs-claude')]).status, 0, f + ' parses'); }
});
