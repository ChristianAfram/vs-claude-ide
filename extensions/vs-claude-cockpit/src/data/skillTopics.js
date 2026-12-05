'use strict';
// Skill topics are worked out from each skill's own name and description (keyword rules, first match wins), never from a list of
// skill names: whatever skills a user has end up in a sensible group, and anything that matches no rule lands in "Other".

/** Topics in display order. `icon` names an SVG path in skillsHtml.js. */
const TOPICS = [
	{ id: 'sites', label: 'Websites & design', icon: 'globe' },
	{ id: 'seo', label: 'Search & listings', icon: 'search' },
	{ id: 'selling', label: 'Selling & business', icon: 'tag' },
	{ id: 'writing', label: 'Writing', icon: 'pen' },
	{ id: 'pictures', label: 'Pictures & media', icon: 'image' },
	{ id: 'system', label: 'Code & agents', icon: 'cog' },
	{ id: 'other', label: 'Other', icon: 'dots' },
];

/** Ordered rules: [topic id, regex tested on "<name> <description>" in lower case]. More specific topics come first. */
const RULES = [
	['seo', /\b(seo|search console|serp|ranking|backlink|sitemap|google business|listings?)\b/],
	['pictures', /\b(photos?|photograph\w*|images?|pictures?|video|reels?|retouch\w*|illustration|imagery|screenshots?|graphics?)\b/],
	['sites', /\b(websites?|web ?sites?|web pages?|landing|html|css|framer|wordpress|static site|astro|deploy\w*|domain|frontend|front-end|ui design|design system)\b/],
	['selling', /\b(sell\w*|sales|pric(e|es|ing)|offers?|pitch\w*|leads?|marketing|customers?|clients?|invoices?|business)\b/],
	['writing', /\b(writ(e|ing|er)|articles?|blog|copy|essay|editing text|proofread\w*|translat\w*)\b/],
	['system', /\b(code|coding|agents?|subagents?|git|debug\w*|refactor\w*|test(s|ing)?|review\w*|build|cli|script\w*|api|mcp|hooks?|linux|server|database|typescript|python|rust)\b/],
];

/** The topic id for one skill. Uses the name and the description; falls back to "other". */
function topicFor(name, description = '') {
	const text = `${String(name || '').replace(/[-_]+/g, ' ')} ${String(description || '')}`.toLowerCase();
	for (const [id, re] of RULES) { if (re.test(text)) { return id; } }
	return 'other';
}

module.exports = { TOPICS, RULES, topicFor };
