#!/usr/bin/env node
'use strict';
// PreToolUse / PostToolUse hook for away jobs that may use Framer (job.framer = true). Usage: node framerGuard.js pre|post <jobDir>
// Pre: the ONLY grant for Framer tools (anything without a grant is refused by dontAsk). It allows read-only helpers, ONE create_project per job,
// open_project only for the project this job created, and exec only after that, with no publish/domain/billing words in the code.
// Post: records the project that create_project returned in <jobDir>/framer-project.json.
// Limit, said plainly: the state file lives in the job folder, which the job can write, so a hostile job could forge it. It stops a model that
// drifts or is tricked by page text; it is not a wall against a determined one.
const fs = require('fs');
const path = require('path');

const PREFIX = 'mcp__claude_ai_Framer__';
const READ_ONLY = new Set(['list_workspaces', 'read_docs', 'view_image', 'create_upload_url']);
const BAD_CODE = /publish|deploy|customdomain|setdomain|\bdomain\b|billing|subscription|\bplan\b|deleteproject|removeproject/i;

const deny = reason => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `Away job rule: ${reason}` } });
const allow = reason => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', permissionDecisionReason: reason } });

/** Looks for the new project's id and URL in whatever shape the tool answered. */
function extractProject(response) {
	const text = typeof response === 'string' ? response : JSON.stringify(response || '');
	const tokens = new Set();
	let url = '';
	for (const m of text.matchAll(/https?:\\?\/\\?\/framer\.com\\?\/projects\\?\/([A-Za-z0-9_.-]+)/g)) { tokens.add(m[1]); url = url || m[0].replace(/\\/g, ''); }
	for (const m of text.matchAll(/"(?:projectId|project_id|id)\\?"\s*:\s*\\?"([A-Za-z0-9_.-]{8,})\\?"/g)) { tokens.add(m[1]); }
	return tokens.size ? { url, tokens: [...tokens] } : undefined;
}

const mentions = (value, state) => {
	const v = String(value || '');
	return !!v && state.tokens.some(t => t.length >= 8 && v.includes(t));
};

/** state: { tokens } or undefined. Returns the hook output. */
function decide(toolName, input, state) {
	if (!String(toolName).startsWith(PREFIX)) { return deny('only Framer tools are granted here'); }
	const t = toolName.slice(PREFIX.length);
	input = input || {};
	if (READ_ONLY.has(t)) { return allow(`read-only Framer helper ${t}`); }
	if (t === 'create_project') { return state ? deny('this job already created its project') : allow('create the job\'s own project'); }
	if (t === 'open_project') {
		if (!state) { return deny('create your own project first; no other project may be opened'); }
		return mentions(input.projectId, state) ? allow('the job\'s own project') : deny('only the project this job created may be opened');
	}
	if (t === 'exec') {
		if (!state) { return deny('create your own project first'); }
		const code = JSON.stringify(input);
		return BAD_CODE.test(code) ? deny('code that publishes, deploys or touches domains and billing is not allowed') : allow('edit in the job\'s own project');
	}
	return deny(`${t} is not allowed in an away job`);
}

function readState(jobDir) {
	try { const j = JSON.parse(fs.readFileSync(path.join(jobDir, 'framer-project.json'), 'utf8')); return Array.isArray(j.tokens) && j.tokens.length ? j : undefined; } catch { return undefined; }
}

function main(argv, stdinText) {
	const [mode, jobDir] = argv;
	let ev;
	try { ev = JSON.parse(stdinText); } catch { return mode === 'pre' ? deny('unreadable hook input') : {}; }
	if (mode === 'pre') { return decide(ev.tool_name, ev.tool_input, readState(jobDir)); }
	if (mode === 'post' && String(ev.tool_name) === `${PREFIX}create_project` && !readState(jobDir)) {
		const p = extractProject(ev.tool_response);
		if (p) { fs.writeFileSync(path.join(jobDir, 'framer-project.json'), JSON.stringify(p), { mode: 0o600 }); }
	}
	return {};
}

if (require.main === module) {
	let buf = '';
	process.stdin.setEncoding('utf8');
	process.stdin.on('data', d => { buf += d; });
	process.stdin.on('end', () => {
		let out;
		try { out = main(process.argv.slice(2), buf); } catch { out = process.argv[2] === 'pre' ? deny('guard error') : {}; }
		process.stdout.write(JSON.stringify(out));
	});
}

module.exports = { decide, extractProject, main, PREFIX };
