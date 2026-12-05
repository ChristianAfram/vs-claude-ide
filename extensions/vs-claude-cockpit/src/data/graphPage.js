'use strict';
// The Knowledge map tab shows graphify's graph.html. That file is written by another tool and may be changed by anyone who can write the folder,
// so it runs under a strict policy: no network (connect-src 'none'), images, fonts and styles only from the webview's own source, inline scripts only
// with this page's nonce, and exactly one remote script: the vis-network build graphify links, pinned by URL and by its sha384 (Subresource Integrity).
const os = require('os');
const path = require('path');

const VIS_URL = 'https://unpkg.com/vis-network@9.1.6/standalone/umd/vis-network.min.js';
// sha384 of that file, the same bytes from unpkg and jsDelivr (checked 2026-12-05); a changed file is refused by the browser
const VIS_SRI = 'sha384-Ux6phic9PEHJ38YtrijhkzyJ8yQlH8i/+buBR8s3mAZOJrP1gwyvAcIYl3GWtpX1';

/**
 * Why the folder of the graph file may not be a webview resource root, or '' when it may. The home folder itself (or a folder that holds it, or the root) would
 * expose every file of the owner to the page.
 */
function graphRootRefusal(file, home = os.homedir()) {
	const dir = path.resolve(path.dirname(file));
	const h = path.resolve(home);
	const under = (a, b) => a === b || a.startsWith(b.endsWith(path.sep) ? b : b + path.sep);
	if (dir === path.parse(dir).root || under(h, dir)) { return `The knowledge map must sit in its own folder, not in ${dir}`; }
	return '';
}

/** The policy for the page. */
function graphCsp(cspSource, nonce) {
	return [`default-src 'none'`, `script-src 'nonce-${nonce}' ${VIS_URL}`, `style-src ${cspSource} 'unsafe-inline'`, `img-src ${cspSource}`, `font-src ${cspSource}`,
		`connect-src 'none'`, `frame-src 'none'`, `object-src 'none'`, `form-action 'none'`, `base-uri ${cspSource}`].join('; ');
}

/**
 * The HTML to put in the webview: the policy and a <base> first in <head>; every inline <script> gets the nonce; the vis-network tag gets its integrity hash;
 * every other remote script keeps its tag but is blocked by the policy.
 */
function graphPageHtml(html, { cspSource, nonce, baseHref }) {
	const head = `<meta http-equiv="Content-Security-Policy" content="${graphCsp(cspSource, nonce)}"><base href="${baseHref}">`;
	const out = String(html).replace(/<script\b([^>]*)>/gi, (m, attrs) => {
		const src = /\bsrc\s*=\s*["']?([^"'\s>]+)/i.exec(attrs);
		if (!src) { return `<script nonce="${nonce}"${attrs.replace(/\s*\bnonce\s*=\s*("[^"]*"|'[^']*'|[^\s>]*)/gi, '')}>`; }
		if (src[1] === VIS_URL) { return `<script src="${VIS_URL}" integrity="${VIS_SRI}" crossorigin="anonymous">`; }
		return m;
	});
	return /<head[^>]*>/i.test(out) ? out.replace(/<head[^>]*>/i, h => h + head) : head + out;
}

module.exports = { VIS_URL, VIS_SRI, graphRootRefusal, graphCsp, graphPageHtml };
