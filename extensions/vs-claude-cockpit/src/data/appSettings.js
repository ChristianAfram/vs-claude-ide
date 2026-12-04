'use strict';
// Reads ONE user setting of the VS Claude app from its settings.json, for command-line tools that run outside the editor
// (bin/vsc-task.js). Read-only; never throws. Only the user's settings.json is read, never a workspace's (the editor marks
// these settings as restricted for the same reason: a repository must not be able to redirect them).
const fs = require('fs');
const os = require('os');
const path = require('path');

const APP_NAME = 'VS Claude';   // product.json nameShort: names the user data folder

/** Candidate settings.json paths for this OS, best first. env VSC_SETTINGS_FILE (a file path) wins when set. */
function settingsPaths({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
	if (env.VSC_SETTINGS_FILE) { return [env.VSC_SETTINGS_FILE]; }
	if (platform === 'win32') { return [path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), APP_NAME, 'User', 'settings.json')]; }
	if (platform === 'darwin') { return [path.join(home, 'Library', 'Application Support', APP_NAME, 'User', 'settings.json')]; }
	return [path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), APP_NAME, 'User', 'settings.json')];
}

/** JSON with comments and trailing commas (what settings.json allows) -> text that JSON.parse accepts. */
function stripJsonc(text) {
	let out = '', i = 0, inStr = false;
	const n = text.length;
	while (i < n) {
		const c = text[i], d = text[i + 1];
		if (inStr) {
			out += c;
			if (c === '\\') { out += d === undefined ? '' : d; i += 2; continue; }
			if (c === '"') { inStr = false; }
			i++;
		} else if (c === '"') { inStr = true; out += c; i++; }
		else if (c === '/' && d === '/') { while (i < n && text[i] !== '\n') { i++; } }
		else if (c === '/' && d === '*') { i += 2; while (i < n && !(text[i] === '*' && text[i + 1] === '/')) { i++; } i += 2; }
		else { out += c; i++; }
	}
	return out.replace(/^﻿/, '').replace(/,(\s*[}\]])/g, '$1');   // a comma before } or ] outside strings (strings holding ",}" are rare enough in these files)
}

/** The value of `key` (a flat key such as "vsClaude.vaultPath") from the user's settings.json, or undefined. */
function readSetting(key, opts) {
	for (const file of settingsPaths(opts)) {
		let obj;
		try { obj = JSON.parse(stripJsonc(fs.readFileSync(file, 'utf8'))); } catch { continue; }
		if (obj && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key)) { return obj[key]; }
	}
	return undefined;
}

module.exports = { settingsPaths, stripJsonc, readSetting, APP_NAME };
