# Notices

VS Claude is built on Code - OSS, Copyright (c) Microsoft Corporation, MIT License (`LICENSE.txt`, `ThirdPartyNotices.txt`). Upstream base: Code - OSS 1.149.0, commit `fd90a6deb021003d28f232fd2199a70348aa3d28`.

The VS Claude additions (the cockpit extension, the `vsClaude` core folders, the Graphite Glass theme and icons, build and packaging changes, templates and docs) are Copyright (c) 2026 the VS Claude authors and released under the MIT License, the same terms as upstream.

## Third-party material

- **crab-buddy** (https://github.com/pvjbuilds/crab-buddy), MIT License, Copyright (c) 2026 pvjbuilds: the cockpit crab (art, moods, takes) was ported from it to plain JavaScript in `extensions/vs-claude-cockpit/src/ui/clawd/`. The licence text is in `extensions/vs-claude-cockpit/THIRD_PARTY_NOTICES`.
- **Lucide** (https://lucide.dev), ISC License: a subset of the icon font and the source icons in `extensions/graphite-glass` and `extensions/glass-icons`; see their `THIRD_PARTY_NOTICES.md` and `LICENSES.md`.
- **Claude star mark**: the app icon and title-bar mark use the Claude star, a trademark of Anthropic, used here at the maintainer's decision and without Anthropic's endorsement. Replace the files listed in `docs/BRANDING.md` (Icons) if asked to.
- **Claude Code** is Anthropic's proprietary software. It is not stored in this repository and is **not bundled** in any VS Claude release package. The welcome screen installs it on the user's computer from Open VSX (`workbench.extensions.installExtension`, id `anthropic.claude-code`), where Anthropic publishes it under Anthropic's own terms.
- **Claude themes** (`h1dr0n.claude-theme`, https://open-vsx.org/extension/h1dr0n/claude-theme), MIT License: installed from Open VSX by the welcome screen on first run, not stored in this repository.

**Security note:** extension signature verification is off by default (`extensions.verifySignature` = `false`) because `@vscode/vsce-sign` is not part of this build; `anthropic` and `h1dr0n` are listed in `product.json` `trustedExtensionPublishers` so their first-run installs show no trust dialog. See the README, section "Security".

"Claude" and "Claude Code" are trademarks of Anthropic. "Visual Studio Code" and "VS Code" are trademarks of Microsoft. VS Claude is not affiliated with or endorsed by either company.
