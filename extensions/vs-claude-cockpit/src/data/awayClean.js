'use strict';
// Away inbox: removes what a job created in its own folder jobs/<id>/ (Drop). Checked path, never follows a link, never leaves the store.
const fs = require('fs');
const path = require('path');

/** Makes every folder below `dir` readable and writable by the owner so it can be removed (a job may have chmod'ed its folders to 000). Does not follow links. */
function openPerms(dir, depth = 0) {
	if (depth > 64) { return; }
	try { fs.chmodSync(dir, 0o700); } catch { return; }
	let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
	for (const e of list) { if (e.isDirectory()) { openPerms(path.join(dir, e.name), depth + 1); } }
}

/**
 * Removes jobsDir/<id> (the job's own folder). Only when it is a real directory directly inside jobsDir, named exactly the id, and not a link.
 * Returns { ok, err }. A missing folder is fine.
 */
function removeJobFolder(jobsDir, id) {
	if (!/^\d{6}-\d{4}-[a-f0-9]{4}$/.test(String(id))) { return { ok: false, err: 'Bad job id' }; }
	const target = path.join(jobsDir, id);
	let st;
	try { st = fs.lstatSync(target); } catch (e) { return e.code === 'ENOENT' ? { ok: true } : { ok: false, err: e.message }; }
	if (st.isSymbolicLink() || !st.isDirectory()) { return { ok: false, err: 'The job folder is not a plain folder, left alone' }; }
	let realRoot, realTarget;
	try { realRoot = fs.realpathSync(jobsDir); realTarget = fs.realpathSync(target); } catch (e) { return { ok: false, err: e.message }; }
	if (path.dirname(realTarget) !== realRoot || path.basename(realTarget) !== id) { return { ok: false, err: 'The job folder is not where it should be' }; }
	try { openPerms(realTarget); fs.rmSync(realTarget, { recursive: true, force: true, maxRetries: 2 }); return { ok: true }; }
	catch (e) { return { ok: false, err: String(e.message).slice(0, 160) }; }
}

module.exports = { removeJobFolder };
