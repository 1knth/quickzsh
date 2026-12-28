# Widgets

A widget is a `.tsx`, `.jsx`, `.ts` or `.js` file in `~/.config/quickzsh/widgets/` with a default export. Save the file and it appears on screen automatically.

```bash
quickzsh new hello
```

```tsx
// ~/.config/quickzsh/widgets/hello.tsx
import { Icon, Pill, Text, useClock } from "quickzsh";

function Greeting() {
  return <Text weight="semibold">hello</Text>;
}

export default function Hello() {
  const { time } = useClock(60_000);
  return (
    <Pill at="top-right">
      <Icon name="heart.fill" size={12} color="#f472b6" />
      <Greeting />
      {time}
    </Pill>
  );
}
```

The filename without its extension becomes the widget's default `id` (`#hello` in `style.css` and `quickzsh edit reset hello` in the terminal).

## Config directory layout

`quickzsh init` creates `~/.config/quickzsh/` with:

| Path | Behavior |
| --- | --- |
| `widgets/<name>.tsx`, `.jsx`, `.ts` or `.js` | Auto-loaded as an active widget (test files and hidden files are ignored). A new setup includes the welcome guide, `welcome.tsx` |
| `widgets/_helper.ts`, `widgets/subdir/*.tsx` | Ignored by the auto-loader; import them from your widgets |
| `themes/` | One file per theme, or a folder with an `index.tsx` |
| `style.css` | Global stylesheet applied to every window and node |
| `shell.tsx` | Root entry point; `<Widgets />` mounts everything from `widgets/` |
| `tsconfig.json` | Points your editor's TypeScript language server at the installed runtime types |

### How hot reload behaves

- Editing **`style.css`** re-evaluates CSS and patches mounted windows in place without losing state.
- Editing a **top-level file in `widgets/`** restarts only that widget, so its state resets. Other widgets keep theirs.
- Editing **`shell.tsx`** remounts the tree; editing `themes/` or `widgets/_*`, or running **`quickzsh reload`**, restarts the Bun worker. In both cases every widget's state (`useState`, `useRef`) resets. Dragged window positions, the chosen theme and taskbar pins stay saved on disk.

## Windows vs. content

Every widget renders one or more **windows** containing **content** nodes:

| Window | Purpose |
| --- | --- |
| `<Pill>` | Single-row glass container with default padding, border, radius, and shadow |
| `<Card>` | Vertical glass container with optional `title`, `subtitle`, `icon`, and `accent` header |
| `<Surface>` | Unstyled window (no padding, glass, or shadow until you add them, but corners are rounded unless you set `radius={0}`)—ideal for full-width bars and custom popovers |
| `<Overlay>` | Full-screen transparent window that lets clicks pass through by default |

Content primitives: `Row`, `Column`, `Stack`, `Box`, `Spacer`, `Text`, `Marquee`, `Icon`, `Image`, `Button`, `Slider`, `Segmented`, `Equalizer`, `Badge`, `Ring`, `Bar`, `Circle`, `Path`, `Line`, plus your own functional components.

If a widget returns plain content (or a string) without a window, quickzsh wraps it in a `<Pill>` automatically:

```tsx
export default () => "hello";
```

### Sizing and text truncation

- Windows auto-size to their content by default.
- Set fixed `width` / `height` in points, or pass a percentage string to `width` on a window—for example `<Surface at="top" width="100%" height={32}>` for a full-width status bar. Percentage widths apply to windows only, not child nodes or CSS `width`.
- Single-line `Text` (`maxLines={1}`, the default) that exceeds its container width truncates with `…`. Use `maxLines={2}` (or higher) to wrap, or `<Marquee>` to scroll horizontally.
- `Box` is designed for **one child** (for backgrounds, borders, clipping, or fixed sizing). Use `Row`, `Column`, or `Stack` whenever a container holds multiple children.
- There are no scrollable containers—`overflow: hidden` / `clip` clips without scrolling.

## Placing and dragging widgets

Set `at` on any window to choose its home position:

- Named anchors: `top-left`, `top`, `top-right`, `left`, `center`, `right`, `bottom-left`, `bottom`, `bottom-right`, `notch`.
- Coordinates from the top-left of the screen in points or percent: `at={[40, "50%"]}`. `y` goes down, and margins are ignored. See [Choose where a window goes](GETTING_STARTED.md#choose-where-a-window-goes).
- `marginX` and `marginY` (default `16`) inset anchored windows from the visible screen edge (respecting the menu bar and Dock).

### Moving windows visually

1. Choose **Edit Layout** from the menu bar icon or run `quickzsh edit`. The screen darkens slightly and every window you can move comes to the front, including ones behind your apps.
2. Drag any window. It snaps to screen edges, screen centers and other quickzsh windows within 7 pt, and to its **Default spot** within 22 pt. Hold Option (⌥) to turn off all snapping. Esc while dragging puts it back where it was.
3. Click the darkened screen, press Esc or choose **Edit Layout** again to finish.

Saved positions persist across reloads and restarts. Reset them with `quickzsh edit reset <id>` (or `quickzsh edit reset` for all windows). Changing `at`, `marginX`, or `marginY` in code also invalidates the saved position for that window.

- Set `draggable` on a window to allow dragging it from empty areas outside Edit Layout.
- Set `rememberPosition={false}` to lock a window to its code position, even in Edit Layout.
- Full-width windows, `anchor="notch"` and `<Overlay>` stay put; position an overlay's children with `x` and `y`.
- Two widgets with the same `at` overlap until you move one or give them different anchors.

## Live data hooks

Built-in OS monitors are lazy—native listeners only start while at least one mounted widget calls the corresponding hook, and stop as soon as none do:

```tsx
import { Card, Ring, Row, useBattery, useSystemStats } from "quickzsh";

export default function Stats() {
  const { cpu, memoryPercent } = useSystemStats();
  const { percent } = useBattery();
  return (
    <Card at="bottom-left" title="Mac" icon="laptopcomputer">
      <Row gap={12}>
        <Ring value={cpu / 100} label="CPU" />
        <Ring value={memoryPercent / 100} label="RAM" />
        <Ring value={percent / 100} label="BAT" />
      </Row>
    </Card>
  );
}
```

Most hooks are event-driven (battery, audio, network, front app, screen, appearance); `useSystemStats` polls every 2 seconds and `useDisk` polls every 15 seconds. All current readings are pushed immediately on load and after `quickzsh reload`. See [Reference — Hooks](REFERENCE.md#hooks) for every field.

## Running commands and reading files

`useCommand(command, intervalMs?)` runs a command via `sh -c` and returns `{ stdout, stderr, exitCode, loading, refresh }`. Omit `intervalMs` to run once on mount:

```tsx
import { Icon, Pill, useCommand } from "quickzsh";

export default function Uptime() {
  const { stdout } = useCommand("uptime | sed 's/.*up //; s/,.*//'", 60_000);
  return (
    <Pill at="top-left">
      <Icon name="power" size={12} />
      {stdout.trim()}
    </Pill>
  );
}
```

**Important when running at login:** The LaunchAgent does not load `.zshrc` or `.bash_profile`. Its `PATH` is fixed to `/opt/homebrew/bin`, `~/.local/bin`, `~/.bun/bin`, `/usr/local/bin`, `/usr/bin`, `/bin`, `/usr/sbin`, `/sbin`. Use absolute paths for binaries outside those directories, and avoid commands that require interactive prompts.

`useFile("~/notes/today.txt")` reads a file and re-renders automatically when the file changes.

## Interactivity, popovers, and CLI control

Widgets never steal keyboard focus from the active app. They respond to pointer events (`onClick`, `onRightClick`, `onScroll`, `onHoverStart`, `onHoverEnd`), controls (`Button`, `Slider`, `Segmented`), outside clicks (`onClickOutside` on windows—ideal for closing popovers), and terminal commands via `useControl`:

```tsx
import { Button, Pill, useControl, useState } from "quickzsh";

export default function Counter() {
  const [count, setCount] = useState(0);
  useControl("counter", ([command]) => {
    if (command === "reset") setCount(0);
    else return "usage: quickzsh ctl counter reset";
  });
  return (
    <Pill at="bottom-right">
      <Button icon="plus" label={`Count ${count}`} onClick={() => setCount(count + 1)} />
    </Pill>
  );
}
```

```bash
quickzsh ctl counter reset
```

`useControl` handlers must respond within **1.5 seconds**. For keyboard shortcuts, use [`useHotkeys`](REFERENCE.md#control), or have a hotkey manager such as Raycast or Karabiner run `quickzsh ctl`.

**Limitation:** Because windows are non-activating panels, there are no text inputs, and widgets don't receive key presses except the shortcuts they register with `useHotkeys`.

## Writing fast, readable components

Widgets and bars run all day in the background. A few small habits keep idle CPU near zero and make files easy to come back to later.

### Match timers to what you show

- **Use `useClock(60_000)` when you don't show seconds.** Plain `useClock()` re-renders every second, doing 59 wasted redraws a minute for a `12:34` clock. `useClock(60_000)` flips right as each minute starts and stays idle in between. If seconds are optional, switch dynamically: `useClock(showSeconds ? 1000 : 60_000)`.
- **Pause intervals with `null`.** Pass `useInterval(tick, running ? 1000 : null)` instead of leaving a timer firing with an early `if (!running) return;` inside the callback.
- **Prefer built-in hooks over `useCommand`.** `useAudio`, `useBattery`, `useNetwork`, `useFrontApp`, `useControls`, `useWindows`, and `useMedia` read macOS state directly (most are event-driven). When you do need `useCommand`, omit `intervalMs` for a one-shot read or pick a slow cadence such as `60_000`. `useCommand` skips re-renders when the output hasn't changed, but spawning a shell still costs CPU on every tick.

### Mount heavy hooks only while visible, and isolate fast updates

- **Keep polling and helper hooks inside the popover that uses them.** Polling monitors (`useControls`, `useSystemStats`, `useDisk`) and the `useWindows` Accessibility observer start lazily on mount and stop publishing once no mounted component uses them, while opt-in `useMedia()` spawns a streaming helper process per mounted call and stops it on unmount. Render popovers conditionally (`{open && <ControlCenter ... />}`) and call `useControls()` inside `<ControlCenter>`—not in the always-visible bar—so macOS settings polling only runs while the menu is open.
- **Split out fast-updating pieces.** The reconciler skips re-rendering any child component whose props, inherited text, and CSS ancestors haven't changed (shallow equality). Put a 1-second timer, live CPU ring, or ticking clock in its own small component so its updates don't rebuild the rest of the bar.
- **Give mapped items stable `key`s.** Use `key={workspace.name}` or `key={app.pid}` rather than array indexes so the reconciler preserves hook state and cached subtrees when items reorder.
- **Use `hover` and `press` props instead of `useState` for hover styles.** Props like `hover={{ background: colors.hover }}` (and CSS `:hover` / `:active`) animate natively in the host without round-tripping through Bun or re-rendering your component.

### Keep files easy to read

- **Follow the shipped theme layout.** Put the color palette (`colors`), optional `summary`, and top-level component in `themes/<name>/index.tsx`, and split each surface or popover into its own file under `components/`. Skip writing a custom `preview` unless you want to override the auto-captured thumbnail.
- **Name shared dimensions once.** Pull `HEIGHT`, `GAP`, and `PADDING` to the top of the file so the `Surface` height, inner `Row` height, `useReservedBottom(...)` (`HEIGHT` for flush bars, `HEIGHT + MARGIN` for floating bars), and popover offsets like `marginY={HEIGHT + GAP}` stay in sync.
- **Keep JSX flat and numbers steady.** Extract repeated pieces (status items, dividers, pills) into small local components, use short derived booleans (`const lowBattery = ...`) and early returns (`if (!open) return null;`) over nested ternaries, and set `tabular` on `Text` that shows changing numbers so digits don't jitter horizontally.

```tsx
// ~/.config/quickzsh/themes/minimal/index.tsx
import { Row, Spacer, Surface, Text, useBattery, useClock, useControls, useReservedBottom, useState } from "quickzsh";

const HEIGHT = 30;
const GAP = 8;
const PADDING = 12;

const colors = {
  bar: "#17181cf2",
  menu: "#1d1f24fa",
  text: "#f3f4f6",
  warning: "#ff8f7d",
  hover: "#ffffff18",
};

function Clock() {
  const { time } = useClock(60_000);
  return (
    <Text size={12} weight="semibold" color={colors.text} tabular>
      {time}
    </Text>
  );
}

function QuickMenu({ onClose }: { onClose: () => void }) {
  const controls = useControls();
  if (!controls) return null;
  return (
    <Surface id="minimal-menu" anchor="bottom-right" marginY={HEIGHT + GAP} padding={PADDING} background={colors.menu} rememberPosition={false} onClickOutside={onClose}>
      <Text size={12} color={colors.text} tabular>
        Brightness {controls.brightness ?? 0}%
      </Text>
    </Surface>
  );
}

export const summary = "Slim bottom bar";

export default function MinimalTheme() {
  const [open, setOpen] = useState(false);
  const { percent, charging } = useBattery();
  const reserveSpace = useReservedBottom(HEIGHT);
  const lowBattery = percent <= 15 && !charging;

  return (
    <>
      <Surface id="minimal-bar" anchor="bottom-left" marginX={0} marginY={0} width="100%" height={HEIGHT} radius={0} background={colors.bar} reserveSpace={reserveSpace}>
        <Row height={HEIGHT} align="center" paddingX={PADDING} gap={GAP}>
          <Spacer />
          <Text size={12} color={lowBattery ? colors.warning : colors.text} tabular>
            {percent}%
          </Text>
          <Row paddingX={8} height={22} radius={6} align="center" hover={{ background: colors.hover }} onClick={() => setOpen((v) => !v)}>
            <Clock />
          </Row>
        </Row>
      </Surface>
      {open && <QuickMenu onClose={() => setOpen(false)} />}
    </>
  );
}
```

## Styling

Use JSX props for one-off styles and `~/.config/quickzsh/style.css` for shared themes:

```css
:root {
  --accent: #38bdf8;
  --glass: hud;
  --radius: 16px;
  --border: #ffffff1c;
}

#hello {
  padding: 8px 16px;
  color: var(--accent);
}

#hello text {
  font-size: 14px;
}
```

Props always override matching CSS rules. Note that `style.css` implements a curated subset of CSS (no `@media`, `@keyframes`, Grid, or `calc()`), and the named color token `accent` in JSX props is a fixed green separate from `--accent`—use `getThemeVar("--accent", "#34d399")` in TSX or `var(--accent)` in CSS. See [Reference — CSS](REFERENCE.md#css).

## Animation

Layout geometry (`width`, `height`, `x`, `y`, `radius`), `opacity`, `scale`, `rotation`, and `earRadius` animate natively in WindowServer via `CASpringAnimation`.

- **`enter` / `exit`:** `"fade"`, `"pop"`, `"zoom"`, `"slide-up"`, `"slide-down"`, `"slide-left"`, `"slide-right"`, or `{ opacity, scale, rotate, x, y }`.
- **`hover` / `press`:** `{ scale, background, borderColor, opacity, radius, rotate, x, y }`, or `:hover` and `:active` in CSS.
- **`spring`:** `"open"`, `"close"`, `"snappy"`, `"crisp"`, `"soft"`, `"bouncy"`, `"gentle"`, `"wobbly"`, `"none"`, `{ duration, bounce }`, or `{ stiffness, damping }`. Use `delay` (seconds) to stagger. Windows move and grow into place without bouncing, because anything past their edge would be cut off.
- **`animate`:** Continuous ambient loops: `"pulse"`, `"breathe"`, `"spin"`, `"float"`, `"wiggle"`, with optional `animateDuration` (seconds).

## Drawing on screen (`Overlay`)

```tsx
import { Line, Overlay, Path, Ring } from "quickzsh";

export default () => (
  <Overlay>
    <Ring x={80} y={90} size={56} value={0.78} label="78%" />
    <Line x1={80} y1={160} x2={220} y2={160} stroke="#ffffff44" strokeWidth={1.5} dash={[4, 4]} />
    <Path x={80} y={175} d="M 0 24 Q 35 0 70 18 T 140 8" stroke="#60a5fa" strokeWidth={2.5} />
  </Overlay>
);
```

`<Overlay>` defaults to `clickThrough={true}`. Set `clickThrough="auto"` if you put clickable controls inside an overlay so transparent areas still pass clicks through to apps behind it.

## Plain TypeScript without JSX

Pass `--ts` to `quickzsh new` to use the chainable builder API:

```ts
import { icon, pill, useClock } from "quickzsh";

export default () => pill(icon("sparkles").color("#34d399"), useClock(60_000).time).at("top-right");
```

## Errors and troubleshooting

When a widget has an error, quickzsh shows a card in the bottom-right corner with the widget's name and the error, and the other widgets keep running. If the file can't load, for example because of a syntax error, the widget's last working version stays on screen. If the widget crashes while running, only the card shows. Run `quickzsh logs -f` for full stack traces.

| Symptom | Cause & fix |
| --- | --- |
| `"Hooks can only be called while a component renders"` | A hook (e.g. `useClock(60_000)`) ran at module top level. Wrap it in a function: `export default () => pill(useClock(60_000).time)`. |
| `"needs an 'export default'"` | Add `export default` before the component function. |
| Widget doesn't appear | Check `quickzsh widgets`. Files starting with `_` or `.`, `.test.ts(x)`, and files inside subfolders are ignored. |
| Window won't move in Edit Layout | It has `rememberPosition={false}`, as the built-in bars do, is full width, uses `anchor="notch"`, or is an `<Overlay>`. |
| A prop does nothing | Check its spelling. Unknown props are ignored; an editor with TypeScript support underlines them. |
| Bar floats above the bottom edge | The Dock is showing, or `marginY` is still `16`. Auto-hide the Dock and set `marginY={0}`. |
| Window vanishes in full-screen apps | Default behavior for normal/floating windows. Add `showInFullscreen` to keep it visible. |
| Command works in terminal but fails in widget | LaunchAgent uses a minimal `PATH` and doesn't read `.zshrc`. Use the binary's full path. |
| Repeated Bluetooth or Automation prompts | App is ad-hoc signed. Create a `QuickZsh Local Signing` certificate (or set `QUICKZSH_SIGN_IDENTITY`) and re-run `./scripts/install.sh`. |
| Changes don't appear | Run `quickzsh reload`, then `quickzsh restart`, and inspect `quickzsh logs`. |
