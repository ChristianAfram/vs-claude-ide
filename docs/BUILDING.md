# Building VS Claude

The build is the standard Code - OSS gulp build with the changes in `docs/BRANDING.md`. Releases are built by `.github/workflows/release.yml` on a tag push; this page is for building by hand.

## Requirements

- Node.js `24.22.3` (the major version in `.nvmrc` is enforced by `preinstall`) and pnpm `12.16.0` (`corepack enable` picks it from `package.json`).
- Linux: `build-essential pkg-config libx11-dev libx11-xcb-dev libxkbfile-dev libsecret-1-dev libkrb5-dev`, plus `fakeroot dpkg` for a .deb and `rpm-build` for an .rpm.
- Windows: Visual Studio Build Tools (C++ workload), Python 3, Git. macOS: Xcode command line tools.
- About 8 GB of free RAM for the minified bundle and 15 GB of disk.

## Steps

```
pnpm install --frozen-lockfile
node scripts/vs-claude-fetch-claude-code.mjs            # Claude Code from Open VSX for this platform
export VS_CLAUDE_SEQUENTIAL_BUNDLE=1                      # bundle one entry point at a time (memory)
pnpm run gulp vscode-linux-x64-min                        # or vscode-win32-x64-min, vscode-darwin-arm64-min, vscode-darwin-x64-min
```

The result lands in `../VSCode-<platform>-<arch>`.

| Package | Tasks |
| --- | --- |
| Linux .deb | `vscode-linux-x64-prepare-deb`, `vscode-linux-x64-build-deb` (output `.build/linux/deb/amd64/deb/`) |
| Linux .rpm | `vscode-linux-x64-prepare-rpm`, `vscode-linux-x64-build-rpm` (output `.build/linux/rpm/x86_64/rpmbuild/RPMS/`) |
| Linux .tar.gz | `tar -czf vs-claude.tar.gz -C .. VSCode-linux-x64` |
| Windows setup | `vscode-win32-x64-inno-updater`, then `vscode-win32-x64-user-setup` (output `.build/win32-x64/user-setup/`); a zip of `..\VSCode-win32-x64` is the portable build |
| macOS | zip the `VS Claude.app` inside `../VSCode-darwin-<arch>` with `ditto -c -k --keepParent` |

Notes from building on Fedora: the minified bundle ran out of memory at 5 and 6 GB without the sequential switch (about 3 minutes with it); `localize2` keys must be string literals, a template literal fails the minified bundle; a full `typecheck-client` needs more than 6 GB, so check the touched folders with a temporary tsconfig on a small machine. Run heavy steps in a memory-capped scope (`systemd-run --user --scope -p MemoryMax=7G -p MemorySwapMax=0`) so a runaway build cannot freeze your desktop.

For development, `./scripts/code.sh` (Linux and macOS) or `scripts\code.bat` runs from source after `pnpm run compile`.

## Unsigned builds

Nothing is code-signed. macOS: the first start shows "cannot be opened because the developer cannot be verified": right-click the app and choose Open once (or `xattr -dr com.apple.quarantine "VS Claude.app"`). Windows: SmartScreen shows "Windows protected your PC": More info, Run anyway. Auto-update is not configured; download new releases.
