'use strict';
// Away inbox: two small proxies that run OUTSIDE the job's sandbox, so the job never holds a credential and never has a network of its own.
//  1. Auth proxy (unix socket): the sandboxed claude talks to it as if it were the Anthropic API. It holds the real access token in memory, replaces the
//     Authorization header, and forwards ONLY the inference paths below. Connector / MCP / account endpoints are refused here, whatever the job asks.
//  2. Egress proxy (unix socket, only for jobs that may read the web): HTTP CONNECT and plain HTTP to PUBLIC addresses on ports 80 and 443 only.
//     It resolves the name itself and connects to the resolved address, so loopback (Ollama), private ranges, link-local and the cloud-metadata address are unreachable.
const http = require('http');
const https = require('https');
const net = require('net');
const dns = require('dns');
const os = require('os');

// method + path (query allowed). Everything else is answered 403 and never leaves the machine.
const ALLOW = [
	['POST', /^\/v1\/messages(?:\?[^#]*)?$/],
	['POST', /^\/v1\/messages\/count_tokens(?:\?[^#]*)?$/],
	['GET', /^\/v1\/models(?:\/[A-Za-z0-9._:-]+)?(?:\?[^#]*)?$/],
];
const allowed = (method, url) => ALLOW.some(([m, re]) => m === method && re.test(url));
const HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'host', 'authorization', 'x-api-key', 'content-length']);
const OAUTH_BETA = 'oauth-2025-04-20';

const MAX_BODY = 64 * 1024 * 1024;       // a request body past this is refused (long contexts with files are a few MB)
const MAX_CONCURRENT = 2;                 // inference requests in flight at once, per job
const MAX_REQUESTS = 3000;                // inference requests per job (a 60-minute job needs a few hundred)
const isInference = (method, url) => method === 'POST' && /^\/v1\/messages(?:\/count_tokens)?(?:\?[^#]*)?$/.test(url);

/** Model ids an away job may use: its own family (sonnet, opus, haiku, or an exact id) plus haiku, which the CLI uses for small side calls. Checked on 2026-12-04 against CLI 2.1.336 (claude-haiku-4-5, claude-sonnet-5-5, ...). */
function allowedModelRe(jobModel) {
	const m = String(jobModel || 'sonnet');
	if (/^claude-[a-z0-9.-]+$/.test(m)) { return new RegExp(`^(${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|claude-haiku-[0-9][0-9a-z.-]*)(\\[1m\\])?$`); }
	const fam = /(sonnet|opus|haiku)/.exec(m.toLowerCase());
	const f = fam ? fam[1] : 'sonnet';
	return new RegExp(`^claude-(${f === 'haiku' ? 'haiku' : `${f}|haiku`})-[0-9][0-9a-z.-]*(\\[1m\\])?$`);
}

/**
 * anthropic-beta values the CLI sends (captured from claude 2.1.336 against a fake upstream on 2026-12-04, plain run and a run that used WebSearch and WebFetch;
 * the test "the real CLI's requests pass" repeats that capture). Any other value is dropped before the request leaves; oauth-2025-04-20 is always added.
 */
const BETA_ALLOW = new Set([
	'claude-code-20250219', 'oauth-2025-04-20', 'interleaved-thinking-2025-05-14', 'context-management-2025-06-27', 'per-turn-control-2026-07-01',
	'mid-conversation-tool-changes-2026-07-01', 'thinking-token-count-2026-05-13', 'effort-2025-11-24', 'thinking-display-updates-2026-08-18', 'extended-cache-ttl-2025-04-11',
]);
/** The only server tool a job may use, and only a job with web: the CLI's WebSearch tool calls the API with this one (observed). Anything else (advisor_*, code_execution_*, web_fetch_*, mcp_*...) is refused. */
const WEB_SERVER_TOOL = 'web_search_20250305';
const SOURCE_OK = new Set(['base64', 'text']);

/**
 * Walks messages and system for anything that makes the API fetch or open something by itself: a block with `source` other than inline base64/text (a URL, a file id, nested content),
 * a `container_upload` block, a `file_id` anywhere. Returns a reason or ''.
 */
function badContent(node, depth = 0) {
	if (depth > 40) { return 'Content is nested too deeply'; }
	if (Array.isArray(node)) { for (const x of node) { const r = badContent(x, depth + 1); if (r) { return r; } } return ''; }
	if (!node || typeof node !== 'object') { return ''; }
	if (node.type === 'container_upload') { return 'File uploads (container_upload) are not allowed'; }
	if (Object.prototype.hasOwnProperty.call(node, 'file_id')) { return 'Files by id are not allowed'; }
	if (node.source && typeof node.source === 'object' && !Array.isArray(node.source) && !SOURCE_OK.has(node.source.type)) { return `Content from a "${String(node.source.type).slice(0, 20)}" source is not allowed, only inline base64 or text`; }
	for (const v of Object.values(node)) { if (v && typeof v === 'object') { const r = badContent(v, depth + 1); if (r) { return r; } } }
	return '';
}

/**
 * The top-level request fields the CLI sends (captured from claude 2.1.336 against a fake upstream on 2026-12-04: plain runs on sonnet, opus and haiku, a WebSearch run, a Read tool run;
 * the test "the real CLI's top-level request fields" repeats it). Any other field (container, mcp_servers handled below, service_tier, speed, inference_geo, betas in the body, ...) is refused.
 */
const KEY_ALLOW = new Set(['model', 'messages', 'system', 'tools', 'tool_choice', 'metadata', 'max_tokens', 'thinking', 'context_management', 'output_config', 'stream']);
const SERVER_RESULT_RE = /_tool_result$/;

/**
 * History blocks that come from server-side tools or connectors: server_tool_use, web_search_tool_result, web_fetch_tool_result, code_execution_tool_result, mcp_tool_use, mcp_tool_result...
 * Only a web job may carry web_search ones (what its own search produced). Anything else makes the API replay or run something server-side. Returns a reason or ''.
 */
function badHistory(node, web, depth = 0) {
	if (depth > 40) { return 'Content is nested too deeply'; }
	if (Array.isArray(node)) { for (const x of node) { const r = badHistory(x, web, depth + 1); if (r) { return r; } } return ''; }
	if (!node || typeof node !== 'object') { return ''; }
	const t = typeof node.type === 'string' ? node.type : '';
	if (t === 'server_tool_use') { if (!(web && node.name === 'web_search')) { return `A server tool call ("${String(node.name).slice(0, 30)}") in the conversation is not allowed`; } }
	else if (t === 'mcp_tool_use' || t === 'mcp_tool_result') { return 'Connector calls in the conversation are not allowed'; }
	else if (t !== 'tool_result' && SERVER_RESULT_RE.test(t)) { if (!(web && t === 'web_search_tool_result')) { return `A server tool result ("${t.slice(0, 40)}") in the conversation is not allowed`; } }
	for (const v of Object.values(node)) { if (v && typeof v === 'object') { const r = badHistory(v, web, depth + 1); if (r) { return r; } } }
	return '';
}

/**
 * What the proxy lets through in a model request body: a model of the job's family, no connectors (mcp_servers), no container, no content the API would fetch or open itself,
 * and only plain custom tools (plus web_search_20250305 when opts.web). Returns { ok, body } (the parsed body, which is what gets forwarded) or { ok:false, reason }.
 */
function checkBody(buf, modelRe, opts = {}) {
	let b;
	try { b = JSON.parse(buf.toString('utf8')); } catch { return { ok: false, reason: 'The request is not JSON' }; }
	if (!b || typeof b !== 'object' || Array.isArray(b)) { return { ok: false, reason: 'The request is not an object' }; }
	if (typeof b.model !== 'string' || !modelRe.test(b.model)) { return { ok: false, reason: `Model "${String(b.model).slice(0, 40)}" is not allowed for away jobs` }; }
	for (const k of Object.keys(b)) { if (!KEY_ALLOW.has(k) && k !== 'mcp_servers' && k !== 'container') { return { ok: false, reason: `The request field "${k.slice(0, 40)}" is not allowed for away jobs` }; } }
	if (b.mcp_servers !== undefined && !(Array.isArray(b.mcp_servers) && b.mcp_servers.length === 0)) { return { ok: false, reason: 'Connectors (mcp_servers) are not allowed' }; }
	if (b.container !== undefined && b.container !== null) { return { ok: false, reason: 'Containers are not allowed' }; }
	if (b.tools !== undefined) {
		if (!Array.isArray(b.tools)) { return { ok: false, reason: 'tools must be a list' }; }
		for (const t of b.tools) {
			if (!t || typeof t !== 'object') { return { ok: false, reason: 'Server tool "?" is not allowed' }; }
			if (t.type === undefined || t.type === 'custom') { continue; }
			if (opts.web === true && t.type === WEB_SERVER_TOOL && t.name === 'web_search') { continue; }
			return { ok: false, reason: `Server tool "${String(t.type).slice(0, 40)}" is not allowed` };
		}
	}
	if (b.tool_choice !== undefined) {
		const tc = b.tool_choice;
		if (!tc || typeof tc !== 'object' || !['auto', 'any', 'none', 'tool'].includes(tc.type)) { return { ok: false, reason: 'tool_choice is not one the CLI uses' }; }
		if (tc.type === 'tool') {
			// forcing a tool: only one of the request's own plain tools (a server tool name, say web_search or web_fetch, cannot be forced for a job without web; for a web job only its search)
			const own = Array.isArray(b.tools) && b.tools.some(t => t && typeof t === 'object' && (t.type === undefined || t.type === 'custom') && t.name === tc.name);
			if (!own && !(opts.web === true && tc.name === 'web_search')) { return { ok: false, reason: `tool_choice names "${String(tc.name).slice(0, 30)}", which is not a plain tool of this request` }; }
		}
	}
	for (const part of ['messages', 'system']) { const r = badContent(b[part]) || badHistory(b[part], opts.web === true); if (r) { return { ok: false, reason: r }; } }
	return { ok: true, body: b };
}

/**
 * Starts the auth proxy on a unix socket.
 * opts: { sockPath, token, upstream = 'https://api.anthropic.com', log(msg), model (the job's model: alias or id), maxConcurrent, maxRequests }.
 * Returns { server, close, counts }.
 */
function startAuthProxy(opts) {
	const up = new URL(opts.upstream || 'https://api.anthropic.com');
	const lib = up.protocol === 'http:' ? http : https;
	const counts = { ok: 0, refused: 0, inference: 0 };
	const modelRe = allowedModelRe(opts.model);
	const web = opts.web === true;
	const maxConc = opts.maxConcurrent || MAX_CONCURRENT, maxReq = opts.maxRequests || MAX_REQUESTS;
	let active = 0;
	const deny = (res, code, type, message, why) => {
		counts.refused++;
		if (opts.log) { opts.log(`refused: ${why || message}`); }
		if (!res.headersSent) { res.writeHead(code, { 'content-type': 'application/json' }); }
		res.end(JSON.stringify({ type: 'error', error: { type, message } }));
	};
	const server = http.createServer((req, res) => {
		if (!allowed(req.method, req.url || '')) {
			deny(res, 403, 'permission_error', 'This endpoint is not available to away jobs.', `${req.method} ${String(req.url).slice(0, 80)}`);
			req.resume();
			return;
		}
		if (!isInference(req.method, req.url || '')) { return forward(req, res, null); }
		if (active >= maxConc) { deny(res, 429, 'rate_limit_error', 'Too many requests at once for an away job.'); req.resume(); return; }
		if (counts.inference >= maxReq) { deny(res, 429, 'rate_limit_error', 'This away job used up its request allowance.'); req.resume(); return; }
		active++; counts.inference++;
		let released = false;
		const release = () => { if (!released) { released = true; active--; } };
		res.on('close', release);
		const chunks = []; let size = 0, over = false;
		req.on('data', c => { size += c.length; if (size > MAX_BODY) { over = true; return; } chunks.push(c); });
		req.on('error', release);
		req.on('end', () => {
			if (over) { return deny(res, 413, 'request_too_large', 'The request is too large for an away job.'); }
			const body = Buffer.concat(chunks);
			const v = checkBody(body, modelRe, { web });
			if (!v.ok) { return deny(res, 403, 'permission_error', v.reason); }
			// what is forwarded is what was checked: the parsed body written out again (a duplicate key cannot mean one thing to the check and another upstream)
			forward(req, res, Buffer.from(JSON.stringify(v.body), 'utf8'));
		});
	});
	function forward(req, res, body) {
		const headers = {};
		for (const [k, v] of Object.entries(req.headers)) { if (!HOP.has(k.toLowerCase())) { headers[k] = v; } }
		headers.host = up.host;
		if (body) {
			headers['content-length'] = String(body.length); headers['content-type'] = 'application/json';
			for (const k of Object.keys(headers)) { if (k.toLowerCase() === 'content-encoding') { delete headers[k]; } }   // the body is sent out plain
		}
		headers.authorization = `Bearer ${opts.token}`;
		for (const k of Object.keys(headers)) { if (k.toLowerCase() === 'anthropic-beta') { delete headers[k]; } }
		const asked = String(req.headers['anthropic-beta'] || '').split(',').map(x => x.trim()).filter(Boolean);
		const betas = asked.filter(x => BETA_ALLOW.has(x));
		const dropped = asked.filter(x => !BETA_ALLOW.has(x));
		if (dropped.length && opts.log) { opts.log(`dropped beta: ${dropped.join(',').slice(0, 120)}`); }
		if (!betas.includes(OAUTH_BETA)) { betas.push(OAUTH_BETA); }
		headers['anthropic-beta'] = [...new Set(betas)].join(',');
		const pr = lib.request({ protocol: up.protocol, hostname: up.hostname, port: up.port || (up.protocol === 'http:' ? 80 : 443), method: req.method, path: req.url, headers }, pres => {
			counts.ok++;
			const h = {};
			for (const [k, v] of Object.entries(pres.headers)) { if (!HOP.has(k.toLowerCase())) { h[k] = v; } }
			res.writeHead(pres.statusCode || 502, h);
			pres.pipe(res);
		});
		pr.setTimeout(15 * 60 * 1000, () => pr.destroy(new Error('upstream timeout')));
		pr.on('error', () => { if (!res.headersSent) { res.writeHead(502, { 'content-type': 'application/json' }); } res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'Upstream unreachable' } })); });
		if (body) { pr.end(body); } else { req.pipe(pr); }
	}
	return listen(server, opts.sockPath, counts);
}

/** An IPv6 text as 16 bytes (handles "::" and a dotted IPv4 tail), or undefined. */
function v6Bytes(ip) {
	let t = ip.toLowerCase().replace(/%.*$/, '');
	const dot = /(\d+\.\d+\.\d+\.\d+)$/.exec(t);
	if (dot) {
		if (!net.isIPv4(dot[1])) { return undefined; }
		const q = dot[1].split('.').map(Number);
		t = t.slice(0, dot.index) + ((q[0] << 8) | q[1]).toString(16) + ':' + ((q[2] << 8) | q[3]).toString(16);
	}
	const halves = t.split('::');
	if (halves.length > 2) { return undefined; }
	const part = x => (x === '' ? [] : x.split(':'));
	const head = part(halves[0]), tailp = halves.length === 2 ? part(halves[1]) : [];
	const fill = 8 - head.length - tailp.length;
	if (halves.length === 1 ? head.length !== 8 : fill < 1) { return undefined; }
	const groups = halves.length === 1 ? head : [...head, ...new Array(fill).fill('0'), ...tailp];
	const out = Buffer.alloc(16);
	for (let i = 0; i < 8; i++) { if (!/^[0-9a-f]{1,4}$/.test(groups[i])) { return undefined; } out.writeUInt16BE(parseInt(groups[i], 16), i * 2); }
	return out;
}

/** The addresses of this machine (every interface), so a name that resolves to the host itself is refused. */
function ownAddresses() {
	const set = new Set();
	try {
		for (const list of Object.values(os.networkInterfaces())) {
			for (const i of list || []) {
				if (net.isIPv6(i.address)) { const b = v6Bytes(i.address); if (b) { set.add(b.toString('hex')); } } else { set.add(i.address); }
			}
		}
	} catch { /* none known */ }
	return set;
}

/** True only for a public unicast address: IPv4, IPv6 (v4-mapped, v4-compatible, 6to4, NAT64, link-local, site-local, unique-local are checked), and never an address of this host. */
function isPublicIp(ip, own = ownAddresses()) {
	if (net.isIPv6(ip)) {
		const b = v6Bytes(ip);
		if (!b) { return false; }
		if (own.has(b.toString('hex'))) { return false; }
		const zero10 = b.subarray(0, 10).every(x => x === 0);
		if (zero10 && b[10] === 0 && b[11] === 0) { return false; }                                          // ::/96: v4-compatible (deprecated), :: and ::1
		if (zero10 && b[10] === 0xff && b[11] === 0xff) { return isPublicIp(`${b[12]}.${b[13]}.${b[14]}.${b[15]}`, own); }   // v4-mapped: judged by its IPv4
		const g0 = b.readUInt16BE(0);
		if (g0 === 0x2002) { return isPublicIp(`${b[2]}.${b[3]}.${b[4]}.${b[5]}`, own); }   // 6to4 carries an IPv4 address
		if (g0 === 0x2001 && b[2] === 0 && b[3] === 0) { return false; }                      // Teredo
		if (g0 === 0x0064 && b[2] === 0xff && b[3] === 0x9b) { return false; }               // NAT64
		if (g0 === 0x2001 && b[2] === 0x0d && b[3] === 0xb8) { return false; }               // documentation
		if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) { return false; }          // link-local fe80::/10, site-local fec0::/10
		if ((g0 & 0xfe00) === 0xfc00 || (g0 & 0xff00) === 0xff00) { return false; }          // unique-local, multicast
		return (g0 & 0xe000) === 0x2000;                                                       // only global unicast 2000::/3
	}
	if (!net.isIPv4(ip)) { return false; }
	if (own.has(ip)) { return false; }
	const [a, b] = ip.split('.').map(Number);
	if (a === 0 || a === 10 || a === 127 || a >= 224) { return false; }
	if (a === 100 && b >= 64 && b <= 127) { return false; }       // CGNAT
	if (a === 169 && b === 254) { return false; }                 // link-local, cloud metadata
	if (a === 172 && b >= 16 && b <= 31) { return false; }
	if (a === 192 && (b === 168 || (b === 0 && ip.startsWith('192.0.0.')) || (b === 0 && ip.startsWith('192.0.2.')))) { return false; }
	if (a === 198 && (b === 18 || b === 19 || (b === 51 && ip.startsWith('198.51.100.')))) { return false; }
	if (a === 203 && b === 0 && ip.startsWith('203.0.113.')) { return false; }
	return true;
}

const lookupPublic = (host, cb) => {
	if (net.isIP(host)) { return cb(isPublicIp(host) ? undefined : new Error('not a public address'), host); }
	dns.lookup(host, { all: true }, (err, list) => {
		if (err) { return cb(err); }
		if (!list.length || list.some(a => !isPublicIp(a.address))) { return cb(new Error('not a public address')); }
		cb(undefined, list[0].address);
	});
};

/** Egress proxy on a unix socket. opts: { sockPath, log(msg), lookup (tests) }. */
function startEgressProxy(opts) {
	const lookup = opts.lookup || lookupPublic;
	const counts = { ok: 0, refused: 0 };
	const refuse = (why, to) => { counts.refused++; if (opts.log) { opts.log(`egress refused: ${why}`); } to(); };
	const server = http.createServer((req, res) => {
		let u;
		try { u = new URL(req.url); } catch { return refuse('bad url', () => { res.writeHead(400); res.end(); }); }
		const port = Number(u.port) || 80;
		if (u.protocol !== 'http:' || port !== 80) { return refuse('plain http only on port 80', () => { res.writeHead(403); res.end('refused'); }); }
		lookup(u.hostname, (err, addr) => {
			if (err) { return refuse(`${u.hostname}: ${err.message}`, () => { res.writeHead(403); res.end('refused'); }); }
			const headers = {}; for (const [k, v] of Object.entries(req.headers)) { if (!HOP.has(k.toLowerCase()) || k.toLowerCase() === 'host') { headers[k] = v; } }
			const pr = http.request({ hostname: addr, port: 80, method: req.method, path: u.pathname + u.search, headers }, pres => { counts.ok++; res.writeHead(pres.statusCode || 502, pres.headers); pres.pipe(res); });
			pr.setTimeout(60000, () => pr.destroy());
			pr.on('error', () => { if (!res.headersSent) { res.writeHead(502); } res.end(); });
			req.pipe(pr);
		});
	});
	server.on('connect', (req, sock, head) => {
		sock.on('error', () => { /* client gone */ });
		const m = /^([^:\s]+|\[[0-9a-fA-F:]+\]):(\d+)$/.exec(req.url || '');
		const port = m ? Number(m[2]) : 0;
		if (!m || (port !== 443 && port !== 80)) { return refuse(`port ${port}`, () => sock.end('HTTP/1.1 403 Forbidden\r\n\r\n')); }
		const host = m[1].replace(/^\[|\]$/g, '');
		lookup(host, (err, addr) => {
			if (err) { return refuse(`${host}: ${err.message}`, () => sock.end('HTTP/1.1 403 Forbidden\r\n\r\n')); }
			const up = net.connect(port, addr, () => { counts.ok++; sock.write('HTTP/1.1 200 Connection Established\r\n\r\n'); if (head && head.length) { up.write(head); } up.pipe(sock); sock.pipe(up); });
			up.setTimeout(5 * 60 * 1000, () => up.destroy());
			up.on('error', () => sock.destroy());
			sock.on('close', () => up.destroy());
		});
	});
	return listen(server, opts.sockPath, counts);
}

function listen(server, sockPath, counts) {
	return new Promise((resolve, reject) => {
		server.once('error', reject);
		server.listen(sockPath, () => resolve({ server, counts, close: () => new Promise(r => { server.close(() => r()); if (server.closeAllConnections) { server.closeAllConnections(); } }) }));
	});
}

module.exports = { KEY_ALLOW, badHistory, startAuthProxy, startEgressProxy, isPublicIp, allowed, ALLOW, checkBody, badContent, BETA_ALLOW, WEB_SERVER_TOOL, allowedModelRe, v6Bytes };
