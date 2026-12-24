import type { Args, On, RenderElement, RenderInput } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const CMUX = '/Applications/cmux.app/Contents/Resources/bin/cmux'

/** The machine the mod runs on; `missing` names a program that is not installed. */
type Host = { platform: 'macos' | 'linux'; root: string; uid: string; tmpdir?: string; home?: string; missing?: string; lonePane?: boolean }

const MAC: Host = { platform: 'macos', root: '/private/tmp/claude-501', uid: '501' }
// TMPDIR as libpam-tmpdir sets it, with the trailing slash it may carry. HOME as
// Fedora Atomic has it: macOS, where the tests may run, mounts /home from the network.
const LINUX: Host = { platform: 'linux', root: '/tmp/user/1000/claude-1000', uid: '1000', tmpdir: '/tmp/user/1000/', home: '/var/home/u' }
const FOLDER = `${MAC.root}/-Users-x/s1/images`

/** Answers the engine calls the mod makes: files, sips or ImageMagick, and the paste folder. */
function machine(on: On, runs: Args<'process.run'>[] = [], host = MAC) {
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.end', ($, e) => ({ sessionId: e.sessionId }))
  on('session.info', () => ({ value: { transcriptPath: '/tmp/t.jsonl', platform: host.platform } }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('session.id', () => ({ value: 's1' }))
  on('fs.list', ($, e) => ({
    value: e.path === host.root ? [{ name: '-Users-x', kind: 'dir', size: 0, mtimeMs: 0, isLink: false }] : [],
  }))
  on('env.get', ($, e) => ({ value: ({ TMPDIR: host.tmpdir, HOME: host.home, CMUX_SURFACE_ID: 'surface:1' } as Record<string, string | undefined>)[e.name] }))
  // cmux is a macOS app: only the Mac host has it.
  on('fs.exists', ($, e) => ({ value: e.path === `${host.root}/-Users-x/s1/images` || (host.platform === 'macos' && e.path === CMUX) }))
  on('fs.stat', () => ({ value: { kind: 'file', size: 1000, mtimeMs: 1, isLink: false } }))
  on('process.run', ($, e) => {
    runs.push(e)
    if (e.argv[0] === host.missing) throw new Error(`${host.missing}: command not found`)
    // `sips -g pixelWidth -g pixelHeight <files>` answers one block per file,
    // and `identify -ping -format <format> <files>` one line pair per file.
    const sips = e.argv.slice(5).map(file => `${file}\n  pixelWidth: 1200\n  pixelHeight: 800\n`).join('')
    const identify = e.argv.slice(4).map(() => 'pixelWidth: 1200\npixelHeight: 800\n').join('')
    const stdout = e.argv[0] === CMUX ? cmuxAnswer(e.argv[1], host) : ['/usr/bin/id', 'id'].includes(e.argv[0] ?? '') ? `${host.uid}\n` : e.argv.includes('-g') ? sips : e.argv[0] === 'identify' ? identify : '/var/x/\n'
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
}

/** cmux with Claude in pane:1 and, unless `lonePane`, one more pane beside it, besides the dock. */
function cmuxAnswer(command: string | undefined, host: Host): string {
  if (command === 'identify') return JSON.stringify({ focused: { workspace_ref: 'workspace:1', pane_ref: 'pane:1' } })
  if (command === 'list-panes') return `* pane:1  [1 surfaces]  [focused]\n${host.lonePane ? '' : '  pane:2  [1 surfaces]\n'}  pane:9  [0 surfaces]  [dock:global]\n`
  return ''
}

const START = { cwd: '/Users/x', surface: 'terminal', isInteractive: true } as const

test('a pasted image draws framed under the prompt, from a small thumbnail', async ($, on) => {
  // Past the paste-folder search interval, so the first poll looks for it.
  const clock = mock.clock(on, { now: 10_000 })
  const runs: Args<'process.run'>[] = []
  const ROW: RenderElement = { type: 'Text', children: ['> [Image #2] look'] }
  on('ui.render', { component: 'UserMessage' }, () => ROW)
  machine(on, runs)
  const input = {
    component: 'UserMessage',
    surface: 'terminal',
    requestId: 'm1',
    viewport: { columns: 120, rows: 40 },
    props: { text: '[Image #2] look', origin: { kind: 'composer' }, isExpanded: false },
  } as RenderInput<'UserMessage'>

  await $.session.start(START)
  expect(await $.ui.render(input)).toMatchObject(ROW)
  // The timer finds the paste folder and asks for a redraw, which queues the
  // picture for the next tick.
  await clock.advance(500)
  expect(await $.ui.render(input)).toMatchObject(ROW)
  await clock.advance(500)
  const drawn = JSON.stringify(await $.ui.render(input))
  // The user's own cache folder (`getconf DARWIN_USER_CACHE_DIR`), made private.
  expect(drawn).toContain('"file":"/var/x/inline-images/')
  expect(runs.some(run => run.argv.join(' ') === '/bin/mkdir -p -m 700 /var/x/inline-images')).toBe(true)
  expect(drawn).toContain("╭─")
  expect(drawn).toContain(`"path":"${FOLDER}/2.png"`)
  expect(drawn).toContain('1200×800')
  expect(runs.some(run => run.argv.includes('-Z') && run.argv.includes('480'))).toBe(true)
})

test('an image file shows under the first tool row that names it, not again', async ($, on) => {
  const clock = mock.clock(on)
  const runs: Args<'process.run'>[] = []
  const TOOL_ROW: RenderElement = { type: 'Text', children: ['Read(shot.png)'] }
  on('ui.render', { component: 'ToolUse' }, () => TOOL_ROW)
  machine(on, runs)
  const rowOf = (requestId: string) =>
    ({
      component: 'ToolUse',
      surface: 'terminal',
      requestId,
      viewport: { columns: 120, rows: 40 },
      props: { tool_use_id: requestId, tool: 'Read', input: { file_path: '/tmp/x/shot.png' }, isRunning: false, isErrored: false, isInterrupted: false },
    }) as RenderInput<'ToolUse'>

  await $.session.start(START)
  expect(await $.ui.render(rowOf('toolu_1'))).toMatchObject(TOOL_ROW)
  // A draw only queues the picture: no process runs in its dispatch, which a
  // redraw or an interrupt would abort.
  await clock.settle()
  expect(runs).toEqual([])
  await clock.advance(500)
  const first = JSON.stringify(await $.ui.render(rowOf('toolu_1')))
  expect(first).toContain('"path":"/tmp/x/shot.png"')
  expect(first).toContain(" shot.png ")
  expect(await $.ui.render(rowOf('toolu_2'))).toMatchObject(TOOL_ROW)

  // After a /clear the next conversation shows the image again.
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } } as Args<'session.end'>)
  expect(JSON.stringify(await $.ui.render(rowOf('toolu_2')))).toContain('"path":"/tmp/x/shot.png"')
})

test('several images in one tool call are sized by a single sips run', async ($, on) => {
  const clock = mock.clock(on)
  const runs: Args<'process.run'>[] = []
  on('ui.render', { component: 'ToolUse' }, () => ({ type: 'Text', children: ['Bash(compare)'] }))
  machine(on, runs)
  const input = {
    component: 'ToolUse',
    surface: 'terminal',
    requestId: 'toolu_3',
    viewport: { columns: 120, rows: 40, isFullscreen: true },
    props: { tool_use_id: 'toolu_3', tool: 'Bash', input: { command: 'compare /tmp/y/a.png /tmp/y/b.jpg /tmp/y/c.webp' }, isRunning: false, isErrored: false, isInterrupted: false },
  } as RenderInput<'ToolUse'>

  await $.session.start(START)
  await $.ui.render(input)
  await clock.advance(500)
  const drawn = JSON.stringify(await $.ui.render(input))
  for (const name of ['a.png', 'b.jpg', 'c.webp']) expect(drawn).toContain(`"path":"/tmp/y/${name}"`)
  expect(runs.filter(run => run.argv.includes('-g')).length).toBe(1)
  expect(runs.filter(run => run.argv.includes('-Z')).length).toBe(3)
})

test('image paths with spaces show, from a file path, quotes or backslash escapes', async ($, on) => {
  const clock = mock.clock(on)
  on('ui.render', { component: 'ToolUse' }, () => ({ type: 'Text', children: ['Bash(open)'] }))
  machine(on)
  // macOS names screenshots with spaces, and a narrow no-break space before AM/PM.
  const SCREENSHOT = '/tmp/x/Screenshot 2026-12-20 at 10.11.12\u202fAM.png'
  const rowOf = (requestId: string, tool: string, input: Record<string, string>) =>
    ({
      component: 'ToolUse',
      surface: 'terminal',
      requestId,
      viewport: { columns: 120, rows: 40, isFullscreen: true },
      props: { tool_use_id: requestId, tool, input, isRunning: false, isErrored: false, isInterrupted: false },
    }) as RenderInput<'ToolUse'>
  const read = rowOf('toolu_6', 'Read', { file_path: SCREENSHOT })
  const bash = rowOf('toolu_7', 'Bash', { command: `cp "/tmp/y/my shot.png" '/tmp/y/your shot.gif' /tmp/y/old\\ pic.jpg /tmp/y/plain.webp` })

  await $.session.start(START)
  await $.ui.render(read)
  await $.ui.render(bash)
  await clock.advance(500)
  expect(JSON.stringify(await $.ui.render(read))).toContain(`"path":"${SCREENSHOT}"`)
  const drawn = JSON.stringify(await $.ui.render(bash))
  for (const path of ['/tmp/y/my shot.png', '/tmp/y/your shot.gif', '/tmp/y/old pic.jpg', '/tmp/y/plain.webp']) {
    expect(drawn).toContain(`"path":"${path}"`)
  }
  expect(drawn).not.toContain('"path":"/tmp/y/old\\\\ pic.jpg"')
})

test('on Linux a paste is found under TMPDIR and drawn from an ImageMagick thumbnail', async ($, on) => {
  const clock = mock.clock(on, { now: 10_000 })
  const runs: Args<'process.run'>[] = []
  const ROW: RenderElement = { type: 'Text', children: ['> [Image #1] look'] }
  on('ui.render', { component: 'UserMessage' }, () => ROW)
  machine(on, runs, LINUX)
  const input = {
    component: 'UserMessage',
    surface: 'terminal',
    requestId: 'm1',
    viewport: { columns: 120, rows: 40 },
    props: { text: '[Image #1] look', origin: { kind: 'composer' }, isExpanded: false },
  } as RenderInput<'UserMessage'>

  await $.session.start(START)
  await $.ui.render(input)
  await clock.advance(500)
  await $.ui.render(input)
  await clock.advance(500)
  const drawn = JSON.stringify(await $.ui.render(input))
  // ~/.cache, never a folder in /tmp that another user could make first.
  expect(drawn).toContain('"file":"/var/home/u/.cache/inline-images/')
  expect(drawn).toContain(`"path":"${LINUX.root}/-Users-x/s1/images/1.png"`)
  expect(drawn).toContain('1200×800')
  expect(runs.some(run => run.argv.join(' ') === 'mkdir -p -m 700 /var/home/u/.cache/inline-images')).toBe(true)
  // The decoder is named, so the file's content cannot pick a script format.
  expect(runs.some(run => run.argv[0] === 'identify' && run.argv.includes(`png:${LINUX.root}/-Users-x/s1/images/1.png[0]`))).toBe(true)
  expect(runs.some(run => run.argv[0] === 'convert' && run.argv.includes(`png:${LINUX.root}/-Users-x/s1/images/1.png[0]`) && run.argv.includes('480x480'))).toBe(true)
  // Programs come from PATH: NixOS has no /usr/bin/id or /bin/mkdir.
  expect(runs.some(run => run.argv[0]?.startsWith('/'))).toBe(false)
})

test('on Linux a paste under /tmp is found while TMPDIR points elsewhere', async ($, on) => {
  const clock = mock.clock(on, { now: 10_000 })
  const host: Host = { ...LINUX, root: '/tmp/claude-1000' }
  on('ui.render', { component: 'UserMessage' }, () => ({ type: 'Text', children: ['> [Image #1] look'] }))
  machine(on, [], host)
  const input = {
    component: 'UserMessage',
    surface: 'terminal',
    requestId: 'm1',
    viewport: { columns: 120, rows: 40 },
    props: { text: '[Image #1] look', origin: { kind: 'composer' }, isExpanded: false },
  } as RenderInput<'UserMessage'>

  await $.session.start(START)
  await $.ui.render(input)
  await clock.advance(500)
  await $.ui.render(input)
  await clock.advance(500)
  expect(JSON.stringify(await $.ui.render(input))).toContain(`"path":"${host.root}/-Users-x/s1/images/1.png"`)
})

test('on Linux without ImageMagick a toast says so once', async ($, on) => {
  const clock = mock.clock(on)
  const toasts: string[] = []
  on('ui.render', { component: 'ToolUse' }, () => ({ type: 'Text', children: ['Read(shot.png)'] }))
  machine(on, [], { ...LINUX, missing: 'identify' })
  on('ui.toast', ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  const rowOf = (path: string) =>
    ({
      component: 'ToolUse',
      surface: 'terminal',
      requestId: path,
      viewport: { columns: 120, rows: 40 },
      props: { tool_use_id: path, tool: 'Read', input: { file_path: path }, isRunning: false, isErrored: false, isInterrupted: false },
    }) as RenderInput<'ToolUse'>

  await $.session.start(START)
  await $.ui.render(rowOf('/tmp/x/a.png'))
  await clock.advance(500)
  await $.ui.render(rowOf('/tmp/x/b.png'))
  await clock.advance(500)

  expect(toasts.length).toBe(1)
  expect(toasts[0]).toContain('ImageMagick')
})

test('the open button puts the picture in the cmux pane beside Claude', async ($, on) => {
  const clock = mock.clock(on)
  const runs: Args<'process.run'>[] = []
  on('ui.render', { component: 'ToolUse' }, () => ({ type: 'Text', children: ['Read(shot.png)'] }))
  machine(on, runs)
  const row = {
    plugin: 'inline-images',
    component: 'ToolUse',
    surface: 'terminal',
    requestId: 'toolu_4',
    viewport: { columns: 120, rows: 40 },
    props: { tool_use_id: 'toolu_4', tool: 'Read', input: { file_path: '/tmp/z/shot.png' }, isRunning: false, isErrored: false, isInterrupted: false },
  } as const

  await $.session.start(START)
  const ui = await $.ui.mount(row)
  await clock.advance(500)
  await ui.redraw()
  await ui.press({ key: 'open-image-0' })
  await clock.settle()

  const opened = runs.filter(run => run.argv[0] === CMUX && run.argv[1] === 'open')
  expect(opened.map(run => run.argv)).toEqual([[CMUX, 'open', '/tmp/z/shot.png', '--workspace', 'workspace:1', '--pane', 'pane:2', '--focus', 'false']])
  expect(runs.some(run => run.argv[0] === '/usr/bin/open')).toBe(false)
  await ui.unmount()
})

test('the open button opens a new cmux pane at an encoded file URL when Claude is alone', async ($, on) => {
  const clock = mock.clock(on)
  const runs: Args<'process.run'>[] = []
  on('ui.render', { component: 'ToolUse' }, () => ({ type: 'Text', children: ['Read(shot.png)'] }))
  machine(on, runs, { ...MAC, lonePane: true })
  const row = {
    plugin: 'inline-images',
    component: 'ToolUse',
    surface: 'terminal',
    requestId: 'toolu_8',
    viewport: { columns: 120, rows: 40 },
    props: { tool_use_id: 'toolu_8', tool: 'Read', input: { file_path: '/tmp/z/my shot #2.png' }, isRunning: false, isErrored: false, isInterrupted: false },
  } as const

  await $.session.start(START)
  const ui = await $.ui.mount(row)
  await clock.advance(500)
  await ui.redraw()
  await ui.press({ key: 'open-image-0' })
  await clock.settle()

  const opened = runs.filter(run => run.argv[0] === CMUX && run.argv[1] === 'new-pane')
  expect(opened.map(run => run.argv[run.argv.indexOf('--url') + 1])).toEqual(['file:///tmp/z/my%20shot%20%232.png'])
  await ui.unmount()
})

test('on Linux the open button hands the picture to xdg-open', async ($, on) => {
  const clock = mock.clock(on)
  const spawned: (readonly string[])[] = []
  on('ui.render', { component: 'ToolUse' }, () => ({ type: 'Text', children: ['Read(shot.png)'] }))
  machine(on, [], LINUX)
  on('process.spawn', async function* ($, e) {
    spawned.push(e.argv)
    return { value: { code: 0, signal: null } }
  })
  const row = {
    plugin: 'inline-images',
    component: 'ToolUse',
    surface: 'terminal',
    requestId: 'toolu_5',
    viewport: { columns: 120, rows: 40 },
    props: { tool_use_id: 'toolu_5', tool: 'Read', input: { file_path: '/tmp/z/shot.png' }, isRunning: false, isErrored: false, isInterrupted: false },
  } as const

  await $.session.start(START)
  const ui = await $.ui.mount(row)
  await clock.advance(500)
  await ui.redraw()
  await ui.press({ key: 'open-image-0' })
  await clock.settle()

  expect(spawned).toEqual([['xdg-open', '/tmp/z/shot.png']])
  await ui.unmount()
})
