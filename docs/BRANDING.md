# VS Claude: branding and build changes against Code - OSS 1.149.0

The product name, data folders and icon are ours; the built-in Copilot chat is switched off; the extension gallery is Open VSX, never the Microsoft Marketplace. Claude Code (Anthropic's extension) is neither stored in this repository nor bundled in the packages: the welcome screen installs it from Open VSX on the first run.

## product.json

| Key | Upstream | Here |
| --- | --- | --- |
| `nameShort` / `nameLong` | `Code - OSS` | `VS Claude` |
| `applicationName` | `code-oss` | `vs-claude` |
| `dataFolderName`, `sharedDataFolderName` | `.vscode-oss`, `.vscode-oss-shared` | `.vs-claude`, `.vs-claude-shared` |
| `urlProtocol`, `linuxIconName`, `linuxDesktopName` | `code-oss`, `code-oss`, `com.visualstudio.CodeOSS` | `vs-claude` |
| `serverApplicationName`, `serverDataFolderName`, `tunnelApplicationName` | `code-server-oss`, `.vscode-server-oss`, `code-tunnel-oss` | `vs-claude-server`, `.vs-claude-server`, `vs-claude-tunnel` |
| `win32DirName`, `win32NameVersion`, `win32RegValueName`, `win32ShellNameShort`, `win32AppUserModelId`, `win32MutexName` and the tunnel mutexes | Code OSS values | `VS Claude`, `VSClaude`, `VS C&laude`, `VSClaude.VSClaude`, `vsclaude` |
| `win32x64AppId`, `win32arm64AppId`, `win32x64UserAppId`, `win32arm64UserAppId` | Microsoft's GUIDs | new GUIDs generated for this project |
| `darwinBundleIdentifier`, `darwinProfileUUID`, `darwinProfilePayloadUUID` | `com.visualstudio.code.oss` and Microsoft's UUIDs | `com.vsclaude.app`, new UUIDs |
| `extensionsGallery` | absent | Open VSX (`https://open-vsx.org/vscode/gallery`) |
| `defaultChatAgent` | Copilot ids and URLs | inert stub: extension ids kept (several core sites read them unguarded), every URL and command empty |
| `builtInExtensionsEnabledWithAutoUpdates` | `["GitHub.copilot-chat"]` | `[]` |
| `builtInExtensions` | upstream list | unchanged (Claude Code is installed at first run, see below) |

Still pointing upstream: `reportIssueUrl`, `licenseUrl`, `serverLicenseUrl`, `voiceWsUrl`, `webviewContentExternalBaseUrlTemplate`, `trustedExtensionAuthAccess`. Set them before publishing a product that offers those features.

## Claude Code

Claude Code is Anthropic's proprietary software. It is not in `builtInExtensions`, not committed and not part of any release package. On the first run the welcome screen (`extensions/vs-claude-cockpit/src/onboarding/`) runs `workbench.extensions.installExtension` for `anthropic.claude-code`, which downloads the right platform build from the Open VSX gallery set in `product.json` (`extensionsGallery`). The page shows progress and, if the download fails, a Try again button, a button that opens the Extensions view on the extension, and a link to its Open VSX page. You need your own Claude account to use it.

## Build changes

- Copilot is not packaged: `build/lib/extensions.ts`, `build/gulpfile.vscode.ts` and `build/gulpfile.reh.ts` skip the Copilot extension, its platform package and its ripgrep shim unless `VS_CLAUDE_BUILD_COPILOT=1`. `package.json` scripts `compile`, `watch` and `watch-transpile` no longer run the Copilot steps.
- `VS_CLAUDE_SEQUENTIAL_BUNDLE=1` makes `build/next/index.ts` bundle the entry points one at a time (the parallel minified bundle needs more than 6 GB).
- `build/linux/dependencies-generator.ts`: `FAIL_BUILD_FOR_NEW_DEPENDENCIES` is false so a newer glibc does not fail the RPM build.
- `resources/linux/rpm/code.spec.template`: vendor and packager fields, and `cd %{_topdir}/BUILD` for rpm 6.
- Defaults: `resources/vs-claude-defaults/settings.json`; the cockpit also contributes `configurationDefaults` (built-in chat off, Claude Code in the side bar).

## Icons

The app icon is the VS Claude mark: the Claude star in coral (`#D97757`) on a graphite squircle (`#323235` to `#232325`). The star path comes from the Claude Code extension's logo; it is Anthropic's mark, used here by the maintainer's decision (see `NOTICE.md`). Masters: `resources/linux/vs-claude-icon.svg` and `vs-claude-icon-1024.png`; `docs/logo-256.png` is the README logo. `code.png` and `rpm/code.xpm` carry about 10% transparent padding; `resources/server/*` are full-bleed squircles; the title-bar and sign-in marks are `src/vs/workbench/browser/media/code-icon.svg` and `extensions/github-authentication/media/code-icon.svg`.

`scripts/vs-claude-make-icons.py` (Pillow) regenerates `resources/win32/code.ico` (16 to 256 px), `code_150x150.png`, `code_70x70.png` and `resources/darwin/code.icns` (PNG chunks, 128 to 1024 px) from the 1024 px PNG. Still upstream: the Windows installer images (`resources/win32/*.bmp`, `appx/`) and the macOS document-type icons. Originals of the replaced upstream icons are in `resources/linux/upstream-icons/`.
