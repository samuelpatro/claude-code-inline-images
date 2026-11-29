# inline-images

A Claude Code mod: all behaviour is in `hooks/register.tsx`, tests in `tests/register.test.ts`. The mod API is the `claude-code` module; `tsconfig.json` and `.claude-plugin/types/` are local and gitignored.

## Checks

Before a commit, all of these pass: `claude plugin validate .`, `claude plugin test .`, and `tsc --noEmit -p .` when the local types are there.

## Platforms

`isMac` comes from `$.session.info().platform`; every platform that is not `macos` takes the Linux path.

- macOS calls programs by absolute path (`/usr/bin/sips`, `/usr/bin/open`, `/usr/bin/getconf`).
- Linux calls them by name from PATH, so NixOS works: `identify`, `convert`, `xdg-open`, `id`, `mkdir`. `convert` over `magick` keeps ImageMagick 6 working.
- `xdg-open` runs through `$.process.spawn`: `$.process.run` kills the child, and a viewer it waits on, after 30 s.

A change to one platform's branch gets a test for that platform (the `MAC` and `LINUX` hosts in the test file).

## Security rules

- Every ImageMagick input goes through `magickInputOf`, which names the decoder from the extension (`png:/path[0]`). A file then cannot pick SVG, PostScript or another decoder by its content.
- Thumbnails live in the user's own cache folder, made with mode 700 (`cacheFolderOf`). A folder in a shared `/tmp` lets another user create it first or plant links at thumbnail names.

## Test fixtures

Tests run on macOS too, where the engine refuses image paths under `/home` (a network mount there). Fixture paths use `/var/home/...` or `/tmp/...`.
