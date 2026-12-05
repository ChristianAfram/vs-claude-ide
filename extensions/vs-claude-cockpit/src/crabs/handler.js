'use strict';
// Crab army handler: PURE (no vscode import). createHandler(env) -> { model(), message(msg), dispose() }.
// env: { home, now() }. The page sends ids only; the handler resolves them against the last model it sent.
// The model is the army from data/crabArmy.js plus a session title per formation (cached, re-read only when the file changes).
const { armyFromHome } = require('../data/crabArmy');
const { scanSession } = require('../data/sessions');

const MIN_GAP_MS = 700;

function createHandler(env) {
	const now = env.now || Date.now;
	const titles = new Map(); // file -> { key, title }
	let last = null, lastModel = null, lastAt = 0;

	function titleOf(file) {
		const hit = titles.get(file);
		if (hit && now() - hit.at < 60000) { return hit.title; }
		let title = '';
		try { title = scanSession(file).title || ''; } catch { title = ''; }
		titles.set(file, { at: now(), title });
		return title;
	}

	function model() {
		if (lastModel && now() - lastAt < MIN_GAP_MS) { return lastModel; }
		const a = armyFromHome({ home: env.home, now: now() });
		const byId = new Map();
		const strip = c => { const o = {}; for (const k of Object.keys(c)) { if (k !== 'file') { o[k] = c[k]; } } return o; };
		const formations = a.formations.map(f => {
			byId.set(f.id, f);
			const title = f.main ? titleOf(f.main.file) : '';
			return { id: f.id, project: f.project, title, main: f.main && strip(f.main), subs: f.subs.map(strip) };
		});
		last = { byId };
		lastModel = { at: a.at, formations, summary: a.summary };
		lastAt = now();
		return lastModel;
	}

	function message(msg) {
		if (!msg || typeof msg !== 'object') { return {}; }
		switch (msg.type) {
			case 'ready': case 'refresh': return { reply: { type: 'model', model: model() } };
			case 'openSession': { // a click on any crab opens the transcript summary of its parent session
				const f = last && typeof msg.id === 'string' ? last.byId.get(msg.id) : undefined;
				return f ? { actions: [{ type: 'session', projectDir: f.projectDir, sessionId: f.id }] } : {};
			}
			default: return {};
		}
	}

	return { model, message, dispose() { last = null; lastModel = null; titles.clear(); } };
}

module.exports = { createHandler };
