## Summary

<!-- What changed and why? For a new window manager connector, name the WM and any required setup. -->

## Verification

<!-- Commands run (`bun test`, `swift build -c release`) and manual macOS checks. Attach a screenshot or short recording for UI/animation changes. -->

- [ ] `bun test`
- [ ] `swift build -c release` (if `Sources/` changed)

## Not in this change

<!-- Optional: follow-ups or intentional scope boundaries. -->

## Checklist

- [ ] PR title follows Conventional Commits (`feat(wm): ...`, `fix(surface): ...`, `docs: ...`)
- [ ] Added an entry under `## Unreleased` in `CHANGELOG.md` (for user-facing changes)
- [ ] No secrets, `.env` files, or personal `/Users/...` paths committed
- [ ] If adding a WM connector: stays inert when the WM is not installed, cleans up on last unsubscribe, and includes tests in `runtime/wm.test.ts`
