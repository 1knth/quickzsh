---
name: quickzsh
description: Make and change QuickZsh themes, menu bars, docks, notch islands and desktop widgets on macOS. Use when the user asks for a new theme or bar, a widget, a color or layout change, or help with anything in ~/.config/quickzsh.
---

# QuickZsh

QuickZsh draws bars and widgets on macOS from the `.tsx` files in `~/.config/quickzsh`. Saving a file updates the screen. There is nothing to build or install.

- `themes/<name>/index.tsx`, or `themes/<name>.tsx`: one theme each. Export the component as default, plus an optional `summary` string for the theme picker.
- `widgets/<name>.tsx`: one widget each, shown in every theme.
- `style.css`: colors and spacing shared by everything.
- `shell.tsx`: the entry point. Themes and widgets load without being listed here.

## Making a change

1. Read the file you are changing, or the shipped theme closest to what was asked, and the parts of the reference you need.
2. Write it. A new theme gets its own file or folder in `themes/`. Leave the other themes as they are unless asked.
3. Run `quickzsh theme <name>` to switch to a new theme.
4. Run `quickzsh status` to see the windows on screen with their sizes, and `quickzsh logs` for errors. Fix any before you say it is done.

To undo a new theme or widget, delete its file or folder.

## Rules

### Platform and layout
- Import from `quickzsh`, never `react`. Hooks such as `useState` and `useEffect` also come from `quickzsh`.
- This is not a web page. Use `Surface` for a window and `Row`, `Column`, `Stack`, `Box`, `Text`, `Icon`, `Button` and `Image` inside it. There is no `<div>`.
- A `Row` puts items at the top. Give it the bar's `height` and `align="center"`.
- Colors are `#rrggbb` or `#rrggbbaa`. `Icon` names are SF Symbols.
- `useWindowManager()` gives workspaces when a window manager such as Ring, AeroSpace, or yabai is running. Check `connected` and keep the theme useful without one.
- Each theme stands on its own. Copy what you need from another theme into the new one instead of importing it.
- Do not install packages.

### Performance
- Use `useClock(60_000)` when a clock only shows hours and minutes; use `useClock(1000)` only when showing seconds (or `useClock(showSeconds ? 1000 : 60_000)`).
- Pause inactive timers with `useInterval(fn, active ? ms : null)` instead of returning early inside a running interval.
- Keep polling or helper hooks (`useControls`, `useSystemStats`, `useDisk`, `useMedia`, `useBluetooth`, `useBusyApps`, `useNetworkAddresses`, `useBatteryHealth`) inside the popover or small child component that displays them, so native monitors and helper processes only run while mounted and fast updates don't re-render the whole bar.
- Prefer built-in native hooks (`useControls`, `useAudio`, `useBattery`, `useNetwork`, `useFrontApp`, `useWindows`, `useMedia`) and actions (`setSwitch`, `setLevel`, `setAudioOutput`, `power`) over shelling out with `useCommand`. When the user asks for extra macOS data not covered by a built-in hook, query the CLI tool directly with `useCommand` (omit `intervalMs` for one-shot commands or pick a slow cadence). Note that macOS gates Wi-Fi SSID behind Location Services, so `useNetwork` and `useControls` intentionally omit it.
- Use `hover` and `press` props (or CSS `:hover` / `:active`) for visual hover styles instead of `useState`, so transitions animate natively with no JS re-render.

### Structure and readability
- For multi-part themes, put the palette (`colors`), optional `summary`, and root component in `themes/<name>/index.tsx`, and split each surface or popover into its own small file under `components/`. Do not add a hand-coded `preview` export unless asked; picker thumbnails are captured automatically.
- For app search or other typing, use `useTextInput(text, setText)` inside a popup, and `usePopup()` to track which popup is open. Working menus to copy are in `themes/*/components/menus/`.
- Name shared layout constants (`HEIGHT`, `GAP`, `PADDING`) at the top of a file so bar height, inner `Row` height, and `useReservedBottom(...)` / `useReservedSpace({ top, bottom, left, right })` stay in sync.
- Keep JSX flat with small local helper components and early returns, give mapped items stable `key`s (name, id, or pid rather than index), and add `tabular` to `Text` showing changing numbers.

## Reference

Read these before guessing a prop or hook. They are in `/Applications/QuickZsh.app/Contents/Resources/docs/`, or at https://github.com/1knth/quickzsh/tree/main/docs if the app is somewhere else.

- `REFERENCE.md`: every component, prop, hook and command
- `WIDGETS.md`: layout, writing fast readable components, styling and animation
- `GETTING_STARTED.md`: how the folder works, and connecting a window manager
