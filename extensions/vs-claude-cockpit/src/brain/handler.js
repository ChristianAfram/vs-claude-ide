'use strict';
// Ask my brain: the pure message handler (no vscode import). Used by the extension panel and, through createRequire, by the core host.
//   createHandler(env) -> { model(), message(msg), dispose() }
//   env = { home, vaultPath, now(), log(msg), budgetMs?, clock?, index? }
// Page -> host messages:  { type:'ready' } | { type:'search', q, seq } | { type:'open', id }
// Host -> page replies:   { type:'model', model } | { type:'results', seq, ...result }
// The page only ever sends text to search for and the id of a hit. Ids belong to the LAST results sent; anything else is refused.
// Actions: { type:'open', path, line } (line is 1-based) | { type:'session', projectDir, sessionId, title } | { type:'notify', text }.
const fs = require('fs');
const path = require('path');
const { searchBrain, createIndex, overview, GROUPS } = require('../data/brainSearch');
const { isSecretName } = require('../data/util');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function realOrNull(p) { try { return fs.realpathSync(p); } catch { return null; } }
function inside(root, p) { const r = path.relative(root, p); return !!r && !r.startsWith('..') && !path.isAbsolute(r); }

function createHandler(env) {
	const claudeDir = path.join(env.home, '.claude');
	const vaultPath = env.vaultPath || '';
	const index = env.index || createIndex();
	const log = env.log || (() => { });
	let known = new Map();        // hit id -> { kind:'open', path, line } | { kind:'session', projectDir, sessionId, title }
	let current = 0;              // the newest search wins; an older one stops at its next chunk
	let disposed = false;

	function roots() { return [realOrNull(claudeDir), vaultPath ? realOrNull(vaultPath) : null].filter(Boolean); }

	async function model() {
		known = new Map();
		const sources = overview({ claudeDir, vaultPath, index, clock: env.clock });
		return { ok: true, sources, vault: !!(vaultPath && realOrNull(vaultPath)), total: sources.reduce((n, s) => n + s.count, 0) };
	}

	async function search(msg) {
		const q = typeof msg.q === 'string' ? msg.q.slice(0, 200) : '';
		const seq = Number.isInteger(msg.seq) ? msg.seq : 0;
		const token = ++current;
		let r;
		try {
			r = await searchBrain({ claudeDir, vaultPath, query: q, budgetMs: env.budgetMs, clock: env.clock, index, isCancelled: () => disposed || token !== current });
		} catch (err) {
			log('brain search failed: ' + err.message);
			return { reply: { type: 'results', seq, q, error: 'The search failed. Try again.' } };
		}
		if (r.cancelled || token !== current) { return {}; }
		// replace every host-side reference by an id; the page never sees a path
		const next = new Map();
		let n = 0;
		const groups = r.groups.map(g => ({
			id: g.id, label: g.label, hits: g.hits, capped: g.capped,
			items: g.items.map(it => ({
				title: it.title, where: it.where, when: it.when, more: it.more, loose: !!it.loose,
				hits: it.hits.map(h => {
					const id = 'h' + (++n);
					next.set(id, h.ref.kind === 'session' ? { kind: 'session', projectDir: h.ref.projectDir, sessionId: h.ref.sessionId, title: it.title } : { kind: 'open', path: h.ref.path, line: h.ref.line });
					return { id, line: h.line || 0, role: h.role || '', when: h.when || '', parts: h.parts };
				}),
			})),
		}));
		known = next;
		return { reply: { type: 'results', seq, q: r.query, terms: r.terms, short: r.short, ms: r.ms, partial: r.partial, hits: r.hits, groups } };
	}

	/** Checks the id against the last results, then the file against the disk, before anything is opened. */
	function open(msg) {
		const e = typeof msg.id === 'string' ? known.get(msg.id) : undefined;
		if (!e) { return {}; }
		if (e.kind === 'session') {
			const proj = realOrNull(path.join(claudeDir, 'projects'));
			const file = path.join(e.projectDir, e.sessionId + '.jsonl');
			const real = realOrNull(file);
			if (!proj || !real || !inside(proj, real) || !UUID_RE.test(e.sessionId)) { return { actions: [{ type: 'notify', text: 'That session is gone.' }] }; }
			return { actions: [{ type: 'session', projectDir: e.projectDir, sessionId: e.sessionId, title: e.title }] };
		}
		const real = realOrNull(e.path);
		const ok = real && roots().some(r => inside(r, real)) && !isSecretName(path.basename(real));
		if (!ok) { return { actions: [{ type: 'notify', text: 'That file is gone or moved.' }] }; }
		return { actions: [{ type: 'open', path: e.path, line: e.line }] };
	}

	async function message(msg) {
		if (disposed || !msg || typeof msg !== 'object') { return {}; }
		if (msg.type === 'ready') { return { reply: { type: 'model', model: await model() } }; }
		if (msg.type === 'search') { return search(msg); }
		if (msg.type === 'open') { return open(msg); }
		return {};
	}

	function dispose() { disposed = true; known = new Map(); index.dropBuffer(); }

	return { model, message, dispose };
}

module.exports = { createHandler, GROUPS };
