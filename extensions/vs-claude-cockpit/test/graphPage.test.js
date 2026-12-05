'use strict';
// The Knowledge map page: strict policy, nonce on inline scripts, the one pinned remote script, and the folder rule.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const G = require('../src/data/graphPage');

test('graph page: policy first in head, no network, images only from the webview; inline scripts get the nonce, vis-network gets its hash, other remote scripts stay blocked', () => {
	const html = `<html><head><title>g</title><script src="${G.VIS_URL}"></script><script src="https://evil.example/x.js"></script></head><body><script id="init" nonce="old">go()</script></body></html>`;
	const out = G.graphPageHtml(html, { cspSource: 'vscode-webview://abc', nonce: 'N0nce', baseHref: 'vscode-webview://abc/dir/' });
	const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(out)[1];
	assert.deepStrictEqual({
		first: out.startsWith('<html><head><meta http-equiv="Content-Security-Policy"'),
		policy: csp.split('; '),
		vis: out.includes(`<script src="${G.VIS_URL}" integrity="${G.VIS_SRI}" crossorigin="anonymous">`),
		evilUntouched: out.includes('<script src="https://evil.example/x.js">'),
		inline: out.includes('<script nonce="N0nce" id="init">') && !out.includes('nonce="old"'),
		base: out.includes('<base href="vscode-webview://abc/dir/">'),
	}, {
		first: true,
		policy: [`default-src 'none'`, `script-src 'nonce-N0nce' ${G.VIS_URL}`, `style-src vscode-webview://abc 'unsafe-inline'`, 'img-src vscode-webview://abc', 'font-src vscode-webview://abc', `connect-src 'none'`, `frame-src 'none'`, `object-src 'none'`, `form-action 'none'`, 'base-uri vscode-webview://abc'],
		vis: true, evilUntouched: true, inline: true, base: true,
	});
});

test('graph page: a graph file directly in home, in the root or in a folder above home is refused; its own folder below home is fine', () => {
	const home = path.resolve('/home/u');
	assert.deepStrictEqual([
		G.graphRootRefusal(path.join(home, 'graph.html'), home) !== '',
		G.graphRootRefusal(path.resolve('/graph.html'), home) !== '',
		G.graphRootRefusal(path.resolve('/home/graph.html'), home) !== '',
		G.graphRootRefusal(path.join(home, '.claude', 'graphify-out', 'graph.html'), home),
	], [true, true, true, '']);
});
