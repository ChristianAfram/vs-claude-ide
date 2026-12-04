'use strict';
// Ported from crab-buddy (https://github.com/pvjbuilds/crab-buddy): hooks/crab.ts (season, take counts, calendar scene,
// tool classifier, pet lines) and docs/glossary.ts (mood names), TypeScript to plain JavaScript, trimmed to what a
// cockpit screen needs. MIT License. Copyright (c) 2026 pvjbuilds. Full text: THIRD_PARTY_NOTICES in the cockpit folder.
// Cockpit only: not part of the Graphite Glass theme pack.
// Pure functions, no node or DOM: the same source also runs inside the webview pages.

/** The 31 moods of the crab, with what each one means (docs glossary). */
const MEANING = {
  idle: 'Idle: waiting for your message', think: 'Thinking', read: 'Reading and searching files',
  build: 'Editing files and running commands', saw: 'Editing files and running commands', type: 'Editing files and running commands',
  paint: 'Editing files and running commands', gear: 'Editing files and running commands', test: 'Running tests',
  testp: 'Tests passed', testf: 'Tests failed', debug: 'A command failed: fixing it', dizzy: 'Three failures in a row',
  fixed: 'Tests pass again after a failure', done: 'Turn finished', doze: 'Dozing: nothing happened for a while',
  night: 'Night owl: between midnight and 5 am', web: 'Searching and reading the web', sub: 'A subagent is working',
  codex: 'Another model is working', git: 'Committing and pushing with git', inst: 'Installing a package',
  browse: 'Driving a browser and the screen', mcp: 'Using a connected tool', plan: 'Planning the work', skill: 'Loading a skill',
  sync: 'Syncing branches with git', ship: 'Shipping: deploys and pull requests', ask: 'Waiting for your reply',
  long: 'This has run for a long time', comp: 'Compacting the conversation',
};

const BUILDS = ['build', 'saw', 'type', 'paint', 'gear'];
const SCENE = 14000;
const NEW_MOODS = new Set(['browse', 'mcp', 'plan', 'skill', 'sync', 'ship']);
const BUSY = new Set(['think', 'read', 'test', 'long']);
const CALM = new Set(['idle', 'doze', 'night']);
const isBuild = (m) => BUILDS.indexOf(m) >= 0;
const baseTakes = (mood) => isBuild(mood) || NEW_MOODS.has(mood) ? 2 : BUSY.has(mood) ? 9 : 4;

/** The calendar look of a moment, or undefined: christmas, newYear, friday (from 16:00), weekend, sundayNight (from 18:00). */
function season(now, force) {
  const SEASONS = ['friday', 'weekend', 'sundayNight', 'christmas', 'newYear'];
  if (SEASONS.indexOf(force) >= 0) { return force; }
  const d = new Date(now === undefined ? Date.now() : now), month = d.getMonth(), day = d.getDate(), weekday = d.getDay(), hour = d.getHours();
  if (month === 11 && day >= 18 && day <= 30) { return 'christmas'; }
  if ((month === 11 && day === 31) || (month === 0 && day <= 7)) { return 'newYear'; }
  if (weekday === 5 && hour >= 16) { return 'friday'; }
  if (weekday === 6 || (weekday === 0 && hour < 18)) { return 'weekend'; }
  if (weekday === 0) { return 'sundayNight'; }
  return undefined;
}

// Idle and done (and doze at the weekend) have seven extra calendar scenes when their season matches.
const calendarTake = (m, s) => (s === 'weekend' && (m === 'idle' || m === 'doze' || m === 'done')) || ((s === 'friday' || s === 'sundayNight') && (m === 'idle' || m === 'done'));
/** How many takes a mood has (take 0 is the first look). */
const takes = (mood, s) => baseTakes(mood) + (calendarTake(mood, s) ? 7 : 0);

const SLOT = 3 * SCENE;
const mod7 = (n) => ((n % 7) + 7) % 7;
const dayNumber = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
const dayStart = (day) => { const d = new Date(day * 86400000); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime(); };
function shuffledDay(day) {
  let seed = day >>> 0;
  const order = [0, 1, 2, 3, 4, 5, 6];
  for (let i = 6; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor(seed / 0x100000000 * (i + 1));
    const t = order[i]; order[i] = order[j]; order[j] = t;
  }
  return order;
}
function dayOrder(day) {
  const order = shuffledDay(day), midnight = dayStart(day);
  const first = mod7(Math.floor(midnight / SLOT)), last = mod7(Math.floor((midnight - 1) / SLOT));
  const prev = shuffledDay(day - 1);
  if (order[first] === prev[last] || order[first] === prev[(last + 1) % 7]) {
    if (order[first] === dayOrder(day - 1)[last]) { order.push(order.shift()); }
  }
  return order;
}
/** Which of the seven calendar scenes plays at a moment (0..6): one per 42 s slot, never the same twice in a row. */
const calendarScene = (now) => dayOrder(dayNumber(new Date(now)))[mod7(Math.floor(now / SLOT))];

/**
 * Which take of a mood to show. `seed` picks the first (a screen passes something stable, like a job id, so the crab does
 * not change on every poll); a calendar look uses its scene for the moment. Build scenes use take 0.
 */
function pickTake(mood, seed, now, s) {
  now = now === undefined ? Date.now() : now;
  const n = takes(mood, s);
  if (calendarTake(mood, s)) { return baseTakes(mood) + calendarScene(now); }
  if (isBuild(mood)) { return 0; }
  return Math.abs(seed | 0) % baseTakes(mood);
}

const TEST = /\b(pytest|jest|vitest|unittest|rspec|phpunit|plugin test|(npm|pnpm|yarn|bun|go|cargo|deno|playwright|dotnet|mvn|gradle|gradlew|swift|make) test)\b/;
const INSTALL = /\b((npm|pnpm|yarn|bun) (i|install|add)|pip3? install|uv (add|pip install|tool install)|brew install)\b/;
const LOOK = /^(cd|ls|tree|pwd|cat|head|tail|less|wc|file|stat|which|echo|grep|rg|fd|find|jq|diff|sed -n|git (status|log|diff|show|blame))\b/;
const reads = (cmd) => !/(?<![0-9&])>/.test(cmd) && cmd.split(/&&|\|\||;|\|/).every((s) => LOOK.test(s.trim()));

/** The mood a tool call starts (hooks/crab.ts classify). `tool` is a Claude Code tool name, `command` the Bash command if known. */
function classify(tool, command) {
  tool = String(tool || ''); command = typeof command === 'string' ? command : '';
  if (/^(EnterPlanMode|ExitPlanMode|TodoWrite)$/.test(tool)) { return 'plan'; }
  if (tool === 'Skill') { return 'skill'; }
  if (/^mcp__/i.test(tool)) { return /browser|chrome|playwright|computer[-_]use/i.test(tool) ? 'browse' : 'mcp'; }
  if (tool === 'AskUserQuestion') { return 'ask'; }
  if (tool === 'Agent' || tool === 'Task') { return 'sub'; }
  if (/^(WebSearch|WebFetch)$/.test(tool)) { return 'web'; }
  if (/^(Read|Grep|Glob|LS)$/.test(tool)) { return 'read'; }
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) { return 'build'; }
  if (tool !== 'Bash') { return 'think'; }
  if (TEST.test(command)) { return 'test'; }
  if (/(^|[\s;&|/])(codex|agy)\s/.test(command)) { return 'codex'; }
  if (/\bgit (commit|push)\b/.test(command)) { return 'git'; }
  if (/\bgit\s+(pull|fetch|merge|rebase|checkout|switch|stash)\b/.test(command)) { return 'sync'; }
  if (/\b(docker|kubectl|vercel)\b|\bgh\s+(pr\s+create|release)\b|\bfly\s+deploy\b|\bnpm\s+publish\b/.test(command)) { return 'ship'; }
  if (INSTALL.test(command)) { return 'inst'; }
  if (reads(command)) { return 'read'; }
  return 'build';
}

const PET_LINES = [
  'Hehe, that tickles.', 'Gentle claws, happy crab.', 'Shell scratches accepted.', 'You found the happy spot.',
  'Tiny crab, big feelings.', 'A little pat goes a long way.', 'My shell needed that.', 'Purring sideways.',
  'Claws up for kindness.', 'One happy little crustacean.',
];
const PET_RARE = 'I have adopted you. Pay in snacks.';
/** What the crab says when petted: ten lines, and one rare one every 25th pet. */
const petLine = (seed) => seed % 25 === 0 ? PET_RARE : PET_LINES[Math.abs(seed) % 10];

module.exports = { MEANING, BUILDS, season, takes, baseTakes, calendarScene, pickTake, classify, petLine, PET_LINES, PET_RARE };
