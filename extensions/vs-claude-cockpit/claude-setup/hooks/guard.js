#!/usr/bin/env node
'use strict';
// Safety guard for Bash commands (PreToolUse). Plain Node, any operating system. It never runs anything.
//   deny : an unanchored `pkill -f <pattern>` (it can kill unrelated processes, even your own session)
//   ask  : deletion commands (rm -r/-f, Remove-Item -Recurse, rmdir /s, del /s, git reset --hard, git clean, git branch -D,
//          uninstalling or removing packages): Claude must get a yes from you first
// Anything else passes silently. A bug in this file must never block work, so every failure ends in "allow".
const ASK = [
	[/(^|[\s;&|(])(sudo\s+)?rm\s+(-[a-z]*[rf][a-z]*|--recursive|--force)\b/i, 'deletes files (rm with -r or -f)'],
	[/\bRemove-Item\b[^\n;|&]*-Recurse/i, 'deletes a folder tree (Remove-Item -Recurse)'],
	[/(^|[\s;&|(])(rmdir|rd)\s+\/s\b/i, 'deletes a folder tree (rmdir /s)'],
	[/(^|[\s;&|(])del\s+[^\n;|&]*\/s\b/i, 'deletes files (del /s)'],
	[/\bgit\s+(-C\s+\S+\s+)?reset\s+[^\n;|&]*--hard\b/, 'git reset --hard throws away uncommitted work'],
	[/\bgit\s+(-C\s+\S+\s+)?clean\b/, 'git clean deletes untracked files'],
	[/\bgit\s+(-C\s+\S+\s+)?branch\s+[^\n;|&]*(-D\b|--delete\s+--force|-d\s+--force)/, 'git branch -D deletes a branch'],
	[/\b(npm|pnpm|yarn|bun)\s+(uninstall|remove|rm|unlink)\b/, 'removes a package'],
	[/\bpip3?\s+uninstall\b/, 'removes a package'],
	[/\b(apt|apt-get|dnf|yum|zypper|pacman|brew|winget|choco|scoop)\s+(remove|uninstall|purge|autoremove|erase|-R\w*)\b/, 'removes software'],
];

/** The pkill rule: `pkill -f` is allowed only when the pattern starts with ^ (anchored to the start of the command line). */
function unanchoredPkill(command) {
	const re = /\bpkill\b([^\n;|&]*)/g;
	let m;
	while ((m = re.exec(command))) {
		const rest = m[1];
		if (!/(^|\s)-[a-zA-Z]*f[a-zA-Z]*\b|--full\b/.test(rest)) { continue; }
		const pattern = rest.replace(/(^|\s)-[^\s]+/g, ' ').trim().replace(/^["']/, '');
		if (!pattern.startsWith('^')) { return true; }
	}
	return false;
}

/** decide(command) -> { decision: 'allow' | 'ask' | 'deny', reason } */
function decide(command) {
	const c = String(command || '');
	if (unanchoredPkill(c)) { return { decision: 'deny', reason: 'pkill -f without an anchored pattern (start it with ^) can kill unrelated processes. Use the process id or an anchored pattern.' }; }
	for (const [re, why] of ASK) { if (re.test(c)) { return { decision: 'ask', reason: `Needs a yes from the user: ${why}.` }; } }
	return { decision: 'allow', reason: '' };
}

if (require.main === module) {
	let raw = '';
	process.stdin.setEncoding('utf8');
	process.stdin.on('data', c => { raw += c; });
	process.stdin.on('end', () => {
		try {
			const input = JSON.parse(raw);
			if (input.tool_name && input.tool_name !== 'Bash') { return; }
			const r = decide(input.tool_input && input.tool_input.command);
			if (r.decision !== 'allow') { console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: r.decision, permissionDecisionReason: r.reason } })); }
		} catch { /* allow */ }
	});
}
module.exports = { decide };
