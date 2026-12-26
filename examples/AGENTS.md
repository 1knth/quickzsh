# QuickZsh config

This folder is a live QuickZsh setup. QuickZsh draws bars and widgets on macOS from the `.tsx` files here, and saving a file updates the screen. There is nothing to build or install.

- `themes/<name>/index.tsx`, or `themes/<name>.tsx`: one theme each. Export the component as default, plus an optional `summary` string for the theme picker.
- `widgets/<name>.tsx`: one widget each, shown in every theme.
- `style.css`: colors and spacing shared by everything.
- `shell.tsx`: the entry point. Themes and widgets load without being listed here.

## Making a change

- **New theme:** add a new folder or file in `themes/`. Copy the closest shipped theme if it helps. Leave the existing themes as they are unless asked to change them.
- **Preview it:** `quickzsh theme <name>` switches to it.
- **Check it:** `quickzsh status` lists the windows on screen with their sizes. `quickzsh logs` shows errors.
- **Undo it:** delete the file or folder.

## Rules

- Import from `quickzsh`, never `react`. Hooks such as `useState` and `useEffect` also come from `quickzsh`.
- This is not a web page. Use `Surface` for a window and `Row`, `Column`, `Stack`, `Box`, `Text`, `Icon`, `Button` and `Image` inside it. There is no `<div>`.
- A `Row` puts items at the top. Give it the bar's `height` and `align="center"`.
- Colors are `#rrggbb` or `#rrggbbaa`. `Icon` names are SF Symbols.
- `useWindowManager()` gives workspaces when a window manager such as Ring is running. Check `connected` and keep the theme useful without one.
- Do not install packages.

## Reference

Read these before guessing a prop or hook:

- `/Applications/QuickZsh.app/Contents/Resources/docs/REFERENCE.md`: every component, prop, hook and command
- `/Applications/QuickZsh.app/Contents/Resources/docs/WIDGETS.md`: layout, styling and animation
- `/Applications/QuickZsh.app/Contents/Resources/docs/GETTING_STARTED.md`: how the folder works
