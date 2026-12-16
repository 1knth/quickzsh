# quickzsh

A native macOS desktop shell toolkit where building status bars, islands, overlays, and widgets feels just like writing React components — rendered directly on AppKit and Core Animation at 60Hz/120Hz ProMotion with zero WebView or npm bloat.

`quickzsh` pairs a custom zero-dependency TSX component runtime (powered by Bun with instant hot-reload on save) with a native Swift GPU-composited shell host (`CVDisplayLink` RK4 spring physics, SF Symbols, hardware notch anchoring, click-through `NSPanel` windows, and Unix socket IPC).

## Quick Example

```tsx
import { Shell, Surface, Row, Column, Text, Icon, Button, useState, useInterval, render } from "quickzsh";
import { NotchIsland, NotchTab, MusicTab, WeatherTab, TimerTab, OffTab } from "quickzsh/components";

function ClockTab() {
  const [now, setNow] = useState(() => new Date());
  useInterval(() => setNow(new Date()), 1000);
  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <NotchTab
      id="clock"
      icon="clock.fill"
      idle={
        <Row paddingX={10} align="center" justify="between">
          <Icon name="clock.fill" size={13} />
          <Text size={12} weight="semibold" tabular>{time}</Text>
        </Row>
      }
      panel={
        <Column gap={4} padding={8}>
          <Text size={26} weight="semibold" tabular>{now.toLocaleTimeString()}</Text>
          <Text size={12} color="dim">{now.toDateString()}</Text>
        </Column>
      }
    />
  );
}

function StatusPill() {
  const [count, setCount] = useState(0);
  return (
    <Surface id="counter" anchor="bottom" width={180} height={34} marginY={28}>
      <Row background="#000000ee" radius={17} paddingX={12} gap={8} align="center" justify="between">
        <Text size={12} weight="medium" tabular>Clicks: {count}</Text>
        <Button icon="plus" size={11} diameter={22} onClick={() => setCount((c) => c + 1)} />
      </Row>
    </Surface>
  );
}

render(
  <Shell>
    <NotchIsland
      id="island"
      defaultMode="music"
      weather={{ location: "San Francisco", latitude: 37.7749, longitude: -122.4194 }}
      timerPresets={[5, 15, 25]}
    >
      <MusicTab />
      <WeatherTab />
      <TimerTab />
      <ClockTab />
      <OffTab />
    </NotchIsland>
    <StatusPill />
  </Shell>
);
```

## Components & Primitives

### Core Primitives (`quickzsh`)

- **`<Shell>`**: Root container for your desktop shell surfaces.
- **`<Surface>`**: Spawns a borderless non-activating `NSPanel` window anchored to `"top"`, `"bottom"`, `"left"`, `"right"`, `"top-left"`, `"top-right"`, `"bottom-left"`, `"bottom-right"`, `"center"`, or `"notch"`, targeting `"main"`, `"builtin"`, or `"all"` screens.
- **Layout**: `<Box>`, `<Row>`, `<Column>`, `<Stack>`, `<Spacer>` with flexbox alignment, padding, gap, borders, continuous corner radii, absolute positioning, and optional RK4 spring animation (`spring="open" | "close" | "snappy" | "crisp" | "soft"`).
- **Display & Controls**: `<Text>`, `<Marquee>`, `<Icon>` (SF Symbols), `<Button>` (icon or pill button with hover/press springs), `<Slider>` (60fps live scrub + `onChange`/`onCommit`), `<Equalizer>`, `<Image>`.
- **Hooks**: `useState`, `useEffect`, `useMemo`, `useRef`, `useCallback`, `useInterval`, `useCommand` (run shell commands reactively), and `useControl` (expose custom `quickzsh ctl <surface-id> ...` commands).

### Built-in Components (`quickzsh/components`)

- **`<NotchIsland>`**: A hardware-anchored macOS Dynamic Island component that fuses flush to the MacBook notch (`auxiliaryTopLeftArea` / `auxiliaryTopRightArea` / `safeAreaInsets.top`), expands exclusively downward (multi-monitor safe), suppresses the auto-hidden menu bar on hover via SkyLight, and runs on a VSync-locked RK4 spring solver that sleeps to 0% CPU when idle.
  - **Built-in tabs**: `<MusicTab />` (Spotify Web API + `DistributedNotificationCenter`, Retina album art + accent color extraction, marquee, equalizer, interactive timeline & volume scrubbers), `<WeatherTab />` (Open-Meteo current + 5-hour forecast), `<TimerTab />` (configurable presets + persistent focus timer + chime), and `<OffTab />`.
  - **Custom tabs**: Compose any `<NotchTab id icon idle peek panel />` right alongside the built-in tabs — `quickzsh` dynamically adapts the mode switcher and renders your TSX component tree inside the morphing notch pill.

## Requirements

- macOS 14+ (Apple Silicon or Intel)
- Swift 5.10+ / Xcode Command Line Tools (`swift build`)
- [Bun](https://bun.sh) (runs `.tsx` configs directly with zero build step)
- Optional: Spotify credentials in `~/.config/.env` for `<MusicTab />` (see [`.env.example`](.env.example))

## Build & Run

```bash
swift build -c release
.build/release/quickzsh init
.build/release/quickzsh run
```

`quickzsh init` creates `~/.config/quickzsh/shell.tsx` and `tsconfig.json` (with full JSX/TypeScript types). Editing and saving `shell.tsx` hot-reloads your running shell automatically.

You can also run any config file directly:

```bash
.build/release/quickzsh run examples/shell.tsx
.build/release/quickzsh run examples/custom-shell.tsx
```

## CLI

`quickzsh` exposes a Unix domain socket at `$TMPDIR/quickzsh-$UID.sock`:

```bash
quickzsh run [path/to/shell.tsx]    # start shell daemon and watch config for hot-reload
quickzsh init [dir]                 # scaffold shell.tsx + tsconfig.json
quickzsh status                     # inspect daemon PID, active config, and all surfaces
quickzsh list                       # list mounted surface IDs and kinds
quickzsh reload                     # manually hot-reload the active shell config
quickzsh ctl island peek            # expand the NotchIsland component to peek
quickzsh ctl island panel           # expand to full panel
quickzsh ctl island idle            # collapse to idle
quickzsh ctl island mode weather    # switch to any built-in or custom tab ID
quickzsh ctl island refresh         # force-refresh Spotify + Weather services
quickzsh ctl <surface-id> <cmd...>  # dispatch to any custom Surface's useControl() handler
quickzsh stop                       # stop the running daemon
```

## Spotify Configuration

Create `~/.config/.env` (see [`.env.example`](.env.example)):

```bash
CLIENT_ID=your_spotify_client_id
CLIENT_SECRET=your_spotify_client_secret
REFRESH_TOKEN=your_spotify_refresh_token
```

Tokens are refreshed automatically and cached with `0600` permissions at `$TMPDIR/sketchybar-music-$UID.token`.

## Documentation

- [Architecture & Internals](docs/ARCHITECTURE.md) — custom TSX reconciler, NDJSON bridge, native layout & Core Animation layer engine, RK4 spring physics, and `<NotchIsland>` internals.
