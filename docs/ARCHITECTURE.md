# Architecture

`NotchIsland` is a single-process macOS accessory app (`NSApplication.ActivationPolicy.accessory`) with zero external dependencies beyond Apple system frameworks (`AppKit`, `QuartzCore`, `CoreGraphics`, `CoreText`, `CoreVideo`, `AVFoundation`).

## Module Map

| File | Responsibility |
| --- | --- |
| [`Sources/NotchIsland/main.swift`](../Sources/NotchIsland/main.swift) | CLI `ctl` dispatch, inherited-fd hygiene (`close(3..<64)`), signal handlers (`SIGTERM`/`SIGINT`), `AppDelegate` lifecycle. |
| [`Sources/NotchIsland/IslandController.swift`](../Sources/NotchIsland/IslandController.swift) | Non-activating `IslandPanel`, multi-monitor screen anchoring, global/local pointer monitoring, hover timers, mode persistence, service wiring, control commands. |
| [`Sources/NotchIsland/IslandView.swift`](../Sources/NotchIsland/IslandView.swift) | Flipped layer-hosting `NSView`, Core Animation layer tree, reused component springs, hit-testing, slider scrubbing, and per-frame layout. |
| [`Sources/NotchIsland/Layers.swift`](../Sources/NotchIsland/Layers.swift) | Reusable GPU primitives: `CrispTextLayer`, `MarqueeTextLayer`, `SymbolButtonLayer`, `PresetPillLayer`, `EqualizerLayer`, `SliderLayer`, `ModeSwitcherLayer`. |
| [`Sources/NotchIsland/Spring.swift`](../Sources/NotchIsland/Spring.swift) | `SpringConfig`, RK4 `SpringValue` integrator, and `DisplayClock` (`CVDisplayLink` wrapper). |
| [`Sources/NotchIsland/Geometry.swift`](../Sources/NotchIsland/Geometry.swift) | `NotchMetrics` (`NSScreen` hardware notch detection), `IslandPalette`, `IslandFont`, and `PillShape` cubic-Bezier path builder. |
| [`Sources/NotchIsland/SpotifyService.swift`](../Sources/NotchIsland/SpotifyService.swift) | OAuth refresh & token caching, `/v1/me/player` polling, `DistributedNotificationCenter` playback observer, optimistic controls, Retina art download & accent extraction. |
| [`Sources/NotchIsland/WeatherService.swift`](../Sources/NotchIsland/WeatherService.swift) | Open-Meteo JSON client, disk cache hydration, WMO code to SF Symbol mapping. |
| [`Sources/NotchIsland/TimerService.swift`](../Sources/NotchIsland/TimerService.swift) | Persistent focus timer state machine, preset handling, completion chime. |
| [`Sources/NotchIsland/MenuBarGuard.swift`](../Sources/NotchIsland/MenuBarGuard.swift) | SkyLight `SLSSetMenuBarInsetAndAlpha` wrapper with Control Center visibility check. |
| [`Sources/NotchIsland/ControlServer.swift`](../Sources/NotchIsland/ControlServer.swift) | Unix domain socket server and synchronous `ctl` client. |

## Window Geometry & Multi-Monitor Safety

1. **Built-in display selection (`NotchMetrics.current()`):** Iterates `NSScreen.screens` and picks the display where `CGDisplayIsBuiltin(displayID) != 0` (falling back to `NSScreen.main`).
2. **Exact hardware notch bounds:** Reads `auxiliaryTopLeftArea` and `auxiliaryTopRightArea` to compute the exact physical notch width and center X, and `safeAreaInsets.top` for notch depth.
3. **Downward-only fixed frame:** `IslandPanel` overrides `constrainFrameRect(_:to:)` to return `frameRect` unchanged so AppKit does not clamp the window below the menu bar. Its frame is pinned strictly to `origin.y = screen.frame.maxY - 156` (`maxY == screen.frame.maxY`, Quartz `Y = 0`), centered horizontally on `notchCenterX`. Because the window never resizes during animations and never crosses `screen.frame.maxY`, it cannot bleed onto an external monitor positioned above the built-in display.
4. **Window level:** Uses `CGWindowLevelForKey(.mainMenuWindow) + 3` (layer `27`) with `.canJoinAllSpaces`, `.stationary`, `.ignoresCycle`, and `.fullScreenAuxiliary`. This keeps the island fused to the hardware notch even when the macOS menu bar slides down, while staying below dropdown menus and popovers.
5. **Re-anchoring:** Subscribes to `NSApplication.didChangeScreenParametersNotification` to recompute metrics, update `CVDisplayLink`'s display ID, and reposition the panel when displays connect, disconnect, or change scaling.

## Coordinate System & Layer Hierarchy

`IslandView` is a layer-hosting `NSView` (`layer = rootLayer; wantsLayer = true; rootLayer.isGeometryFlipped = true`). Only `rootLayer` sets `isGeometryFlipped = true`; all child layers inherit the single top-left origin without double-flipping.

```text
rootLayer (isGeometryFlipped = true)
├── shadowLayer (CAShapeLayer, hidden at idle)
├── pillLayer (CAShapeLayer, pure #000000 fill)
├── rimLayer (CAShapeLayer, 0.75pt hairline stroke, hidden at idle)
└── contentLayer (masked by contentMaskLayer matching pillLayer.path)
    ├── Music: artContainer/artLayer, eqLayer, musicTitle, musicTitleLine2,
    │          musicArtist, prevBtn, playBtn, nextBtn, timelineSlider,
    │          timeElapsed, timeRemaining, volLoLayer, volumeSlider, volHiLayer
    ├── None:  noneBox, noneGlyph, noneTitle, noneSub
    ├── Weather: wxGlyph, wxTemp, wxCond, wxSub, wxHour{Time,Icon,Temp}[0..4]
    ├── Timer: tmGlyph, tmTime, tmStatusSub, tmStartBtn, tmResetBtn, tmPreset{5,15,25}
    └── modeSwitcher (top-right capsule with sliding active indicator)
```

### Pill Shape (`PillShape.path`)

The black silhouette hangs flush from `y = 0` with cubic-Bezier concave top shoulder ears (`earRadius`: `0` tucked, `6` idle, `8` peek, `10` panel) curving smoothly out of the top bezel, and cubic-Bezier continuous bottom corners (`bottomRadius`: `8` tucked, `10` idle, `15` peek, `22` panel).

### Render-Loop Efficiency

`IslandView.step(dt:)` wraps updates in `CATransaction.setDisableActions(true)` and tracks whether any spring moved. `PillShape.path` and `shadowLayer.shadowPath` are cached against `(pillW, pillH, pillR, pillEar, rimAlpha)` so steady-state animations (equalizer bars, marquee scroll, live playback progress) never rebuild `CGPath` or trigger shadow blur recomputation. When `step(dt:)` returns `false`, `DisplayClock.stop()` pauses the `CVDisplayLink`.

## Spring Physics

`SpringValue` integrates a damped harmonic oscillator (`a = -k(x - target) - c*v`) using 2-substep 4th-order Runge-Kutta (RK4) per VSync frame:

| Preset | Stiffness (`k`) | Damping (`c`) | Use |
| --- | --- | --- | --- |
| `.open` | `420` | `29` | Expanding pill and gliding shared elements (~4% overshoot) |
| `.close` | `480` | `44` | Collapsing pill (critically damped, zero undershoot) |
| `.snappy` | `560` | `35` | Hover highlights, opacity fades, mode switcher indicator |
| `.crisp` | `650` | `42` | Button press bounce, slider knob drag scale |
| `.soft` | `300` | `30` | Equalizer active/paused envelope blend |

Scaled text and symbol layers use `anchorPoint = .zero` (or `(0.5, 0.5)` for centered icons) and update `bounds`, `position`, and `transform` directly rather than `frame`, ensuring crisp sub-pixel scaling without Core Animation frame/transform conflicts.

## Pointer Tracking & Menu Bar Guard

- Global and local `NSEvent` monitors track `.mouseMoved`, `.leftMouseDragged`, and `.leftMouseUp` without requiring Accessibility permissions.
- `panel.ignoresMouseEvents` is `true` whenever the pointer is outside the union of `currentPillRect` and `targetPillRect` (plus hover margin) and no slider drag is active.
- While expanded, a 120ms safety timer checks pointer bounds so hovers cannot get stuck after space or window switches.
- `MenuBarGuard` dynamically loads `SLSMainConnectionID` and `SLSSetMenuBarInsetAndAlpha` from `SkyLight.framework`, suppressing the auto-hidden menu bar while the pointer is in the island's top band (unless Control Center is already open) and restoring alpha `1.0` when leaving or terminating.

## State Files & IPC

State files live under `$TMPDIR` with the existing `sketchybar-music-$UID` prefix for drop-in compatibility:

- `sketchybar-music-$UID.token` (`0600`) — cached Spotify OAuth access token and expiry epoch.
- `sketchybar-music-$UID.mode` — `<mode> <source> [lastNonOffMode]`.
- `sketchybar-music-$UID.timer` — `<phase> <durationMs> <endEpochMs> <leftMs>`.
- `sketchybar-weather-$UID.json` — cached Open-Meteo response.
- `notch-island-$UID.sock` — Unix domain stream socket accepting line-delimited commands (`status`, `peek`, `panel`, `idle`, `mode <name>`, `refresh`, `quit`).
