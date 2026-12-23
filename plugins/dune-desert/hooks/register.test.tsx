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
