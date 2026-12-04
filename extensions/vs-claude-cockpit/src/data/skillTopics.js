'use strict';
// Editable map: skill folder name -> topic id. Anything not listed falls back to "other"
// (names ending in "craft", plus craft-anything, are Craft apps without being listed).

/** Topics in display order. `icon` names an SVG path in skillsHtml.js. */
const TOPICS = [
	{ id: 'sites', label: 'Sites & Framer', icon: 'globe' },
	{ id: 'seo', label: 'SEO & listings', icon: 'search' },
	{ id: 'selling', label: 'Selling & offers', icon: 'tag' },
	{ id: 'writing', label: 'Writing', icon: 'pen' },
	{ id: 'pictures', label: 'Pictures & media', icon: 'image' },
	{ id: 'system', label: 'System & agents', icon: 'cog' },
	{ id: 'craft', label: 'Craft apps', icon: 'palette' },
	{ id: 'other', label: 'Other', icon: 'dots' },
];

const BY_TOPIC = {
	sites: [
		'framer-mcp-design', 'framer-to-code-rebuild', 'fictional-business-only', 'recover-static-site-source',
		'static-site-form-endpoint', 'static-site-go-live', 'static-site-second-language', 'live-site-change-session',
		'site-section-screenshots', 'premium-motion-system', 'webkit-gtk-page-testing', 'content-migration-audit',
	],
	seo: ['local-seo-pass', 'local-seo-monthly', 'local-profile-and-listings', 'web-dashboards-via-browser-extension'],
	selling: ['selling-in-writing', 'offer-and-pricing', 'pitch-self-and-ideas', 'local-business-lead-list'],
	writing: ['article-writing'],
	pictures: ['flow-image-set-via-desk', 'website-imagery-direction', 'photo-edit-and-grade'],
	system: [
		'system-review', 'contract-first-fanout', 'claude-cli-headless', 'code-mode', 'graphify', 'live-machine-safety',
		'linux-desktop-enforcer', 'gnome-shell-extension-safely', 'agent-second-desktop', 'headless-chromium-cdp',
	],
	other: ['daily-ai-news-briefing'],
};

const NAME_TO_TOPIC = {};
for (const [topic, names] of Object.entries(BY_TOPIC)) { for (const n of names) { NAME_TO_TOPIC[n] = topic; } }

function topicFor(name) {
	if (NAME_TO_TOPIC[name]) { return NAME_TO_TOPIC[name]; }
	if (/craft$/.test(name) || name === 'craft-anything') { return 'craft'; }
	return 'other';
}

module.exports = { TOPICS, NAME_TO_TOPIC, topicFor };
