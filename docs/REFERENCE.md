# Reference

Unless noted otherwise, sizes are in points, angles are in degrees, and durations/delays are in seconds. New to quickzsh? Start with [Getting Started](GETTING_STARTED.md) or [Widgets](WIDGETS.md).

- [CLI commands](#cli-commands)
- [Windows](#windows)
- [Content components](#content-components)
- [Style props](#style-props)
- [Colors](#colors)
- [Hooks](#hooks)
- [Shipped themes](#shipped-themes)
- [CSS](#css)
- [Chainable builder API](#chainable-builder-api)
- [Environment variables](#environment-variables)
- [Limitations](#limitations)

## CLI commands

| Command | What it does |
| --- | --- |
| `quickzsh start [shell.tsx]` | Start the daemon in the background (uses LaunchAgent if installed and no entry is passed) |
| `quickzsh stop` (alias `quit`) | Stop the daemon (boots out the LaunchAgent if loaded) |
| `quickzsh restart [shell.tsx]` | Stop, then start |
| `quickzsh run [shell.tsx]` | Run in the foreground until Control-C |
| `quickzsh reload` | Restart the Bun TSX worker and reload config |
| `quickzsh init [dir]` | Create a starter config without overwriting existing files |
| `quickzsh update [--check]` | Check for (`--check`) or download and install the latest GitHub release for `/Applications/QuickZsh.app` |
| `quickzsh update-themes` | Restore missing shipped themes and update unedited shipped themes (app updates also refresh unedited shipped themes automatically without re-adding deleted ones) |
| `quickzsh skill` | Add the QuickZsh skill to `~/.claude/skills` and `~/.agents/skills`, so Claude Code, Codex and other agents know how to make themes and widgets. It links to the copy in the app, so it updates with it |
| `quickzsh config` | Print the resolved config directory |
| `quickzsh new <name> [--ts\|--overlay]` | Create `widgets/<name>.tsx` (`.ts` with `--ts`, or a full-screen overlay with `--overlay`) |
| `quickzsh widgets` | List widget files as `active`, `disabled` (leading `_`), or `empty` |
| `quickzsh edit [on\|off]` | Turn Edit Layout on or off |
| `quickzsh edit reset [id]` | Put one moved window, or all of them, back on its default spot |
| `quickzsh theme [id\|list\|toggle\|...]` | Open/close the theme picker (`toggle`, `open`, `close`, `previous`, `next`, `choose`), list themes, or switch directly by id. `quickzsh profile` still works |
| `quickzsh status` | Print daemon PID, config path, edit state, and mounted windows |
| `quickzsh doctor` | Check macOS version, Bun, runtime, PATH, config, daemon, signing, WM detection, Spotify `.env`, and media controls |
| `quickzsh list` | List mounted window ids |
| `quickzsh ctl <id> <command...>` | Send arguments to a [`useControl`](#control) handler (or `<id> reset-position` for a surface) |
| `quickzsh logs [-f\|--follow]` | Show the last 80 lines of `~/Library/Logs/quickzsh.log` (`-f` follows). Each entry starts with the date and time |
| `quickzsh service install [shell.tsx]` | Install and start `~/Library/LaunchAgents/com.quickzsh.agent.plist` |
| `quickzsh service uninstall` | Stop and remove the LaunchAgent |
| `quickzsh service status` | Report whether the LaunchAgent is installed and running |

Running `quickzsh` with no arguments (or a path to an existing `.tsx` file) behaves like `quickzsh run`.

## Windows

`Pill`, `Card`, `Surface`, and `Overlay` accept these window props:

| Prop | Default | Meaning |
| --- | --- | --- |
| `id` | Widget filename | Identifier for CSS `#id`, `quickzsh ctl`, and `quickzsh edit reset` |
| `at` | `"top-right"` (or `"top-left"` if `x`/`y` set) | Anchor (`top-left`, `top`, `top-right`, `left`, `center`, `right`, `bottom-left`, `bottom`, `bottom-right`, `notch`) or `[x, y]` in points or `"50%"` |
| `anchor`, `x`, `y` | | Lower-level equivalents of `at`. `x` and `y` count from the top-left of the whole screen, `y` goes down, and margins are ignored |
| `marginX`, `marginY` | `16` | Gap from the edge for named anchors. Use `0` to touch the edge. The menu bar and a visible Dock count as edges |
| `width`, `height` | Fits content | Fixed size in points; `width` also accepts a screen percentage such as `"100%"` |
| `screen` | `"main"` | `"main"` (the display that is active when the window is placed), `"primary"` (the one with the menu bar in System Settings), `"builtin"`, `"all"`, or a numeric display ID from `useScreen().displays[].id` (unmounts while disconnected and remounts on reconnect) |
| `level` | `"floating"` (`"overlay"` for `Overlay`) | Stacking order, lowest to highest: `"desktop"`, `"normal"`, `"floating"`, `"popover"`, `"status"`, `"above-menu"`, `"menu"`, `"overlay"` |
| `showInFullscreen` | `true` only for `"above-menu"` and `"overlay"` | Stay visible during native macOS full-screen Spaces and window-manager full screen. When hidden, clicks pass through to the app behind |
| `clickThrough` | `false` (`true` for `Overlay`) | `true` passes all clicks through; `"auto"` passes clicks only on transparent areas |
| `onClickOutside` | | Called when the user clicks anywhere outside the window |
| `draggable` | `false` | Allow dragging from empty areas outside Edit Layout |
| `radius` | `12` | Corner radius. `Pill` and `Card` use `--radius` instead, and `Overlay` uses `0` |
| `reserveSpace` | `false` | Shorten windows that would sit under this bottom bar (needs Accessibility) |
| `replacesDock` | `false` | Hide the Dock while this window is on screen; restarts the Dock |
| `rememberPosition` | `true` | `false` prevents moving it in Edit Layout and ignores saved positions |
| `glass` / `blur` | | `true` (`"hud"`), `false` (off), or a material: `"hud"`, `"popover"`, `"sidebar"`, `"menu"`, `"under-window"`, `"sheet"`, `"header"` |
| `appearance` | `"dark"` | `"dark"` or `"light"` tint for the window's `glass` or `blur`. It doesn't follow the system setting |
| `shadow` | `true` when glass is set | Window drop shadow |
| `suppressMenuBar` | `false` | Temporarily fade the macOS menu bar while hovering the window's top zone |

Windows also accept layout and visual props (`padding`, `gap`, `align`, `justify`, `background`, `gradient`, `gradientDirection`, `radius`, `borderColor`, `borderWidth`, `opacity`, `spring`, `enter`, `exit`, plus shorthands `p`, `px`, `py`, `w`, `h`, `bg`, `r`, `class`).

- **`Pill`** and **`Card`** apply theme defaults (`--glass`, `--border`, `--radius`, `--gap`, `--pill-px`/`--pill-py` or `--card-pad`), shadow, text inheritance, `hover`, `press`, `animate`, `delay`, and mouse handlers.
- **`Card`** adds header props: `title`, `subtitle`, `icon`, and `accent`.
- **`Surface`** is bare until you style it.
- **`Overlay`** spans the full screen (`fullscreen: true`), uses `level="overlay"`, and passes clicks through by default; set `clickThrough="auto"` if it has interactive children.

When a single widget file returns multiple windows without explicit `id`s, the first uses the filename and the rest get `-2`, `-3`, and so on.

## Content components

| Component | Props | Notes |
| --- | --- | --- |
| `Shell` | `children`, `menuBarIcon` | Root of `shell.tsx`. `menuBarIcon={false}` hides the menu bar icon |
| `Widgets` | *(none)* | Mounts active files from `widgets/` |
| `Themes` | `initial?`, `hotkey?` | Shows the active theme from `themes/` and the picker, opened by `hotkey` such as `"alt+p"`. `initial` is the theme used until one is chosen. Style with `#themes` |
| `Row`, `Column` | Style props + `children` | Horizontal or vertical flex layout |
| `Stack` | Style props + `children` | Overlapping children, centered |
| `Box` | Style props + `children` | Single-child container (background, border, clip, fixed size). Use `Row`, `Column`, or `Stack` for multiple children |
| `Spacer` | `width`, `height`, `flex` | Expands to fill free space, or reserves fixed space |
| `Text` | `text` or children, `size`, `weight`, `color`, `font`, `letterSpacing`, `textAlign`, `maxLines`, `tabular`, `monospace` | `maxLines` defaults to `1`; overflowing single-line text truncates with `…` |
| `Marquee` | Same as `Text` | Scrolls continuously when text exceeds its available width |
| `TextInput` | `value`, `placeholder`, `multiline`, `autoFocus`, `color`, `placeholderColor`, `size`, `weight`, `font`, `monospace`, `textAlign`, `onChange(text)`, `onSubmit(text)`, `onEscape`, `onFocus`, `onBlur` | Native AppKit single-line (`NSTextField`) or multiline (`NSScrollView` + `NSTextView`) input with opt-in panel key focus, Edit shortcuts (`Cmd+C/V/X/A/Z`), IME composition, `Return` submit (single-line) / newline (multiline, or `Shift+Return`, with `Cmd+Return` submitting multiline), and `Escape` restoring the previous app |
| `Icon` | `name`, `size`, `weight`, `color` | Renders an [SF Symbols](https://developer.apple.com/sf-symbols/) glyph; an unknown name draws nothing |
| `Image` | `src`, `width`, `height` | Loads a remote URL or a full local path (`~/` supported). For a file beside your code, use `import.meta.dir`. Local `.gif` files play. Default size 48 × 48 |
| `Button` | `label` or children, `icon`, `onClick`, `active`, `tint`, `size`, `diameter` | Pill button when labeled, circular icon button when icon-only |
| `Slider` | `value` (`0..1`), `onChange`, `onCommit`, `fillColor`, `trackColor`, `baseHeight`, `hoverHeight`, `knobSize`, `showKnobOnHover` | Smooth interactive scrub bar |
| `Segmented` | `icons`, `value` (index), `onChange(index)`, `fillColor`, `tint` | Sliding icon switcher |
| `Equalizer` | `playing`, `color` | Animated audio level bars |
| `Badge` | `icon`, `color`, `children` | Compact tinted pill tag |
| `Ring` | `value` (`0..1`), `size`, `stroke`/`color`, `trackColor`, `strokeWidth`, `label`, `labelSize` | Circular progress gauge |
| `Bar` | `value` (`0..1`), `width`, `height`, `color`, `trackColor` | Horizontal progress bar |
| `Circle` | `size`, `fill`, `stroke`, `strokeWidth`, `lineCap`, `progress` (`0..1`), `trackColor`, `dash` | Vector circle / arc |
| `Path` | `d`, `viewBox`, `size`, `fill`, `stroke`, `strokeWidth`, `lineCap`, `lineJoin`, `dash`, `strokeStart`, `strokeEnd` | SVG path (`M/L/H/V/C/S/Q/T/Z`) |
| `Line` | `x1`, `y1`, `x2`, `y2`, `stroke`, `strokeWidth`, `lineCap`, `dash` | Vector line segment |

Font weights: `"ultralight"`, `"thin"`, `"light"`, `"regular"`, `"medium"`, `"semibold"`, `"bold"`, `"heavy"`.

## Style props

All content components accept:

| Group | Props |
| --- | --- |
| Size | `width`, `height`, `minWidth`, `maxWidth`, `minHeight`, `maxHeight`, `flex` |
| Spacing | `padding`, `paddingX`, `paddingY`, `paddingTop`, `paddingRight`, `paddingBottom`, `paddingLeft`, `gap` |
| Alignment | `align`: `"start"`, `"center"`, `"end"`, `"stretch"`. `justify`: `"start"`, `"center"`, `"end"`, `"between"`, `"around"` |
| Positioning | `x`, `y`; or `position="absolute"` with `top`, `right`, `bottom`, `left` |
| Appearance | `background`, `gradient` (`string[]`), `gradientDirection` (`"vertical"`, `"horizontal"`, `"diagonal"`), `borderColor`, `borderWidth`, `radius`, `earRadius` (concave top flares), `opacity`, `scale`, `rotation`, `clip` |
| Shadow | `shadow`, `shadowColor`, `shadowRadius`, `shadowOpacity`, `shadowOffsetY` |
| Motion | `spring`, `delay`, `enter`, `exit`, `hover`, `press`, `animate`, `animateDuration` |
| Pointer | `onClick`, `onRightClick`, `onScroll(deltaY)`, `onHoverStart`, `onHoverEnd`, `cursor` (`"auto"`, `"default"`, `"pointer"`) |
| Identity | `id`, `className` |

Shorthands: `p`, `px`, `py`, `w`, `h`, `bg`, `r`, `class`.

## Colors

Colors accept `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(r, g, b)`, `rgba(r, g, b, a)`, or built-in palette tokens:

| Token | Meaning |
| --- | --- |
| `primary`, `dim`, `faint` | Off-white at 100%, 56%, and 30% opacity |
| `surface`, `track`, `rim` | White at 10%, 18%, and 11% opacity |
| `ink` | Near-black for text on light surfaces |
| `notch`, `black`, `white`, `clear` | Literal colors |
| `accent` | Fixed green token (independent of CSS `--accent`) |

To use your `--accent` variable from `style.css` inside TSX, call `getThemeVar("--accent", "#34d399")`.

## Hooks

Call hooks only at the top level of a component function.

### Live OS and hardware data

Native monitors activate lazily when subscribed and emit current values immediately on startup and reload.

| Hook | Update source | Returns |
| --- | --- | --- |
| `useClock(intervalMs = 1000)` | Timer in Bun. Use `useClock(60_000)` when you don't show seconds: it changes as each minute starts | `time`, `timeWithSeconds`, `weekday`, `date`, `now` (`Date`) |
| `useBattery()` | IOKit power source & Low Power notifications | `percent`, `charging`, `pluggedIn`, `lowPowerMode`, `hasBattery`, `minutesLeft` (until empty, or until full while charging) |
| `useSystemStats()` | 2 s timer | `cpu` (`0..100`), `memoryPercent` (`0..100`), `memoryUsedGB`, `memoryTotalGB` |
| `useDisk()` | 15 s timer | `freeGB`, `usedGB`, `totalGB`, `usedPercent`, `path` |
| `useNetwork()` | `NWPathMonitor` events | `connected`, `interfaceType`, `interfaceName`, `ip`, `isExpensive`, `isConstrained` |
| `useAudio()` | Core Audio property listeners | `volume` (`0..100`), `muted`, `deviceName` |
| `useControls()` | 2 s timer, and right after a change | `null` until the first reading, then `wifiOn`, `wifiSignal`, `brightness`, `keyboardBrightness`, `nightShift`, `trueTone`, `keepAwake`, `inputVolume`, `outputs` (each with `id`, `name`), `outputId` |
| `useFrontApp()` | `NSWorkspace` activation notifications | `name`, `bundleId` |
| `useAppearance()` | macOS theme & accent notifications | `dark`, `accentColor` |
| `useScreen()` | Display parameter notifications | `width`, `height`, `visibleWidth`, `visibleHeight`, `scale`, `hasNotch`, `notchWidth`, `notchHeight`, `notchCenterX`, `menuBarHeight`, `displays` |
| `experimental.useSpaces()` | Active Space & display notifications | **Experimental, read-only.** Per-display array of `{ displayId, spaceId, desktopNumber, desktopCount, isFullscreen }` backed by private `SkyLight.framework` APIs; `spaceId` and `desktopNumber` degrade to `null` when unavailable, in full screen, or if macOS changes. Independent of `useScreen()` |
| `useBatteryHealth()` | Once, when mounted | `null` until the first reading (or on desktop Macs), then `percent` (of its capacity when new), `cycles` |
| `useNetworkAddresses()` | On network change, then 15 s while online | `router`, `dns` (empty when offline) |
| `useBluetooth()` | 5 s timer | `null` until the first reading, then `on`, `devices` (each with `name`, `kind`, `connected`, and `battery` such as `"80%"` when known) |
| `useBusyApps()` | 3 s timer | Running apps, busiest first, each with `name`, `path`, `cpu` (`0..100`), `memoryMB`. Helper processes count towards their app |
| `useInstalledApps()` | Once, when mounted | Every app on the Mac in A to Z order, each with `name`, `path`. `<Image src={path} />` shows its icon |
| `useWindows()` | Accessibility and `NSWorkspace` notifications | `trusted`, `apps` (each with `pid`, `name`, `path`, `active`, `hidden`, `windows`) |

`Ring` and `Bar` take values from `0` to `1`—divide percentages by `100` (e.g., `cpu / 100`).

These functions change system settings without asking for a macOS permission:

| Function | Settings |
| --- | --- |
| `setSwitch(name, on)` | `wifi`, `darkMode`, `nightShift`, `trueTone`, `keepAwake`, `muted` |
| `setLevel(name, percent)` | `brightness`, `keyboardBrightness`, `volume`, `inputVolume` (`0..100`) |
| `setAudioOutput(id)` | The speaker, by its `id` in `useControls().outputs` |

`power(action)` takes `"screen-off"`, `"sleep"`, `"log-out"`, `"restart"` or `"shut-down"`. The last three send an Apple Event to `loginwindow`, so macOS prompts for Automation permission the first time and asks to confirm.

A value your Mac doesn't support, such as `keyboardBrightness` on a Mac mini, is `undefined`. `keepAwake` stays on until you turn it off or QuickZsh quits.

`useWindows()` lists running apps. Each app's `windows` list has `id`, `title`, `focused`, `minimized` and `fullscreen` for every window, plus optional `cgWindowId`, `bounds` (`[x, y, width, height]` in top-left global coordinates) and `displayId` when available. Until you grant QuickZsh full Accessibility permission (on macOS 27.3+, **All Applications**), `trusted` is `false` (under a per-app grant, only granted apps populate `windows`).

These functions control other apps and their windows. `windowId` is a window's `id`, and `pid` is an app's `pid`:

| Function | What it does |
| --- | --- |
| `requestWindowAccess()` | Ask macOS for the Accessibility permission |
| `controlWindow(windowId, action)` | `"focus"` (also brings back a minimized window or hidden app), `"minimize"`, `"close"`, `"fullscreen"` (enters or leaves full screen) or `"next-display"` |
| `placeWindow(windowId, [x, y, width, height], displayId?)` | Move and resize a window. The numbers go from `0` to `1`, as a share of the display without the menu bar and Dock: `[0, 0, 0.5, 1]` is the left half. Pass a `displayId` from `useScreen().displays[].id` to target a specific monitor |
| `controlApp(pid, action)` | `"hide"`, `"unhide"`, `"quit"` or `"force-quit"` |

### Files and shell commands

| Hook | Returns |
| --- | --- |
| `useMedia()` | `{ status, track, turnOn, turnOff, playPause, next, previous, seek }` for whatever app is playing. `status` is `"ask"`, `"on"`, `"off"`, `"failed"` or `"unavailable"`; nothing runs until the user turns it on. Each mounted use runs its own helper process. |
| `useFile(path)` | `{ content, exists, error }` — watches the file and re-renders on edits (`~/` supported) |
| `useCommand(command, intervalMs?)` | `{ stdout, stderr, exitCode, loading, refresh }` — runs once if `intervalMs` is omitted |

### State and context

`useState`, `useEffect`, `useMemo`, `useCallback`, `useRef`, `createContext`, `useContext`, and `useInterval(callback, intervalMs)` (`null` pauses it).

### Control

`useHotkeys({ "ctrl+alt+k": handler })` registers system-wide shortcuts while the component is mounted. Multiple mounted components can register different keys at the same time. Join `cmd`, `alt`, `ctrl` and `shift` with a character, `left`, `right`, `up`, `down`, `return`, `escape`, `space`, `tab`, `delete` or `forward-delete`. No macOS permission is needed.

`useHotkeyErrors()` returns the currently rejected shortcuts as `{ hotkey, reason }[]` where `reason` is `"invalid"`, `"conflict"`, or `"failed"`.

`useTextInput(text, onChange)` lets people type into a widget without taking window focus: `useTextInput(search, setSearch)`. It takes lowercase letters, digits, space and grapheme-safe delete from the whole Mac while the component is mounted, so mount it only inside something open, such as a search popup. For full native editing (copy/paste, cursor movement, selection, punctuation, IME, multiline), use `<TextInput>`.

`usePopup()` keeps track of which popup is open: `const { open, toggle, close } = usePopup<"wifi" | "sound">()`. Give each popup `onClickOutside={() => close("wifi")}` with its own name, so clicking another button switches popups in one click.

`useControl(id, handler)` handles `quickzsh ctl <id> <args...>`. Returning a string prints it to the caller's terminal. Handlers must reply within **1.5 seconds**.

### Window manager connectors

`useWindowManager(id?)` connects bars and widgets to the active window manager without hardcoding one. By default it auto-detects the first available built-in connector ([ring-wm](https://github.com/1knth/ring-wm), [AeroSpace](https://github.com/nikitabobko/AeroSpace), or [yabai](https://github.com/koekeishiya/yabai)) and stays completely inert with zero background polling when none is installed.

| Export | Purpose |
| --- | --- |
| `useWindowManager(id?)` | Returns `{ id, name, connected, workspaces, tabs, mode, fullscreen, focusWorkspace, cycleWorkspace, setSpace, leaveMode, focusTab, cycleTab, focusWindow, setLayout, toggleFullscreen }`, plus `layout`, `shortcuts` and each workspace's `windows` when the window manager reports them. Optional actions safely no-op if unsupported. |
| `useReservedBottom(height)` | Keeps windows clear of a bottom bar. Asks the connected window manager for a gap; with none connected returns `true`, to pass as the window's `reserveSpace` |
| `useReservedSpace({ top, bottom, left, right })` | The same for bars on any edge. Ring makes room on all four sides, yabai at the top and bottom. Returns `true` only when `bottom > 0` and no connected WM reserves space, to pass as `reserveSpace` on a bottom bar |
| `connectWindowManager(wm, read, actions)` | Build and register a connector from three separate pieces: `wm` (`{ name, id?, binary?, pollMs?, watch? }`), `read()` returning workspaces/state, and `actions`. `id` defaults from `name` and `binary` defaults from `id`. |
| `createWindowManager(wm, read, actions)` | Same as `connectWindowManager`, without registering it immediately. |
| `run(binary, ...args)` / `json(binary, ...args)` | Run a WM CLI command (resolving across `PATH`, `/opt/homebrew/bin`, and `/usr/local/bin`) and return trimmed stdout or parsed JSON. |
| `setWindowManager(id \| null)` | Pin a specific connector id (e.g. `"ring"`, `"aerospace"`, `"yabai"`), `"none"` to disable WM integration, or `null` to auto-detect. |
| `chooseWindowManager(id \| null)` | Persist the selected connector id (or `"none"` / `null` for auto-detect) and switch immediately. Also exposed from **Window Manager** in the menu bar icon and `quickzsh ctl wm use <id\|auto\|none>` (`quickzsh ctl wm list` lists available WMs). |
| `registerWindowManager(connector)` | Register a custom `WindowManagerConnector` at runtime (or replace one by `id`). |
| `unregisterWindowManager(id)` | Remove a registered connector by `id`. |
| `refreshWindowManager(id?)` | Trigger an immediate state read on the active (or specified) connector. Also exposed as `quickzsh ctl wm refresh`. |
| `getWindowManager(id?)` / `listWindowManagers()` | Inspect the active or registered connectors. |

With Ring, agent workspaces (`agent` or `agent-<slot>`) have `agent: true` and a label like `@agent` or `@<slot>`, sorted after user workspaces, and user workspaces include `output` so bars can divide monitors.

When a window manager reports full screen, QuickZsh hides surfaces with `showInFullscreen` off automatically—no manual `wm.fullscreen` check is needed in custom bars or widgets.

AeroSpace and yabai work out of the box with 1-second polling while a bar is mounted. For instant updates on workspace or window changes, trigger `quickzsh ctl wm refresh` from your WM config (using `$HOME/.local/bin/quickzsh` so GUI-launched WMs find the CLI):

- **AeroSpace** (`aerospace.toml`): `exec-on-workspace-change = ["/bin/sh", "-c", "$HOME/.local/bin/quickzsh ctl wm refresh"]` (for bottom bar spacing, QuickZsh falls back to Accessibility `reserveSpace`, or set `gaps.outer.bottom` in `aerospace.toml`)
- **yabai** (`.yabairc`): `yabai -m signal --add event=space_changed action="$HOME/.local/bin/quickzsh ctl wm refresh"`

To connect another window manager in `shell.tsx`:

```ts
import { connectWindowManager, json, run } from "quickzsh";

const wm = {
  name: "My WM",
  binary: "my-wm",
};

async function read() {
  const spaces = await json("my-wm", "list-workspaces");
  return {
    workspaces: spaces.map((s) => ({ name: s.name, focused: s.focused })),
  };
}

const actions = {
  focusWorkspace: (name: string) => run("my-wm", "workspace", name),
  cycleWorkspace: (dir: "prev" | "next") => run("my-wm", "workspace", dir),
  toggleFullscreen: () => run("my-wm", "fullscreen"),
};

connectWindowManager(wm, read, actions);
```

To contribute a built-in connector for another macOS window manager, see [CONTRIBUTING.md](../CONTRIBUTING.md#adding-a-window-manager-connector).

## Shipped themes

Each starter theme lives in its own folder under `~/.config/quickzsh/themes/` with `index.tsx` and its UI files in `components/`:

| Theme | Folder | Components |
| --- | --- | --- |
| Taskbar | `themes/taskbar/` | `Taskbar`, `Popups`, `ControlCenter`, `NotchIsland` |
| Winter 2017 | `themes/winter-2017/` | `WinterBar`, `ArrangeMenu`, `ControlCenter`, `LakeClock`, `NotchIsland` |
| Windows 10 | `themes/windows-10/` | `Taskbar`, `StartMenu`, `Tiles`, `WeatherPage`, `ActionCenter`, `Flyout` |
| Windows 11 | `themes/windows-11/` | `Taskbar`, `QuickSettings`, `NowPlaying`, `Flyout` |
| Gruvbox | `themes/gruvbox/` | `Bar`, `MusicCard`, `Card` |
| Rosé Pine | `themes/rose-pine/` | `Bar`, `Dashboard`, `Panel` |
| Workspace dock | `themes/workspace-dock/` | `WorkspaceDock`, `WorkspaceCard`, `ArrangeMenu`, `ControlCenter`, `NotchIsland` (shown when a window manager is available) |

Most themes also have a `components/menus/` folder with one file per menu, such as `WifiMenu.tsx` and `AppsMenu.tsx`. They are ordinary components built from the hooks above. Edit them, or copy one into your own theme together with `Menu.tsx`, which holds the rows, switches and sliders they share.

## CSS

`~/.config/quickzsh/style.css` is parsed by quickzsh's own lightweight CSS engine (not a browser). Explicit JSX props override CSS.

### Theme variables

Read by `Pill`, `Card`, `Ring`, `Bar`, and `Badge` from `:root`:

| Variable | Default | Used for |
| --- | --- | --- |
| `--accent` | `#34d399` | Rings, bars, badges, and card icons |
| `--glass` | `hud` | Default glass material |
| `--border` | `#ffffff1c` | Default border color |
| `--radius` | `16px` | Default corner radius |
| `--gap` | `8px` | Default child gap |
| `--pill-px`, `--pill-py` | `12px`, `7px` | Pill horizontal and vertical padding |
| `--card-pad` | `14px` | Card padding |

Custom variables work with `var(--name, fallback)` and `getThemeVar` / `getThemeNumber`. A theme's `css` is layered on top of `style.css` (with `setBaseCss(css)` for component defaults below `style.css`).

### Supported selectors

`#id`, `.class`, tag names (`surface`, `pill`, `card`, `badge`, `row`, `column`, `stack`, `box`, `text`, `marquee`, `text-input`, `icon`, `button`, `slider`, `segmented`, `equalizer`, `image`, `circle`, `path`, `line`), descendant chains (e.g., `#hello text`), and `:hover` / `:active` (limited to visual patch keys: `opacity`, `scale`, `rotation`, `offsetX`/`offsetY`, `background`, `borderColor`, `radius`).

### Supported properties

| Group | Properties |
| --- | --- |
| Size | `width`, `height`, `min-width`, `max-width`, `min-height`, `max-height`, `flex` (points/px only; `%` is supported on `x` and `y`, not CSS `width`) |
| Spacing | `padding` (1, 2, or 4 values), `padding-top`/`right`/`bottom`/`left`, `padding-x`, `padding-y`, `gap` |
| Alignment | `align-items` / `align`, `justify-content` / `justify` |
| Position | `position`, `top`, `right`, `bottom`, `left`, `x`, `y` |
| Look | `background` / `background-color`, `linear-gradient(...)`, `border`, `border-color`, `border-width`, `border-radius` / `radius`, `opacity`, `overflow` (`hidden`/`clip` only), `box-shadow` / `shadow` (boolean toggle), `backdrop-filter` / `blur`, `transform` (`scale`, `rotate`, `translate`, `translateX`, `translateY`), `fill`, `stroke`, `stroke-width` |
| Text | `color`, `font-size`, `font-weight`, `font-family`, `letter-spacing`, `text-align` |
| Motion | `spring`, `enter`, `exit`, `delay`, `animate`, `animate-duration` |
| Windows | `anchor`, `screen`, `margin-x`, `margin-y`, `level`, `fullscreen`, `show-in-fullscreen`, `click-through`, `draggable`, `remember-position`, `appearance` |

In CSS, `click-through` can only be `true` or `false`. For `"auto"`, use the `clickThrough` prop.

Note: `backdrop-filter: blur(...)` always selects the `hud` material; pass a material name (e.g., `backdrop-filter: popover;` or `blur: sidebar;`) to choose another.

## Chainable builder API

For `.ts` files without JSX: `pill`, `card`, `surface`, `overlay`, `row`, `col`, `stack`, `box`, `spacer`, `text`, `marquee`, `textInput`, `icon`, `btn`, `iconBtn`, `ring`, `bar`, `badge`, `circle`, `path`, `line`, `img`, `equalizer`, `slider`, and `fragment`.

Most methods match prop names. Shorter aliases include `cls` (`className`), `bg` (`background`), `pad` (`padding`), `margin(x, y?)` (`marginX`/`marginY`), `w`/`h`/`minW`/`maxW`/`minH`/`maxH`, `rotate` (`rotation`), `onHover(start?, end?)`, and `keyed` (`key`).

## Environment variables

| Variable | Purpose |
| --- | --- |
| `QUICKZSH_CONFIG` | Path to a custom `shell.tsx` |
| `QUICKZSH_BUN` | Path to the `bun` executable. Without it, QuickZsh uses the Bun inside the app, then the one on your `PATH` |
| `QUICKZSH_RUNTIME` | Path to a custom `runtime/` directory |
| `QUICKZSH_SIGN_IDENTITY` | Code-signing identity used by `scripts/install.sh` and `scripts/dmg.sh` |

The LaunchAgent does not inherit terminal environment variables. Pass an explicit path to `quickzsh service install /path/to/shell.tsx` to pin a non-default config at login.

## Limitations

- **macOS 14+ only**; no Linux or Windows support.
- **Opt-in keyboard focus:** Windows are non-activating panels (`canBecomeKey = false`) by default and only take key focus while a `<TextInput>` is actively focused; otherwise key presses are delivered only through `useHotkeys` or `useTextInput`.
- **No scrollable containers:** `overflow: hidden` clips only; there is no general scroll view (multiline `<TextInput>` scrolls internally).
- **Percentage `width` is window-only:** `"100%"` works on `Surface`/`Pill`/`Card` `width` props, not on child nodes or CSS `width`.
- **Private SkyLight APIs:** Fullscreen-space visibility detection, the experimental read-only `experimental.useSpaces()` hook, and `suppressMenuBar` depend on dynamically loaded `SkyLight.framework` symbols and degrade gracefully (returning `null` Space IDs for `experimental.useSpaces()`) if macOS changes them.
- **Ad-hoc signing resets TCC permissions:** Sign with a persistent local certificate (`QuickZsh Local Signing` or `QUICKZSH_SIGN_IDENTITY`) to keep Bluetooth and Automation approvals across rebuilds.
- **State resets on reload:** Saving a widget resets that widget's `useState` and `useRef`. Saving `shell.tsx`, a theme or a shared helper, or running `quickzsh reload`, resets them for every widget. Dragged window positions, the chosen theme and taskbar pins stay saved on disk.
- **`ctl` timeout:** `quickzsh ctl` commands time out after 1.5 seconds.
