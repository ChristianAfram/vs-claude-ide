// Packages the theme into a .vsix to prove it packages. Publishes nothing.
// Usage: node scripts/package-vsix.js [output folder]   (default: ./dist-vsix)
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, 'dist-vsix'));
fs.mkdirSync(out, { recursive: true });
const r = spawnSync('npx', ['--yes', '@vscode/vsce', 'package', '--allow-missing-repository', '--out', path.join(out, 'graphite-glass.vsix')], { cwd: root, stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
