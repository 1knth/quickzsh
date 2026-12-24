# Getting Started

This guide takes you from zero to a running desktop shell, custom widgets, and your own theme in a few minutes.

## 1. Prerequisites

- **macOS 14 or newer**
- **Xcode Command Line Tools:** `xcode-select --install`
- **[Bun](https://bun.sh):** `curl -fsSL https://bun.sh/install | bash`

## 2. Install

Clone the repository and run the installer:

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

## 3. What's on screen right now

QuickZsh starts with three themes:

- **Home** (default): notch island, a bottom bar and a Control Center.
- **Float**: a top bar split around the notch, with a live CPU graph.
- **Taskbar**: app buttons, window menus and a tray along the bottom.

Press `Alt+P` to open the picker, choose with the arrow keys and `Return`. Or from a terminal:

```bash
quickzsh theme              # open or close the picker
quickzsh theme float        # switch straight to Float
quickzsh theme list         # see available themes
```

## 4. Day-one commands

| Command | What it does |
| --- | --- |
| `quickzsh theme` | Toggle the theme picker (`previous`, `next`, `choose`, `list`, or `<id>`) |
| `quickzsh new hello` | Create a new live-reloading widget in `~/.config/quickzsh/widgets/hello.tsx` |
| `quickzsh edit` | Enter visual drag mode with 7 pt snap guides (`quickzsh edit off` to lock) |
| `quickzsh reload` | Reload `shell.tsx` and shared modules |
| `quickzsh doctor` | Check macOS version, Bun, PATH, daemon status, signing, WM, and Spotify `.env` |
| `quickzsh logs -f` | Follow live runtime logs and stack traces |
| `quickzsh stop` / `start` | Stop or start the background daemon |

## 5. Inside `~/.config/quickzsh/`

Everything you edit lives in one folder:

```text
~/.config/quickzsh/
├── shell.tsx                 # Root entry point (shows the active theme and the picker)
├── style.css                 # Global CSS variables and overrides (hot-reloads live)
├── themes/                   # One file per theme
│   ├── home.tsx
│   ├── float.tsx
│   └── taskbar.tsx
├── widgets/                  # Drop any .tsx or .ts file here; saving shows it immediately
└── .env                      # Optional Spotify credentials (never committed)
```

Saving `style.css` or any file in `widgets/` updates your screen live without restarting. Editing `shell.tsx` or files in `themes/` reloads the Bun worker automatically.

## 6. First customizations

### Make your own theme

A theme is one `.tsx` or `.jsx` file in `~/.config/quickzsh/themes/` that exports a component. Create the file, save it, and it is in the picker, named after the file. This is a complete theme:

```tsx
// ~/.config/quickzsh/themes/mine.tsx
import { Taskbar } from "quickzsh/parts";

export default function Mine() {
  return <Taskbar height={52} colors={{ bar: "#2b1d3a" }} />;
}
```

`quickzsh/parts` has `Taskbar`, `HomeBar`, `FloatBar` and `NotchIsland`. Use those, or draw your own:

```tsx
import { Row, Surface, Text, useClock } from "quickzsh";

export default function Minimal() {
  const { time } = useClock();
  return (
    <Surface id="minimal" anchor="bottom-left" marginX={0} marginY={0} width="100%" height={28} background="#101216">
      <Row height={28} align="center" justify="center">
        <Text color="#ffffff">{time}</Text>
      </Row>
    </Surface>
  );
}
```

The shipped themes list every colour you can change. A theme can also export a `summary`, a `preview` (picture path or JSX) and `css`, all optional. If it grows, make it a folder: `themes/mine/index.tsx`, with its other files beside it. Delete a theme's file to remove it.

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

Open `~/.config/quickzsh/themes/home.tsx` and update the `weather` prop on `<NotchIsland>`:

```tsx
weather={{ location: "Toronto", latitude: 43.6532, longitude: -79.3832 }}
```

### Connect Spotify to the notch island

The music tab works out of the box with Apple Music and local playback, and connects to Spotify when you add `CLIENT_ID`, `CLIENT_SECRET`, and `REFRESH_TOKEN` to `~/.config/quickzsh/.env`. Follow the step-by-step walkthrough in [Notch island — Connecting Spotify](NOTCH_ISLAND.md#connecting-spotify-musictab).

### Make and place your first widget

```bash
quickzsh new hello
```

Edit `~/.config/quickzsh/widgets/hello.tsx` and save:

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

Run `quickzsh edit` to drag it anywhere on screen, then click **Done**. Delete `widgets/hello.tsx` to remove it.

## 7. Hotkeys & optional window managers

`Alt+P` works everywhere with no other tool. Change it in `shell.tsx`, or add shortcuts of your own with `useHotkeys`. The picker also takes commands:

- Open/close picker: `quickzsh theme toggle`
- Step left / right: `quickzsh theme previous` / `quickzsh theme next`
- Confirm selection: `quickzsh theme choose`

**Window manager connectors:** QuickZsh works standalone on any Mac and natively connects to [ring-wm](https://github.com/1knth/ring-wm) (optional, not bundled) via `useWindowManager()` for workspaces, binding-mode badges, fullscreen hiding, and per-theme window gaps. Using another macOS window manager (such as AeroSpace or yabai)? Register a custom connector with `registerWindowManager()` or [open a PR to add it as a built-in connector](../CONTRIBUTING.md#adding-a-window-manager-connector).

## 8. Troubleshooting

- **Run `quickzsh doctor` first.** It flags missing prerequisites, PATH issues, a stopped daemon, and optional setup items in one view.
- **Nothing appears on screen:** Run `quickzsh logs -f` to see runtime errors, or `quickzsh reload` after editing config files.
- **Widget threw an error:** QuickZsh keeps healthy widgets running and shows an error card in the bottom-right corner naming the file and line.
- **macOS re-prompts for Bluetooth/Automation after rebuilds:** Create a self-signed code-signing certificate named `QuickZsh Local Signing` in Keychain Access (or set `QUICKZSH_SIGN_IDENTITY`) so `install.sh` preserves macOS permissions across rebuilds.

## Where to go next

- [Widgets](WIDGETS.md) — Deep dive into layout primitives, hooks, styling, animations, and overlays.
- [Notch island](NOTCH_ISLAND.md) — Spotify API setup and custom island tabs.
- [Reference](REFERENCE.md) — Every CLI flag, component prop, hook, CSS property, and WM connector export.
- [Architecture](ARCHITECTURE.md) — How the Bun runtime and Swift AppKit host work under the hood.
