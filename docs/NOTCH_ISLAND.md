# Notch island

The notch island wraps the MacBook display notch with expandable tabs for music, weather, and a countdown timer.

## Availability and ownership

- `quickzsh init` copies `examples/components/NotchIsland.tsx` to `~/.config/quickzsh/components/NotchIsland.tsx` and mounts it inside the default `home`, `windows-10`, and `windows-11` profiles whenever the display has a hardware notch (`useScreen().hasNotch`).
- On Macs without a notch, `<Island />` renders nothing by default (you can still mount `<NotchIsland>` manually or adapt `examples/components/NotchIsland.tsx`).
- Your copy in `~/.config/quickzsh/components/NotchIsland.tsx` belongs to you—rebuilding or upgrading quickzsh never overwrites it.

This guide documents the default template shipped in `examples/components/NotchIsland.tsx`.

## Interactions and CLI control

- **Hover** over the notch to peek at the active tab.
- **Click** to expand the full panel; click again (or move away depending on state) to collapse.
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

Configure `<NotchIsland>` in `~/.config/quickzsh/profiles/index.tsx` (or `shell.tsx` if you mount it directly):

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

## Connecting Spotify (`MusicTab`)

`MusicTab` uses the **Spotify Web API** rather than macOS MediaRemote, so it requires a Spotify Developer app and an OAuth refresh token.

1. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Obtain a refresh token via Spotify's [Authorization Code flow](https://developer.spotify.com/documentation/web-api/tutorials/code-flow) with these scopes:
   - `user-read-playback-state`
   - `user-modify-playback-state`
3. Save the credentials in `~/.config/quickzsh/.env`:

```bash
CLIENT_ID=your_spotify_client_id
CLIENT_SECRET=your_spotify_client_secret
REFRESH_TOKEN=your_spotify_refresh_token
```

4. Run `quickzsh reload`.

### Spotify and NotchIsland limitations

- **No built-in OAuth login flow:** quickzsh does not open a browser or mint refresh tokens for you.
- **Spotify Web API only:** Out of the box, `MusicTab` talks to Spotify's API (not Apple Music or browser media). Access tokens are cached in `$TMPDIR` per user.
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
