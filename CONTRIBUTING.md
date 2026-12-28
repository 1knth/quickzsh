# Contributing to quickzsh

Thanks for contributing to `quickzsh`. Keep pull requests small, focused, and easy to read.

## Development setup

Requires **macOS 14+**, **Xcode Command Line Tools**, and **[Bun](https://bun.sh)**.

```bash
quickzsh stop
swift build -c release
bun test
.build/release/quickzsh run examples/shell.tsx
```

If you changed Swift host code or files under `runtime/`, rebuild and install locally before verifying on your desktop:

```bash
./scripts/install.sh
```

## Adding a window manager connector

`quickzsh` ships built-in connectors for [ring-wm](https://github.com/1knth/ring-wm), [AeroSpace](https://github.com/nikitabobko/AeroSpace), and [yabai](https://github.com/koekeishiya/yabai) under `runtime/wm/` and exposes a window-manager-agnostic `useWindowManager()` hook to themes and widgets. Adding support for another macOS window manager is a small, self-contained PR:

1. **Create `runtime/wm/<name>.ts`** using `createWindowManager(wm, read, actions)` with `run()` / `json()` from `runtime/wm/connect.ts` (see `runtime/wm/aerospace.ts` and `runtime/wm/yabai.ts`), or implement `WindowManagerConnector` directly from `runtime/wm/types.ts` for custom socket protocols:
   - `wm`: `{ name, id?, binary?, pollMs?, watch? }` (`id` defaults from `name`, `binary` defaults from `id`, and availability checks never spawn processes or start timers).
   - `read()`: returns `{ workspaces, tabs, mode, fullscreen, layout, shortcuts }` (fields default sensibly; returning `null` or throwing marks the WM disconnected).
   - `actions`: `focusWorkspace(name)` plus optional `cycleWorkspace(direction)`, `setSpace(top, bottom)`, `leaveMode()`, `focusTab(id)`, `cycleTab(direction)`, `focusWindow(id)`, `setLayout(layout)`, `toggleFullscreen()`.
2. **Register it in `runtime/wm/index.ts`** in the `connectors` array and re-export the connector.
3. **Add tests in `runtime/wm.test.ts`** covering:
   - Staying completely inert when `isAvailable()` is `false` (no sockets, timers, or spawned processes).
   - Parsing workspace/mode state and dispatching actions.
   - Cleaning up sockets, listeners, and timers when the last subscriber unmounts.
4. **Document any WM-specific setup** in [docs/REFERENCE.md](docs/REFERENCE.md#window-manager-connectors) and add a line to [CHANGELOG.md](CHANGELOG.md).

**Rules for WM connectors:**
- Never bundle third-party binaries or window managers inside `quickzsh`.
- Connectors must degrade cleanly when the WM is not installed or not running.
- Never require extra `node_modules` dependencies; use Bun and Node built-ins only.

## Pull request conventions

### Titles & commits

Use [Conventional Commits](https://www.conventionalcommits.org/) stating the resulting behavior:

- `feat(wm): add aerospace window manager connector`
- `fix(surface): keep outer layer transparent during enter and exit animations`
- `perf(engine): skip relayout on visual-only patches`
- `docs: document window manager connector setup`

Keep one logical change per PR targeting `main`. Avoid drive-by refactors or unrelated formatting edits.

### PR description

Fill out `.github/PULL_REQUEST_TEMPLATE.md` clearly:

- **Summary:** What changed and why.
- **Verification:** Commands run (`bun test`, `swift build -c release`) and what was checked on macOS. Include a screenshot or short screen recording for visual or animation changes.
- **Not in this change:** Call out follow-ups or intentional limits so reviewers know the boundary.

### Changelog

Add a concise bullet under `## Unreleased` in [CHANGELOG.md](CHANGELOG.md) for any user-facing feature, fix, or breaking change. Skip it for internal refactors or test-only PRs.

### Code expectations

- Keep code readable on its own; avoid redundant comments.
- Validate inputs at system boundaries (CLI args, config, IPC sockets, external APIs).
- Never commit secrets, `.env` files, personal home paths (`/Users/...`), or large binaries.
- Run `bun test` before opening a PR (and `swift build -c release` whenever Swift files under `Sources/` change).
