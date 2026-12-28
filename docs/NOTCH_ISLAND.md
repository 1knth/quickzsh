# Notch island

The notch island wraps the MacBook display notch with expandable tabs for music, weather, and a countdown timer.

## Availability and ownership

- `NotchIsland` and its tabs live in `components/NotchIsland.tsx` inside the Taskbar, Winter 2017 and Workspace dock theme folders, such as `~/.config/quickzsh/themes/taskbar/`. Those themes show it when the display has a notch (`useScreen().hasNotch`).
- Because each theme owns its folder, you can edit `components/NotchIsland.tsx` directly or copy it into another theme folder. Upgrades never touch your files.

## Interactions and CLI control

- **Hover** over the notch to peek at the active tab.
- **Click** to expand the full panel; click again or move away to collapse.
- **Switch tabs** using the segmented icon bar inside the panel.
- **Off** collapses the island back into the notch footprint.

You can also drive it from the terminal or any hotkey tool:

```bash
quickzsh ctl island mode timer    # music, weather, timer, off, or a custom tab id
quickzsh ctl island panel         # hold the panel open
quickzsh ctl island peek          # hold the peek open
quickzsh ctl island idle          # return to idle
quickzsh ctl island status        # print current mode and expansion state
```

## Configuration

Configure `<NotchIsland>` in your theme's `index.tsx`, such as `~/.config/quickzsh/themes/taskbar/index.tsx` (or `shell.tsx` if you mount it directly):

```tsx
<NotchIsland
  id="island"
  defaultMode="weather"
  weather={{ location: "Toronto", latitude: 43.65, longitude: -79.38 }}
  timerPresets={[5, 15, 25]}
  theme={{ accentColor: "#f472b6" }}
>
  <MusicTab />
  <WeatherTab />
  <TimerTab />
  <OffTab />
</NotchIsland>
```

| Prop | Default | What it sets |
| --- | --- | --- |
| `id` | `"island"` | Control target name for `quickzsh ctl <id>` |
| `defaultMode` | First tab | Initial tab id at startup |
| `modes` | All built-in tabs | Alternative shorthand to choose built-in modes when not passing tab children |
| `weather` | San Francisco | `{ location, latitude, longitude }` for Open-Meteo forecasts |
| `timerPresets` | `[5, 15, 25]` | Preset durations in minutes |
| `theme` | Default dark palette | `{ background, rimColor, accentColor }` |
| `spotifyEnvPath` | `~/.config/quickzsh/.env` | Path to Spotify credentials `.env` file |

Delete a tab's JSX element to remove it, or remove the entire `<NotchIsland>` block if you don't want the island.

## Media from any app (optional)

The music tab can also show and control YouTube, Apple Music, podcasts and anything else macOS lists as playing. You don't need this for Spotify, weather or the timer.

To turn it on, click the notch while nothing is playing, then choose **Set up** and **Turn on**. There is nothing to install or sign in to. **Not now** hides the offer.

![Setup panel explaining what the helper does, with Turn on and Not now buttons](images/notch-media-setup.webp)

![The notch controlling audio from Brave, with artwork, playback buttons, volume and a timeline](images/notch-media-playing.webp)

You can change your mind at any time:

```bash
quickzsh ctl island media on
quickzsh ctl island media off
quickzsh ctl island media         # print the current state
```

- **What it is:** a small helper from [mediaremote-adapter](https://github.com/ungive/mediaremote-adapter), the project behind the `media-control` command. It comes inside QuickZsh and doesn't run until you turn it on.
- **What it reads:** the title, artist, artwork, position and app name of what is playing. This stays on your Mac.
- **With Spotify connected too:** the notch follows whichever started last. When both have something, click the app name beside the tabs to switch.
- **Volume:** the slider changes your Mac's volume, except for Spotify through its API.
- **When two apps are playing:** the buttons control the one macOS treats as current.
- **If macOS changes:** the helper relies on a private part of macOS, so an update could stop it working. The notch offers **Retry** if the helper can't start, but it may also just say "Nothing playing". Spotify through its API keeps working.

To remove the feature completely, use `<MusicTab media={false} />`. It is in the DMG and in apps built with `./scripts/install.sh`, but not when running from source with `swift build`.

## Connecting Spotify (`MusicTab`)

Connecting Spotify uses the **Spotify Web API**, so it needs a Spotify Developer app and a one-time OAuth refresh token stored in `~/.config/quickzsh/.env` (see `.env.example` in the repo).

### 1. Create a Spotify app

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and click **Create app**.
2. Add this exact **Redirect URI**: `http://127.0.0.1:8888/callback` (Spotify requires `127.0.0.1`, not `localhost`).
3. Check **Web API**, save the app, then open **Settings** and copy your **Client ID** and **Client Secret**.

### 2. Authorize your account once

Run this in Terminal with your Client ID to open Spotify's consent page in your browser:

```bash
CLIENT_ID="paste_your_client_id"
open "https://accounts.spotify.com/authorize?client_id=${CLIENT_ID}&response_type=code&redirect_uri=http%3A%2F%2F127.0.0.1%3A8888%2Fcallback&scope=user-read-playback-state%20user-modify-playback-state"
```

Click **Agree**. Your browser will redirect to `http://127.0.0.1:8888/callback?code=...` (an error page saying it can't connect is expected—nothing needs to listen on port 8888). Copy everything after `code=` from the browser's address bar.

### 3. Exchange the code and save `~/.config/quickzsh/.env`

In the same terminal window, paste your Client Secret and the code you copied:

```bash
CLIENT_SECRET="paste_your_client_secret"
CODE="paste_code_from_browser_url"

RESPONSE=$(curl -sS -X POST https://accounts.spotify.com/api/token \
  -u "${CLIENT_ID}:${CLIENT_SECRET}" \
  -d grant_type=authorization_code \
  -d "code=${CODE}" \
  -d redirect_uri=http://127.0.0.1:8888/callback)

if REFRESH_TOKEN=$(plutil -extract refresh_token raw - <<< "$RESPONSE"); then
  cat > ~/.config/quickzsh/.env <<EOF
CLIENT_ID=${CLIENT_ID}
CLIENT_SECRET=${CLIENT_SECRET}
REFRESH_TOKEN=${REFRESH_TOKEN}
EOF
  chmod 600 ~/.config/quickzsh/.env
  echo "Saved"
else
  echo "Spotify rejected the request: $RESPONSE"
fi
```

`Saved` means it worked. If Spotify rejected the request, check your Client Secret, then repeat step 2 to get a new code. Each code works only once and expires quickly.

### 4. Reload

```bash
quickzsh reload
```

Start playing a track in Spotify and hover or click the notch island. `NotchIsland` checks `~/.config/quickzsh/.env` first, then `~/.config/.env`, or a custom path passed via `spotifyEnvPath`.

### Spotify and NotchIsland limitations

- **No built-in OAuth login flow:** quickzsh does not open a browser or mint refresh tokens for you.
- **Spotify Web API:** Until you turn on [media from any app](#media-from-any-app-optional), `MusicTab` shows only Spotify. Spotify's playback controls (play/pause, skip, seek) require Spotify Premium per Spotify's API. Access tokens are cached in `$TMPDIR` per user.
- **Menu bar suppression:** `NotchIsland` uses `suppressMenuBar` (`SkyLight.framework`) while hovering near the notch so macOS menu items don't bleed through the expanded pill; if a future macOS version changes that private symbol, the island still renders normally without hiding the menu bar behind it.
- **Hardware notch sizing:** Geometry is computed from `useScreen()`'s `notchWidth`, `notchHeight`, and `notchCenterX` on the built-in display.

## Adding your own tab

Pass `<NotchTab>` inside `<NotchIsland>`:

```tsx
import { Text, useSystemStats } from "quickzsh";
import { NotchTab } from "./components/NotchIsland";

function CpuTab() {
  const { cpu, memoryPercent } = useSystemStats();
  return (
    <NotchTab
      id="cpu"
      icon="cpu"
      idle={<Text size={11}>{cpu}%</Text>}
      peek={<Text>CPU {cpu}%</Text>}
      panel={<Text>CPU {cpu}%, memory {memoryPercent}%</Text>}
    />
  );
}
```

`<NotchTab>` also accepts `idleLeft` and `idleRight` (to place separate content on either side of the notch while idle), `isOff`, and optional geometry overrides (`idleWingWidth`, `peekWingWidth`, `peekHeight`, `panelHeight`). Once added inside `<NotchIsland>`, `quickzsh ctl island mode cpu` switches to it.
