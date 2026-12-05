'use strict';
// Update check: one quiet call to GitHub's public releases API, at most once a day.
// Pure parts (parseVersion, isNewer, shouldCheck, decide) are tested; the network call is injected.

const RELEASE_API = 'https://api.github.com/repos/ChristianAfram/vs-claude-ide/releases/latest';
const DAY_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 10000;

/** Parse "v1.2.3" or "1.2.3" (a "-pre" suffix is kept out) into [1,2,3]; null when it is not a version. */
function parseVersion(text) {
	const m = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(String(text || '').trim());
	return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** True when the tag is a strictly newer version than the current one; false for anything unparseable. */
function isNewer(tag, current) {
	const a = parseVersion(tag), b = parseVersion(current);
	if (!a || !b || /-/.test(String(tag))) { return false; }
	for (let i = 0; i < 3; i++) {
		if (a[i] !== b[i]) { return a[i] > b[i]; }
	}
	return false;
}

/** At most one check per day. */
function shouldCheck(lastCheckMs, nowMs) {
	return typeof lastCheckMs !== 'number' || !(nowMs - lastCheckMs < DAY_MS) || nowMs < lastCheckMs;
}

/** Only https links on github.com are ever opened. */
function safeReleaseUrl(url, tag) {
	if (typeof url === 'string' && /^https:\/\/github\.com\/ChristianAfram\/vs-claude-ide\/releases\//.test(url)) { return url; }
	return 'https://github.com/ChristianAfram/vs-claude-ide/releases/tag/' + encodeURIComponent(String(tag));
}

/**
 * Decide what to do with a release payload: { notify, tag, url } where notify is true only for a newer
 * version that was not announced before.
 */
function decide(release, current, lastNotifiedTag) {
	const tag = release && typeof release.tag_name === 'string' ? release.tag_name : '';
	if (!release || release.draft === true || release.prerelease === true || !isNewer(tag, current) || tag === lastNotifiedTag) {
		return { notify: false, tag, url: '' };
	}
	return { notify: true, tag, url: safeReleaseUrl(release.html_url, tag) };
}

/** Fetch the latest release with a timeout and no auth. Returns the parsed JSON or null on any failure. */
async function fetchLatest(fetchFn = globalThis.fetch) {
	try {
		const res = await fetchFn(RELEASE_API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'vs-claude-update-check' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
		if (!res || !res.ok) { return null; }
		return await res.json();
	} catch {
		return null;
	}
}

module.exports = { RELEASE_API, DAY_MS, TIMEOUT_MS, parseVersion, isNewer, shouldCheck, decide, fetchLatest };
