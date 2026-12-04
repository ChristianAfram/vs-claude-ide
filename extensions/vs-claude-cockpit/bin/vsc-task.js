#!/usr/bin/env node
'use strict';
// vsc-task: Claude sessions log their own work on the owner's Tasks board (contract: third allowed write).
//   vsc-task add "<text>" [--for-owner] [--session "<title>"]
//   vsc-task done <id> | undo <id>
//   vsc-task list [--all]
// Vault, first that is set: 1) $VSC_VAULT, 2) the setting vsClaude.vaultPath in the VS Claude app's settings.json, 3) ~/Notes.
// Never creates the vault. Writes only VS claude/Claude.md and VS claude/Tasks.md.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { toggleTask, scanTaskLines } = require('../src/data/taskWrite');
const { readSetting } = require('../src/data/appSettings');
const { FOLDER, CLAUDE_FILE, OWNER_FILE, ymd, hm, trailingId, loadClaudeTasks } = require('../src/data/claudeTasks');

class Fail extends Error { constructor(msg, code = 1) { super(msg); this.code = code; } }

/** Vault folder: $VSC_VAULT, else vsClaude.vaultPath from the app's settings.json, else ~/Notes. */
function vaultPath() {
	const fromSetting = readSetting('vsClaude.vaultPath');
	const v = process.env.VSC_VAULT || (typeof fromSetting === 'string' && fromSetting.trim()) || path.join(os.homedir(), 'Notes');
	return v.startsWith('~') ? path.join(os.homedir(), v.slice(1)) : v;
}

/** Real vault root, or Fail. Never creates it. */
function vaultRoot(vault) {
	try { const r = fs.realpathSync(vault); if (fs.statSync(r).isDirectory()) { return r; } } catch { /* fall through */ }
	throw new Fail(`Vault not found: ${vault} (set VSC_VAULT, or the vsClaude.vaultPath setting)`);
}

const inside = (root, p) => { const r = path.relative(root, p); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };

/** The two files, as paths inside the real vault (the folder is created only here, only inside an existing vault). */
function targets(vault, create) {
	const root = vaultRoot(vault);
	const dir = path.join(root, FOLDER);
	if (fs.existsSync(dir)) {
		if (!fs.statSync(dir).isDirectory() || !inside(root, fs.realpathSync(dir))) { throw new Fail(`"${FOLDER}" is not a folder inside the vault`); }
	} else if (create) {
		try { fs.mkdirSync(dir); } catch (e) { if (e.code !== 'EEXIST') { throw new Fail(`Cannot create "${FOLDER}": ${e.message}`); } }
	}
	return { root, dir, claude: path.join(dir, CLAUDE_FILE), owner: path.join(dir, OWNER_FILE) };
}

const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
// Keep the line parseable: no "·" or brackets in the session label.
const label = s => clean(s).replace(/[·()\[\]^]/g, '-').slice(0, 60);

function newId(prefix, file, text, existing) {
	for (let i = 0; i < 20; i++) {
		const id = `${prefix}-${crypto.createHash('sha1').update(file + text + Date.now() + crypto.randomBytes(8).toString('hex')).digest('hex').slice(0, 6)}`;
		if (!existing.includes(`^${id}`)) { return id; }
	}
	throw new Fail('Could not make a free id, try again');
}

/** Append one line with O_APPEND (a single write, so parallel sessions cannot interleave). Header file created with "wx" (first one wins). */
function appendLine(root, file, header, build) {
	if (fs.existsSync(file) && fs.realpathSync(file) !== path.join(fs.realpathSync(path.dirname(file)), path.basename(file))) { throw new Fail(`${path.basename(file)} is a link, refusing (must be a plain file in the vault)`); }
	let eol = '\n', existing = '';
	try { existing = fs.readFileSync(file, 'latin1'); } catch (e) { if (e.code !== 'ENOENT') { throw new Fail(`Cannot read ${path.basename(file)}: ${e.message}`); } }
	if (!existing) {
		try { fs.writeFileSync(file, `${header}${eol}${eol}`, { flag: 'wx' }); } catch (e) { if (e.code !== 'EEXIST') { throw new Fail(`Cannot create ${path.basename(file)}: ${e.message}`); } }
		try { existing = fs.readFileSync(file, 'latin1'); } catch { existing = ''; }
	}
	const nl = existing.indexOf('\n');
	if (nl > 0 && existing[nl - 1] === '\r') { eol = '\r\n'; }
	const { id, line } = build(existing);
	const lead = existing.length && !existing.endsWith('\n') ? eol : '';
	let fd;
	try {
		fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_APPEND);
		fs.writeSync(fd, Buffer.from(`${lead}${line}${eol}`, 'utf8'));
		fs.fsyncSync(fd);
	} catch (e) { throw new Fail(`Cannot write ${path.basename(file)}: ${e.message}`); }
	finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* closed */ } } }
	return id;
}

function add(vault, text, { forOwner = false, session = '', cwd = process.cwd(), now = new Date() } = {}) {
	const t = clean(text);
	if (!t) { throw new Fail('Empty task text', 2); }
	const tg = targets(vault, true);
	if (forOwner) {
		return appendLine(tg.root, tg.owner, '# VS claude tasks', ex => {
			const id = newId('o', tg.owner, t, ex);
			return { id, line: `- [ ] ${t} (from Claude · added ${ymd(now)}) ^${id}` };
		});
	}
	const sess = label(session) || label(path.basename(cwd)) || 'session';
	return appendLine(tg.root, tg.claude, "# Claude's tasks", ex => {
		const id = newId('c', tg.claude, t, ex);
		return { id, line: `- [ ] ${t} (claude · ${sess} · added ${ymd(now)} ${hm(now)}) ^${id}` };
	});
}

/** Tick or untick ONE line, only in the two files. Re-checks the line (up to 3 tries when a parallel session moved lines). */
function setDone(vault, id, done) {
	const want = String(id || '').replace(/^\^/, '');
	if (!/^(?:[co]-)?[0-9a-f]{6}$/.test(want)) { throw new Fail(`Bad id: ${id}`, 2); }
	const tg = targets(vault, false);
	for (const file of [tg.claude, tg.owner]) {
		for (let attempt = 0; attempt < 3; attempt++) {
			let text;
			try { text = fs.readFileSync(file, 'utf8'); } catch { break; }
			const hits = scanTaskLines(text).filter(t => { const tid = trailingId(t.parsed.body); return tid === want || (!want.includes('-') && tid.slice(2) === want); });
			if (!hits.length) { break; }
			const h = hits[0];
			const r = tickLine(vault, file, h.line, h.raw, done);
			if (r.ok) { return { id: trailingId(h.parsed.body), changed: r.changed, file: path.basename(file) }; }
			if (r.reason !== 'changed') { throw new Fail(r.message); }
		}
	}
	throw new Fail(`No task with id ${want} in ${CLAUDE_FILE} or ${OWNER_FILE}`);
}

/** The guarded tick: refuses any file that is not one of the two task files of this vault. */
function tickLine(vault, file, line, expectedRaw, done) {
	let tg;
	try { tg = targets(vault, false); } catch (e) { return { ok: false, reason: 'no-vault', message: e.message }; }
	let real;
	try { real = fs.realpathSync(file); } catch { return { ok: false, reason: 'missing', message: 'The note is gone' }; }
	const realDir = fs.realpathSync(tg.dir);
	const allowed = [path.join(realDir, CLAUDE_FILE), path.join(realDir, OWNER_FILE)];
	if (!allowed.includes(real)) { return { ok: false, reason: 'outside', message: `vsc-task only changes ${CLAUDE_FILE} and ${OWNER_FILE}` }; }
	return toggleTask({ vault: tg.root, file: real, line, expectedRaw, done });
}

function list(vault, { all = false, now = new Date() } = {}) {
	const tg = targets(vault, false);
	const m = loadClaudeTasks(tg.root, now);
	const rows = [...m.open, ...m.doneToday].map(t => `[${t.done ? 'x' : ' '}] ${t.id || '------'}  ${t.text}${t.session ? `  (${t.session} ${t.time})` : ''}`);
	if (all) {
		let text = '';
		try { text = fs.readFileSync(tg.owner, 'utf8'); } catch { /* none */ }
		for (const t of scanTaskLines(text)) {
			if (/\(from Claude · added/.test(t.parsed.body) && !t.parsed.done) { rows.push(`[ ] ${trailingId(t.parsed.body) || '------'}  ${t.parsed.body.replace(/\s*\(from Claude.*$/, '')}  (for owner)`); }
		}
		if (m.doneEarlier) { rows.push(`(${m.doneEarlier} older done)`); }
	}
	return rows;
}

function run(argv, out = console.log) {
	const args = []; const flags = {};
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === '--for-owner' || a === '--all') { flags[a.slice(2)] = true; }
		else if (a === '--session') { flags.session = argv[++i]; if (flags.session === undefined) { throw new Fail('--session needs a title', 2); } }
		else { args.push(a); }
	}
	const [cmd, ...rest] = args;
	const vault = vaultPath();
	if (cmd === 'add') {
		if (rest.length !== 1) { throw new Fail('Usage: vsc-task add "<text>" [--for-owner] [--session "<title>"]', 2); }
		out(add(vault, rest[0], { forOwner: !!flags['for-owner'], session: flags.session }));
	} else if (cmd === 'done' || cmd === 'undo') {
		if (rest.length !== 1) { throw new Fail(`Usage: vsc-task ${cmd} <id>`, 2); }
		const r = setDone(vault, rest[0], cmd === 'done');
		out(`${cmd === 'done' ? 'done' : 'reopened'} ${r.id}${r.changed ? '' : ' (already)'}`);
	} else if (cmd === 'list') {
		const rows = list(vault, { all: !!flags.all });
		out(rows.length ? rows.join('\n') : 'no tasks');
	} else {
		throw new Fail('Usage: vsc-task add "<text>" [--for-owner] [--session "<title>"] | done <id> | undo <id> | list [--all]', 2);
	}
}

if (require.main === module) {
	try { run(process.argv.slice(2)); }
	catch (e) { process.stderr.write(`vsc-task: ${e instanceof Fail ? e.message : `unexpected error: ${e && e.message}`}\n`); process.exitCode = e instanceof Fail ? e.code : 1; }
}

module.exports = { add, setDone, tickLine, list, run, vaultPath, Fail };
