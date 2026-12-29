# Getting Started

This guide takes you from zero to a running desktop shell, custom widgets, and your own theme in a few minutes.

## 1. Prerequisites

The [DMG](#install-from-a-dmg) needs only **macOS 14 or newer**. Building from source also needs:

- **Xcode Command Line Tools:** `xcode-select --install`
- **[Bun](https://bun.sh):** `curl -fsSL https://bun.sh/install | bash`

## 2. Install

Install from the [DMG](#install-from-a-dmg), or clone the repository and run the installer:

```bash
git clone https://github.com/1knth/quickzsh.git
cd quickzsh
./scripts/install.sh
```

`install.sh` checks your prerequisites, compiles `/Applications/QuickZsh.app`, links `~/.local/bin/quickzsh`, creates your starter config in `~/.config/quickzsh/` (without overwriting existing files), and starts QuickZsh at login.

If your terminal prints `command not found: quickzsh`, add `~/.local/bin` to your shell `PATH`:

```bash
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc && source ~/.zshrc
```

Run `quickzsh doctor` anytime to confirm everything is healthy.

### Install from a DMG

1. Download the DMG from the [latest release](https://github.com/1knth/quickzsh/releases/latest). It includes [Bun](https://bun.sh), which runs your theme and widget files. If you already have Bun, the one ending in `-without-bun` is a much smaller download.
2. Open the DMG and drag QuickZsh to Applications.
3. Open QuickZsh from Applications.

macOS blocks the first open because the app isn't notarized by Apple. Go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway** next to QuickZsh.

Opening the app creates your config, links the `quickzsh` command and starts QuickZsh at login. It has no Dock icon, so look for the QuickZsh icon in the menu bar. To update later, choose **Check for Updates...** from that icon or run `quickzsh update`.

## 3. What's on screen right now

QuickZsh starts with six themes:

- **Taskbar** (default): notch island, with app buttons, window menus and a tray along the bottom.
- **Winter 2017**: notch island, a misty pill bar and a clock on the desktop. The bar lists your workspaces and windows when a window manager is linked.
- **Windows 10**: a taskbar of your apps and a Start menu with live tiles.
- **Windows 11**: a frosted, centered taskbar with quick settings.
- **Gruvbox**: a vertical bar with gauges, a clock and a music card.
- **Rosé Pine**: glass pills along the top and a dashboard that opens from the clock.

With a supported window manager ([ring-wm](https://github.com/1knth/ring-wm), [AeroSpace](https://github.com/nikitabobko/AeroSpace), or [yabai](https://github.com/koekeishiya/yabai)) installed, or any window manager connected with `connectWindowManager()`, you also get **Workspace dock**: the notch island, a card for each workspace with its windows as icons, and an **Arrange** button when the window manager supports layout switching. Click a card to switch workspace, or an icon to go to that window. If you set up QuickZsh before this theme existed, [run `quickzsh update-themes`](#get-new-themes-after-updating).

The first install also puts a **Welcome** card at the right of the screen. The card is itself a widget, drawn by `widgets/welcome.tsx`. It teaches the basics by having you do them, with a short recording of each step: switch themes, make a small clock widget, make a theme, ask your agent for one, move the clock, add a window manager, then delete the clock. **Skip** shows the essentials on one page, and **Close** puts the guide away. See [Bring back the welcome guide](#bring-back-the-welcome-guide).

![Switching themes with Option+P, the arrow keys and Return](../runtime/components/welcome/themes.gif)

Press `Alt+P` (`⌥P`) to open the picker, choose with the arrow keys and `Return`. You can also switch from the menu bar icon, or from a terminal:

```bash
quickzsh theme              # open or close the picker
quickzsh theme gruvbox      # switch straight to Gruvbox
quickzsh theme list         # see available themes
```

### The menu bar icon

Click the QuickZsh icon in the menu bar to:

- switch **Themes**
- switch **Window Manager** (shown when a supported WM is installed, including **None** to turn it off)
- **Open Config Folder**, where your themes and widgets live
- **Edit Layout** to drag widgets around, and again to stop
- **Reload** after changing `.env`, `.json` or a picture
- **Show Log** when something looks wrong
- **Check for Updates...** to download and install new releases
- **Quit QuickZsh**. It starts again when you open the app or next log in.

Can't see it? If the menu bar hides itself, move the pointer to the top of the screen, and remember macOS hides icons that don't fit beside the notch. Everything in the menu also has a command below.

To hide the icon, set `menuBarIcon` in `shell.tsx`:

```tsx
<Shell menuBarIcon={false}>
```

## 4. Day-one commands

| Command | What it does |
| --- | --- |
| `quickzsh theme` | Toggle the theme picker (`previous`, `next`, `choose`, `list`, or `<id>`) |
| `quickzsh new hello` | Create a new live-reloading widget in `~/.config/quickzsh/widgets/hello.tsx` |
| `quickzsh edit` | Turn Edit Layout on or off |
| `quickzsh edit reset` | Put every widget you moved back on its default spot |
| `quickzsh reload` | Reload everything, for example after changing `.env` |
| `quickzsh update [--check]` | Check for or install the latest QuickZsh release |
| `quickzsh doctor` | Check macOS version, Bun, PATH, daemon status, signing, WM, Spotify `.env`, and media controls |
| `quickzsh logs -f` | Follow live runtime logs and stack traces |
| `quickzsh stop` / `start` | Stop or start the background daemon |

## 5. Inside `~/.config/quickzsh/`

Everything you edit lives in one folder:

```text
~/.config/quickzsh/
├── shell.tsx                 # Root entry point (shows the active theme and the picker)
├── style.css                 # Global CSS variables and overrides (hot-reloads live)
├── tsconfig.json             # Lets your editor check your files
├── themes/                   # One folder (or file) per theme
│   ├── taskbar/              # index.tsx + components/ (Taskbar, Popups, ControlCenter, NotchIsland)
│   ├── winter-2017/          # index.tsx + components/ (WinterBar, ArrangeMenu, ControlCenter, LakeClock, NotchIsland)
│   ├── windows-10/           # index.tsx + components/ (Taskbar, StartMenu, Tiles, WeatherPage, ActionCenter, Flyout)
│   ├── windows-11/           # index.tsx + components/ (Taskbar, QuickSettings, NowPlaying, Flyout)
│   ├── gruvbox/              # index.tsx + components/ (Bar, MusicCard, Card)
│   ├── rose-pine/            # index.tsx + components/ (Bar, Dashboard, Panel)
│   └── workspace-dock/       # Only listed when a supported or linked window manager is available
├── widgets/                  # Drop any .tsx, .jsx, .ts or .js file here; saving shows it immediately
│   └── welcome.tsx           # The welcome guide; delete it when you are done
└── .env                      # Optional Spotify credentials (never committed)
```

Saving `style.css` updates the screen without resetting anything. Saving a widget restarts only that widget, so its counters and open menus reset. Saving `shell.tsx` or a theme restarts every widget.

## 6. First customizations

### Ask your agent

![A Claude Code session makes a Nord theme from one request, then makes its bar float](../runtime/components/welcome/agent.gif)

Claude Code, Codex and other coding agents can make themes, add widgets and change anything in your config folder. QuickZsh comes with a skill that teaches them how. Add it once:

```bash
quickzsh skill
```

Then open your agent anywhere and ask, for example: *Make me a Nord theme with a slim bar along the top.* New themes appear in the picker as soon as the file is saved.

The command links the skill into `~/.claude/skills` (Claude Code) and `~/.agents/skills` (Codex and others). It updates with the app. To remove it, delete `quickzsh` from those two folders.

### Make your own theme

![Copying the taskbar theme, changing its color and saving](../runtime/components/welcome/own-theme.gif)

1. **Create a file** in `~/.config/quickzsh/themes/`, such as `mybar.tsx`:

   ```tsx
   import { Row, Spacer, Surface, Text, useBattery, useClock, useFrontApp, useReservedBottom } from "quickzsh";

   export default function MyBar() {
     const { time } = useClock(60_000);
     const battery = useBattery();
     const app = useFrontApp();
     const reserveSpace = useReservedBottom(32);

     return (
       <Surface
         anchor="bottom-left"
         marginX={0}
         marginY={0}
         width="100%"
         height={32}
         radius={0}
         background="#17181c"
         reserveSpace={reserveSpace}
       >
         <Row height={32} align="center" paddingX={14} gap={12}>
           <Text weight="semibold">{app.name}</Text>
           <Spacer />
           <Text>{battery.percent}%</Text>
           <Text>{time}</Text>
         </Row>
       </Surface>
     );
   }
   ```

2. **Save it.** There is nothing to import or register. QuickZsh loads every folder (with an `index.tsx`) or `.tsx` file in `themes/`, named after it.
3. **Switch to it.** Press `Alt+P` and pick Mybar, or run `quickzsh theme mybar`.

To start from a shipped theme and edit its layout or colors directly, duplicate its folder (for example `themes/taskbar/` → `themes/mybar/`) and edit `mybar/index.tsx` or any file in `mybar/components/`.

A theme can also export a `summary`, a `preview`, `css`, and `available` (a boolean or `() => boolean`), all optional. Delete the file or folder to remove the theme.

### Choose where a window goes

**Start with an anchor.** It keeps the window on an edge or corner whatever the screen size:

| | Left | Middle | Right |
| --- | --- | --- | --- |
| **Top** | `top-left` | `top` | `top-right` |
| **Middle** | `left` | `center` | `right` |
| **Bottom** | `bottom-left` | `bottom` | `bottom-right` |

There is also `notch`, centered on the MacBook notch.

`marginX` and `marginY` set the gap from the edge. Both default to `16`, so set them to `0` for a bar that touches the edge.

**For an exact spot, use `x` and `y` instead.** They count from the top-left of the whole screen, and `y` goes down:

```text
(0,0) ────────────► x
  │
  │     the window's top-left corner goes at x, y
  ▼
  y
```

```tsx
<Surface x={200} y={100} width={600} height={32} background="#17181c">
<Surface x="25%" y="80%" width="50%" height={32} background="#17181c">
```

- Percentages are of the whole screen. Numbers are points, the unit macOS uses for screen size, not pixels. `useScreen()` gives the `width` and `height`.
- Margins are ignored when you set `x` and `y`.
- `y={0}` is behind the menu bar. Use a larger `y`, or add `level="above-menu"` to cover the menu bar.
- `anchor="center"` with `x` and `y` puts the window's middle there instead of its corner.

![Dragging a clock widget in Edit Layout, then dropping it back on its default spot](../runtime/components/welcome/layout.gif)

**To place it by eye,** choose **Edit Layout** from the menu bar icon or run `quickzsh edit`, then drag the window. Drop it on its **Default spot** to put it back, or hold Option (⌥) while dragging to turn off snapping. Click the darkened screen or press Esc to finish.

### Change widget colors and the picker

Edit `~/.config/quickzsh/style.css` and save—the change applies immediately:

```css
:root {
  --accent: #38bdf8;
  --radius: 14px;
}

#themes {
  border-radius: 20px;
}

#themes .ring {
  border-color: var(--accent);
}
```

### Set your weather city

Open your theme's `index.tsx`, such as `~/.config/quickzsh/themes/taskbar/index.tsx`, and update the `weather` prop on `<NotchIsland>`:

```tsx
weather={{ location: "Toronto", latitude: 43.6532, longitude: -79.3832 }}
```

For the **Windows 10** weather tile, edit the `weather` constant at the top of `~/.config/quickzsh/themes/windows-10/index.tsx`.

### Show YouTube and other apps in the notch island

This is optional. Click the notch while nothing is playing, then choose **Set up** and **Turn on**. See [Media from any app](NOTCH_ISLAND.md#media-from-any-app-optional).

### Connect Spotify to the notch island

To connect Spotify through its API, add `CLIENT_ID`, `CLIENT_SECRET`, and `REFRESH_TOKEN` to `~/.config/quickzsh/.env`. Follow the step-by-step walkthrough in [Notch island — Connecting Spotify](NOTCH_ISLAND.md#connecting-spotify-musictab).

### Make and place your first widget

```bash
quickzsh new hello
```

Edit `~/.config/quickzsh/widgets/hello.tsx` and save:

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

Choose **Edit Layout** from the menu bar icon to drag it anywhere on screen. Delete `widgets/hello.tsx` to remove it.

## 7. Hotkeys & optional window managers

`Alt+P` works everywhere with no other tool. Change it in `shell.tsx`, or add shortcuts of your own with `useHotkeys`. The picker also takes commands:

- Open/close picker: `quickzsh theme toggle`
- Step left / right: `quickzsh theme previous` / `quickzsh theme next`
- Confirm selection: `quickzsh theme choose`

### Add a window manager

![Opening ring tiles the windows, and the bar lists their workspaces](../runtime/components/welcome/window-manager.gif)

This is optional. QuickZsh draws the bars and widgets. A tiling window manager arranges your windows and gives you workspaces. When one is running:

- Winter 2017, Gruvbox, Rosé Pine and your own bars can list workspaces and windows.
- The **Workspace dock** theme joins the picker.
- Bars hide in full screen, and Ring or yabai keeps windows clear of a bottom bar without the Accessibility permission for QuickZsh.

QuickZsh connects to [Ring](https://github.com/1knth/ring-wm) by itself. Ring is a free, separate app and needs macOS 15 or later:

1. Download Ring from its [latest release](https://github.com/1knth/ring-wm/releases/latest) and drag it to Applications.
2. Quit any other window manager, then open ring.
3. macOS blocks the first open because the app isn't notarized by Apple. Go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**.
4. Turn on ring in **System Settings → Privacy & Security → Accessibility**.
5. Press `Alt+P` and choose **Workspace dock**, or stay on your theme.

`quickzsh doctor` shows which supported window managers (Ring, AeroSpace, yabai) were found. Ring's own [first keys](https://github.com/1knth/ring-wm#first-keys) cover moving between windows and workspaces.

**Using AeroSpace or yabai?** Both are built in and detected automatically when installed. You can also pick **Ring**, **AeroSpace**, **yabai**, or **No WM** (which defaults to the **Taskbar** theme) during onboarding in the Welcome guide, from **Window Manager** in the menu bar icon, or via `quickzsh ctl wm use <id|auto|none>`. For instant updates on workspace changes instead of 1-second polling, add `quickzsh ctl wm refresh` to your WM config (see [Window manager connectors](REFERENCE.md#window-manager-connectors)).

**Using another window manager?** Connect it in `shell.tsx` with `connectWindowManager(wm, read, actions)` (see [Window manager connectors](REFERENCE.md#window-manager-connectors)), or [open a PR to add a built-in connector](../CONTRIBUTING.md#adding-a-window-manager-connector).

## 8. Good to know

**Files**

- Files that start with `_` or `.` are off. Rename `clock.tsx` to `_clock.tsx` to turn it off without deleting it.
- A shared file placed directly in `themes/` is treated as a theme and shows an error. Start its name with `_`, or keep it in the theme's folder.
- Widgets stay on screen in every theme. Put something in a theme file if only that theme should show it.
- Files with tags such as `<Row>` must end in `.tsx` or `.jsx`. A `.ts` file can't contain them.
- Saving code or `style.css` updates the screen. After changing `.env`, `.json` or a picture, run `quickzsh reload`.
- Saving a theme restarts every widget, so counters and open menus reset. Window positions are kept.

**Writing code**

- This is not a web page: `<div>` and `<span>` don't exist. Use `Row`, `Column`, `Box` and `Text`.
- A misspelled prop, such as `heigth`, is ignored without an error. Open `~/.config/quickzsh` as a folder in an editor with TypeScript support, such as VS Code, and mistakes are underlined.
- Windows have rounded corners. Set `radius={0}` for a bar that fills the width.
- `Row` puts items at the top. Give it the bar's `height` and `align="center"` to center them.
- `Icon` names come from Apple's free [SF Symbols](https://developer.apple.com/sf-symbols/) app. A wrong name draws nothing.
- Colors are written `#rrggbb`, or `#rrggbbaa` for transparency. Names such as `red` don't work, apart from the [built-in ones](REFERENCE.md#colors).
- `Image` and a theme's `preview` need a full path. For a picture beside your file, use `` `${import.meta.dir}/photo.png` ``.

**Bars, the Dock and other windows**

- A bottom bar sits above the Dock while the Dock is showing. Auto-hide the Dock in System Settings to put the bar on the screen edge.
- With the Taskbar and Workspace dock themes, `hideDock` hides the Dock completely. Turning it on or off restarts the Dock.
- `useReservedBottom` keeps other windows from sitting behind a bottom bar. Match it to the bar's height. For a bar on any edge (top, bottom, left, or right), use `useReservedSpace` (Ring supports all four edges; yabai supports top and bottom). Without a window manager that reserves space, bottom bars need QuickZsh turned on in **System Settings → Privacy & Security → Accessibility**.
- With Ring 0.1, a bottom bar replaces the top and bottom gaps from your Ring config. [Update to Ring 0.2 or later](https://github.com/1knth/ring-wm/releases/latest) to keep your gaps.
- Windows hide and pass clicks through during both native macOS full-screen Spaces and window-manager full screen (such as Ring's). Add `showInFullscreen` to keep a window visible.
- With more than one display, a window opens on whichever is active. Use `screen="primary"` to keep it on the display that has the menu bar in System Settings, or `screen="all"` to show it on every display.
- Widgets never get keyboard focus. Use `useHotkeys` for shortcuts and `useTextInput` for a simple search field.

## 9. Troubleshooting

- **Run `quickzsh doctor` first.** It flags missing prerequisites, PATH issues, a stopped daemon, and optional setup items in one view.
- **Nothing appears on screen:** Run `quickzsh logs -f` to see runtime errors, or `quickzsh reload` after editing config files.
- **Your theme isn't the one showing:** If a theme fails to load, QuickZsh shows the `initial` theme from `shell.tsx` and a card naming the problem. Your theme returns once it is fixed.
- **`Cannot find module 'quickzsh/parts'` after updating:** Your `tsconfig.json` is from an older version. Move it out of the config folder and run `quickzsh init` to make a new one.
- **Widget threw an error:** QuickZsh keeps healthy widgets running and shows an error card in the bottom-right corner naming the widget and the problem. Syntax errors include the line.
- **Taskbar doesn't list other apps' windows on macOS 27.3+:** In **System Settings → Privacy & Security → Accessibility**, grant QuickZsh **All Applications** access rather than per-app access. QuickZsh attaches to already-running apps automatically without needing a restart.
- **macOS re-prompts for Bluetooth/Automation after rebuilds:** Create a self-signed code-signing certificate named `QuickZsh Local Signing` in Keychain Access (or set `QUICKZSH_SIGN_IDENTITY`) so `install.sh` preserves macOS permissions across rebuilds.

### Bring back the welcome guide

If you closed it, rename `widgets/_welcome.tsx` back to `welcome.tsx`. If you deleted it, copy it in again:

```bash
mkdir -p ~/.config/quickzsh/widgets
cp /Applications/QuickZsh.app/Contents/Resources/examples/widgets/welcome.tsx ~/.config/quickzsh/widgets/
```

### Get new themes after updating

When you update QuickZsh, it automatically updates any shipped themes you have not edited and adds newly shipped themes. Themes you edited, themes turned off with a leading `_`, your own themes, and shipped themes you deleted are left alone.

If you deleted a shipped theme and want it back, run:

```bash
quickzsh update-themes
```

- Restores shipped themes you don't have, such as Winter 2017 and Workspace dock.
- Updates unedited shipped theme folders and replaces older single-file themes (moving the old file to `old-themes/`).
- Leaves everything else alone: your own themes, shipped themes you edited, and themes you turned off with a leading `_`.

To go back to an old file, delete the theme's folder and move the file from `old-themes/` into `themes/`.

## Where to go next

- [Widgets](WIDGETS.md) — Deep dive into layout primitives, hooks, writing fast readable components, styling, animations, and overlays.
- [Notch island](NOTCH_ISLAND.md) — Spotify API setup and custom island tabs.
- [Reference](REFERENCE.md) — CLI commands, component props, hooks, CSS properties, and WM connector exports.
- [Architecture](ARCHITECTURE.md) — How the Bun runtime and Swift AppKit host work under the hood.
