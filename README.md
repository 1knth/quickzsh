# quickzsh

Build status bars, notch islands and desktop widgets for macOS by writing small React-style `.tsx` files. Save a file and your screen updates.

Widgets are drawn with native AppKit and Core Animation. There is no web view, build step or `node_modules` folder.

## Install

You need macOS 14 or later, the Xcode Command Line Tools (`xcode-select --install`) and [Bun](https://bun.sh).

```bash
./scripts/install.sh
quickzsh init
quickzsh reload
```

- `install.sh` builds `/Applications/QuickZsh.app`, links the `quickzsh` command into `~/.local/bin`, and starts quickzsh now and at every login. Pass `--no-service` to skip the login item.
- `quickzsh init` creates your config in `~/.config/quickzsh/`. It never overwrites a file you already have.

If your terminal can't find `quickzsh`, add `~/.local/bin` to your `PATH`.

## Make your first widget

```bash
quickzsh new hello
```

A clock appears at the top right of your screen. Open `~/.config/quickzsh/widgets/hello.tsx`, replace its contents with this, and save:

```tsx
import { Icon, Pill, useBattery, useClock } from "quickzsh";

export default function Hello() {
  const { time } = useClock();
  const { percent } = useBattery();
  return (
    <Pill at="top-right">
      <Icon name="heart.fill" size={12} color="#f472b6" />
      {time}
      {percent}%
    </Pill>
  );
}
```

To move it, run `quickzsh edit`, drag it, then run `quickzsh edit off`. To remove it, delete the file.

## Everyday commands

| Command | What it does |
| --- | --- |
| `quickzsh new <name>` | Create a widget |
| `quickzsh widgets` | List your widgets |
| `quickzsh edit` | Turn dragging on or off |
| `quickzsh status` | Show what is running and on screen |
| `quickzsh logs -f` | Follow the log, including full error messages |
| `quickzsh reload` | Reload your config |
| `quickzsh restart` | Restart quickzsh |
| `quickzsh stop` | Stop it until you run `quickzsh start` or log in again |

## Documentation

- [Widgets](docs/WIDGETS.md): write, place, style and animate widgets, and fix common problems.
- [Notch island](docs/NOTCH_ISLAND.md): set up music, weather and timers around the notch, and add your own tab.
- [Reference](docs/REFERENCE.md): every command, component, prop, hook and CSS property.
- [Architecture](docs/ARCHITECTURE.md): how quickzsh works inside.

## Uninstall

```bash
quickzsh stop
quickzsh service uninstall
rm -r /Applications/QuickZsh.app
rm ~/.local/bin/quickzsh
```

Your config stays in `~/.config/quickzsh/`.

## Working on quickzsh

Run a build from this repo without installing it. Only one copy can run at a time, so stop the installed one first:

```bash
quickzsh stop
swift build -c release
.build/release/quickzsh run examples/shell.tsx
```

`examples/custom-shell.tsx` is a smaller example with a hand-built notch bar. Run the runtime tests with `cd runtime && bun test`.
