# Reference

Sizes are in points, angles in degrees and times in seconds unless a table says otherwise. For a guided introduction, start with [Widgets](WIDGETS.md).

- [Commands](#commands)
- [Windows](#windows)
- [Content](#content)
- [Style props](#style-props)
- [Colors](#colors)
- [Hooks](#hooks)
- [CSS](#css)
- [Chainable functions](#chainable-functions)
- [Environment variables](#environment-variables)

## Commands

| Command | What it does |
| --- | --- |
| `quickzsh start [shell.tsx]` | Start in the background |
| `quickzsh stop` | Stop |
| `quickzsh restart [shell.tsx]` | Stop, then start |
| `quickzsh run [shell.tsx]` | Run in this terminal until you press Control-C |
| `quickzsh reload` | Reload the config |
| `quickzsh init [dir]` | Create a starter config, keeping existing files |
| `quickzsh config` | Print the config folder |
| `quickzsh new <name>` | Create `widgets/<name>.tsx`. `--ts` creates a file without JSX; `--overlay` creates a full-screen drawing |
| `quickzsh widgets` | List widget files as `active`, `disabled` (starts with `_`) or `empty` |
| `quickzsh edit [on\|off]` | Turn dragging on or off |
| `quickzsh edit reset [id]` | Forget one dragged position, or all of them |
| `quickzsh status` | Show the process, the config file and every window |
| `quickzsh list` | List windows |
| `quickzsh ctl <id> <command...>` | Send a command to a [`useControl`](#control) handler |
| `quickzsh logs [-f]` | Show the last 80 log lines; `-f` keeps following |
| `quickzsh service install [shell.tsx]` | Start at login |
| `quickzsh service uninstall` | Stop starting at login |
| `quickzsh service status` | Show whether the login item is installed and running |

The log is `~/Library/Logs/quickzsh.log`.

## Windows

`Pill`, `Card`, `Surface` and `Overlay` accept these props:

| Prop | Default | Meaning |
| --- | --- | --- |
| `id` | The widget's filename | Name used by CSS, `ctl` and `edit reset` |
| `at` | `"top-right"` | A named position or `[x, y]` |
| `marginX`, `marginY` | `16` | Distance from the screen edge |
| `width`, `height` | Fits the content | Fixed size. `width` also takes a share of the screen, such as `"100%"` |
| `screen` | `"main"` | `"main"`, `"builtin"` or `"all"` |
| `level` | `"floating"` | Stacking order, from lowest: `"desktop"`, `"normal"`, `"floating"`, `"popover"`, `"status"`, `"above-menu"`, `"menu"`, `"overlay"` |
| `showInFullscreen` | `true` only for `"above-menu"` and `"overlay"` | Stay visible over full-screen apps |
| `clickThrough` | `false` | `true` lets all clicks pass through; `"auto"` only passes clicks on transparent areas |
| `onClickOutside` | | Runs when you click anywhere outside the window |
| `draggable` | `false` | Allow dragging outside edit mode |
| `rememberPosition` | `true` | `false` stops the window moving in edit mode |
| `glass` | | `true`, `false` or a material: `"hud"`, `"popover"`, `"sidebar"`, `"menu"`, `"under-window"`, `"sheet"`, `"header"` |
| `appearance` | | Force `"dark"` or `"light"` |
| `shadow` | | Show a window shadow |
| `suppressMenuBar` | `false` | Hide the macOS menu bar behind the window |

They also accept `padding`, `gap`, `align`, `justify`, `background`, `gradient`, `radius`, `borderColor`, `borderWidth`, `opacity`, `spring`, `enter` and `exit` from [Style props](#style-props).

- **`Pill`** and **`Card`** add glass, a border, a shadow, padding and rounded corners. They also accept text styles, `hover`, `press`, `animate` and mouse events.
- **`Card`** adds `title`, `subtitle`, `icon` and `accent`.
- **`Surface`** has no padding or glass until you add it.
- **`Overlay`** covers the screen and lets clicks through. Set `clickThrough="auto"` if it contains buttons.

If one widget file returns several windows without an `id`, the first uses the filename and the rest add `-2`, `-3` and so on.

## Content

| Component | Props |
| --- | --- |
| `Row`, `Column` | Children side by side or stacked vertically |
| `Stack` | Children on top of each other, centered |
| `Box` | One child with a background, border or fixed size. Use `Row`, `Column` or `Stack` for several children |
| `Spacer` | Fills the free space, or takes a fixed `width` or `height` |
| `Text` | `size`, `weight`, `color`, `font`, `letterSpacing`, `textAlign`, `maxLines`, `tabular` (digits of equal width), `monospace` |
| `Marquee` | Same as `Text`; scrolls when the text doesn't fit |
| `Icon` | `name` (an [SF Symbols](https://developer.apple.com/sf-symbols/) name), `size`, `weight`, `color` |
| `Image` | `src` (a web address or file path; `~/` works), `width`, `height`. Default size 48 × 48 |
| `Button` | `label` or text inside it, `icon`, `onClick`, `active`, `tint`, `size`, `diameter` |
| `Slider` | `value` from 0 to 1, `onChange` while dragging, `onCommit` on release, `fillColor`, `trackColor`, `baseHeight`, `hoverHeight`, `knobSize`, `showKnobOnHover` |
| `Segmented` | `icons`, `value` (the selected index), `onChange(index)`, `fillColor`, `tint` |
| `Equalizer` | `playing`, `color` |
| `Badge` | `icon`, `color`, and content |
| `Ring` | `value` from 0 to 1, `size`, `color`, `trackColor`, `strokeWidth`, `label`, `labelSize` |
| `Bar` | `value` from 0 to 1, `width`, `height`, `color`, `trackColor` |
| `Circle` | `size`, `fill`, `stroke`, `strokeWidth`, `progress` from 0 to 1, `trackColor`, `dash` |
| `Path` | `d` (SVG path data), `viewBox`, `size`, `fill`, `stroke`, `strokeWidth`, `lineCap`, `lineJoin`, `dash`, `strokeStart`, `strokeEnd` |
| `Line` | `x1`, `y1`, `x2`, `y2`, `stroke`, `strokeWidth`, `lineCap`, `dash` |

Font weights are `"ultralight"`, `"thin"`, `"light"`, `"regular"`, `"medium"`, `"semibold"`, `"bold"` and `"heavy"`.

## Style props

All content components accept these.

| Group | Props |
| --- | --- |
| Size | `width`, `height`, `minWidth`, `maxWidth`, `minHeight`, `maxHeight`, `flex` |
| Spacing | `padding`, `paddingX`, `paddingY`, `paddingTop`, `paddingRight`, `paddingBottom`, `paddingLeft`, `gap` |
| Alignment | `align`: `"start"`, `"center"`, `"end"`, `"stretch"`. `justify`: `"start"`, `"center"`, `"end"`, `"between"`, `"around"` |
| Exact position | `x`, `y`; or `position="absolute"` with `top`, `right`, `bottom`, `left` |
| Look | `background`, `gradient` (a list of colors), `gradientDirection`, `borderColor`, `borderWidth`, `radius`, `earRadius` (curved top corners like the notch), `opacity`, `scale`, `rotation`, `clip` |
| Shadow | `shadow`, `shadowColor`, `shadowRadius`, `shadowOpacity`, `shadowOffsetY` |
| Motion | `spring`, `delay`, `enter`, `exit`, `hover`, `press`, `animate`, `animateDuration`. See [Animation](WIDGETS.md#animation) |
| Mouse | `onClick`, `onRightClick`, `onScroll(deltaY)`, `onHoverStart`, `onHoverEnd`, `cursor` |
| Names | `id`, `className` |

Short forms: `p`, `px`, `py`, `w`, `h`, `bg`, `r` and `class`.

## Colors

Use `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgba(r, g, b, a)` or one of these names:

| Name | Color |
| --- | --- |
| `primary`, `dim`, `faint` | Off-white at full, 56% and 30% strength |
| `surface`, `track`, `rim` | White at 10%, 18% and 11%, for backgrounds, tracks and borders |
| `ink` | Near-black, for text on light backgrounds |
| `notch`, `black`, `white`, `clear` | As named |
| `accent` | A fixed green |

The name `accent` doesn't follow `--accent` in `style.css`. To use your theme color, write `var(--accent)` in CSS or `getThemeVar("--accent")` in a component.

## Hooks

Call hooks inside a component, never at the top level of a file.

### Live data

| Hook | Returns |
| --- | --- |
| `useClock(intervalMs = 1000)` | `time`, `timeWithSeconds`, `weekday`, `date`, `now` (a `Date`) |
| `useBattery()` | `percent`, `charging`, `pluggedIn`, `lowPowerMode`, `hasBattery` |
| `useSystemStats()` | `cpu` and `memoryPercent` from 0 to 100, `memoryUsedGB`, `memoryTotalGB` |
| `useDisk()` | `freeGB`, `usedGB`, `totalGB`, `usedPercent`, `path` |
| `useNetwork()` | `connected`, `interfaceType`, `interfaceName`, `ip`, `isExpensive`, `isConstrained` |
| `useAudio()` | `volume` from 0 to 100, `muted`, `deviceName` |
| `useFrontApp()` | `name`, `bundleId` |
| `useAppearance()` | `dark`, `accentColor` |
| `useScreen()` | `width`, `height`, `visibleWidth`, `visibleHeight`, `scale`, `hasNotch`, `notchWidth`, `notchHeight`, `notchCenterX`, `menuBarHeight`, `displays` |

`Ring` and `Bar` expect 0 to 1, so divide percentages by 100: `<Ring value={cpu / 100} />`.

### Files and commands

| Hook | Returns |
| --- | --- |
| `useFile(path)` | `content`, `exists`, `error`. Updates when the file changes |
| `useCommand(command, intervalMs?)` | `stdout`, `stderr`, `exitCode`, `loading`, `refresh()`. Runs once if you leave out the interval |

### State

`useState`, `useEffect`, `useMemo`, `useCallback`, `useRef`, `createContext` and `useContext` work as in React. `useInterval(callback, intervalMs)` repeats a function.

### Control

`useControl(id, handler)` receives the words after `quickzsh ctl <id>` as a list. Text you return is printed in the terminal. Handlers must reply within 1.5 seconds.

## CSS

`~/.config/quickzsh/style.css` applies to everything. Props set in a component override it.

### Theme variables

`Pill`, `Card`, `Ring`, `Bar` and `Badge` read these from `:root`:

| Variable | Default | Used for |
| --- | --- | --- |
| `--accent` | `#34d399` | Rings, bars, badges and card icons |
| `--glass` | `hud` | Background material |
| `--border` | `#ffffff1c` | Border color |
| `--radius` | `16px` | Corner radius |
| `--gap` | `8px` | Space between children |
| `--pill-px`, `--pill-py` | `12px`, `7px` | Pill padding |
| `--card-pad` | `14px` | Card padding |

You can add your own variables and read them with `var(--name, fallback)`.

### Selectors

`#id`, `.class`, tags (`surface`, `pill`, `card`, `badge`, `row`, `column`, `box`, `text`, `icon`, `button`, `circle`, `path`, `line`), nested selectors such as `#hello text`, and `:hover` and `:active`.

### Properties

| Group | Properties |
| --- | --- |
| Size | `width`, `height`, `min-width`, `max-width`, `min-height`, `max-height`, `flex` |
| Spacing | `padding` (1, 2 or 4 values), `padding-top` and the other sides, `padding-x`, `padding-y`, `gap` |
| Alignment | `align-items`, `justify-content` |
| Position in a window | `position`, `top`, `right`, `bottom`, `left`, `x`, `y` |
| Look | `background`, `linear-gradient(...)`, `border`, `border-color`, `border-width`, `border-radius`, `opacity`, `overflow`, `box-shadow`, `backdrop-filter`, `transform`, `fill`, `stroke`, `stroke-width` |
| Text | `color`, `font-size`, `font-weight`, `font-family`, `letter-spacing`, `text-align` |
| Motion | `spring`, `enter`, `exit`, `delay`, `animate`, `animate-duration` |
| Windows | `anchor`, `screen`, `margin-x`, `margin-y`, `level`, `show-in-fullscreen`, `click-through`, `draggable`, `remember-position`, `appearance` |

`box-shadow` only turns the shadow on or off. `backdrop-filter: blur(...)` always uses the `hud` material; write a material name to choose another.

## Chainable functions

For files without JSX: `pill`, `card`, `surface`, `overlay`, `row`, `col`, `stack`, `box`, `spacer`, `text`, `marquee`, `icon`, `btn`, `iconBtn`, `ring`, `bar`, `badge`, `circle`, `path`, `line`, `img`, `equalizer`, `slider` and `fragment`.

Most props are methods with the same name. The main differences are `cls` for `className`, `bg` for `background`, `pad` for `padding`, `margin` for `marginX` and `marginY`, `rotate` for `rotation`, and `keyed` for `key`.

## Environment variables

| Variable | Use |
| --- | --- |
| `QUICKZSH_CONFIG` | Path to a different `shell.tsx` |
| `QUICKZSH_BUN` | Path to `bun` if it isn't found |
| `QUICKZSH_RUNTIME` | Path to a different `runtime/` folder |
| `QUICKZSH_SIGN_IDENTITY` | Code signing identity for `install.sh` |

The login item doesn't see variables from your terminal. To use another config there, run `quickzsh service install path/to/shell.tsx`.
