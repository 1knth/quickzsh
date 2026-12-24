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

QuickZsh starts with two ready-to-use profiles:

- **Home** (default): Notch island (music, weather, timer on notched MacBooks), a 30 pt teal bottom bar, an interactive Control Center (Wi-Fi, sound mute & volume slider, battery, CPU/memory/storage), and your drop-in widgets.
- **Float**: Flush left-and-right floating dark-glass modules beside the MacBook notch with a live CPU sparkline, interactive Control Center, and your drop-in widgets.

Switch between them anytime:

```bash
quickzsh profile            # open or close the visual profile picker
quickzsh profile float      # switch straight to Float
quickzsh profile home       # switch back to Home
quickzsh profile list       # see available profiles
```

## 4. Day-one commands

| Command | What it does |
| --- | --- |
| `quickzsh profile` | Toggle the visual profile picker (`previous`, `next`, `choose`, `list`, or `<id>`) |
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
├── shell.tsx                 # Root entry point (mounts active profile + switcher)
├── style.css                 # Global CSS variables and overrides (hot-reloads live)
├── profiles/
│   ├── index.tsx             # Your profile list, weather city, previews, and per-profile CSS
│   ├── HomeBar.tsx           # Bottom status bar for Home
│   ├── FloatBar.tsx          # Notch-flush top bar for Float
│   └── ControlCenter.tsx     # Shared Control Center popover
├── widgets/                  # Drop any .tsx or .ts file here; saving shows it immediately
├── components/
│   └── NotchIsland.tsx       # Music, weather, and timer notch island
└── .env                      # Optional Spotify credentials (never committed)
```

Saving `style.css` or any file in `widgets/` updates your screen live without restarting. Editing `shell.tsx` or files in `profiles/` / `components/` reloads the Bun worker automatically.

## 6. First customizations

### Change colors and switcher styling

Edit `~/.config/quickzsh/style.css` and save—the change applies immediately:

```css
:root {
  --accent: #38bdf8;
  --radius: 14px;
}

#profiles {
  border-radius: 20px;
}

#profiles .ring {
  border-color: var(--accent);
}
```

### Set your weather city

Open `~/.config/quickzsh/profiles/index.tsx` and update the `weather` prop inside `Island`:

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

Because QuickZsh panels never steal keyboard focus from your active app, bind CLI commands in any hotkey tool (Raycast, skhd, Karabiner-Elements, or your window manager):

- Open/close picker: `quickzsh profile toggle`
- Step left / right: `quickzsh profile previous` / `quickzsh profile next`
- Confirm selection: `quickzsh profile choose`

**Window manager connectors:** QuickZsh works standalone on any Mac and natively connects to [ring-wm](https://github.com/1knth/ring-wm) (optional, not bundled) via `useWindowManager()` for workspaces, binding-mode badges, fullscreen hiding, and per-profile window gaps. Using another macOS window manager (such as AeroSpace or yabai)? Register a custom connector with `registerWindowManager()` or [open a PR to add it as a built-in connector](../CONTRIBUTING.md#adding-a-window-manager-connector).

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
