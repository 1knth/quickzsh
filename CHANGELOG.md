# Changelog

All notable user-facing changes to `quickzsh` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## 0.6.0 - 2026-12-30

### Added
- Four themes: **Windows 10** (Start menu with live tiles), **Windows 11** (frosted taskbar with quick settings), **Gruvbox** (vertical bar with gauges and a music card) and **Rosé Pine** (glass pills and a dashboard). Open or close each one's panel with `quickzsh ctl windows-10`, `windows-11`, `gruvbox` or `rose-pine`. The weather tile shows San Francisco until you change `weather` in `themes/windows-10/index.tsx`.
- The notch island now comes with **Taskbar** and **Workspace dock** too.
- Buttons in the shipped themes open their own menus instead of System Settings: apps with search, Wi-Fi, sound, battery, system, calendar, Bluetooth and power. Right-click an app in the Windows themes for its windows, hide and quit.
- More values and actions for your own widgets: `useInstalledApps`, `useBusyApps`, `useBluetooth`, `useBatteryHealth` and `useNetworkAddresses`, plus `useTextInput` for typing into popups, `usePopup` for tracking the open popup, and `power()` for screen-off, sleep, log-out, restart and shut-down. See [Hooks](docs/REFERENCE.md#hooks).
- Theme menus live as plain files in each theme's `components/menus/` folder, ready to edit or copy.
- `useReservedSpace({ top, bottom, left, right })` keeps windows clear of bars on any edge (all four sides with Ring; top and bottom with yabai). With Ring, windows now leave room for the Gruvbox vertical bar.
- `useHotkeys` accepts `delete` and `forward-delete`, and multiple mounted components can register different shortcuts at the same time.
- Native `<TextInput>` primitive with opt-in key focus (single-line `NSTextField` and multiline `NSScrollView` + `NSTextView`, standard `Cmd+C/V/X/A/Z` editing, IME composition, `autoFocus`, and restoring the previously active app on `Escape`, blur, edit mode, hide, or unmount).
- `experimental.useSpaces()` experimental, read-only hook for per-display macOS Space state (`displayId`, `spaceId`, `desktopNumber`, `desktopCount`, `isFullscreen`) backed by private `SkyLight.framework` APIs (degrading to `null` IDs if macOS changes), on its own lazy `spaces` topic so `useScreen()` surfaces do not re-render on Space switches.
- Numeric `CGDirectDisplayID` targeting on `<Surface screen={id}>` (cleanly mounting zero windows while disconnected and remounting on reconnect), optional `displayId` targeting on `placeWindow(windowId, frame, displayId?)`, and optional `cgWindowId`, `bounds`, and `displayId` fields on `WindowSnapshot` in `useWindows()`.
- `useHotkeyErrors()` hook surfacing structured shortcut registration failures (`invalid`, `conflict`, `failed`) in TSX alongside host error logs.

### Changed
- New installs start on **Taskbar** instead of Home, and the welcome guide recordings match the current seven themes.
- With one menu open, clicking another button switches to it in one click across all shipped themes.

### Removed
- **Home** and **Float** no longer come with quickzsh. If you already have them, they stay in your `themes/` folder and keep working. Delete `themes/home` and `themes/float` to remove them from the picker.

### Fixed
- **In-app and CLI updater stability and security:** Menu bar updates no longer deadlock during LaunchAgent shutdown, wait safely for `launchd` unload/re-bootstrap (with 3 s bootstrap retries and clean single-pass shutdown), fail closed when a release asset's SHA-256 digest is missing, pin release and download URLs to `1knth/quickzsh` without custom ports or credentials, stage updates in owner-only (`0700`) directories, verify `CFBundleExecutable` and reject symlinked bundles/files inside DMGs, refuse to drop bundled Bun when only `-without-bun` is present, and sign the bundled `bun` binary so `codesign --verify --strict --deep` succeeds on release DMGs.
- **macOS 27.3+ compatibility:** Upgrading from per-app to All Applications Accessibility attaches window observers to already-running apps without restarting QuickZsh; `MenuBarGuard` recognizes `MenuBarAgent` alongside Control Center; and `useBatteryHealth` parses inline `BatteryData` cleanly instead of showing `NaN%`.
- **Window manager & display stability:** Quitting QuickZsh flushes window manager space cleanup so Ring and yabai no longer leave an empty bar gap; dragging or resizing a widget on a multi-display setup stays on its own display; and multiple bars reserving space aggregate cleanly.
- **Host & runtime reliability:** Serialized `RuntimeBridge` reload teardown off the main thread so the previous Bun worker finishes shutdown cleanup (bounded to ~300 ms) before the replacement spawns, fixed pipe read blocking, `useTextInput` Delete now removes complete Unicode grapheme clusters (emoji, ZWJ sequences, combining marks) instead of splitting UTF-16 surrogates, `Keep Awake` stays active after closing its popup, `useBluetooth` parses right-earbud battery and invalid JSON safely, broken `.app` symlinks no longer crash app search, fast typing preserves keystrokes, and desktop Macs no longer see a battery tile in Windows 10 or an empty Display card in Control Center.

## 0.5.0 - 2026-12-28

### Added
- In-app updater: **Check for Updates...** in the menu bar icon (with an automatic daily check and version label) and `quickzsh update` (`--check` to only check). Downloads the matching bundled-Bun or `-without-bun` DMG from GitHub Releases, verifies its SHA-256 digest and code signature, swaps `/Applications/QuickZsh.app`, and relaunches.
- Built-in window manager connectors for **AeroSpace** and **yabai** alongside `ring-wm`, with automatic detection in `useWindowManager()`, `WorkspaceDock`, and `quickzsh doctor`.
- **Window Manager** selector in the menu bar icon, in the Welcome guide (including **No WM**, which defaults to the **Taskbar** theme), and via `quickzsh ctl wm list` / `use <id|auto|none>`, saved across restarts.
- `connectWindowManager(wm, read, actions)` (plus `createWindowManager`, `run`, `json`, `refreshWindowManager`, and `quickzsh ctl wm refresh`) for connecting custom window managers without boilerplate.
- Optional: the notch's music tab can show and control YouTube, Apple Music, podcasts and other apps. It is off until you choose **Set up**, then **Turn on**, and there is nothing to install. Change it later with `quickzsh ctl island media on` or `off`. See [Media from any app](docs/NOTCH_ISLAND.md#media-from-any-app-optional).
- `useMedia()` gives your own widgets the same information and controls.
- **Workspace dock** opens the same control center as Winter 2017 when you click the clock.
- `useControls()`, `setSwitch()`, `setLevel()` and `setAudioOutput()` let your own widgets show and change those settings.
- `quickzsh doctor` says whether media controls are on.
- **Winter 2017** theme: a notch island, a misty pill bar with your workspaces and windows, and a frosted glass clock on the desktop with the date and this week's days. With a window manager, a menu in the bar arranges windows side by side, top and bottom, as tabs or filling the screen. Its control center has Wi-Fi, dark mode, Night Shift, True Tone, keep awake, screen and keyboard brightness, volume, microphone and speaker choice, and asks for no macOS permission. It works with or without a window manager. To add it to an existing setup, run `quickzsh update-themes`.
- Automatic theme picker thumbnails captured directly from each theme's own windows (no Screen Recording permission needed, no hand-coded preview JSX required; exporting `preview` still overrides).
- The welcome guide shows a short recording of every step, and has two new ones: **Or just ask your agent** and **Add a window manager**, which walks through installing [Ring](https://github.com/1knth/ring-wm).
- An agent skill that teaches Claude Code, Codex and other agents to make themes and widgets. Add it from the welcome guide or with `quickzsh skill`. See [Ask your agent](docs/GETTING_STARTED.md#ask-your-agent).
- `quickzsh update-themes` brings an older setup up to date: it adds new shipped themes and replaces older single-file ones with their folders. Your own themes and any you edited stay as they are. See [Get new themes after updating](docs/GETTING_STARTED.md#get-new-themes-after-updating).
- `Image` plays local `.gif` files.
- Every entry in `quickzsh logs` starts with the local date and time, including widget `console.log` output.

### Changed
- Shipped themes use about a third of the background CPU they did while nothing is happening. Clocks in shipped themes and starter widgets created by `quickzsh new` redraw when the minute changes, and the notch's timer and music progress only tick while in use. `docs/WIDGETS.md` and the agent skill now cover building fast, readable components.
- `useClock(60_000)` changes as each minute starts, `useInterval(callback, null)` pauses, and widgets styled with CSS are only rebuilt when something they show has changed.
- **Workspace dock** dims the workspace number so the app name stands out.
- **Edit Layout** darkens the screen slightly and brings everything you can move to the front, including widgets behind windows. Widgets glide into place, line up with each other and lock back onto their marked default spot. Hold Option (⌥) while dragging to turn off snapping, which a small label near the middle of the screen confirms. Click the darkened screen or press Esc to finish.
- The welcome guide teaches with a small clock widget you create, change, move and delete, instead of editing the guide itself.
- The theme picker wraps into rows when its themes don't fit the screen, and the up and down arrows move between them.
- Each shipped theme (`home`, `float`, `taskbar`, `winter-2017`, `workspace-dock`) now lives in its own self-contained folder under `themes/<name>/` with `index.tsx` and a `components/` directory instead of wrapping hidden `quickzsh/parts` modules. Existing configs importing `quickzsh/parts` continue to work.
- **Workspace dock** is now available whenever `ring-wm` or any linked window manager connector is active, and adapts when a connector does not report per-workspace windows or layout commands.
- App updates now automatically refresh unedited shipped themes in `~/.config/quickzsh/themes/` (and add newly shipped themes) while leaving edited, disabled, custom, and deleted themes alone. Running `quickzsh update-themes` manually still restores deleted shipped themes.
- A theme's `available` export can now be a function `() => boolean` that reacts to window manager registration changes.

### Fixed
- Clicking a workspace on another monitor in Ring (such as clicking display 1's `1` while display 2 is focused) now focuses that workspace's monitor first instead of switching workspaces on the currently focused monitor.
- Group Ring's agent workspaces (`agent` and `agent-<slot>`) after all monitor workspaces as `@agent` / `@<slot>` behind a divider (with a subtle divider between monitors, a card background on agent dock cards, and clipped captions so long names never overlap adjacent cards).
- The pointer turns into a hand over buttons, and over widgets you can move in Edit Layout.
- With Ring's per-monitor workspaces, bars list all of one monitor's workspaces before the next monitor's, and show `2:1` for workspace 1 on monitor 2 instead of `2`.
- The theme picker and other windows open smoothly. Their opening animation no longer waits for thumbnails to load.
- Clicking an open app icon in the Taskbar now reliably re-minimizes it, including after restoring from minimized or hidden state and on macOS 27.3+.

## 0.4.3 - 2026-12-24

### Fixed
- App icons in the taskbar, window menus, and workspace dock no longer render blank on macOS 26 (Tahoe).

## 0.4.2 - 2026-12-24

### Fixed
- Surfaces hidden for full screen no longer block clicks to video controls underneath.
- Window-manager full screen (such as Ring's) now hides any surface with `showInFullscreen` off automatically, matching native macOS full-screen Spaces without restarting the Dock when `hideDock` is on.

## 0.4.1 - 2026-12-24

### Fixed
- Bringing back a minimized window, from the taskbar or from a widget that uses `controlWindow` or `placeWindow`, no longer flashes it at full size before it opens out of the Dock.

## 0.4.0 - 2026-12-24

### Added
- **Workspace dock** theme for people with ring-wm installed: a card for each workspace with its windows as clickable icons, and an Arrange menu for layouts. It is hidden from the theme picker when ring-wm is not installed. To add it to an existing setup, see [Get new themes after updating](docs/GETTING_STARTED.md#get-new-themes-after-updating).
- A theme file can export `available`. When it is `false`, the theme is not loaded.
- `useWindowManager()` reports each workspace's windows, the current layout and its shortcuts, and can focus a window, set the layout and toggle full screen.

### Changed
- With Ring 0.2 or later, bars keep windows clear without changing your Ring gaps. With Ring 0.1, a bottom bar still replaces the top and bottom gaps from your Ring config.

## 0.3.2 - 2026-12-24

### Changed
- The welcome guide breaks each step into short numbered instructions, shows the exact line to change and has buttons to copy it.
- The DMG includes Bun 1.4.5, so nothing else has to be installed first. A smaller `-without-bun` DMG uses the Bun you already have.

### Fixed
- The welcome guide's layout step is done only after Edit Layout is turned off, and tells you to turn it off.
- The outline and shadow of the theme picker, and of other windows that animate in, appear and grow with the window instead of lagging behind it.
- The theme picker, and other windows that spring open, no longer grow past their final size for a moment, which cut off their edges. Windows no longer bounce as they open, even with a `bouncy` spring.

## 0.3.1 - 2026-12-24

### Added
- Menu bar icon for switching themes, opening the config folder, editing the layout, reloading, showing the log and quitting. Hide it with `<Shell menuBarIcon={false}>` in `shell.tsx`.

### Changed
- The welcome guide moves windows from the menu bar icon instead of a Terminal command.

## 0.3.0 - 2026-12-24

### Changed
- **Breaking:** profiles are now themes. `ProfileSwitcher`, `useProfile` and `setProfileCss` are gone, replaced by `<Themes />`, the `themes/` folder and `setThemeCss`. To move an existing setup over, move `shell.tsx` and `tsconfig.json` out of `~/.config/quickzsh/`, run `quickzsh init`, then copy your own changes back in.

### Added
- MIT license.
- App icon.
- A DMG for Apple Silicon and Intel Macs on the [releases page](https://github.com/1knth/quickzsh/releases), built with `./scripts/dmg.sh`.
- Opening QuickZsh from Finder sets it up: it creates the config, links the `quickzsh` command and starts at login. It says so if Bun is missing or the app is still in the DMG.
- Welcome guide: a card on first install that teaches themes, editing, placement and removal by doing each once. **Skip** shows the essentials on one page. It is an ordinary widget, `widgets/welcome.tsx`.
- "Good to know" and "Choose where a window goes" sections in Getting Started, covering coordinates, the Dock, displays and common mistakes.
- System-wide shortcuts through `useHotkeys`; `Alt+P` opens the theme picker without a window manager.
- Single-page onboarding guide in `docs/GETTING_STARTED.md` covering install, starter themes, config layout, common customizations, hotkeys, WM connectors, and troubleshooting.
- `quickzsh doctor` CLI command to verify macOS version, Bun, runtime bundle, PATH, config, running daemon, code signing, optional `ring-wm` detection, and optional Spotify `.env`.
- One-step `./scripts/install.sh` onboarding: upfront prerequisite checks (`macOS 14+`, `swift`, `bun`), automatic first-run `quickzsh init` (`--no-init` to skip), `PATH` guidance, and next-steps summary.
- One-file themes: any `.tsx` or `.jsx` file in `themes/` that exports a component appears in the picker by itself. `Taskbar`, `HomeBar`, `FloatBar` and `NotchIsland` are importable from `"quickzsh/parts"`.
- Three starter themes: **Home** (notch island and bottom bar), **Float** (top bar around the notch) and **Taskbar** (app buttons with window control; hiding the Dock is off by default).
- `useReservedBottom` keeps windows clear of a bottom bar with or without a window manager, on every display the bar covers.
- Window tabs (`tabs`, `focusTab`, `cycleTab`) in `useWindowManager()`.
- Native window manager connector API (`useWindowManager`, `registerWindowManager`, `unregisterWindowManager`, `setWindowManager`, `getWindowManager`, `listWindowManagers`) with a built-in auto-detecting [ring-wm](https://github.com/1knth/ring-wm) connector (`runtime/wm/ring.ts`).
- Step-by-step Spotify API setup guide for `NotchIsland` in `docs/NOTCH_ISLAND.md`.
- Contributor guide (`CONTRIBUTING.md`) and pull request template (`.github/PULL_REQUEST_TEMPLATE.md`) covering PR conventions and adding new window manager connectors.

### Fixed
- The theme picker says when there are no themes, and Return no longer throws an error there.
- Editors no longer mark `import.meta.dir` and `import.meta.path` as errors in config files.
- The Dock opens above the Taskbar and takes clicks unless `hideDock` is on.
- Clicking a child that has a `press` effect now triggers its parent's `onClick`.
- Control-click works as a right-click.
- Stop relaunching Ring every second while it is installed but not running.
- Keep the outer surface layer transparent during `enter` and `exit` transitions so pop-up and zoom animations scale cleanly without leaving a static dark box behind them, and apply initial enter state before ordering panels front.
- Fade a surface's window shadow together with its content on `exit`, so closing the theme picker no longer leaves its outline on screen.
- Render the theme picker selection rings above card thumbnails with spring focus transitions instead of sliding a ring behind the row.
- Apply CSS registered during initial component render on the same commit.
- Align the **Float** bar flush beside the MacBook notch at the top of the screen and immediately seed its CPU sparkline.

## 0.2.0 - 2026-12-23

### Added
- Incremental patch-diff wire protocol, zero-copy Swift NDJSON decoder, WindowServer `CASpringAnimation` transitions, and an idle-zero render loop.
- Decoupled `NotchIsland` TSX component with reactive OS/hardware hooks (`useClock`, `useBattery`, `useSystemStats`, `useDisk`, `useNetwork`, `useAudio`, `useFrontApp`, `useAppearance`, `useScreen`, `useFile`, `useCommand`, `useControl`).
- Drag edit mode (`quickzsh edit`) with 7 pt snap guides, home outlines, and inline error cards for broken drop-in widgets.
- `onClickOutside` support, percentage window widths (`width="100%"`), fullscreen-Space hiding, and `popover`/`normal`/`desktop` window levels.
- Bluetooth and Apple Events permission declarations in `QuickZsh.app`.
- Usage guides (`docs/WIDGETS.md`, `docs/NOTCH_ISLAND.md`, `docs/REFERENCE.md`, `docs/ARCHITECTURE.md`) and README showcases.

### Fixed
- Keep bars visible across all workspaces after leaving native fullscreen video.
- Truncate overflowing text with an ellipsis instead of hiding it, and re-center `PresetPillLayer` labels on prop updates.
- Emit current OS sensor snapshots immediately after hot reloads.

## 0.1.0 - 2026-12-17

### Added
- Standalone `/Applications/QuickZsh.app` native AppKit + Core Animation host and Bun TSX runtime.
- Widget styling kit (`Pill`, `Card`, `Ring`, `Bar`, `Badge`), lightweight CSS engine, fluent builder API, spring animations, and initial `NotchIsland`.
