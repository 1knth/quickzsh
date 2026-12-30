<img src="assets/icon.svg" width="96" alt="QuickZsh icon">

# quickzsh

Write native macOS status bars, notch islands, and desktop widgets in React-style `.tsx` (or plain `.ts`) files. Save a file and your screen updates immediately.

<a href="https://x.com/CloudCe1l"><img src="assets/x.svg" width="24" align="absmiddle" alt="X"></a> [@CloudCe1l](https://x.com/CloudCe1l)

| Windows 10 taskbar | Windows 11 taskbar |
| --- | --- |
| ![Windows 10 style taskbar and Start menu on macOS](docs/images/windows-10.webp) | ![Windows 11 style centered taskbar and quick settings on macOS](docs/images/windows-11.webp) |
| **Gruvbox vertical bar** | **Rosé Pine bar and dashboard** |
| ![Gruvbox vertical bar with workspaces, gauges, a clock and an open music card on macOS](docs/images/gruvbox.webp) | ![Rosé Pine glass top bar with an open dashboard on macOS](docs/images/rose-pine.webp) |

These four [themes come with quickzsh](#themes), and the app drew the pictures. The desktops around them were set up for the pictures, with sample values for things like the clock, battery and music.

## Features

- **Instant hot reload:** Saving `style.css` updates the screen without resetting anything. Saving a widget restarts only that widget, so its counters and open menus reset. Saving `shell.tsx`, a theme or a shared module restarts every widget. Window positions are kept.
- **Native AppKit & Core Animation:** No WebView, no bundler, and no `node_modules`. Geometry, opacity, and transforms animate inside macOS WindowServer via `CASpringAnimation`, and the animation loop stops once transitions settle.
- **Built-in reactive macOS hooks:** Lazy native monitors for battery, audio, network, CPU/memory, disk, front app, display/notch geometry, appearance, files (`useFile`), and shell commands (`useCommand`)—listeners only run while a mounted widget uses them.
- **Edit Layout:** Choose it from the menu bar icon to drag any widget into place. Widgets line up with screen edges, centers and each other, and lock back onto their default spot. Hold Option (⌥) to place one freely.
- **CSS theming & live themes:** Style widgets globally in `style.css` (variables, `:hover`, `:active`, selectors) and switch whole layouts with `Alt+P` or `quickzsh theme`.
- **Fault isolation:** If one widget has an error, the others keep running and a card in the bottom-right corner shows the problem. After a syntax error, the widget's last working version stays on screen too.
- **Non-activating & fullscreen-aware:** Clicks, sliders, and scroll handlers never steal focus from your active app, and standard widgets hide automatically on native macOS full-screen Spaces.

## Install

Requires **macOS 14+**. Download the DMG from the [latest release](https://github.com/1knth/quickzsh/releases/latest), drag QuickZsh to Applications, and open it.

macOS blocks the first open because the app isn't notarized by Apple: open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to QuickZsh. Opening the app creates your config, links the `quickzsh` command, adds a menu bar icon, and starts at login. Bun is included; choose the `-without-bun` DMG for a smaller download if you already have [Bun](https://bun.sh). See [Install from a DMG](docs/GETTING_STARTED.md#install-from-a-dmg) for details.

**Or build from source** (also needs **Xcode Command Line Tools** via `xcode-select --install` and **[Bun](https://bun.sh)**):

```bash
git clone https://github.com/1knth/quickzsh.git
cd quickzsh
./scripts/install.sh
```

- **`./scripts/install.sh`** checks prerequisites, builds `/Applications/QuickZsh.app`, links `~/.local/bin/quickzsh`, scaffolds `~/.config/quickzsh/` on first install (never overwriting existing files), and registers a login LaunchAgent (`--no-service` skips login startup; `--no-init` skips config scaffolding).
- **Menu bar icon:** Switch themes, open your config folder, move windows, see the log, check for updates or quit. Hide it with `<Shell menuBarIcon={false}>`. You can also update from the terminal with `quickzsh update` (`--check` to only check).
- **Verify setup anytime:** Run `quickzsh doctor` to check macOS, Bun, PATH, daemon status, signing, window manager detection, Spotify `.env`, and whether media controls are on.
- **First time using quickzsh?** A **Welcome** card appears after the first install and teaches the basics by having you do them. Skip it for a one-page summary, or read [Getting Started](docs/GETTING_STARTED.md).
- **Code signing & permissions:** `QuickZsh.app` declares Bluetooth and Automation permissions for widgets. If a `QuickZsh Local Signing` certificate exists in your Keychain (or `QUICKZSH_SIGN_IDENTITY` is set), `install.sh` signs with it so macOS keeps permissions across rebuilds; otherwise it ad-hoc signs (`-`) and macOS re-prompts after rebuilds.
- **YouTube and other apps in the notch island (optional):** The music tab can show and control what is playing in any app. It is off until you click **Set up** in the notch, and there is nothing to install. See [Media from any app](docs/NOTCH_ISLAND.md#media-from-any-app-optional).
- **Spotify in the notch island:** Add `CLIENT_ID`, `CLIENT_SECRET`, and `REFRESH_TOKEN` to `~/.config/quickzsh/.env` and run `quickzsh reload`—see [Notch island — Connecting Spotify](docs/NOTCH_ISLAND.md#connecting-spotify-musictab).

## Make your first widget

```bash
quickzsh new hello
```

Open `~/.config/quickzsh/widgets/hello.tsx`, replace its contents, and save—the screen updates live:

```tsx
import { Icon, Pill, useBattery, useClock } from "quickzsh";

export default function Hello() {
  const { time } = useClock(60_000);
  const { percent } = useBattery();
  return (
    <Pill at="top-right">
      <Icon name="heart.fill" size={12} color="#f472b6" />
      {time}
      {percent}%
    </Pill>
  );
}
```

Choose **Edit Layout** from the menu bar icon to drag it anywhere, or delete the file to remove it.

## Themes

`Alt+P` opens the theme picker. Use the arrow keys or `h`/`l`, then `Return` to choose or `Escape` to close.

- **Taskbar:** Notch island, with app buttons, window menus and a tray along the bottom.
- **Winter 2017:** Notch island, a misty pill bar with your workspaces and windows, and a clock on the desktop.
- **Windows 10:** Start menu with live tiles for the date, music, weather, battery, memory and processor, above a taskbar of your apps.
- **Windows 11:** Frosted, centered taskbar with quick settings for Wi-Fi, Night Shift, dark mode, volume and brightness.
- **Gruvbox:** Vertical bar with workspaces, gauges and a clock, and a music card you can seek in.
- **Rosé Pine:** Three glass pills along the top and a dashboard with a calendar, music and volume.
- **Workspace dock:** Notch island and clickable cards for your workspaces and their windows. Listed when [ring-wm](https://github.com/1knth/ring-wm), [AeroSpace](https://github.com/nikitabobko/AeroSpace), [yabai](https://github.com/koekeishiya/yabai), or any linked window manager is available.

To get workspaces in your bar, [add a window manager](docs/GETTING_STARTED.md#add-a-window-manager). To get a theme without writing it, run `quickzsh skill`, then [ask your agent](docs/GETTING_STARTED.md#ask-your-agent).

Each shipped theme owns its own folder in `~/.config/quickzsh/themes/` (`index.tsx` plus its `components/`), so you can read, edit, or duplicate any theme directly. A theme can also be a single `.tsx` or `.jsx` file in `themes/` that exports a component. Save it and it appears in the picker, named after the file or folder, with nothing to import or register:

```tsx
// ~/.config/quickzsh/themes/minimal.tsx
import { Row, Surface, Text, useClock } from "quickzsh";

export default function Minimal() {
  const { time } = useClock(60_000);
  return (
    <Surface id="minimal" anchor="bottom-left" marginX={0} marginY={0} width="100%" height={28} radius={0} background="#101216">
      <Row height={28} align="center" justify="center">
        <Text color="#ffffff">{time}</Text>
      </Row>
    </Surface>
  );
}
```

**Placing it:** `anchor` picks an edge or corner, and `marginX`/`marginY` (default `16`) set the gap from it. For an exact spot use `x` and `y`, which count from the top-left of the screen. See [Choose where a window goes](docs/GETTING_STARTED.md#choose-where-a-window-goes).

Each shipped theme lists its palette at the top of `index.tsx` and keeps its UI parts in `components/`. Theme picker thumbnails are captured automatically from your theme's own windows (no Screen Recording permission needed); exporting `preview` (picture path or JSX), `summary`, `css`, or `available` (`boolean | () => boolean`) is optional. Delete the file or folder to remove the theme.

```bash
quickzsh theme              # open or close the picker
quickzsh theme gruvbox      # switch directly
quickzsh theme list         # list themes
```

Change or remove the shortcut in `~/.config/quickzsh/shell.tsx`. Restyle the picker in `style.css` with `#themes`, `#themes .card`, `#themes .ring`, `#themes .name`, `#themes .summary` and `#themes .check`.

> [!NOTE]
> **Optional window manager connectors (built-in [ring-wm](https://github.com/1knth/ring-wm), [AeroSpace](https://github.com/nikitabobko/AeroSpace), and [yabai](https://github.com/koekeishiya/yabai)):** `quickzsh` connects automatically to whichever supported macOS tiling window manager you have installed (none are bundled with `quickzsh`) through its `useWindowManager()` connector API. The themes, notch island, Control Center and theme picker work standalone on any Mac. Without a supported window manager running, workspace buttons and binding-mode badges stay hidden and QuickZsh keeps windows above its bottom bars itself, which needs the Accessibility permission. When a supported window manager is running, workspaces, mode badges and fullscreen bar hiding activate automatically, and Ring or yabai keeps windows clear of a theme's bottom bar (with Ring, use 0.2 or later so bars don't replace your Ring gaps). If you have more than one installed, or want no window manager at all, pick one from **Window Manager** in the menu bar icon or the Welcome guide. Want to connect another window manager? Use `connectWindowManager()` in `shell.tsx` or [open a PR to add a built-in connector](CONTRIBUTING.md#adding-a-window-manager-connector).

## How it works

Two lightweight processes communicate over newline-delimited JSON on stdin/stdout:

1. **Bun TSX runtime** evaluates your `.tsx`/`.ts` files and `style.css`, runs React-style hooks, and emits minimal tree patches on change.
2. **Native Swift host (`QuickZsh.app`)** reconciles patches onto borderless AppKit panels (`NSPanel`) backed by Core Animation layers, WindowServer springs, and native OS monitors.

## Known limitations

These are the limits of quickzsh itself. For everyday surprises with files, bars, the Dock and displays, see [Good to know](docs/GETTING_STARTED.md#8-good-to-know).

- **macOS 14+ only** (AppKit, Core Animation, Core Audio, IOKit, Network).
- **No keyboard focus:** Panels are non-activating (`canBecomeKey = false`), so key presses don't reach widgets, except those taken with `useHotkeys` or `useTextInput`. Other apps can trigger widget actions with `quickzsh ctl`.
- **No scrollable containers:** `overflow: hidden` clips only; overflowing single-line `Text` truncates with `…` (use `Marquee` for scrolling text).
- **Curated CSS subset:** Supports `#id`, `.class`, tags, descendant selectors, `:hover`, `:active`, and `:root` variables—not full browser CSS (no `@media`, `@keyframes`, CSS Grid, `calc()`, or `rem`/`em`). See [Reference — CSS](docs/REFERENCE.md#css).
- **Private `SkyLight.framework` symbols for two optional behaviors:** Fullscreen-Space hiding and `suppressMenuBar` resolve private symbols dynamically and degrade cleanly if Apple changes them.
- **Minimal LaunchAgent `PATH`:** At login, `useCommand` only sees `/opt/homebrew/bin`, `~/.local/bin`, `~/.bun/bin`, `/usr/local/bin`, and system paths (`.zshrc` is not sourced)—use full paths for anything else.
- **Bar spacing needs Accessibility:** Without a window manager, bottom bars shorten windows that would sit under them only once QuickZsh has the Accessibility permission. A window is corrected about 1.5 seconds after it overlaps.
- **Testing scope:** The TypeScript reconciler, CSS engine, builder, protocol serialization, themes, menus, and window manager connectors are covered by `bun test`; the updater, Accessibility window monitor, theme updates, edit-mode snapping, and system controls are covered by `swift test`; native AppKit/Core Animation rendering is tested manually.

## Documentation

- [Getting Started](docs/GETTING_STARTED.md) — First-time install, day-one commands, config layout, quick customizations, hotkeys, and troubleshooting.
- [Widgets](docs/WIDGETS.md) — Authoring, layout, writing fast readable components, drag placement, live data, styling, animations, and troubleshooting.
- [Notch island](docs/NOTCH_ISLAND.md) — Music, weather, and timer island, step-by-step Spotify setup, and custom tabs.
- [Reference](docs/REFERENCE.md) — Full CLI (`quickzsh --help`), window/content props, hooks, WM connectors, CSS properties, builder API, and env vars.
- [Architecture](docs/ARCHITECTURE.md) — Process model, module map, wire protocol, spring physics, and native host internals.
- [Contributing](CONTRIBUTING.md) — PR conventions, development setup, and adding a window manager connector.
- [Changelog](CHANGELOG.md) — Release history and unreleased changes.

## Developing & uninstalling

Only one daemon runs per user—stop the installed daemon before running from source:

```bash
quickzsh stop
swift build -c release
.build/release/quickzsh run examples/shell.tsx   # or examples/custom-shell.tsx
bun test
```

`./scripts/dmg.sh` builds `build/QuickZsh-<version>.dmg`, which includes Bun, and a smaller `-without-bun` one. Both run on Apple Silicon and Intel. It needs the full Xcode app.

To uninstall: `quickzsh stop && quickzsh service uninstall && rm -r /Applications/QuickZsh.app ~/.local/bin/quickzsh`

This keeps your files. To remove those too, delete:

- `~/.config/quickzsh/`: your themes, widgets and settings
- `~/Library/Application Support/quickzsh/`: window positions, the chosen theme, taskbar pins and the media controls choice
- `~/Library/Logs/quickzsh.log`: the log

## License

[MIT](LICENSE). The app also includes [mediaremote-adapter](https://github.com/ungive/mediaremote-adapter) by Jonas van den Berg and contributors (BSD 3-Clause), with its license in `Contents/Resources`.
