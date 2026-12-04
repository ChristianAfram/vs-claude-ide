# VS Claude: the look

Glass and depth across the window chrome, the cockpit screens, the editor and the icons; rich motion; the system UI font. Reference points: Zed, Warp, Arc, Raycast, macOS Liquid Glass. The look is on only while the colour theme "Graphite Glass" is active and `vsClaude.glass.enabled` is true; under any other theme every screen follows that theme's colours.

## Tokens (use these names as CSS custom properties `--vsc-*` and nothing else)
| Token | Value | Use |
| --- | --- | --- |
| radius-control | 8px | buttons, inputs, tabs, list rows |
| radius-card | 14px | side bar, panel, editor group cards, cockpit cards |
| radius-popup | 16px | quick input, menus, hovers, notifications, dialogs |
| gap | 8px | space between floating parts and around the window edge |
| blur-in | 12px | in-window backdrop blur for cards over cards |
| blur-pop | 20px | popups, quick input, menus |
| alpha-chrome | 0.62 | title bar, activity bar, side bar, panel, status bar backgrounds over the desktop |
| alpha-editor | 0.92 | editor and cockpit screen backgrounds (glass "lightly behind the code") |
| alpha-popup | 0.82 | popups |
| base | #2A2A2C graphite (rgb 42 42 44) | the tint that alphas apply to; darker step #1F1F21, lighter #323235 |
| hairline | 1px solid rgba(255,255,255,0.08) | card borders; top inner highlight rgba(255,255,255,0.06) |
| shadow-1 | 0 1px 2px rgba(0,0,0,.30), 0 2px 8px rgba(0,0,0,.18) | rows, chips |
| shadow-2 | 0 4px 12px rgba(0,0,0,.28), 0 12px 32px rgba(0,0,0,.22) | cards |
| shadow-3 | 0 8px 24px rgba(0,0,0,.35), 0 24px 64px rgba(0,0,0,.30) | popups, quick input |
| accent | #D97757 coral | focus, active indicator, primary buttons, progress, one highlight per view; never large fills except primary buttons and the status bar |
| text | rgba(255,255,255,.92) / .64 secondary / .42 tertiary | |
| motion-fast | 100ms | hover, press |
| motion-base | 180ms | tabs, list selection, toggles, chips |
| motion-slow | 280ms | panels, drawers, quick input, notifications |
| ease | cubic-bezier(0.22, 1, 0.36, 1) | everything that enters or moves |
| ease-exit | cubic-bezier(0.4, 0, 1, 1) at 0.7x duration | leaving |

Rich motion means: everything that appears enters (fade plus a 4 to 8 px rise or a scale from 0.98); hover and press have feedback; the active tab indicator slides; lists stagger in at 20 ms per row up to 8 rows; drawers and panels slide. Only `transform` and `opacity` animate. `workbench.reduceMotion` and `prefers-reduced-motion` switch it all to instant.

## Rules for every part

- Text contrast stays readable over any wallpaper: body text needs at least 4.5:1 against the tinted glass, assuming a bright backdrop.
- One look: the chrome, the cockpit screens, the editor and the icons use only these tokens. A value that is not in the table is a question, not a new token.
- Upstream code is changed as little as possible: new code lives in `src/vs/workbench/contrib/vsClaudeGlass/`, the theme and icons in built-in extensions.
- Everything sits behind settings so it can be switched off: `vsClaude.glass.enabled` (default true), `vsClaude.glass.windowTransparent` (default true), `vsClaude.motion` ("rich" default, "subtle", "off").
- A transparent window needs a compositor that supports it. On Linux a blur behind the window needs compositor support too (for example a blur extension on GNOME); without it the window is simply translucent.
