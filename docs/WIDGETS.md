# Widgets

A widget is one file in `~/.config/quickzsh/widgets/` that exports a component. Save it and it appears on screen.

```bash
quickzsh new christina
```

```tsx
// ~/.config/quickzsh/widgets/christina.tsx
import { Icon, Pill, Text, useClock } from "quickzsh";

function Greeting() {
  return <Text weight="semibold">hi christina</Text>;
}

export default function Christina() {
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

The filename is the widget's id: `#christina` in CSS and `quickzsh edit reset christina` in the terminal.

## Where files go

| File | What happens |
| --- | --- |
| `widgets/christina.tsx` | Appears on screen |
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

#christina {
  padding: 8px 16px;
  color: var(--accent);
}

#christina text {
  font-size: 14px;
}
```

Supported CSS: `:root` custom properties and `var(--name, fallback)`, `#id`, `.class`, tag selectors (`surface`, `pill`, `card`, `badge`, `row`, `column`, `box`, `text`, `icon`, `button`, `circle`, `path`, `line`), descendant selectors, inherited text styles (`color`, `font-size`, `font-weight`, `font-family`, `letter-spacing`), `padding`, `gap`, `background`, `linear-gradient(...)`, `border`, `border-radius`, `backdrop-filter`, `box-shadow`, `opacity`, `transform: scale(...) rotate(...)`, and `spring`.

## Live data

Call a hook and the widget updates by itself: `useClock`, `useBattery`, `useSystemStats`, `useFrontApp`, `useNetwork`, `useAudio`, `useDisk`, `useScreen`, `useAppearance`, `useFile`, `useCommand`, `useInterval`. `useState`, `useEffect`, `useMemo`, `useRef`, `useCallback` and `useContext` work as in React. `useControl` receives `quickzsh ctl <id> <command>`.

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

Every component has a chainable function, for plain `.ts` files (`quickzsh new christina --ts`):

```ts
import { icon, pill, useClock } from "quickzsh";

export default () => pill(icon("sparkles").color("accent"), useClock().time).at("top-right");
```
