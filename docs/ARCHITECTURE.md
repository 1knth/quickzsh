# Architecture

`quickzsh` separates declarative component authoring from native GPU rendering across two lightweight layers connected over a local NDJSON stdio bridge:

1. **Custom TSX Runtime (`runtime/`):** Zero-dependency JSX factory, hook reconciler, event registry, and file-watching hot-reload runner executed directly by Bun.
2. **Native macOS Shell Host (`Sources/QuickZsh/`):** Single-process AppKit accessory app (`NSApplication.ActivationPolicy.accessory`) with zero external Swift dependencies beyond Apple system frameworks (`AppKit`, `QuartzCore`, `CoreGraphics`, `CoreText`, `CoreVideo`, `CoreAudio`, `AudioToolbox`, `AVFoundation`, `IOKit`, `Network`).

```text
~/.config/quickzsh/shell.tsx
        │  (Bun + custom jsx-runtime & hooks)
        ▼
  runtime/runner.ts  ◀── NDJSON stdin/stdout ──▶  RuntimeBridge (Swift)
        │  { type: "commit" | "patch" }                 │
        │  { type: "event" | "ctl" | "system" }         ▼
                                                   ShellHost (Swift)
                                              ┌─────────┴──────────┐
                                              ▼                    ▼
                                    GenericSurfaceController  SystemMonitor
                                    (NodeLayerTree + Flex)    (Lazy OS hooks)
```

## Module Map

### Custom TSX Framework (`runtime/`)

| File | Responsibility |
| --- | --- |
| [`runtime/jsx-runtime.ts`](../runtime/jsx-runtime.ts) | Custom JSX factory (`jsx`, `jsxs`, `Fragment`) with zero external dependencies. |
| [`runtime/reconciler.ts`](../runtime/reconciler.ts) | Functional component tree reconciler, hook state keyed by tree path (`useState`, `useEffect`, `useMemo`, `useRef`, `useCallback`, `createContext`, `useContext`, `useInterval`, `useClock`, `useFile`, `useCommand`, `useControl`, `useScreen`, `useFrontApp`, `useBattery`, `useSystemStats`, `useDisk`, `useNetwork`, `useAudio`, `useAppearance`), event handler registry, patch diffing, and NDJSON stdio bridge. |
| [`runtime/primitives.ts`](../runtime/primitives.ts) | Typed JSX primitives (`Shell`, `Surface`, `Overlay`, `Box`, `Row`, `Column`, `Stack`, `Spacer`, `Text`, `Marquee`, `Icon`, `Button`, `Segmented`, `Slider`, `Equalizer`, `Image`, `Circle`, `Path`, `Line`). |
| [`runtime/components/Kit.tsx`](../runtime/components/Kit.tsx) | Reusable styling kit (`Pill`, `Card`, `Badge`, `Bar`, `Ring`, `Glass`, `Divider`). |
| [`runtime/widgets.tsx`](../runtime/widgets.tsx) | `<Widgets />`: mounts each file in `widgets/`, frames output that has no window in a `Pill`, and shows load and render problems on screen. |
| [`runtime/runner.ts`](../runtime/runner.ts) | Entry loader, `fs.watch` hot-reload loop, and graceful error/shutdown handling. |

### Native macOS Host (`Sources/QuickZsh/`)

| File | Responsibility |
| --- | --- |
| [`Sources/QuickZsh/main.swift`](../Sources/QuickZsh/main.swift) | `quickzsh` CLI (`start`, `stop`, `restart`, `run`, `init`, `status`, `list`, `reload`, `ctl`, `logs`, `service`), single-instance lock, fd hygiene (`close(3..<64)`), signal handlers, `AppDelegate`. |
| [`Sources/QuickZsh/Core/ServiceManager.swift`](../Sources/QuickZsh/Core/ServiceManager.swift) | Standalone daemon lifecycle (`start`, `stop`, `restart`, `logs`) and macOS LaunchAgent (`com.quickzsh.agent`) management. |
| [`Sources/QuickZsh/Engine/NodeTree.swift`](../Sources/QuickZsh/Engine/NodeTree.swift) | Shared wire schema (`UINode`, `SurfaceDescriptor`, `GenericSurfaceSpec`, OS snapshot structs, `RuntimeMessage`, `HostMessage`) and zero-copy `FastRuntimeDecoder`. |
| [`Sources/QuickZsh/Engine/FlexLayout.swift`](../Sources/QuickZsh/Engine/FlexLayout.swift) | Pure Swift 2-pass intrinsic-measure and flex/stack layout solver in flipped top-left coordinates. |
| [`Sources/QuickZsh/Engine/NodeLayerTree.swift`](../Sources/QuickZsh/Engine/NodeLayerTree.swift) | Retained Core Animation node reconciler (keyed layer reuse, WindowServer `CASpringAnimation` transitions, nested hover chain, generic concave `earRadius` container `ConcavePillLayer`, single-pass live-bounds hit-testing, async image cache). |
| [`Sources/QuickZsh/Engine/GenericSurface.swift`](../Sources/QuickZsh/Engine/GenericSurface.swift) | Unified borderless non-activating `NSPanel` window manager for all `<Surface>` components (multi-screen, edge/corner/notch anchoring, `"auto"` transparent-area click-through, optional `MenuBarGuard`, display re-anchoring). |
| [`Sources/QuickZsh/Engine/RuntimeBridge.swift`](../Sources/QuickZsh/Engine/RuntimeBridge.swift) | Spawns and supervises the Bun TSX worker process (`--tsconfig-override`, exponential backoff auto-restart) and streams NDJSON messages. |
| [`Sources/QuickZsh/Engine/ShellHost.swift`](../Sources/QuickZsh/Engine/ShellHost.swift) | Reconciles mounted `<Surface>` windows across hot reloads and routes `quickzsh ctl` commands to TSX `useControl()` handlers. |
| [`Sources/QuickZsh/Services/SystemMonitor.swift`](../Sources/QuickZsh/Services/SystemMonitor.swift) | Lazy, event-driven native OS/hardware monitors (`frontApp`, `battery`, `system`, `screen`, `disk`, `network`, `audio`, `appearance`). |
| [`Sources/QuickZsh/Core/Spring.swift`](../Sources/QuickZsh/Core/Spring.swift) | `SpringConfig` (`CASpringAnimation` factory + RK4 `SpringValue`), `SpringColor`, and `CADisplayLink`-backed `DisplayClock`. |
| [`Sources/QuickZsh/Core/Geometry.swift`](../Sources/QuickZsh/Core/Geometry.swift) | `NotchMetrics`, `IslandPalette` (tokens + hex/rgba parser), `IslandFont`, and `PillShape` constant-topology cubic-Bezier path builder. |
| [`Sources/QuickZsh/Core/Layers.swift`](../Sources/QuickZsh/Core/Layers.swift) | Reusable Core Animation primitives (`CrispTextLayer`, `MarqueeTextLayer`, `SymbolButtonLayer`, `PresetPillLayer`, `SegmentedLayer`, `EqualizerLayer`, `SliderLayer`). |
| [`Sources/QuickZsh/Core/MenuBarGuard.swift`](../Sources/QuickZsh/Core/MenuBarGuard.swift) | SkyLight `SLSSetMenuBarInsetAndAlpha` wrapper with Control Center visibility check for surfaces with `suppressMenuBar`. |
| [`Sources/QuickZsh/Core/ControlServer.swift`](../Sources/QuickZsh/Core/ControlServer.swift) | Single-instance `flock` lock and non-blocking Unix domain socket server/client (`$TMPDIR/quickzsh-$UID.sock`, JSON-encoded args). |

## Wire Protocol

The TSX worker and Swift host exchange newline-delimited JSON over `stdout`/`stdin`:

- **Runtime → Host:**
  - `commit` / `patch`: Reconciled `SurfaceDescriptor`s and incremental `NodePatch` diffs. The host diffs by surface `id` and reconciles `NodeLayerTree` nodes by `key`/`id` so windows and Core Animation layers persist smoothly across state updates and hot reloads.
  - `subscribe`: Active OS monitor topics requested by mounted hooks (`frontApp`, `battery`, `system`, `screen`, `disk`, `network`, `audio`, `appearance`).
  - `ctlReply`: Response for an asynchronous `useControl()` handler.
  - `log`: Structured runtime diagnostics forwarded to `stderr`.
- **Host → Runtime:**
  - `event`: Native pointer/control events (`onClick`, `onRightClick`, `onScroll`, `onHoverStart`, `onHoverEnd`, `onChange`, `onCommit`) referencing registered handler IDs.
  - `system`: Lazy OS/hardware snapshot updates pushed by `SystemMonitor`.
  - `ctl`: Forwards `quickzsh ctl <surface-id> <args...>` to TSX surfaces.
  - `reload` / `shutdown`: Lifecycle signals.

## Spring Physics & Render Efficiency

Layout geometry (`bounds`, `position`, `cornerRadius`), `opacity`, `transform`, `shadowOpacity`, `shadowPath`, and concave `earRadius` `PillShape` paths run directly inside WindowServer via `CASpringAnimation` seeded from `presentation()` values with 0 CPU ticks. Frame-driven effects (RGB-preserving transparent color fades, `enter`/`exit` delayed patches, ambient loops, marquee scrolling, equalizer bars, and slider/segmented drag physics) use 2-substep 4th-order Runge-Kutta (RK4) `SpringValue` stepping driven by `CADisplayLink` batched into one `CATransaction` per frame:

| Preset | Stiffness (`k`) | Damping (`c`) | Use |
| --- | --- | --- | --- |
| `open` | `420` | `29` | Expanding pill and gliding shared elements (~4% overshoot) |
| `close` | `480` | `44` | Collapsing pill (critically damped, zero undershoot) |
| `snappy` | `560` | `35` | Hover highlights, opacity fades, mode switcher indicator |
| `crisp` | `650` | `42` | Button press bounce, slider knob drag scale |
| `soft` | `300` | `30` | Equalizer active/paused envelope blend |

When all active CPU springs, marquees, and equalizers settle (`step(dt:)` returns `false`), `DisplayClock.stop()` halts the `CADisplayLink` so idle surfaces consume 0% CPU.

## Window Geometry & Multi-Monitor Safety

- `<Surface>` panels override `constrainFrameRect(_:to:)` as needed, support `"main"`, `"builtin"`, and `"all"` screen targeting, edge/corner/`"notch"` anchoring (`auxiliaryTopLeftArea` / `auxiliaryTopRightArea` / `safeAreaInsets.top`), `"auto"` transparent-area click-through, optional `suppressMenuBar`, and automatic re-anchoring on `NSApplication.didChangeScreenParametersNotification`.
- Components read live screen and notch geometry via `useScreen()`, keeping all layout and animation logic in TSX.
