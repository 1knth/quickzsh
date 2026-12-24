# quickzsh

Write native macOS status bars, notch islands, and desktop widgets in React-style `.tsx` (or plain `.ts`) files. Save a file and your screen updates immediately.

| Windows 10 taskbar | Windows 11 taskbar |
| --- | --- |
| ![Windows 10 style taskbar and Start menu on macOS, beside its TSX source](docs/images/windows-10.webp) | ![Windows 11 style centered taskbar and quick settings on macOS, beside its TSX source](docs/images/windows-11.webp) |
| **Hyprland style modules** | **Black menu bar with a CPU graph** |
| ![Floating Hyprland style bar modules on macOS, beside their TSX source](docs/images/hyprland.webp) | ![Black menu bar with a live CPU graph on macOS, beside its TSX source](docs/images/noir.webp) |

Each bar is rendered by quickzsh, next to an excerpt of its TSX. The wallpaper, code window, clock, workspaces, and open apps are staged for the screenshots.

Widgets render directly with AppKit and Core Animation—there is no WebView, bundler step, or `node_modules` folder.

## How it works

`quickzsh` runs two small processes over a local stdin/stdout bridge:

1. **Bun TSX runtime** evaluates `~/.config/quickzsh/shell.tsx`, `~/.config/quickzsh/style.css`, and `~/.config/quickzsh/widgets/*.tsx`, runs React-style hooks, and emits minimal JSON diffs on change.
2. **Native Swift host (`QuickZsh.app`)** turns those diffs into borderless, non-activating AppKit panels (`NSPanel`) backed by Core Animation layers, WindowServer spring animations, and event-driven macOS hardware/OS monitors.

When animations settle, the render loop stops (`CADisplayLink` halts) so idle widgets use effectively zero CPU.

## Requirements

- **macOS 14 (Sonoma) or later**
- **Xcode Command Line Tools** (`xcode-select --install`)
- **[Bun](https://bun.sh)**

## Install

```bash
./scripts/install.sh
quickzsh init
quickzsh reload
```

### What installation does

- **`./scripts/install.sh`** builds a release binary, bundles `/Applications/QuickZsh.app`, links `~/.local/bin/quickzsh`, and installs a per-user LaunchAgent (`~/Library/LaunchAgents/com.quickzsh.agent.plist`) so quickzsh starts now and at login. Pass `--no-service` to skip the login item.
- **`quickzsh init`** creates `~/.config/quickzsh/` with `shell.tsx`, `style.css`, `tsconfig.json`, `widgets/`, `components/NotchIsland.tsx`, and `profiles/` (the **Home** and **Float** profile templates with Control Center, wired to the built-in `<ProfileSwitcher>`). Existing files are never overwritten.
- **Spotify in the notch island:** Add your Spotify API credentials (`CLIENT_ID`, `CLIENT_SECRET`, `REFRESH_TOKEN`) to `~/.config/quickzsh/.env` and run `quickzsh reload`. See the step-by-step walkthrough in [Notch island — Connecting Spotify](docs/NOTCH_ISLAND.md#connecting-spotify-musictab).
- If your terminal cannot find `quickzsh`, add `~/.local/bin` to your `PATH`.

### Code signing and macOS permissions

`QuickZsh.app` declares usage descriptions for **Bluetooth** and **Automation (Apple Events)** so widgets can query devices or control apps like Spotify and Music.

- If you have a code-signing certificate named `QuickZsh Local Signing` in your Keychain (or set `QUICKZSH_SIGN_IDENTITY`), `install.sh` signs the app with it so macOS remembers granted permissions across rebuilds.
- Otherwise, `install.sh` falls back to ad-hoc signing (`-`), which works out of the box but causes macOS to re-prompt for permissions whenever you rebuild the app.

## Make your first widget

```bash
quickzsh new hello
```

A clock appears at the top right of your screen. Open `~/.config/quickzsh/widgets/hello.tsx`, replace its contents, and save:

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

To reposition it visually, run `quickzsh edit`, drag the window (with snap guides), then click **Done** or run `quickzsh edit off`. To remove a widget, delete its file.

## Switch profiles

`quickzsh init` ships with two complete profiles in `~/.config/quickzsh/profiles/index.tsx` so switching works right away:

- **`home`:** Notch island, teal bottom status bar, interactive Control Center (Wi-Fi, mute/volume slider, battery, CPU/memory/storage), and your drop-in widgets.
- **`float`:** Flush left-and-right floating top bar (leaving the center clear for MacBook notches) with a live CPU sparkline, interactive Control Center, and your drop-in widgets.

```bash
quickzsh profile            # open or close the visual profile picker
quickzsh profile float      # switch directly by profile id (home, float)
quickzsh profile list       # list available profiles
```

- **Built-in switcher:** `<ProfileSwitcher>` and `useProfile(PROFILES)` ship directly from `"quickzsh"` with a neutral dark-glass style out of the box—just pass your `PROFILES` template array.
- **Styling profiles and the switcher:** Each profile can include its own `css` block (setting `:root` variables like `--accent`, `--glass`, `--radius`, and `#profiles` rules) and a `preview` image path or JSX card. You can also restyle the switcher globally in `~/.config/quickzsh/style.css` using `#profiles`, `#profiles .card`, `#profiles .ring`, `#profiles .name`, `#profiles .summary`, and `#profiles .check`.
- **Persistence & hotkeys:** The active profile saves to `~/Library/Application Support/quickzsh/active-profile`. Bind `quickzsh profile toggle`, `previous`, `next`, and `choose` in any hotkey tool.

> [!NOTE]
> **Optional [ring-wm](https://github.com/1knth/ring-wm) integration:** `ring-wm` is a separate macOS tiling window manager and is **not bundled** with `quickzsh`. Both profiles, the notch island, the interactive Control Center, and the profile switcher work standalone on any Mac. Without [ring-wm](https://github.com/1knth/ring-wm) running, workspace buttons and binding-mode badges stay hidden and macOS windows will not automatically reserve gap space around the bars. When `ring-wm` is installed and running, workspaces, mode badges, fullscreen bar hiding, `mode "profiles"` keyboard control, and per-profile window gaps activate automatically.

## What to expect

- **Hot reload vs. full reload:** Editing `style.css` or a top-level file in `widgets/` updates live without restarting the host. Editing `shell.tsx` remounts the tree, and editing shared modules (such as `components/` or `widgets/_*.ts`) or running `quickzsh reload` restarts the Bun worker; both reset in-memory hook state (`useState`, `useRef`). Saved dragged positions persist on disk.
- **Fault isolation:** A syntax or runtime error in one widget shows an error card in the bottom-right corner and keeps the last working version of that widget (and all healthy widgets) on screen.
- **Non-activating windows:** Clicking a widget triggers its handlers without stealing keyboard focus from your current app.
- **Fullscreen apps:** Standard widgets automatically hide on native macOS full-screen Spaces unless `showInFullscreen` is set (or `level` is `"above-menu"` / `"overlay"`).
- **Single instance:** Only one `quickzsh` daemon can run per user at a time.

## Known limitations

- **macOS only:** Built directly on AppKit, Core Animation, Core Audio, IOKit, and Network frameworks; Linux and Windows are not supported.
- **No keyboard input or focus:** Windows are non-activating panels (`canBecomeKey = false`), so there are no text input fields and keystrokes (including `Escape`) are not delivered to widgets. Use clicks, sliders, scroll handlers, or `quickzsh ctl` from a hotkey tool instead.
- **No scrollable containers:** Layout is a lightweight 2-pass flex/stack engine without `overflow: scroll`. `overflow: hidden` clips only; overflowing single-line `Text` truncates with `…` (use `Marquee` for scrolling text).
- **Curated CSS subset:** `style.css` supports `#id`, `.class`, tags, descendant selectors, `:hover`, `:active`, and CSS variables—not full browser CSS (no `@media`, `@keyframes`, CSS Grid, `calc()`, or `rem`/`em`). See [Reference — CSS](docs/REFERENCE.md#css).
- **Private macOS APIs for two optional behaviors:** Automatic hiding on full-screen Spaces and `suppressMenuBar` dynamically load private `SkyLight.framework` symbols at runtime. If a future macOS release removes or changes them, quickzsh stays running and degrades gracefully without those behaviors.
- **Minimal LaunchAgent environment:** When started at login, quickzsh does not source your `.zshrc` or `.bash_profile`. Commands run via `useCommand` only see `/opt/homebrew/bin`, `~/.local/bin`, `~/.bun/bin`, `/usr/local/bin`, and system paths—use full paths for anything else.
- **No automatic window-gap reservation on plain macOS:** `quickzsh` draws floating panels and does not resize other apps' windows on its own; automatic bar spacing and workspace indicators require a window manager such as [ring-wm](https://github.com/1knth/ring-wm) (optional, not bundled).
- **No automated Swift UI tests:** The TypeScript reconciler, CSS engine, builder, protocol serialization, and profiles are covered by `bun test` (43 tests). Native AppKit/Core Animation rendering, multi-display sizing, and macOS Space transitions are tested manually.

## Everyday commands

| Command | What it does |
| --- | --- |
| `quickzsh new <name>` | Create a widget in `widgets/<name>.tsx` (`--ts`, `--overlay`) |
| `quickzsh widgets` | List widgets and whether each is `active`, `disabled`, or `empty` |
| `quickzsh edit [on\|off]` | Toggle drag-to-place mode with snap guides |
| `quickzsh edit reset [id]` | Reset one saved window position, or all of them |
| `quickzsh profile [id\|list\|toggle]` | Open the profile picker or switch profiles directly |
| `quickzsh status` | Show daemon PID, config path, and mounted windows |
| `quickzsh logs [-f]` | Show the last 80 log lines (`-f` to follow) |
| `quickzsh reload` | Restart the runtime worker and reload config |
| `quickzsh restart` | Restart the full daemon |
| `quickzsh stop` | Stop the daemon (until `quickzsh start` or next login) |
| `quickzsh ctl <id> <cmd...>` | Send a command to a `useControl` handler (1.5 s timeout) |

## Documentation

- [Widgets](docs/WIDGETS.md) — Authoring, layout, drag placement, live data, styling, animations, and troubleshooting.
- [Notch island](docs/NOTCH_ISLAND.md) — Built-in music, weather, and timer island, Spotify setup, and custom tabs.
- [Reference](docs/REFERENCE.md) — Every CLI command, window/content prop, hook, CSS property, builder method, and environment variable.
- [Architecture](docs/ARCHITECTURE.md) — Process model, module map, wire protocol, spring physics, and native host internals.

## Uninstall

```bash
quickzsh stop
quickzsh service uninstall
rm -r /Applications/QuickZsh.app
rm ~/.local/bin/quickzsh
```

Your config in `~/.config/quickzsh/` and logs in `~/Library/Logs/quickzsh.log` are left untouched.

## Developing quickzsh

Stop the installed daemon first (only one instance can run at a time):

```bash
quickzsh stop
swift build -c release
.build/release/quickzsh run examples/shell.tsx
```

`examples/custom-shell.tsx` shows a smaller custom notch-bar shell. Run the runtime test suite with:

```bash
bun test
```
