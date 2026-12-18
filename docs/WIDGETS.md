# Building Widgets, Styling with CSS & Fluent Builder

Write widgets in **whichever style feels cleanest** — pure `.ts` SwiftUI-style fluent chaining, minimal JSX, or zero-prop semantic widgets styled globally from `style.css`.

Drop any `.ts` or `.tsx` file into `$(quickzsh config)/widgets/` (default `~/.config/quickzsh/widgets/`) and export a default component, element, or array of elements. Saving any `.ts`, `.tsx`, or `.css` file hot-reloads in ~30ms.

Run `quickzsh new clock` (JSX), `quickzsh new clock --ts` (fluent `.ts`), or `quickzsh new hud --overlay` to scaffold a widget immediately.

---

## 1. SwiftUI-Style Fluent Builder (Zero JSX, Pure `.ts`)

Type `.` and autocomplete every modifier — no angle brackets, no closing tags, no prop clutter:

```ts
// ~/.config/quickzsh/widgets/system.ts
import { pill, icon, ring, useFrontApp, useBattery, useSystemStats } from "quickzsh";

export default () =>
  pill(
    icon("sparkles").color("#34d399"),
    useFrontApp().name || "Desktop",
    ring(useBattery().percent / 100).size(18),
    `CPU ${useSystemStats().cpu}%`,
  ).at("bottom-left");
```

---

## 2. Clean Semantic Widgets + Hot-Reloading `style.css`

Keep widgets tiny with zero style props, and control your whole desktop theme from `~/.config/quickzsh/style.css`:

```tsx
// ~/.config/quickzsh/widgets/clock.tsx
import { Pill, useClock } from "quickzsh";
export default () => <Pill id="clock" at="top-right">{useClock().time}</Pill>;
```

```css
/* ~/.config/quickzsh/style.css */
:root {
  --accent: #38bdf8;
  --glass: hud;
  --radius: 16px;
  --border: #ffffff1c;
}

#clock {
  padding: 8px 16px;
  border-radius: 20px;
  color: var(--accent);
}

#clock text {
  font-size: 14px;
  font-weight: 600;
}
```

Supported CSS: `:root` custom properties + `var(--name, fallback)`, `#id`, `.class`, tag selectors (`surface`, `pill`, `card`, `badge`, `row`, `column`, `box`, `text`, `icon`, `button`, `circle`, `path`, `line`), descendant selectors (`#clock text`, `.card .badge`), inherited text styles (`color`, `font-size`, `font-weight`, `font-family`, `letter-spacing`), `padding`, `gap`, `background` / `linear-gradient(...)`, `border`, `border-radius`, `backdrop-filter` / `blur`, `box-shadow`, `opacity`, `transform: scale(...) rotate(...)`, and `spring`.

---

## 3. On-Screen Visual Edit Mode (`quickzsh edit`)

Stop guessing `(x, y)` coordinates:

```bash
quickzsh edit             # toggle edit mode (dashed outline + drag ANY widget anywhere)
quickzsh edit off         # lock positions (or click the bottom Edit Mode banner)
quickzsh edit reset       # reset all saved positions (or: quickzsh edit reset <id>)
```

Dragged positions persist in `~/Library/Application Support/quickzsh/positions.json` across reloads and restarts, and automatically clamp on-screen if monitors change.

---

## 4. Draw Anywhere on Screen (`<Overlay>` / `overlay()`)

```ts
import { overlay, ring, path, line } from "quickzsh";

export default overlay(
  ring(0.78, "78%").x(80).y(90).size(56),
  line(80, 160, 220, 160).stroke("#ffffff44", 1.5).dash([4, 4]),
  path("M 0 24 Q 35 0 70 18 T 140 8").x(80).y(175).stroke("#60a5fa", 2.5).lineCap("round"),
);
```

---

## 5. 120Hz Native Animations (Zero IPC)

- **Enter & Exit Presence (`enter` / `exit`):** Presets (`"fade"`, `"pop"`, `"zoom"`, `"slide-up"`, `"slide-down"`, `"slide-left"`, `"slide-right"`) or custom `{ opacity, scale, rotate, x, y }` on any node OR `<Surface>`/`pill()`. Unmounted nodes finish their exit spring before removal; re-mounting mid-exit reclaims live momentum.
- **Zero-IPC Interactive States (`hover` / `press` & CSS `:hover` / `:active`):** Runs directly in Swift on Core Animation at 120Hz with RK4 color, radius, scale, offset, and rotation springs — zero round-trip to Bun:
  ```css
  .chip { background: #ffffff14; spring: bouncy; }
  .chip:hover { transform: scale(1.08) translateY(-2px); background: #ffffff28; }
  .chip:active { transform: scale(0.94); }
  ```
- **Custom Springs (`spring`):** Presets (`"open"`, `"close"`, `"snappy"`, `"crisp"`, `"soft"`, `"bouncy"`, `"gentle"`, `"wobbly"`, `"none"`), SwiftUI-style `{ duration: 0.45, bounce: 0.35 }`, or raw `{ stiffness, damping }`, plus staggered `delay` (seconds / `ms` in CSS).
- **Native Ambient Loops (`animate`):** `"pulse"`, `"breathe"`, `"spin"`, `"float"`, `"wiggle"` with optional `animateDuration` (0% Bun CPU).

## 6. Quick Reference

- **Kit:** `<Pill>`/`pill()`, `<Card>`/`card()`, `<Ring>`/`ring()`, `<Bar>`/`bar()`, `<Badge>`/`badge()`, `<Overlay>`/`overlay()`.
- **Primitives:** `surface`, `row`, `col`, `stack`, `box`, `spacer`, `text`, `marquee`, `icon`, `btn`, `iconBtn`, `slider`, `equalizer`, `img`, `circle`, `path`, `line`.
- **Native & utility hooks (0% CPU when unused):** `useScreen`, `useFrontApp`, `useBattery`, `useSystemStats`, `useDisk`, `useNetwork`, `useAudio`, `useAppearance`, `useFile`, `useClock`, `useCommand`, `useInterval`, `createContext`, `useContext`, `useState`, `useEffect`, `useMemo`, `useRef`, `useCallback`, `useControl`.
- **CLI:** `quickzsh new <name> [--ts|--overlay]`, `quickzsh widgets`, `quickzsh edit [on|off|reset [id]]`, `quickzsh config`, `quickzsh status`, `quickzsh logs -f`.
