'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseVersion, isNewer, shouldCheck, decide, DAY_MS } = require('../src/data/updateCheck');

test('isNewer compares numerically, ignores junk, drafts and prereleases', () => {
	assert.deepStrictEqual({
		parse: parseVersion('v0.10.2'),
		bad: parseVersion('latest'),
		patch: isNewer('v0.1.1', '0.1.0'),
		tenVsNine: isNewer('0.10.0', '0.9.9'),
		same: isNewer('v0.1.0', '0.1.0'),
		older: isNewer('v0.0.9', '0.1.0'),
		pre: isNewer('v0.2.0-rc1', '0.1.0'),
		junk: isNewer('nightly', '0.1.0'),
	}, { parse: [0, 10, 2], bad: null, patch: true, tenVsNine: true, same: false, older: false, pre: false, junk: false });
});

test('shouldCheck: once a day, and a clock set back does not block it', () => {
	const now = 1e12;
	assert.deepStrictEqual({
		never: shouldCheck(undefined, now),
		hourAgo: shouldCheck(now - 3600e3, now),
		dayAgo: shouldCheck(now - DAY_MS, now),
		future: shouldCheck(now + 5e6, now),
	}, { never: true, hourAgo: false, dayAgo: true, future: true });
});

test('decide: notifies once per version, never for draft or a foreign link', () => {
	const rel = { tag_name: 'v0.2.0', html_url: 'https://github.com/ChristianAfram/vs-claude-ide/releases/tag/v0.2.0' };
	assert.deepStrictEqual({
		fresh: decide(rel, '0.1.0', ''),
		again: decide(rel, '0.1.0', 'v0.2.0'),
		draft: decide({ ...rel, draft: true }, '0.1.0', '').notify,
		none: decide(null, '0.1.0', '').notify,
		evil: decide({ tag_name: 'v0.3.0', html_url: 'https://evil.example/x' }, '0.1.0', '').url,
	}, {
		fresh: { notify: true, tag: 'v0.2.0', url: rel.html_url },
		again: { notify: false, tag: 'v0.2.0', url: '' },
		draft: false, none: false,
		evil: 'https://github.com/ChristianAfram/vs-claude-ide/releases/tag/v0.3.0',
	});
});
