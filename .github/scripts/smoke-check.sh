#!/usr/bin/env bash
# Smoke test for an unpacked VS Claude build.
# Usage: smoke-check.sh <app-resources-dir> <executable> [--no-run]
#   <app-resources-dir>  the folder that holds product.json (resources/app)
#   <executable>         the Electron binary; run as node on out/cli.js to print the version
set -u
APP="$1"; EXE="$2"; RUN="${3:-run}"
fail=0
ok() { echo "PASS  $1"; }
bad() { echo "FAIL  $1"; fail=1; }

node -e '
const fs = require("fs"), path = require("path");
const app = process.argv[1];
const p = JSON.parse(fs.readFileSync(path.join(app, "product.json"), "utf8"));
const want = { nameShort: "VS Claude", nameLong: "VS Claude", applicationName: "vs-claude", dataFolderName: ".vs-claude" };
let bad = 0;
for (const [k, v] of Object.entries(want)) { if (p[k] !== v) { console.log("FAIL  product.json " + k + " = " + p[k]); bad = 1; } }
if (!Array.isArray(p.trustedExtensionPublishers) || !p.trustedExtensionPublishers.length) { console.log("FAIL  trustedExtensionPublishers missing"); bad = 1; }
const ext = path.join(app, "extensions", "vs-claude-cockpit");
for (const f of ["package.json", "src/onboarding/welcomeHtml.js", "src/ui/clawd/art.js"]) {
  if (!fs.existsSync(path.join(ext, f))) { console.log("FAIL  cockpit file missing: " + f); bad = 1; }
}
const files = fs.readdirSync(path.join(app, "extensions"));
if (files.some(n => /copilot/i.test(n))) { console.log("FAIL  copilot extension present"); bad = 1; }
process.exit(bad);
' "$APP" && ok "product.json names, trusted publishers, cockpit files, no copilot extension" || fail=1

[ -d "$APP/out/vs/platform/agentHost/node/copilot" ] && [ "$(find "$APP/node_modules.asar.unpacked" "$APP/node_modules" -maxdepth 2 -iname '*copilot-sdk*' 2>/dev/null | wc -l)" -gt 0 ] && bad "copilot SDK shipped" || ok "no copilot SDK shipped"

if grep -rIl --include='*.json' --include='*.js' -e 'crazychris' "$APP/product.json" "$APP/extensions/vs-claude-cockpit" >/dev/null 2>&1; then bad "personal name found"; else ok "no personal name in product.json and cockpit"; fi

if [ "$RUN" != "--no-run" ]; then
  out="$(ELECTRON_RUN_AS_NODE=1 "$EXE" "$APP/out/cli.js" --version 2>&1 | head -3)"
  if printf '%s' "$out" | head -1 | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+'; then ok "--version -> $(printf '%s' "$out" | head -1)"; else bad "--version printed: $out"; fi
fi
exit $fail
