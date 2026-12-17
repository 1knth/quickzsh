# Architecture

`quickzsh` separates declarative component authoring from native GPU rendering across two lightweight layers connected over a local NDJSON stdio bridge:

1. **Custom TSX Runtime (`runtime/`):** Zero-dependency JSX factory, hook reconciler, event registry, and file-watching hot-reload runner executed directly by Bun.
2. **Native macOS Shell Host (`Sources/QuickZsh/`):** Single-process AppKit accessory app (`NSApplication.ActivationPolicy.accessory`) with zero external Swift dependencies beyond Apple system frameworks (`AppKit`, `QuartzCore`, `CoreGraphics`, `CoreText`, `CoreVideo`, `AVFoundation`).

```text
~/.config/quickzsh/shell.tsx
        │  (Bun + custom jsx-runtime & hooks)
        ▼
  runtime/runner.ts  ◀── NDJSON stdin/stdout ──▶  RuntimeBridge (Swift)
        │  { type: "commit", surfaces }                 │
        │  { type: "event" | "ctl" }                    ▼
                                                   ShellHost (Swift)
                                              ┌─────────┴──────────┐
                                              ▼                    ▼
                                     NotchIslandSurface    GenericSurfaceController
                                     (NotchIslandView)     (NodeLayerTree + FlexLayout)
```

## Module Map

### Custom TSX Framework (`runtime/`)

| File | Responsibility |
| --- | --- |
| [`runtime/jsx-runtime.ts`](../runtime/jsx-runtime.ts) | Custom JSX factory (`jsx`, `jsxs`, `Fragment`) with zero external dependencies. |
| [`runtime/reconciler.ts`](../runtime/reconciler.ts) | Functional component tree reconciler, hook state keyed by tree path (`useState`, `useEffect`, `useMemo`, `useRef`, `useCallback`, `useInterval`, `useCommand`, `useControl`), event handler registry, and NDJSON stdio bridge. |
| [`runtime/primitives.ts`](../runtime/primitives.ts) | Typed JSX primitives (`Shell`, `Surface`, `Box`, `Row`, `Column`, `Stack`, `Spacer`, `Text`, `Marquee`, `Icon`, `Button`, `Slider`, `Equalizer`, `Image`). |
| [`runtime/components/NotchIsland.tsx`](../runtime/components/NotchIsland.tsx) | Composable `<NotchIsland>`, `<NotchTab>`, `<MusicTab>`, `<WeatherTab>`, `<TimerTab>`, and `<OffTab>` components. |
| [`runtime/runner.ts`](../runtime/runner.ts) | Entry loader, `fs.watch` hot-reload loop, and graceful error/shutdown handling. |

### Native macOS Host (`Sources/QuickZsh/`)

| File | Responsibility |
| --- | --- |
| [`Sources/QuickZsh/main.swift`](../Sources/QuickZsh/main.swift) | `quickzsh` CLI (`start`, `stop`, `restart`, `run`, `init`, `status`, `list`, `reload`, `ctl`, `logs`, `service`), single-instance lock, fd hygiene (`close(3..<64)`), signal handlers, `AppDelegate`. |
| [`Sources/QuickZsh/Core/ServiceManager.swift`](../Sources/QuickZsh/Core/ServiceManager.swift) | Standalone daemon lifecycle (`start`, `stop`, `restart`, `logs`) and macOS LaunchAgent (`com.quickzsh.agent`) management. |
| [`Sources/QuickZsh/Engine/NodeTree.swift`](../Sources/QuickZsh/Engine/NodeTree.swift) | Shared `Codable` wire schema (`UINode`, `SurfaceDescriptor`, `NotchIslandSpec`, `GenericSurfaceSpec`, `RuntimeMessage`, `HostMessage`). |
| [`Sources/QuickZsh/Engine/FlexLayout.swift`](../Sources/QuickZsh/Engine/FlexLayout.swift) | Pure Swift 2-pass intrinsic-measure and flex/stack layout solver in flipped top-left coordinates. |
| [`Sources/QuickZsh/Engine/NodeLayerTree.swift`](../Sources/QuickZsh/Engine/NodeLayerTree.swift) | Retained Core Animation node reconciler (keyed layer reuse, RK4 spring interpolation, hover/click/slider hit-testing, async image cache). |
| [`Sources/QuickZsh/Engine/GenericSurface.swift`](../Sources/QuickZsh/Engine/GenericSurface.swift) | Borderless non-activating `NSPanel` window manager for `<Surface>` (multi-screen, edge/corner/notch anchoring, display re-anchoring). |
| [`Sources/QuickZsh/Engine/RuntimeBridge.swift`](../Sources/QuickZsh/Engine/RuntimeBridge.swift) | Spawns and supervises the Bun TSX worker process (`--tsconfig-override`, exponential backoff auto-restart) and streams NDJSON messages. |
| [`Sources/QuickZsh/Engine/ShellHost.swift`](../Sources/QuickZsh/Engine/ShellHost.swift) | Reconciles mounted surfaces across hot reloads and routes `quickzsh ctl` commands to native or TSX handlers. |
| [`Sources/QuickZsh/Components/NotchIsland/NotchIslandSurface.swift`](../Sources/QuickZsh/Components/NotchIsland/NotchIslandSurface.swift) | `<NotchIsland>` component controller: notch panel anchoring, pointer tracking, hover state machine, service lifecycle, and per-surface `ctl`. |
| [`Sources/QuickZsh/Components/NotchIsland/NotchIslandView.swift`](../Sources/QuickZsh/Components/NotchIsland/NotchIslandView.swift) | GPU-composited notch pill with shared-element RK4 springs for built-in modes plus an embedded `NodeLayerTree` host for custom `<NotchTab>`s. |
| [`Sources/QuickZsh/Core/Spring.swift`](../Sources/QuickZsh/Core/Spring.swift) | `SpringConfig`, 2-substep RK4 `SpringValue`, and `CVDisplayLink`-backed `DisplayClock`. |
| [`Sources/QuickZsh/Core/Geometry.swift`](../Sources/QuickZsh/Core/Geometry.swift) | `NotchMetrics`, `IslandPalette` (tokens + hex/rgba parser), `IslandFont`, and `PillShape` cubic-Bezier path builder. |
| [`Sources/QuickZsh/Core/Layers.swift`](../Sources/QuickZsh/Core/Layers.swift) | Reusable Core Animation primitives (`CrispTextLayer`, `MarqueeTextLayer`, `SymbolButtonLayer`, `PresetPillLayer`, `EqualizerLayer`, `SliderLayer`, `ModeSwitcherLayer`). |
| [`Sources/QuickZsh/Core/MenuBarGuard.swift`](../Sources/QuickZsh/Core/MenuBarGuard.swift) | SkyLight `SLSSetMenuBarInsetAndAlpha` wrapper with Control Center visibility check. |
| [`Sources/QuickZsh/Core/ControlServer.swift`](../Sources/QuickZsh/Core/ControlServer.swift) | Single-instance `flock` lock and non-blocking Unix domain socket server/client (`$TMPDIR/quickzsh-$UID.sock`, JSON-encoded args). |
| [`Sources/QuickZsh/Services/`](../Sources/QuickZsh/Services/) | Configurable `SpotifyService`, `WeatherService`, and `TimerService` backing `<NotchIsland>`'s built-in tabs. |

## Wire Protocol

The TSX worker and Swift host exchange newline-delimited JSON over `stdout`/`stdin`:

- **Runtime → Host:**
  - `commit`: Full reconciled array of `SurfaceDescriptor`s (`notch-island` or `surface`). The host diffs by surface `id` and reconciles `NodeLayerTree` nodes by `key`/`id` so windows and Core Animation layers persist smoothly across state updates and hot reloads.
  - `ctlReply`: Response for an asynchronous `useControl()` handler.
  - `log`: Structured runtime diagnostics forwarded to `stderr`.
- **Host → Runtime:**
  - `event`: Native pointer/control events (`onClick`, `onHoverStart`, `onHoverEnd`, `onChange`, `onCommit`) referencing registered handler IDs.
  - `ctl`: Forwards `quickzsh ctl <surface-id> <args...>` to TSX surfaces.
  - `reload` / `shutdown`: Lifecycle signals.

## Spring Physics & Render Efficiency

`SpringValue` integrates a damped harmonic oscillator (`a = -k(x - target) - c*v`) using 2-substep 4th-order Runge-Kutta (RK4) driven by `CVDisplayLink`:

| Preset | Stiffness (`k`) | Damping (`c`) | Use |
| --- | --- | --- | --- |
| `open` | `420` | `29` | Expanding pill and gliding shared elements (~4% overshoot) |
| `close` | `480` | `44` | Collapsing pill (critically damped, zero undershoot) |
| `snappy` | `560` | `35` | Hover highlights, opacity fades, mode switcher indicator |
| `crisp` | `650` | `42` | Button press bounce, slider knob drag scale |
| `soft` | `300` | `30` | Equalizer active/paused envelope blend |

When all active springs, marquees, and equalizers settle (`step(dt:)` returns `false`), `DisplayClock.stop()` halts the `CVDisplayLink` so idle surfaces consume 0% CPU.

## Window Geometry & Multi-Monitor Safety

- `<NotchIsland>` targets the built-in display (`CGDisplayIsBuiltin`), reads `auxiliaryTopLeftArea`, `auxiliaryTopRightArea`, and `safeAreaInsets.top`, pins its fixed-height `NSPanel` strictly to `screen.frame.maxY`, and expands exclusively downward so it never spills onto a display arranged above.
- `<Surface>` panels override `constrainFrameRect(_:to:)` as needed, support `"main"`, `"builtin"`, and `"all"` screen targeting, and automatically re-anchor on `NSApplication.didChangeScreenParametersNotification`.
