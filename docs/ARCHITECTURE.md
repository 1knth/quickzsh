# Architecture

`quickzsh` splits declarative UI authoring from native macOS rendering across two processes communicating over newline-delimited JSON (NDJSON) on stdin/stdout:

1. **TSX Runtime (`runtime/`):** Zero-dependency JSX factory, React-style hook reconciler, lightweight CSS compiler, fluent builder, and `fs.watch` hot-reload runner executed by Bun.
2. **Native Host (`Sources/QuickZsh/`):** Single-process AppKit accessory application (`NSApplication.ActivationPolicy.accessory`) built solely on Apple system frameworks (`AppKit`, `ApplicationServices`, `Carbon`, `QuartzCore`, `CoreGraphics`, `CoreText`, `CoreAudio`, `AudioToolbox`, `CoreWLAN`, `IOKit`, `Network`), plus optional runtime `dlopen` lookups into `SkyLight`, `DisplayServices` and `CoreBrightness`.

```text
~/.config/quickzsh/{shell.tsx, style.css, widgets/*.tsx}
        │  (Bun + custom jsx-runtime, CSS & hooks)
        ▼
  runtime/runner.ts  ◀── NDJSON stdin/stdout ──▶  RuntimeBridge (Swift)
        │  commit / patch / subscribe / hotkeys / menuBar / window / ctlReply / log / reloadRequest
        │  event / system / hotkey / ctl / reload / shutdown
        ▼                                               │
                                                   ShellHost (Swift)
                                              ┌─────────┴──────────┐
                                              ▼                    ▼
                                    GenericSurfaceController  SystemMonitor
                                    (NodeLayerTree + Flex)    (Lazy OS hooks)
```

## Module Map

### TSX Runtime (`runtime/`)

| File | Responsibility |
| --- | --- |
| [`runtime/index.ts`](../runtime/index.ts) | Public package surface re-exporting primitives, kit components, builder, CSS helpers, hooks, `experimental` namespace (`experimental.useSpaces`), and `<Widgets />`. |
| [`runtime/jsx-runtime.ts`](../runtime/jsx-runtime.ts) | Zero-dependency JSX factory (`jsx`, `jsxs`, `Fragment`). |
| [`runtime/protocol.ts`](../runtime/protocol.ts) | Shared TypeScript types for `UINode`, `GenericSurfaceSpec`, `SurfaceDescriptor`, `NodePatch`, OS snapshots, and `RuntimeMessage` / `HostMessage`. |
| [`runtime/reconciler.ts`](../runtime/reconciler.ts) | Functional component reconciler, path-keyed hook state (`useState`, `useEffect`, `useMemo`, `useRef`, `useCallback`, `createContext`, `useContext`, `useInterval`, `useClock`, `useFile`, `useCommand`, `useControl`, `useScreen`, internal `useSpaces` exposed as `experimental.useSpaces`, `useFrontApp`, `useBattery`, `useSystemStats`, `useDisk`, `useNetwork`, `useAudio`, `useControls`, `useAppearance`, `useWindows`, `useHotkeys`, `useHotkeyErrors`), dirty-subtree bailout, event handler registry, incremental `NodePatch` diffing, and NDJSON stdio transport. |
| [`runtime/primitives.ts`](../runtime/primitives.ts) | Typed JSX primitives (`Shell`, `Surface`, `Overlay`, `Box`, `Row`, `Column`, `Stack`, `Spacer`, `Text`, `Marquee`, `TextInput`, `Icon`, `Button`, `Segmented`, `Slider`, `Equalizer`, `Image`, `Circle`, `Path`, `Line`) and shorthand prop normalization. |
| [`runtime/components/Kit.tsx`](../runtime/components/Kit.tsx) | Theme-aware styling kit (`Pill`, `Card`, `Ring`, `Bar`, `Badge`). |
| [`runtime/components/Themes.tsx`](../runtime/components/Themes.tsx) | `<Themes>`: shows the active theme from `themes/`, the picker, and remembers the choice. |
| [`runtime/parts/`](../runtime/parts/index.ts) | Backwards-compatibility re-export shim for older configs: the Home and Float bars, which no longer ship as themes, `Taskbar`, `WorkspaceDock`, `NotchIsland` and `Welcome`. |
| [`runtime/wm/`](../runtime/wm/index.ts) | Window manager connector interface (`types.ts`), `createWindowManager()`/`run()`/`json()` helpers (`connect.ts`), connector registry & `useWindowManager()` hook (`index.ts`), and built-in connectors for `ring-wm` (`ring.ts`), AeroSpace (`aerospace.ts`), and yabai (`yabai.ts`). |
| [`runtime/hooks.ts`](../runtime/hooks.ts) | Hooks built on the reconciler's: `usePopup`, `useTextInput`, `useInstalledApps`, `useBusyApps`, `useBatteryHealth`, `useNetworkAddresses`, `useBluetooth`. |
| [`runtime/windows.ts`](../runtime/windows.ts) | Functions that focus, place and close other apps' windows, and hide or quit apps. |
| [`runtime/media.ts`](../runtime/media.ts) | `useMedia()`: runs the bundled `mediaremote-adapter` helper through `/usr/bin/perl` once the user turns it on. `scripts/build-media-helper.sh` builds the helper from a pinned, checksummed source. |
| [`runtime/css.ts`](../runtime/css.ts) | Custom CSS parser, `:root` variable resolver, specificity sorter, selector matcher (`#id`, `.class`, tag, descendant, `:hover`, `:active`), and declaration compiler. |
| [`runtime/builder.ts`](../runtime/builder.ts) | Immutable chainable builder API (`pill`, `card`, `surface`, `overlay`, `row`, `col`, etc.) for non-JSX `.ts` widgets. |
| [`runtime/widgets.tsx`](../runtime/widgets.tsx) | `<Widgets />`: mounts drop-in files from `widgets/`, frames bare content in a `<Pill>`, isolates throwing widgets, and renders inline error cards. |
| [`runtime/runner.ts`](../runtime/runner.ts) | Entry loader, `fs.watch` debounced hot-reload loop, incremental widget/CSS reload fast paths, and stdin message dispatch. |

### Native macOS Host (`Sources/QuickZsh/`)

| File | Responsibility |
| --- | --- |
| [`Sources/QuickZsh/main.swift`](../Sources/QuickZsh/main.swift) | CLI entrypoint (`start`, `stop`, `restart`, `run`, `reload`, `init`, `update`, `update-themes`, `skill`, `config`, `new`, `widgets`, `edit`, `theme`, `status`, `doctor`, `list`, `ctl`, `logs`, `service`), single-instance lock, signal handlers, and `AppDelegate`. |
| [`Sources/QuickZsh/Core/FirstOpen.swift`](../Sources/QuickZsh/Core/FirstOpen.swift) | Setup when the app is opened from Finder: checks, starter config, the `quickzsh` command and the LaunchAgent. |
| [`Sources/QuickZsh/Core/Updater.swift`](../Sources/QuickZsh/Core/Updater.swift) | In-app and CLI (`quickzsh update`) updater: GitHub Releases check, SHA-256 and `codesign --verify --strict --deep` verification, DMG extraction, and detached LaunchAgent/app swap with rollback. |
| [`Sources/QuickZsh/Core/ThemeUpdate.swift`](../Sources/QuickZsh/Core/ThemeUpdate.swift) | Tracks unedited shipped themes and updates or adds them on app startup and via `quickzsh update-themes`. |
| [`Sources/QuickZsh/Core/ServiceManager.swift`](../Sources/QuickZsh/Core/ServiceManager.swift) | Background daemon startup/shutdown, log viewer, and LaunchAgent (`com.quickzsh.agent`) installation with deterministic `PATH`. |
| [`Sources/QuickZsh/Core/ControlServer.swift`](../Sources/QuickZsh/Core/ControlServer.swift) | Single-instance `flock` lock and non-blocking Unix domain socket (`$TMPDIR/quickzsh-$UID.sock`) for CLI IPC. |
| [`Sources/QuickZsh/Core/MenuBarIcon.swift`](../Sources/QuickZsh/Core/MenuBarIcon.swift) | The menu bar icon and its menu. |
| [`Sources/QuickZsh/Core/HotkeyCenter.swift`](../Sources/QuickZsh/Core/HotkeyCenter.swift) | System-wide shortcuts for `useHotkeys` and structured registration error reporting for `useHotkeyErrors`. |
| [`Sources/QuickZsh/Core/DockGuard.swift`](../Sources/QuickZsh/Core/DockGuard.swift) | Hides the Dock for `replacesDock` and puts its settings back. |
| [`Sources/QuickZsh/Core/Spring.swift`](../Sources/QuickZsh/Core/Spring.swift) | `SpringConfig` (`CASpringAnimation` factory + RK4 `SpringValue`), `SpringColor`, and `CADisplayLink`-backed `DisplayClock`. |
| [`Sources/QuickZsh/Core/Geometry.swift`](../Sources/QuickZsh/Core/Geometry.swift) | `NotchMetrics`, `IslandPalette` (tokens + hex/rgba parsing), `IslandFont`, and `PillShape` constant-topology cubic-Bezier path builder. |
| [`Sources/QuickZsh/Core/Layers.swift`](../Sources/QuickZsh/Core/Layers.swift) | Core Animation primitives (`CrispTextLayer` with CoreText cluster ellipsis truncation, `MarqueeTextLayer`, `SymbolButtonLayer`, `PresetPillLayer`, `SegmentedLayer`, `EqualizerLayer`, `SliderLayer`). |
| [`Sources/QuickZsh/Core/FullscreenSpace.swift`](../Sources/QuickZsh/Core/FullscreenSpace.swift) | Runtime-loaded private `SkyLight.framework` queries (`SLSManagedDisplayGetCurrentSpace`, `SLSSpaceGetType`, `SLSCopyManagedDisplaySpaces`) for per-display fullscreen detection and the experimental read-only `experimental.useSpaces()` hook (degrading to `null` IDs if symbols are unavailable). |
| [`Sources/QuickZsh/Core/MenuBarGuard.swift`](../Sources/QuickZsh/Core/MenuBarGuard.swift) | Runtime-loaded SkyLight `SLSSetMenuBarInsetAndAlpha` wrapper with Control Center / `MenuBarAgent` visibility probing for surfaces using `suppressMenuBar`. |
| [`Sources/QuickZsh/Engine/NodeTree.swift`](../Sources/QuickZsh/Engine/NodeTree.swift) | Wire schema (`UINode`, `SurfaceDescriptor`, `GenericSurfaceSpec`, `CoordValue`, OS snapshots, `RuntimeMessage`, `HostMessage`) and zero-copy `FastRuntimeDecoder`. |
| [`Sources/QuickZsh/Engine/FlexLayout.swift`](../Sources/QuickZsh/Engine/FlexLayout.swift) | Pure Swift 2-pass intrinsic-measure and flex/stack layout solver in flipped top-left coordinates. |
| [`Sources/QuickZsh/Engine/SVGPath.swift`](../Sources/QuickZsh/Engine/SVGPath.swift) | Cached SVG path data parser (`M/L/H/V/C/S/Q/T/Z`) and `viewBox` transform fitter for `<Path>`. |
| [`Sources/QuickZsh/Engine/NodeLayerTree.swift`](../Sources/QuickZsh/Engine/NodeLayerTree.swift) | Retained Core Animation node reconciler (keyed layer reuse, WindowServer `CASpringAnimation` transitions, nested hover/press chains, concave `earRadius` `ConcavePillLayer`, single-pass live-bounds hit-testing, async image cache). |
| [`Sources/QuickZsh/Engine/SnapGuides.swift`](../Sources/QuickZsh/Engine/SnapGuides.swift) | Edit-mode 7 pt snapping math and overlay guide/home-outline panel. |
| [`Sources/QuickZsh/Engine/GenericSurface.swift`](../Sources/QuickZsh/Engine/GenericSurface.swift) | Borderless `SurfacePanel` manager (named and numeric `CGDirectDisplayID` screen targeting, anchoring, percentage window widths, edit-mode dragging & position persistence, `"auto"` transparent click-through, `onClickOutside` global/local click monitors, hosted `<TextInput>` sync, fullscreen-space visibility sync). |
| [`Sources/QuickZsh/Engine/TextInputHost.swift`](../Sources/QuickZsh/Engine/TextInputHost.swift) | Opt-in key-focus `SurfacePanel` coordination, minimal accessory Edit menu (`Cmd+C/V/X/A/Z`), previous-app focus restoration, and hosted AppKit `NSTextField` / `NSScrollView`+`NSTextView` views for `<TextInput>`. |
| [`Sources/QuickZsh/Engine/RuntimeBridge.swift`](../Sources/QuickZsh/Engine/RuntimeBridge.swift) | Spawns and supervises the Bun worker (`--tsconfig-override`, serialized off-main reload teardown bounded to ~300 ms, exponential backoff restart up to 5 s, resets subscriptions on reload) and streams NDJSON messages. |
| [`Sources/QuickZsh/Engine/ShellHost.swift`](../Sources/QuickZsh/Engine/ShellHost.swift) | Reconciles mounted surfaces across commits/patches, manages Edit Layout and error toasts, forwards hotkey diagnostics, and routes `quickzsh ctl` commands with a 1.5 s reply timeout. |
| [`Sources/QuickZsh/Services/SystemMonitor.swift`](../Sources/QuickZsh/Services/SystemMonitor.swift) | Lazy native OS/hardware monitors (`frontApp`, `battery`, `system`, `screen`, `spaces`, `disk`, `network`, `audio`, `appearance`, `windows`, `controls`). |
| [`Sources/QuickZsh/Services/SystemControls.swift`](../Sources/QuickZsh/Services/SystemControls.swift) | Reads and changes display, Wi-Fi, sound and keep-awake settings for `useControls()`, without needing a macOS permission. |
| [`Sources/QuickZsh/Services/WindowMonitor.swift`](../Sources/QuickZsh/Services/WindowMonitor.swift) | Other apps' windows through Accessibility: the list for `useWindows()`, window and app actions, and keeping windows clear of `reserveSpace` bars. |

## Wire Protocol

Messages travel as single-line JSON frames over Bun's `stdout` / `stdin`:

- **Runtime → Host (`RuntimeMessage`):**
  - `commit`: Full snapshot of mounted `SurfaceDescriptor`s (plus optional `eventAck`).
  - `patch`: Incremental `order`, `remove`, `replace`, and per-surface `NodePatch` operations applied directly against retained `NodeLayerTree` nodes when possible (plus optional `eventAck`).
  - `ack`: Standalone `eventAck` when a sequenced input event produced no tree diff.
  - `subscribe`: Active `SystemMonitor` topics currently used by mounted hooks (cleared on worker reload so re-subscriptions push fresh snapshots immediately).
  - `menuBar`: Whether to show the menu bar icon, and the themes to list in its menu.
  - `hotkeys`: The system-wide shortcuts to register.
  - `window`: An action on another app or its window, such as focus, place or quit.
  - `ctlReply`: Response string for a `quickzsh ctl` request.
  - `log`: Structured runtime diagnostics forwarded to `stderr`; `level: "error"` also surfaces a bottom-right error toast.
  - `reloadRequest`: Requests a clean worker restart when shared helpers or `quickzsh reload` trigger a full reload.
- **Host → Runtime (`HostMessage`):**
  - `event`: Native pointer/control/input callbacks (`onClick`, `onRightClick`, `onScroll`, `onHoverStart`, `onHoverEnd`, `onChange`, `onCommit`, `onSubmit`, `onEscape`, `onFocus`, `onBlur`, `onClickOutside`) referenced by handler id, carrying numeric `value` or string `text` (and monotonic `eventSeq` for text input edits/submits).
  - `system`: Snapshot pushed by `SystemMonitor` for a subscribed topic.
  - `hotkey`: A registered shortcut was pressed.
  - `hotkeyErrors`: Structured list of currently rejected shortcuts (`invalid`, `conflict`, `failed`).
  - `ctl`: Control arguments routed to `useControl(surfaceId, handler)`.
  - `reload` / `shutdown`: Lifecycle signals.

## Hot Reload & Process Supervision

`runtime/runner.ts` watches the config directory recursively with a 15 ms debounce:

- **`style.css` only:** Recompiles the stylesheet in-process and forces a diff commit—all hook state survives.
- **Top-level widget files:** Re-imports only the changed widget file with a cache-busting query string and reconciles. That widget's state resets and the others keep theirs. If the file can't load, its last working component stays on screen beside an error card.
- **`shell.tsx`:** Unmounts and re-imports the entry module in-process (resetting hook state).
- **Shared files (`themes/`, `widgets/_*`, subfolders) or `quickzsh reload`:** Sends `reloadRequest`, causing `RuntimeBridge` to tear down the worker, reset `SystemMonitor` subscriptions, and spawn a fresh Bun process.

If the Bun worker exits unexpectedly, `RuntimeBridge` restarts it automatically with exponential backoff (`0.5 s` up to `5.0 s`).

## Spring Physics & Render Efficiency

Geometry (`bounds`, `position`, `cornerRadius`), `opacity`, `transform`, `shadowOpacity`, `shadowPath`, and concave `earRadius` `PillShape` paths animate directly inside WindowServer via `CASpringAnimation` seeded from `presentation()` values with zero CPU ticks.

Frame-driven effects (RGB-preserving color interpolation, delayed `enter`/`exit` patches, ambient `animate` loops, marquee scrolling, equalizer bars, and slider/segmented drag physics) use 2-substep 4th-order Runge-Kutta (RK4) `SpringValue` stepping driven by `CADisplayLink` batched into one `CATransaction` per frame. When all CPU-driven effects settle, `DisplayClock.stop()` halts the `CADisplayLink` so idle surfaces stop scheduling animation frames.

| Preset | Stiffness (`k`) | Damping (`c`) | Typical use |
| --- | --- | --- | --- |
| `open` | `420` | `29` | Expanding surfaces and gliding shared elements |
| `close` | `480` | `44` | Collapsing surfaces (critically damped) |
| `snappy` | `560` | `35` | Hover highlights, opacity fades, mode indicator |
| `crisp` | `650` | `42` | Button press bounce, slider knob drag scale |
| `soft` | `300` | `30` | Equalizer envelope and softer transitions |
| `bouncy` | `380` | `19` | Playful overshoot |
| `gentle` | `200` | `26` | Slow, calm transitions |
| `wobbly` | `260` | `13` | Pronounced spring oscillation |
| `none` | — | — | Instant update without animation |

Custom springs are also supported via `{ duration, bounce }` (converted to `(stiffness, damping)`) or explicit `{ stiffness, damping }`.

## Window Geometry, Spaces & Private API Boundaries

- **Non-activating panels with opt-in text focus:** Every surface runs in a `SurfacePanel` (`NSPanel` with `[.borderless, .nonactivatingPanel]`, `canBecomeKey = false` by default, `canBecomeMain = false`, and `[.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]`), staying non-activating across Spaces unless a hosted `<TextInput>` is actively focused, at which point it remembers and restores the previously frontmost external app on blur/Escape/unmount.
- **Screen targeting & sizing:** Surfaces support `"main"`, `"primary"`, `"builtin"`, `"all"`, and numeric `CGDirectDisplayID` targets (mounting zero slots while disconnected and remounting automatically on reconnect), named anchors, point/percentage `[x, y]` coordinates, percentage `width` (e.g., `"100%"`), and automatic re-anchoring on `NSApplication.didChangeScreenParametersNotification`.
- **Opening:** Windows reach their final size and position without bouncing past them, whatever `spring` they use. macOS can't draw outside a window, so a bounce would cut off its edges.
- **Private APIs:** `FullscreenSpace`, `MenuBarGuard` and `SystemControls` (dark mode, brightness, keyboard light, Night Shift, True Tone) resolve private `SkyLight`, `DisplayServices` and `CoreBrightness` functions dynamically via `dlopen`/`dlsym`. Because lookup is dynamic and nil-guarded, missing symbols on future macOS versions degrade cleanly without crashing the host.

## Testing & Verification Boundaries

- **Automated (`bun test` & `swift test`):** `runtime/reconciler.test.ts`, `runtime/themes.test.ts`, `runtime/menus.test.ts`, `runtime/wm.test.ts`, `runtime/welcome.test.ts`, and `runtime/media.test.ts` cover JSX serialization, hooks, CSS, fluent builder, patch diffs, drop-in widget isolation, themes, menus, window manager connectors, the welcome guide, and optional media controls. `Tests/QuickZshTests/` (`swift test`) covers the updater (`UpdaterTests`), theme updates (`ThemeUpdateTests`), preview capture (`ThemePreviewCaptureTests`), edit-mode snapping (`SnapTests`), Accessibility window tracking and display placement (`WindowMonitorTests`), Spaces, HotkeyCenter, TextInput focus, screen targeting and RuntimeBridge reload serialization (`PreReleaseFeatureTests`), system controls (`SystemControlsTests`), and logging (`LogTests`).
- **Manual:** Native AppKit/Core Animation rendering, multi-display percentage widths, edit-mode snapping, macOS Space transitions, and TCC permission prompts (`Bluetooth`, `Apple Events`) have no automated test harness and are verified on macOS hardware.
