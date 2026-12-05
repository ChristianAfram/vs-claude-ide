#!/usr/bin/env node
'use strict';
// Writes claude-setup/SETUP-PROMPT.md: the copy-paste edition of the "Set up my Claude brain" prompt, generated from the same
// builder the welcome screen uses (src/onboarding/welcomeState.js), so the two never drift apart. A test checks that the file is current.
// Usage: node scripts/build-setup-prompt.js        (rewrites the file)
const fs = require('fs');
const path = require('path');
const { buildSetupPrompt } = require('../src/onboarding/welcomeState');

const OUT = path.join(__dirname, '..', 'claude-setup', 'SETUP-PROMPT.md');

function renderSetupPromptMd() {
	const prompt = buildSetupPrompt({ templatesDir: '', claudeDir: '~/.claude', userName: '', notesDir: '', standalone: true, platform: 'linux', homeDir: '' });
	return `# Set up my Claude brain: copy-paste edition

For people who already run Claude Code (in a terminal, another editor, or the desktop app) and want the same setup that VS Claude builds on its welcome screen. It needs no VS Claude.

1. Open Claude Code in any folder.
2. Paste everything in the box below and press Enter.
3. Answer the multiple-choice questions. Claude looks at your \`~/.claude\` folder (on Windows \`%USERPROFILE%\\.claude\`) first:
   - **Empty or missing:** it interviews you, then builds the whole skeleton (CLAUDE.md index, SOUL.md, MEMORY.md, knowledge, skills, agents, hooks, local git history).
   - **Already set up:** it audits what you have, shows a gap list, and proposes additions file by file. It never overwrites or deletes; a conflicting file gets a \`<name>.new\` beside it, and you decide per file.

The templates it uses are the files next to this one, [claude-setup](https://github.com/ChristianAfram/vs-claude-ide/tree/main/extensions/vs-claude-cockpit/claude-setup). Nothing is pushed anywhere: the new history stays on your computer.

\`\`\`text
${prompt}
\`\`\`
`;
}

if (require.main === module) { fs.writeFileSync(OUT, renderSetupPromptMd()); console.log('wrote ' + OUT); }
module.exports = { renderSetupPromptMd, OUT };
