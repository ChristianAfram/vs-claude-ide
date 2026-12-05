'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const SECRET_RE = /secret|token|credential|\.env|settings\.local/i;

function isSecretName(name) {
	return SECRET_RE.test(name);
}

function expandHome(p) {
	if (!p) { return p; }
	if (p === '~') { return os.homedir(); }
	if (p.startsWith('~/')) { return path.join(os.homedir(), p.slice(2)); }
	return p;
}

/** A path with forward slashes (a note label or a vault-relative path looks the same on every system). */
function toPosix(p) {
	return String(p).split(path.sep).join('/');
}

/** Shortens the home folder to "~". On Windows the comparison ignores case and the slash direction, and the rest is shown with "/". */
function tildify(p) {
	const h = os.homedir();
	if (process.platform === 'win32') {
		const norm = s => String(s).replace(/\\/g, '/').replace(/\/+$/, '');
		const np = norm(p), nh = norm(h);
		if (np.toLowerCase() === nh.toLowerCase()) { return '~'; }
		return np.toLowerCase().startsWith(nh.toLowerCase() + '/') ? '~' + np.slice(nh.length) : p;
	}
	if (p === h) { return '~'; }
	return p.startsWith(h + '/') ? '~' + p.slice(h.length) : p;
}

/** Markdown that is safe to show in a preview: no image ("![" becomes "!\\[") and no raw HTML tag ("<" before a letter, "/", "!" or "?" becomes "&lt;"), so opening it loads nothing from the web. */
function neutralizeMarkdown(text) {
	return String(text == null ? '' : text).replace(/!\[/g, '!\\[').replace(/<(?=[A-Za-z\/!?])/g, '&lt;');
}

function truncate(s, max) {
	s = String(s || '').replace(/\s+/g, ' ').trim();
	return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

function firstSentence(s, max) {
	s = String(s || '').replace(/\s+/g, ' ').trim();
	const m = s.match(/^(.+?[.!?])(\s|$)/);
	return truncate(m ? m[1] : s, max);
}

/**
 * Removes Markdown emphasis, inline code markers, strike-through and link syntax for display.
 * Paired markers only: snake_case and file names stay. A dangling marker (a label cut in the
 * middle of `**bold**` or a code span) is dropped too.
 */
function stripMarkdown(s) {
	return String(s || '')
		.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
		.replace(/\*\*(.+?)\*\*/g, '$1')
		.replace(/(?<![\w])__(.+?)__(?![\w])/g, '$1')
		.replace(/(?<![*\w])\*(?![\s*])(.+?)(?<![\s*])\*(?![*\w])/g, '$1')
		.replace(/(?<![\w])_(?![\s_])(.+?)(?<![\s_])_(?![\w])/g, '$1')
		.replace(/~~(.+?)~~/g, '$1')
		.replace(/`+([^`]*)`+/g, '$1')
		.replace(/\*\*|`|~~/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

/** Directory entries, or [] when the folder is missing or unreadable. */
function safeReaddir(dir) {
	try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
}

function safeRead(file) {
	try { return fs.readFileSync(file, 'utf8'); } catch { return undefined; }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const p2 = n => String(n).padStart(2, '0');
const hhmm = d => `${p2(d.getHours())}:${p2(d.getMinutes())}`;

/** "today 14:02" or "Dec 3". */
function formatWhen(ms, now = Date.now()) {
	if (!ms) { return ''; }
	const d = new Date(ms), n = new Date(now);
	if (d.toDateString() === n.toDateString()) { return 'today ' + hhmm(d); }
	return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** "Sat 13:00" style, or just HH:MM when it is today. */
function formatReset(ms, now = Date.now()) {
	const d = new Date(ms), n = new Date(now);
	if (d.toDateString() === n.toDateString()) { return hhmm(d); }
	return `${DAYS[d.getDay()]} ${hhmm(d)}`;
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "Dec 3". */
function relTime(ms, now = Date.now()) {
	if (!ms) { return ''; }
	const diff = now - ms;
	if (diff < 60000) { return 'just now'; }
	if (diff < 3600000) { return `${Math.round(diff / 60000)} min ago`; }
	const d = new Date(ms), n = new Date(now);
	if (d.toDateString() === n.toDateString()) { return `${Math.floor(diff / 3600000)} h ago`; }
	const y = new Date(n); y.setDate(n.getDate() - 1);
	if (d.toDateString() === y.toDateString()) { return 'yesterday'; }
	return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

const FULL_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = d => `${FULL_DAYS[d.getDay()]}, ${d.getDate()} ${FULL_MONTHS[d.getMonth()]}`;

module.exports = { neutralizeMarkdown, stripMarkdown, relTime, longDate, isSecretName, expandHome, tildify, toPosix, truncate, firstSentence, safeReaddir, safeRead, formatWhen, formatReset, hhmm };
