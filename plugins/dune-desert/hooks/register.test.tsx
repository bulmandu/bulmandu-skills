import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'dune-desert',
  component: 'AbovePrompt',
  requestId: 'above-prompt',
  surface: 'terminal',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 14,
    bodyColumns: 90,
    scroll: { offset: 0, bodyRows: 13 },
    view: {},
  },
} as const

const UNDERLAY = {
  plugin: 'dune-desert',
  component: 'Underlay',
  requestId: 'site:underlay',
  surface: 'terminal',
  props: { columns: 120, rows: 40, isWorking: false, view: {} },
} as const

test('the band draws the desert as a real picture', async ($, on) => {
  const written: string[] = []
  on('fs.write', (_, e) => {
    written.push(e.path)

    return { value: undefined }
  })
  on('env.get', () => ({ value: undefined }))

  const ui = await $.ui.mount(BAND)

  expect(await ui.find({ type: 'Image' })).toBeDefined()
  expect(written[0]).toContain('/tmp/dune-desert-')
  await ui.unmount()
})

test('/dune full moves the desert behind the text', async ($, on) => {
  on('store.set', () => ({ value: undefined }))

  await $.command.run({
    command: 'dune',
    args: 'full',
    presentation: { isFullscreen: true, columns: 120 },
  })
  const ui = await $.ui.mount(UNDERLAY)

  expect(await ui.find({ type: 'Raster' })).toBeDefined()
  await ui.unmount()
})

test('/dune level auto says both the way to compaction and the context', async ($, on) => {
  on('session.usage', () => ({
    value: { context: { tokens: 170_000, window: 1_000_000, percent: 17 } } as never,
  }))

  const { text } = await $.command.run({
    command: 'dune',
    args: 'level auto',
    presentation: { isFullscreen: true, columns: 120 },
  })

  expect(text).toContain('압축까지')
  expect(text).toContain('(컨텍스트 17%)')
})

test('opened as claude the desert waits for /dune, and a reload keeps the choice', async ($, on) => {
  let state: string | undefined
  const env: Record<string, string> = { DUNE_STAGE: '/tmp/dune-stage-test', DUNE_OFF: '1' }
  on('env.get', (_, e) => ({ value: env[e.name] }))
  on('store.get', () => ({ value: undefined }))
  on('session.usage', () => ({
    value: { context: { tokens: 0, window: 1_000_000, percent: 0 } } as never,
  }))
  on('fs.read', () => ({ value: state ?? '' }))
  on('fs.write', (_, e) => {
    state = e.text

    return { value: undefined }
  })
  on('command.register', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const start = () => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const isOn = () => JSON.parse(state!).isOn

  await start()
  expect(isOn()).toBe(false)

  await $.command.run({
    command: 'dune',
    args: '',
    presentation: { isFullscreen: true, columns: 120 },
  })
  expect(isOn()).toBe(true)

  await start()
  expect(isOn()).toBe(true)
})

test('under stage/dune no band is drawn, even before the session has started', async ($, on) => {
  on('env.get', (_, e) => ({ value: e.name === 'DUNE_STAGE' ? '/tmp/dune-stage-test' : undefined }))
  on('fs.write', () => ({ value: undefined }))

  const ui = await $.ui.mount(BAND)

  expect(await ui.find({ type: 'Image' })).toBeUndefined()
  await ui.unmount()
})
