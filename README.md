# inline-images

A Claude Code mod that shows images right in the terminal chat.

![Three screenshots Claude read, shown as cards under the tool call](docs/images/tool-images.png)

- **Images Claude works on** (a file it reads or writes, a screenshot a command saves) show under that tool call. A collapsed group like `Read 3 files` shows them side by side.
- **Pasted images** show under the prompt that carried them, in place of a bare `[Image #N]`.
- **While you type**, images you pasted but have not sent yet show above the prompt box.
- **cmux panels**: click a picture and it opens in the panel beside Claude.

Each picture sits in a thin frame with its name, its size and an open button (`↗`), which hands it to your default image app.

## Demo

A pasted image above the prompt box, before you send it:

![A pasted image previewed above the prompt box](docs/images/paste-preview.png)

The same image under the prompt once it is sent:

![A pasted image shown under the prompt that carried it](docs/images/pasted-image.png)

## cmux panels

In [cmux](https://cmux.com), a click on a picture opens it in the panel beside Claude, without taking focus from the terminal. The mod uses the workspace's other pane, or makes a browser split on the right when there is none, and later clicks reuse it. Outside cmux a click opens the picture in your default image app.

![A screenshot opened in a cmux panel beside Claude](docs/images/cmux-panel.png)

## Requirements

- Claude Code 2.1.287 or later (mods are on by default)
- macOS: images are sized and converted with the built-in `sips`
- Linux: ImageMagick (`identify` and `convert`, HEIC only with its HEIC support installed), and `xdg-open` for the open button
- A terminal that speaks the kitty graphics protocol: Ghostty, kitty, or cmux

Claude Code only draws pictures in terminals it recognizes by name. In cmux (and other Ghostty-based terminals) turn them on in `~/.claude/settings.json`, then start a new session:

```json
{ "env": { "CLAUDE_CODE_FORCE_TERMINAL_IMAGES": "1" } }
```

Without it, each picture shows its alt text, such as `[#3]`.

## Install

In Claude Code:

```
/plugin marketplace add samuelpatro/claude-code-inline-images
/plugin install inline-images@claude-code-inline-images
```

Or load a clone for one session:

```sh
git clone https://github.com/samuelpatro/claude-code-inline-images.git
claude --plugin-dir ./claude-code-inline-images
```

## How it works

- Claude Code saves every pasted image as `<tmp>/claude-<uid>/<project>/<session>/images/<n>.png` (`<tmp>` is `/private/tmp` on macOS, `CLAUDE_CODE_TMPDIR`, `TMPDIR` or `/tmp` on Linux). The mod reads those files, so pasted images keep their full quality.
- The mod checks that folder twice a second for images newer than the last one you sent, and shows them above the prompt box. Mods do not hear prompt box edits in every session, so a timer is the reliable way.
- Tool images are found by any image path in a tool call's input (`.png`, `.jpg`, `.gif`, `.webp`, `.heic`, `.tiff`, `.bmp`). An image shows only under the first row that names it.
- Every picture is drawn from a copy at most 480 px on its long side, made once with `sips` (ImageMagick on Linux) and kept in your own cache folder, `inline-images` under `getconf DARWIN_USER_CACHE_DIR` on macOS and under `XDG_CACHE_HOME` or `~/.cache` on Linux. ImageMagick is told each file's format by its extension, so an SVG or PostScript file saved under an image name never reaches those decoders. The terminal never has to scale a full-size screenshot while you scroll.
- Drawing stays cheap: a tool call's input is searched for image paths once, not on every redraw, the images of one tool call are measured in a single `sips` or `identify` run, and thumbnails are made a few at a time in the background.
- After `/clear`, an image Claude opens again shows again.

Size limits are the `SINGLE`, `MULTI` and `PREVIEW` values at the top of `hooks/register.tsx`, in terminal cells.

## Develop

```sh
claude plugin validate .
claude plugin test .
claude --plugin-dir .
```

## License

[MIT](LICENSE)
