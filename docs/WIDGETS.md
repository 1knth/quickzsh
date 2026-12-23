# Widgets

A widget is one file in `~/.config/quickzsh/widgets/` that exports a component. Save it and it appears on screen.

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
  const { time } = useClock();
  return (
    <Pill at="top-right">
      <Icon name="heart.fill" size={12} color="#f472b6" />
      <Greeting />
      {time}
    </Pill>
  );
}
```

The filename is the widget's id: `#hello` in CSS and `quickzsh edit reset hello` in the terminal.

## Where files go

| File | What happens |
| --- | --- |
| `widgets/hello.tsx` | Appears on screen |
| `widgets/_helper.ts`, `widgets/anything/*.tsx` | Ignored until a widget imports it |
| `components/Thing.tsx` | Ignored until a widget or `shell.tsx` imports it |
| `style.css` | Styles everything |
| `shell.tsx` | The root. `<Widgets />` in it loads the `widgets/` folder |

## Windows and content

A **window** is what sits on your screen. **Content** goes inside a window.

| Window | Use it for |
| --- | --- |
| `<Pill>` | One row of content |
| `<Card>` | A column of content, with an optional `title` and `icon` |
| `<Surface>` | A bare window you style yourself, such as a bar |
| `<Overlay>` | Drawing across the whole screen |

Content is `Row`, `Column`, `Stack`, `Box`, `Spacer`, `Text`, `Marquee`, `Icon`, `Image`, `Button`, `Slider`, `Segmented`, `Equalizer`, `Badge`, `Ring`, `Bar`, `Circle`, `Path`, `Line`, and your own components.

A widget that returns only content gets a `<Pill>` around it, so this works too:

```tsx
export default () => "hello";
```

## Placing a widget

`at` is where a window starts: `top-left`, `top`, `top-right`, `left`, `center`, `right`, `bottom-left`, `bottom`, `bottom-right`, `notch`, or `[x, y]` from the top left of the screen in points or percent (`at={[40, "50%"]}`). `marginX` and `marginY` set the distance from the edge.

To move it by hand:

1. Run `quickzsh edit`. Everything you can move gets a dashed outline, and the one under your pointer turns solid.
2. Drag it. It snaps to the middle and edges of the screen, to other windows, and to the outline that marks its original spot. The position is saved.
3. Click the banner at the bottom, or run `quickzsh edit off`. Everything is locked in place again.

`quickzsh edit reset [id]` forgets dragged positions. Changing `at`, `marginX` or `marginY` in the code also forgets the dragged position.

Two props change this for one window: `draggable` lets you drag it at any time, and `rememberPosition={false}` keeps it where the code puts it, even in edit mode. An `<Overlay>` can't be dragged; move its shapes with `x` and `y`.

Two widgets with the same `at` start on top of each other. Move one in edit mode or give it a different `at`.

## When something is wrong

A card in the bottom right names the file and the problem, and stays until you fix it. After a typo, the last working version of the widget stays on screen as well. `quickzsh logs -f` has the full error.

| Problem | Fix |
| --- | --- |
| "Hooks can only be called while a component renders" | A hook such as `useClock()` is outside the function. Write `export default () => pill(useClock().time)`, not `export default pill(useClock().time)` |
| "needs an `export default`" | Put `export default` in front of the component to show |
| The widget doesn't appear | Check `quickzsh widgets`. Names starting with `_` are ignored |
| It won't move in edit mode | It has `rememberPosition={false}`, or it is an `<Overlay>` |
| It disappears over full-screen apps | Add `showInFullscreen` |
| A command works in the terminal but not in a widget | Use the full path to the program |
| Changes don't show up | Run `quickzsh reload`, then `quickzsh restart` |

Opening `~/.config/quickzsh` in an editor with TypeScript support autocompletes positions, colors and props, and underlines typos before you save.

## Styling

Use props for one widget and `style.css` for everything:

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

[Reference](REFERENCE.md#css) lists the theme variables, selectors and properties you can use.

## Live data

Call a hook and the widget updates by itself:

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

There are hooks for the clock, battery, CPU and memory, disk, network, audio, front app, screen and appearance. [Reference](REFERENCE.md#hooks) lists what each one returns.

## Showing the output of a command

`useCommand` runs a shell command and gives you its output. The second value is how often to run it again, in milliseconds:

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

When quickzsh starts at login it doesn't read your shell profile. It finds commands in Homebrew's `/opt/homebrew/bin`, `~/.local/bin`, `~/.bun/bin`, `/usr/local/bin` and the system folders. Use a full path for anything else.

`useFile("~/notes/today.txt")` does the same for a file and updates when the file changes.

## Clicks and commands

`useState` remembers a value, `onClick` changes it, and `useControl` lets the terminal change it too:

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

Any hotkey app that can run a shell command can control a widget this way. State resets when quickzsh reloads or restarts.

## Animation

- **`enter` / `exit`:** `"fade"`, `"pop"`, `"zoom"`, `"slide-up"`, `"slide-down"`, `"slide-left"`, `"slide-right"`, or `{ opacity, scale, rotate, x, y }`.
- **`hover` / `press`:** `{ scale, background, ... }`, or `:hover` and `:active` in CSS.
- **`spring`:** `"open"`, `"close"`, `"snappy"`, `"crisp"`, `"soft"`, `"bouncy"`, `"gentle"`, `"wobbly"`, `"none"`, `{ duration, bounce }`, or `{ stiffness, damping }`. `delay` staggers it.
- **`animate`:** `"pulse"`, `"breathe"`, `"spin"`, `"float"`, `"wiggle"`, with an optional `animateDuration`.

## Drawing on the screen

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

## Without JSX

Every component has a chainable function, for plain `.ts` files (`quickzsh new hello --ts`):

```ts
import { icon, pill, useClock } from "quickzsh";

export default () => pill(icon("sparkles").color("#34d399"), useClock().time).at("top-right");
```
