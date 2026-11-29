# inline-images

A Claude Code mod that shows images right in the terminal chat: images Claude reads, writes or screenshots under their tool call, pasted images under your prompt, and pastes you have not sent yet above the prompt box. Each picture has its name, its size and an open button (`↗`).

![Three screenshots Claude read, shown as cards under the tool call](docs/images/tool-images.png)

![A pasted image previewed above the prompt box](docs/images/paste-preview.png)

## Requirements

- Claude Code 2.1.287 or later
- A terminal that speaks the kitty graphics protocol: Ghostty, kitty, or cmux
- macOS: nothing more (`sips` is built in)
- Linux: ImageMagick (`identify` and `convert`, HEIC only with its HEIC support), and `xdg-open` for the open button

Claude Code only draws pictures in terminals it recognizes by name. In cmux and other Ghostty-based terminals, turn them on in `~/.claude/settings.json` and start a new session:

```json
{ "env": { "CLAUDE_CODE_FORCE_TERMINAL_IMAGES": "1" } }
```

## Install

```
/plugin marketplace add samuelpatro/claude-code-inline-images
/plugin install inline-images@claude-code-inline-images
```

## cmux panels

In [cmux](https://cmux.com), a click on a picture or its `↗` button opens it in the pane beside Claude (a new browser split on the right when there is none) without taking focus from the terminal. Elsewhere both open it in your default image app.

![A screenshot opened in a cmux panel beside Claude](docs/images/cmux-panel.png)

## How it works

- Pasted images are read from the files Claude Code saves under `<tmp>/claude-<uid>/<project>/<session>/images/`, so they keep their full quality.
- Tool images are the image paths in a tool call's input. Each shows only under the first row that names it.
- Pictures are drawn from thumbnails at most 480 px on the long side, kept in your own cache folder: `inline-images` under `getconf DARWIN_USER_CACHE_DIR` on macOS, under `XDG_CACHE_HOME` or `~/.cache` on Linux.

Size limits are `SINGLE`, `MULTI` and `PREVIEW` at the top of `hooks/register.tsx`, in terminal cells.

## Develop

```sh
claude plugin validate .
claude plugin test .
claude --plugin-dir .
```

## License

[MIT](LICENSE)
