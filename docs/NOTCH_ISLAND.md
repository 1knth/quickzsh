# Notch island

The notch island shows music, weather and a timer around the MacBook notch. On a Mac with a notch, `quickzsh init` copies it to `~/.config/quickzsh/components/NotchIsland.tsx`. That copy is yours to edit, and updating quickzsh doesn't change it.

This page describes the version that ships with quickzsh.

## Using it

- **Hover** to peek at the current tab.
- **Click** to open the full panel. Click again to close it.
- **Switch tabs** with the icons in the panel.
- **Off** shrinks the island to the size of the notch.

From the terminal, or from a hotkey tool:

```bash
quickzsh ctl island mode timer    # music, weather, timer or off
quickzsh ctl island panel         # hold the panel open
quickzsh ctl island peek          # hold the peek open
quickzsh ctl island idle          # close it
quickzsh ctl island status        # show the current tab and state
```

## Settings

Set these on `<NotchIsland>` in `~/.config/quickzsh/shell.tsx`:

```tsx
<NotchIsland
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

| Prop | What it sets |
| --- | --- |
| `id` | The name used by `quickzsh ctl`. Default `island` |
| `defaultMode` | The tab shown at startup |
| `weather` | `location` is the label; `latitude` and `longitude` choose the forecast |
| `timerPresets` | Timer lengths in minutes |
| `theme` | `background`, `rimColor` and `accentColor` |
| `spotifyEnvPath` | Where to read Spotify credentials from |

Remove a tab by deleting its line. Remove the island by deleting the whole `<NotchIsland>` block.

## Connect Spotify

The music tab uses the Spotify Web API, so it needs credentials from an app you create in the [Spotify developer dashboard](https://developer.spotify.com/dashboard). Put them in `~/.config/quickzsh/.env`:

```bash
CLIENT_ID=your_spotify_client_id
CLIENT_SECRET=your_spotify_client_secret
REFRESH_TOKEN=your_spotify_refresh_token
```

The refresh token needs the `user-read-playback-state` and `user-modify-playback-state` scopes. quickzsh doesn't create the token for you; follow Spotify's [authorization code guide](https://developer.spotify.com/documentation/web-api/tutorials/code-flow). Run `quickzsh reload` after saving the file.

## Add your own tab

Import `NotchTab` and place it next to the others:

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

Add `<CpuTab />` inside `<NotchIsland>`. `quickzsh ctl island mode cpu` then switches to it.
