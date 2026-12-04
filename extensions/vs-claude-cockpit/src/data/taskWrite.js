'use strict';
// The one place that changes an existing vault line (contract: second allowed write), and the one task-line matcher
// the readers use too, so a line the board lists is a line it can tick.
// toggleTask flips ONE byte (the box: space or "x") in place:
//  - open the note read-write (refuse if that fails), read it, find the line, check its bytes equal what the board saw;
//  - write that single byte at its offset on the same open file, fsync, close. No temp file, no rename, nothing else moves
//    (inode, mode, owner, links and every other byte stay);
//  - the file must be a .md note inside the vault (realpath), not under .obsidian / Files / a dot folder, not a secret name.
const fs = require('fs');
const path = require('path');
const { isSecretName } = require('./util');

const SKIP_DIRS = new Set(['.obsidian', 'Files', '.trash', '.git', 'node_modules']);

// Indent, optional quote marks, bullet, "[", the one box character, "]" plus space, then the text. ASCII space and tab only.
const TASK_LINE = /^([ \t]*(?:>[ \t]*)*[-*][ \t]+\[)([ xX])(\][ \t]+)(\S.*)$/;
const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})/;

/** { done, body, markIndex } for a task line (no line ending, no BOM), or null. */
function parseTaskLine(line) {
	const m = TASK_LINE.exec(String(line).replace(/\r$/, ''));
	if (!m) { return null; }
	return { done: m[2] !== ' ', body: m[4], markIndex: m[1].length };
}

/**
 * Every task line of a text, outside fenced code blocks (``` and ~~~).
 * Lines end at "\n" (a "\r" before it is part of the ending). A BOM on the first line is skipped: pass the BOM as the
 * text will show it ("﻿" when decoded as utf8, "\xEF\xBB\xBF" when decoded as latin1).
 * Returns [{ line (0-based), start (offset of the line in `text`), bom (BOM length), raw, parsed }]; raw has no BOM or "\r".
 */
function scanTaskLines(text, bom = '﻿') {
	const out = [];
	let start = 0, line = 0, fence = null;
	while (start <= text.length) {
		let end = text.indexOf('\n', start);
		if (end < 0) { end = text.length; }
		let raw = text.slice(start, end).replace(/\r$/, '');
		let skip = 0;
		if (line === 0 && raw.startsWith(bom)) { skip = bom.length; raw = raw.slice(skip); }
		const f = FENCE.exec(raw);
		if (f) {
			if (!fence) { fence = f[1]; }
			else if (f[1][0] === fence[0] && f[1].length >= fence.length && raw.trim() === f[1]) { fence = null; }
		} else if (!fence) {
			const parsed = parseTaskLine(raw);
			if (parsed) { out.push({ line, start, bom: skip, raw, parsed }); }
		}
		if (end >= text.length) { break; }
		start = end + 1; line++;
	}
	return out;
}

const toBytes = s => Buffer.from(String(s), 'utf8').toString('latin1');
const stripBom = s => String(s).replace(/^﻿/, '');
const fail = (reason, message) => ({ ok: false, reason, message });

/** Real path of the note when it is a legal target inside the vault, else { error }. */
function resolveTarget(vault, file) {
	if (typeof vault !== 'string' || typeof file !== 'string' || !vault || !file) { return { error: 'outside' }; }
	let root, real;
	try { root = fs.realpathSync(vault); } catch { return { error: 'no-vault' }; }
	try { real = fs.realpathSync(file); } catch { return { error: 'missing' }; }
	const rel = path.relative(root, real);
	if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) { return { error: 'outside' }; }
	const parts = rel.split(path.sep);
	const name = parts[parts.length - 1];
	if (!name.endsWith('.md') || isSecretName(name)) { return { error: 'outside' }; }
	if (parts.slice(0, -1).some(p => SKIP_DIRS.has(p) || p.startsWith('.'))) { return { error: 'outside' }; }
	return { real };
}

function readAll(fd, size) {
	const buf = Buffer.alloc(size);
	let off = 0;
	while (off < size) {
		const n = fs.readSync(fd, buf, off, size - off, off);
		if (!n) { break; }
		off += n;
	}
	return buf.subarray(0, off);
}

/**
 * @param {{vault: string, file: string, line: number, expectedRaw: string, done: boolean}} o
 *   line is 0-based, expectedRaw the whole line as the board read it (no line ending), done the wanted state.
 * @returns {{ok: true, changed: boolean, raw: string} | {ok: false, reason: string, message: string}}
 *   reasons: 'missing', 'changed' (line differs, moved, or is in a code block), 'readonly', 'outside', 'no-vault', 'bad-input', 'error'.
 */
function toggleTask({ vault, file, line, expectedRaw, done }) {
	if (!Number.isInteger(line) || line < 0 || typeof expectedRaw !== 'string' || typeof done !== 'boolean') { return fail('bad-input', 'Bad request'); }
	const target = resolveTarget(vault, file);
	if (target.error === 'missing') { return fail('missing', 'The note is gone'); }
	if (target.error) { return fail(target.error, 'That note is not in the vault'); }
	const real = target.real;
	let fd;
	try { fd = fs.openSync(real, 'r+'); } catch (err) {
		return err && err.code === 'ENOENT' ? fail('missing', 'The note is gone') : fail('readonly', 'That note cannot be written to (read-only?)');
	}
	try {
		if (fs.fstatSync(fd).ino !== fs.statSync(real).ino) { return fail('changed', 'The note changed'); }
		const text = readAll(fd, fs.fstatSync(fd).size).toString('latin1');
		const hit = scanTaskLines(text, '\xEF\xBB\xBF').find(t => t.line === line);
		if (!hit || hit.raw !== toBytes(stripBom(expectedRaw).replace(/\r$/, ''))) { return fail('changed', 'The line changed in the note'); }
		const rawNow = Buffer.from(hit.raw, 'latin1').toString('utf8');
		if (hit.parsed.done === done) { return { ok: true, changed: false, raw: rawNow }; }

		// Last look, then the write, on the same open file: the line's bytes are read again right before the one byte goes in.
		const pos = hit.start + hit.bom + hit.parsed.markIndex;
		const lineBytes = Buffer.from(hit.raw, 'latin1');
		const again = Buffer.alloc(lineBytes.length);
		const got = fs.readSync(fd, again, 0, again.length, hit.start + hit.bom);
		if (got !== again.length || !again.equals(lineBytes)) { return fail('changed', 'The note changed while saving'); }
		const mark = done ? 'x' : ' ';
		fs.writeSync(fd, Buffer.from(mark, 'latin1'), 0, 1, pos);
		fs.fsyncSync(fd);
		const newRaw = rawNow.slice(0, hit.parsed.markIndex) + mark + rawNow.slice(hit.parsed.markIndex + 1);
		return { ok: true, changed: true, raw: newRaw };
	} catch (err) {
		return fail(err && err.code === 'ENOENT' ? 'missing' : 'error', `Could not save: ${err.message}`);
	} finally {
		try { fs.closeSync(fd); } catch { /* already closed */ }
	}
}

module.exports = { toggleTask, parseTaskLine, scanTaskLines, TASK_LINE };
