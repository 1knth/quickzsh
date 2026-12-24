# quickzsh

Write native macOS status bars, notch islands, and desktop widgets in React-style `.tsx` (or plain `.ts`) files. Save a file and your screen updates immediately.

| Windows 10 taskbar | Windows 11 taskbar |
| --- | --- |
| ![Windows 10 style taskbar and Start menu on macOS, beside its TSX source](docs/images/windows-10.webp) | ![Windows 11 style centered taskbar and quick settings on macOS, beside its TSX source](docs/images/windows-11.webp) |
| **Hyprland style modules** | **Black menu bar with a CPU graph** |
| ![Floating Hyprland style bar modules on macOS, beside their TSX source](docs/images/hyprland.webp) | ![Black menu bar with a live CPU graph on macOS, beside its TSX source](docs/images/noir.webp) |

Each bar is rendered by quickzsh, next to an excerpt of its TSX. The wallpaper, code window, clock, workspaces, and open apps are staged for the screenshots.

## Features

- **Instant hot reload:** Saving `style.css` or any file in `widgets/` patches mounted windows live without restarting or losing component state. Editing `shell.tsx` or shared modules restarts only the Bun worker, while saved dragged positions persist on disk.
- **Native AppKit & Core Animation, 0% idle CPU:** No WebView, no bundler, and no `node_modules`. Geometry, opacity, and transforms animate inside macOS WindowServer via `CASpringAnimation`, and the render loop halts completely once animations settle.
- **Built-in reactive macOS hooks:** Lazy native monitors for battery, audio, network, CPU/memory, disk, front app, display/notch geometry, appearance, files (`useFile`), and shell commands (`useCommand`)—listeners only run while a mounted widget uses them.
- **Visual placement with snap guides:** Run `quickzsh edit` to drag any widget into place with 7 pt snapping to screen edges, centers, neighbors, and its home position.
- **CSS theming & live profiles:** Style widgets globally in `style.css` (variables, `:hover`, `:active`, selectors) and switch full layouts + themes on the fly with `quickzsh profile` and the built-in `<ProfileSwitcher>`.
- **Fault isolation:** A syntax or runtime error in one widget pops an error card in the bottom-right corner while keeping its last working render and all healthy widgets running.
- **Non-activating & fullscreen-aware:** Clicks, sliders, and scroll handlers never steal focus from your active app, and standard widgets hide automatically on native macOS full-screen Spaces.

## Install

Requires **macOS 14+**, **Xcode Command Line Tools** (`xcode-select --install`), and **[Bun](https://bun.sh)**.

```bash
git clone https://github.com/1knth/quickzsh.git
cd quickzsh
./scripts/install.sh
```

- **`./scripts/install.sh`** checks prerequisites, builds `/Applications/QuickZsh.app`, links `~/.local/bin/quickzsh`, scaffolds `~/.config/quickzsh/` on first install (never overwriting existing files), and registers a login LaunchAgent (`--no-service` skips login startup; `--no-init` skips config scaffolding).
- **Verify setup anytime:** Run `quickzsh doctor` to check macOS, Bun, PATH, daemon status, signing, window manager detection, and Spotify `.env`.
- **First time using quickzsh?** Read [Getting Started](docs/GETTING_STARTED.md) for a 5-minute walkthrough covering profiles, custom themes, weather city, Spotify setup, hotkeys, and widgets.
- **Code signing & permissions:** `QuickZsh.app` declares Bluetooth and Automation permissions for widgets. If a `QuickZsh Local Signing` certificate exists in your Keychain (or `QUICKZSH_SIGN_IDENTITY` is set), `install.sh` signs with it so macOS keeps permissions across rebuilds; otherwise it ad-hoc signs (`-`) and macOS re-prompts after rebuilds.
- **Spotify in the notch island:** Add `CLIENT_ID`, `CLIENT_SECRET`, and `REFRESH_TOKEN` to `~/.config/quickzsh/.env` and run `quickzsh reload`—see [Notch island — Connecting Spotify](docs/NOTCH_ISLAND.md#connecting-spotify-musictab).

## Make your first widget

```bash
quickzsh new hello
```

Open `~/.config/quickzsh/widgets/hello.tsx`, replace its contents, and save—the screen updates live:

```tsx
import { Icon, Pill, useBattery, useClock } from "quickzsh";

export default function Hello() {
  const { time } = useClock();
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

Run `quickzsh edit` to drag it anywhere with snap guides, or delete the file to remove it.

## Switch profiles

`quickzsh init` ships with two complete profiles in `~/.config/quickzsh/profiles/index.tsx` wired to the built-in `<ProfileSwitcher>` and `useProfile` hook:

- **`home`:** Notch island, teal bottom status bar, interactive Control Center (Wi-Fi, mute/volume slider, battery, CPU/memory/storage), and your drop-in widgets.
- **`float`:** Flush left-and-right floating top bar (leaving the center clear for MacBook notches) with a live CPU sparkline, interactive Control Center, and your drop-in widgets.

```bash
quickzsh profile            # toggle the visual profile picker
quickzsh profile float      # switch directly (home, float)
quickzsh profile list       # list profiles
```

- **Styling profiles and the switcher:** Give any profile a `css` block (setting `:root` vars like `--accent`, `--glass`, `--radius`, and `#profiles` rules) and a `preview` image path or JSX card. Restyle the neutral switcher globally in `~/.config/quickzsh/style.css` with `#profiles`, `#profiles .card`, `#profiles .ring`, `#profiles .name`, `#profiles .summary`, and `#profiles .check`.
- **Persistence & hotkeys:** Active profile state persists in `~/Library/Application Support/quickzsh/active-profile`. `Alt+P` opens the picker; change or remove `hotkey="alt+p"` in `~/.config/quickzsh/shell.tsx`. While it is open, use the arrow keys or `h`/`l`, `Return` to choose and `Escape` to close.

> [!NOTE]
> **Optional window manager connectors (built-in [ring-wm](https://github.com/1knth/ring-wm)):** `quickzsh` natively connects to [ring-wm](https://github.com/1knth/ring-wm) (a separate macOS tiling window manager, **not bundled** with `quickzsh`) through its built-in `useWindowManager()` connector API. Both profiles, the notch island, the interactive Control Center, and the profile switcher work standalone on any Mac. Without a supported window manager running, workspace buttons and binding-mode badges stay hidden and macOS windows will not automatically reserve gap space around the bars. When `ring-wm` is installed and running, workspaces, mode badges, fullscreen bar hiding, and per-profile window gaps activate automatically. Want another macOS window manager (AeroSpace, yabai, etc.)? Register one with `registerWindowManager()` or [open a PR to add a connector](CONTRIBUTING.md#adding-a-window-manager-connector).

## How it works

Two lightweight processes communicate over newline-delimited JSON on stdin/stdout:

1. **Bun TSX runtime** evaluates your `.tsx`/`.ts` files and `style.css`, runs React-style hooks, and emits minimal tree patches on change.
2. **Native Swift host (`QuickZsh.app`)** reconciles patches onto borderless AppKit panels (`NSPanel`) backed by Core Animation layers, WindowServer springs, and native OS monitors.

## Known limitations

- **macOS 14+ only** (AppKit, Core Animation, Core Audio, IOKit, Network).
- **No keyboard focus or text inputs:** Panels are non-activating (`canBecomeKey = false`), so keystrokes (including `Escape`) don't reach widgets—drive keyboard actions through `quickzsh ctl` or `quickzsh profile` from a hotkey tool.
- **No scrollable containers:** `overflow: hidden` clips only; overflowing single-line `Text` truncates with `…` (use `Marquee` for scrolling text).
- **Curated CSS subset:** Supports `#id`, `.class`, tags, descendant selectors, `:hover`, `:active`, and `:root` variables—not full browser CSS (no `@media`, `@keyframes`, CSS Grid, `calc()`, or `rem`/`em`). See [Reference — CSS](docs/REFERENCE.md#css).
- **Private `SkyLight.framework` symbols for two optional behaviors:** Fullscreen-Space hiding and `suppressMenuBar` resolve private symbols dynamically and degrade cleanly if Apple changes them.
- **Minimal LaunchAgent `PATH`:** At login, `useCommand` only sees `/opt/homebrew/bin`, `~/.local/bin`, `~/.bun/bin`, `/usr/local/bin`, and system paths (`.zshrc` is not sourced)—use full paths for anything else.
- **No automatic window-gap reservation on plain macOS:** `quickzsh` draws floating panels and does not resize other apps' windows; automatic bar spacing and workspace indicators require a window manager such as [ring-wm](https://github.com/1knth/ring-wm) (optional, not bundled).
- **Testing scope:** The TypeScript reconciler, CSS engine, builder, protocol serialization, profiles, and window manager connectors are covered by `bun test` (46 tests); native AppKit/Core Animation rendering is tested manually.

## Documentation

- [Getting Started](docs/GETTING_STARTED.md) — First-time install, day-one commands, config layout, quick customizations, hotkeys, and troubleshooting.
- [Widgets](docs/WIDGETS.md) — Authoring, layout, drag placement, live data, styling, animations, and troubleshooting.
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

To uninstall: `quickzsh stop && quickzsh service uninstall && rm -r /Applications/QuickZsh.app ~/.local/bin/quickzsh` (leaves `~/.config/quickzsh/` and `~/Library/Logs/quickzsh.log` untouched).
