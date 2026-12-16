# NotchIsland (`quickzsh`)

A native macOS Dynamic Island for notched MacBooks built with Swift, AppKit, and Core Animation.

`NotchIsland` replaces the top SketchyBar island with a single GPU-composited, non-activating `NSPanel` anchored flush to the physical hardware notch. All geometry, pill morphing, typography, controls, and ambient animations run at the display's native refresh rate (60Hz / 120Hz ProMotion) via a VSync-locked RK4 spring solver, sleeping to 0% CPU when idle.

## Features

- **Hardware-anchored & multi-monitor safe:** Queries the built-in notched `NSScreen` (`auxiliaryTopLeftArea` / `auxiliaryTopRightArea` / `safeAreaInsets.top`), pins the window's top edge strictly to `screen.frame.maxY` (`Y = 0`), and expands exclusively downward so it never spills onto a display arranged above.
- **Native interruptible spring physics:** Every transition (`idle <-> peek <-> panel`, hover highlights, button press bounce, slider thickening, mode switcher capsule) runs on a `CVDisplayLink`-driven RK4 spring solver with velocity continuity when interrupted mid-flight.
- **Fluid reused components:** Album art, equalizer bars, song title and artist, playback controls, timeline bar, weather glyph/temperature/condition, and timer digits reuse single `CALayer`s that smoothly glide and scale across states instead of cross-fading duplicates.
- **Zero-lag interaction & click-through:** Uses global + local `NSEvent` monitors to toggle `ignoresMouseEvents` dynamically outside the pill bounds, and suppresses the auto-hidden macOS menu bar while hovering the island via SkyLight (`SLSSetMenuBarInsetAndAlpha`).
- **Four built-in modes:**
  - **Music (Spotify):** Live playback via Spotify Web API (15s poll) plus instant local updates via `com.spotify.client.PlaybackStateChanged`, in-process Retina album art decoding + vivid accent color extraction (<2ms), 60fps marquee scrolling with `CAGradientLayer` edge fade masks, 4-bar accent equalizer, interactive timeline scrubber, interactive volume slider, and real Spotify API error notices.
  - **Weather:** Open-Meteo current conditions, daily high/low, and 5-hour forecast rendered with native SF Symbols (refreshes every 10 minutes and on wake).
  - **Focus Timer:** `5m` / `15m` / `25m` presets, start/pause/reset, persistent state across restarts, Glass chime + automatic 2.5s peek on completion.
  - **Off:** Tucks cleanly behind the physical notch while remaining wakeable on hover/click.
- **Fast Unix socket CLI (`ctl`):** Inspect live state, switch modes, trigger refreshes, or toggle expansion in <1ms.

## Requirements

- macOS 14+ (Apple Silicon or Intel)
- Swift 5.10+ / Xcode Command Line Tools (`swift build`)
- Optional: Spotify developer credentials in `~/.config/.env` for Music mode (see [`.env.example`](.env.example))

## Build & Run

```bash
swift build -c release
cp .build/release/NotchIsland ~/.config/sketchybar/bin/NotchIsland
~/.config/sketchybar/bin/NotchIsland
```

### SketchyBar Integration

To run `NotchIsland` as the top island while keeping a separate bottom SketchyBar instance (`bottombar`) managed by Homebrew's `sh.brew.sketchybar` LaunchAgent, configure `~/.config/sketchybar/sketchybarrc` to build/launch `NotchIsland`, hide the top SketchyBar bar (`sketchybar --bar hidden=on`), and reload `bottombar`. Running `sketchybar --reload` then rebuilds `NotchIsland` automatically whenever Swift sources change.

## Spotify Configuration

Create `~/.config/.env` (see [`.env.example`](.env.example)):

```bash
CLIENT_ID=your_spotify_client_id
CLIENT_SECRET=your_spotify_client_secret
REFRESH_TOKEN=your_spotify_refresh_token
```

The access token is refreshed automatically and cached with `0600` permissions at `$TMPDIR/sketchybar-music-$UID.token`.

## Interaction

| Gesture | Behavior |
| --- | --- |
| **Hover notch / idle wings** | Expands smoothly to **Peek** (~14ms debounce) |
| **Click idle or peek body** | Expands smoothly to **Panel** |
| **Click panel background** | Collapses to **Peek** (if within peek height) or **Idle** |
| **Move pointer away** | Collapses to **Idle** after a short grace period (`110ms` peek / `240ms` panel; suspended while dragging sliders) |
| **Drag timeline / volume** | Live 60fps scrub with thickened track and scaled knob; seeks on release, throttles volume API updates during drag |
| **Mode switcher (panel top-right)** | Switches between Music, Weather, Timer, and Off with a sliding capsule indicator |

## Control CLI

`NotchIsland` exposes a Unix domain socket at `$TMPDIR/notch-island-$UID.sock`:

```bash
NotchIsland ctl status
NotchIsland ctl peek
NotchIsland ctl panel
NotchIsland ctl idle
NotchIsland ctl mode music     # music | weather | timer | off
NotchIsland ctl refresh
NotchIsland ctl quit
```

## Documentation

- [Architecture & Internals](docs/ARCHITECTURE.md) — window anchoring, coordinate system, Core Animation layer hierarchy, RK4 spring physics, services, and IPC protocol.
