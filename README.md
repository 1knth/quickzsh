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

- **`<Shell>` & `<Widgets />`**: Root container plus automatic drop-in loader for `~/.config/quickzsh/widgets/*.{ts,tsx}` with per-widget error isolation and live error toast HUD.
- **3 effortless ways to style**: hot-reloading `~/.config/quickzsh/style.css` (`:root` variables, `#id`/`.class`/descendant selectors, inherited text styles), SwiftUI-style fluent `.` builder (`pill()`, `card()`, `ring()`, `bar()`, `overlay()`), or JSX kit (`<Pill>`, `<Card>`, `<Ring>`, `<Bar>`, `<Badge>`).
- **On-screen Edit Mode (`quickzsh edit`)**: drag any widget into place with live outline + persisted multi-monitor positions (`quickzsh edit reset` to revert).
- **`<Surface>` & `<Overlay>`**: Auto-sized or fixed borderless `NSPanel` windows with exact `x`/`y` (points or `"50%"`), edge/corner `anchor`, `fullscreen` click-through overlays, native macOS `blur` (`NSVisualEffectView`), `shadow`, persisted `draggable` positions, and multi-screen targeting (`main`, `builtin`, `all`).
- **Layout**: `<Box>`, `<Row>`, `<Column>`, `<Stack>`, `<Spacer>` with flexbox alignment, padding, gap, borders, `gradient`, `shadow`, continuous corner radii, `x`/`y` positioning, and RK4 `spring` (`"open"` | `"close"` | `"snappy"` | `"crisp"` | `"soft"`).
- **Vector Shapes & Controls**: `<Circle>` (progress rings + arcs), `<Path>` (SVG path `d` + `viewBox`), `<Line>`, `<Text>`, `<Marquee>`, `<Icon>` (SF Symbols), `<Button>`, `<Slider>`, `<Equalizer>`, `<Image>`.
- **Hooks**: `useClock`, `useFrontApp`, `useBattery`, `useSystemStats` (lazy native Swift/IOKit/Darwin observers), `useCommand`, `useInterval`, `useState`, `useEffect`, `useMemo`, `useRef`, `useCallback`, and `useControl`.

### Built-in Components (`quickzsh/components`)

- **`<NotchIsland>`**: A hardware-anchored macOS Dynamic Island component that fuses flush to the MacBook notch (`auxiliaryTopLeftArea` / `auxiliaryTopRightArea` / `safeAreaInsets.top`), expands exclusively downward (multi-monitor safe), suppresses the auto-hidden menu bar on hover via SkyLight, and runs on a VSync-locked RK4 spring solver that sleeps to 0% CPU when idle.
  - **Built-in tabs**: `<MusicTab />` (Spotify Web API + `DistributedNotificationCenter`, Retina album art + accent color extraction, marquee, equalizer, interactive timeline & volume scrubbers), `<WeatherTab />` (Open-Meteo current + 5-hour forecast), `<TimerTab />` (configurable presets + persistent focus timer + chime), and `<OffTab />`.
  - **Custom tabs**: Compose any `<NotchTab id icon idle peek panel />` right alongside the built-in tabs — `quickzsh` dynamically adapts the mode switcher and renders your TSX component tree inside the morphing notch pill.

## Requirements

- macOS 14+ (Apple Silicon or Intel)
- Swift 5.10+ / Xcode Command Line Tools (`swift build`)
- [Bun](https://bun.sh) (runs `.tsx` configs directly with zero build step)
- Optional: Spotify credentials in `~/.config/.env` for `<MusicTab />` (see [`.env.example`](.env.example))

## Install & Run (Standalone App)

Build and install the self-contained `/Applications/QuickZsh.app` bundle, symlink `~/.local/bin/quickzsh`, and register the `com.quickzsh.agent` LaunchAgent:

```bash
./scripts/install.sh
quickzsh init
quickzsh reload
```

`quickzsh init` creates `~/.config/quickzsh/shell.tsx` and `tsconfig.json` (with full JSX/TypeScript types). Saving `shell.tsx` hot-reloads the running shell automatically.

For local development without installing the app bundle:

```bash
swift build -c release
.build/release/quickzsh run examples/shell.tsx
.build/release/quickzsh run examples/custom-shell.tsx
```

## CLI

`quickzsh` manages its own background daemon and macOS LaunchAgent (`com.quickzsh.agent`), exposing a Unix domain socket at `$TMPDIR/quickzsh-$UID.sock`:

```bash
quickzsh start [path/to/shell.tsx]        # start daemon in background (or via LaunchAgent)
quickzsh stop                             # stop running daemon (and unload LaunchAgent)
quickzsh restart [path/to/shell.tsx]      # restart daemon cleanly
quickzsh run [path/to/shell.tsx]          # run daemon in foreground
quickzsh init [dir]                       # scaffold shell.tsx + tsconfig.json
quickzsh config                           # print the config directory path
quickzsh new <name> [--ts|--overlay]      # create a drop-in widget in widgets/
quickzsh widgets                          # list drop-in widgets in the config directory
quickzsh edit [on|off|reset [id]]         # toggle on-screen drag edit mode or reset positions
quickzsh status                           # inspect daemon PID, active config, and all surfaces
quickzsh list                             # list mounted surface IDs and kinds
quickzsh reload                           # manually hot-reload the active shell config
quickzsh logs [-f]                        # view daemon logs (~/Library/Logs/quickzsh.log)
quickzsh service install [shell.tsx]      # install and start the macOS LaunchAgent
quickzsh service uninstall                # stop and remove the macOS LaunchAgent
quickzsh service status                   # show LaunchAgent and daemon status
quickzsh ctl island peek                  # expand the NotchIsland component to peek
quickzsh ctl island panel                 # expand to full panel
quickzsh ctl island idle                  # collapse to idle
quickzsh ctl island mode weather          # switch to any built-in or custom tab ID
quickzsh ctl island refresh               # force-refresh Spotify + Weather services
quickzsh ctl <surface-id> <cmd...>        # dispatch to any custom Surface's useControl() handler
```

## Spotify Configuration

Create `~/.config/quickzsh/.env` (or `~/.config/.env`, see [`.env.example`](.env.example)):

```bash
CLIENT_ID=your_spotify_client_id
CLIENT_SECRET=your_spotify_client_secret
REFRESH_TOKEN=your_spotify_refresh_token
```

Tokens are refreshed automatically and cached with `0600` permissions at `$TMPDIR/quickzsh-spotify-$UID.token`.

## Documentation

- [Widgets & Drawing Guide](docs/WIDGETS.md) — drop-in `widgets/`, auto-sized glass surfaces, `<Overlay>`, vector shapes (`<Circle>`, `<Path>`, `<Line>`), and theming.
- [Architecture & Internals](docs/ARCHITECTURE.md) — custom TSX reconciler, NDJSON bridge, native layout & Core Animation layer engine, RK4 spring physics, and `<NotchIsland>` internals.
