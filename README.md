# quickzsh

A native macOS desktop shell toolkit where building status bars, islands, overlays, and widgets feels just like writing React components — rendered directly on AppKit and Core Animation at 60Hz/120Hz ProMotion with zero WebView or npm bloat.

`quickzsh` pairs a custom zero-dependency TSX component runtime (powered by Bun with instant hot-reload on save) with a native Swift GPU-composited shell host (WindowServer `CASpringAnimation` physics, SF Symbols, hardware display/notch anchoring, click-through `NSPanel` windows, and Unix socket IPC).

## Quick Example

```tsx
import { Shell, Surface, Row, Text, Icon, Button, Widgets, useState, useClock, render } from "quickzsh";

function StatusPill() {
  const [count, setCount] = useState(0);
  const { time } = useClock();
  return (
    <Surface id="counter" anchor="bottom" width={220} height={34} marginY={28}>
      <Row background="#000000ee" radius={17} paddingX={12} gap={8} align="center" justify="between">
        <Row gap={6} align="center">
          <Icon name="clock.fill" size={12} />
          <Text size={12} weight="medium" tabular>{time}</Text>
        </Row>
        <Button icon="plus" size={11} diameter={22} onClick={() => setCount((c) => c + 1)} />
        <Text size={12} weight="semibold" tabular>{count}</Text>
      </Row>
    </Surface>
  );
}

render(
  <Shell>
    <StatusPill />
    <Widgets />
  </Shell>
);
```

## Primitives & Capabilities

### Core Runtime (`quickzsh`)

- **`<Shell>` & `<Widgets />`**: Root container plus automatic drop-in loader for `~/.config/quickzsh/widgets/*.{ts,tsx}` with per-widget error isolation and live error toast HUD.
- **3 ways to style**: hot-reloading `~/.config/quickzsh/style.css` (`:root` variables, `#id`/`.class`/descendant selectors, inherited text styles), SwiftUI-style fluent `.` builder (`pill()`, `card()`, `ring()`, `bar()`, `overlay()`), or JSX kit (`<Pill>`, `<Card>`, `<Ring>`, `<Bar>`, `<Badge>`).
- **On-screen Edit Mode (`quickzsh edit`)**: drag any widget into place with live outline + persisted multi-monitor positions (`quickzsh edit reset` to revert).
- **`<Surface>` & `<Overlay>`**: Auto-sized or fixed borderless `NSPanel` windows with exact `x`/`y` (points or `"50%"`), edge/corner/notch `anchor`, `level` (`"desktop"` | `"normal"` | `"floating"` | `"popover"` | `"status"` | `"above-menu"` | `"menu"` | `"overlay"`), `showInFullscreen` (defaults to `true` only for `"above-menu"` / `"overlay"` so bars and widgets stay off native macOS fullscreen Spaces), `onClickOutside` (runs on any click outside the surface; a click on another quickzsh surface only runs the handler), `clickThrough` (`true` | `false` | `"auto"` transparent-area passthrough), optional `suppressMenuBar`, native macOS `blur` (`NSVisualEffectView`), `shadow`, persisted `draggable` positions, and multi-screen targeting (`main`, `builtin`, `all`).
- **Layout**: `<Box>`, `<Row>`, `<Column>`, `<Stack>`, `<Spacer>` with flexbox alignment, padding, gap, borders, `gradient`, `shadow`, `cursor` (`"auto"` | `"default"` | `"pointer"`), continuous corner radii, concave top `earRadius`, `x`/`y` positioning, and spring presets (`"open"` | `"close"` | `"snappy"` | `"crisp"` | `"soft"` | `"bouncy"` | `"gentle"` | `"wobbly"`).
- **Vector Shapes & Controls**: `<Circle>` (progress rings + arcs), `<Path>` (SVG path `d` + `viewBox`), `<Line>`, `<Text>`, `<Marquee>`, `<Icon>` (SF Symbols), `<Button>`, `<Segmented>`, `<Slider>`, `<Equalizer>`, `<Image>`.
- **Native OS & Utility Hooks (0% CPU when unused)**: `useScreen` (display & hardware notch metrics), `useFrontApp`, `useBattery`, `useSystemStats`, `useDisk`, `useNetwork`, `useAudio`, `useAppearance`, `useFile`, `useClock`, `useCommand`, `useInterval`, `useControl`, `createContext`/`useContext`, `useState`, `useEffect`, `useMemo`, `useRef`, `useCallback`.

### Starter Templates (`examples/`)

- **[`examples/components/NotchIsland.tsx`](examples/components/NotchIsland.tsx)**: Optional user-space Dynamic Island component built purely on public `quickzsh` primitives (`<Surface anchor="notch">`, `<Box earRadius={...} cursor="default" spring="open">`, `<Segmented>`, and `useScreen()`). On Apple Silicon Macs with a hardware notch, `quickzsh init` copies it into `~/.config/quickzsh/components/NotchIsland.tsx` so you can customize or delete it freely; it is not part of the `quickzsh` core runtime.
- **[`examples/custom-shell.tsx`](examples/custom-shell.tsx)**: Minimal custom bar and notch surface example built directly from `<Surface>` and OS hooks.

## Requirements

- macOS 14+ (Apple Silicon or Intel)
- Swift 5.10+ / Xcode Command Line Tools (`swift build`)
- [Bun](https://bun.sh) (runs `.tsx` configs directly with zero build step)

## Install & Run (Standalone App)

Build and install the self-contained `/Applications/QuickZsh.app` bundle, symlink `~/.local/bin/quickzsh`, and register the `com.quickzsh.agent` LaunchAgent:

```bash
./scripts/install.sh
quickzsh init
quickzsh reload
```

`quickzsh init` creates `~/.config/quickzsh/shell.tsx`, `style.css`, and `tsconfig.json` (plus `~/.config/quickzsh/components/NotchIsland.tsx` on Macs with a hardware notch). Saving any file in `~/.config/quickzsh/` hot-reloads the running shell automatically.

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
quickzsh ctl <surface-id> <cmd...>        # dispatch to any Surface's useControl() handler
```

## Documentation

- [Widgets & Drawing Guide](docs/WIDGETS.md) — drop-in `widgets/`, auto-sized glass surfaces, `<Overlay>`, vector shapes (`<Circle>`, `<Path>`, `<Line>`), and theming.
- [Architecture & Internals](docs/ARCHITECTURE.md) — custom TSX reconciler, NDJSON bridge, native layout & Core Animation layer engine, and WindowServer spring physics.
