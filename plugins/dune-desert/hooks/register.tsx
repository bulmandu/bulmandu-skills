import type { Register, SessionUsage } from 'claude-code'

import { toCells } from './cells'
import {
  createPanorama,
  fadeTo,
  frame,
  isPainting,
  resize,
  summon,
  sweep,
} from './pixels'

const FPS = 15
// the band's height limit, in rows; the lens comes from it, so that the painted
// land survives the band changing height
const TALLEST = 18
// pixels drawn per terminal cell in the real-pixel band
const CELL_W = 7
const CELL_H = 15
const HELP =
  '/dune (켜기/끄기) · band (프롬프트 위 사막) · full (글자 뒤 전체화면) · opacity 0-100 · bg #1e1e1e · level 0-100|auto · worm · storm'

// full means the point where auto-compaction runs
const fill = ({ context }: SessionUsage, override: string | undefined) => {
  let limit = context.breakdown?.autoCompactThreshold ?? context.window
  // the threshold reported ignores this override, so apply it here
  const percent = Number(override)
  if (percent > 0 && percent <= 100)
    limit = Math.min(limit, Math.floor(((context.window - 20_000) * percent) / 100))

  return Math.min(1, (context.tokens ?? 0) / limit)
}

export const register: Register = on => {
  const panorama = createPanorama()
  const folder = `/tmp/dune-desert-${Math.random().toString(36).slice(2, 10)}`
  let isOn = true
  // stage: started by stage/dune, which draws over the whole window itself
  let mode: 'band' | 'full' | 'stage' = 'band'
  const opacity = { band: 1, full: 0.45, stage: 0.3 }
  let stage: string | undefined
  const events = { worms: 0, storms: 0 }
  // the terminal's own background, which opacity fades toward
  let bg = 0x282c34
  let used = 0
  let preview: number | null = null
  let isWorking = false
  let isBusy = false
  let pending = 0
  let count = 0
  let refused = 0
  // what is mounted now, if anything
  let shown: { columns: number; rows: number; requestId: string } | null = null

  // the next band frame, written to a file the terminal reads itself
  const picture = (columns: number, rows: number, dt: number) => {
    const width = Math.min(2048, columns * CELL_W)
    const height = rows * CELL_H
    const deepest = TALLEST * CELL_H
    const focal = Math.max(deepest * 1.6, width * 0.3)
    resize(panorama, width, height, preview ?? used, focal, deepest)
    const pixels = fadeTo(frame(panorama, dt), opacity.band, bg)
    count++

    return {
      data: { base64: new Uint8Array(pixels.buffer).toBase64() },
      source: {
        file: `${folder}/${count % 4}.rgba`,
        format: 'rgba' as const,
        width,
        height,
        generation: count,
      },
    }
  }

  const cells = (columns: number, rows: number, dt: number) => {
    const height = rows * 4
    const focal = Math.max(height * 1.2, columns * 0.6)
    resize(panorama, columns * 2, height, preview ?? used, focal, height, true)
    frame(panorama, dt)
    const words = toCells(panorama, columns, rows, opacity.full, bg)

    return new Uint8Array(words.buffer).toBase64()
  }

  // what stage/stage.mjs reads before each frame
  const report = () =>
    JSON.stringify({ isOn, level: preview ?? used, opacity: opacity.stage, bg, ...events })

  on('session.start', async ($, e, next) => {
    stage = await $.env.get('DUNE_STAGE')
    if (stage) {
      // a reload keeps what /dune chose; stage/bin/claude starts hidden
      const kept = await $.fs.read(`${stage}/state.json`).catch(() => null)
      isOn = kept ? JSON.parse(kept).isOn : !(await $.env.get('DUNE_OFF'))
    } else isOn = (await $.store.get('isOn')) !== false
    if (stage) mode = 'stage'
    else if ((await $.store.get('mode')) === 'full') mode = 'full'
    const over = await $.store.get('stageOpacity')
    if (typeof over === 'number') opacity.stage = over
    const band = await $.store.get('bandOpacity')
    if (typeof band === 'number') opacity.band = band
    const full = await $.store.get('opacity')
    if (typeof full === 'number') opacity.full = full
    const savedBg = await $.store.get('bg')
    if (typeof savedBg === 'number') bg = savedBg

    await $.command.register({
      name: 'dune',
      description: '컨텍스트가 찰수록 모래사막이 차오릅니다',
      argumentHint: '[band|full|opacity|bg|level|worm|storm]',
    })

    used = fill(
      await $.session.usage({ breakdown: 'summary' }),
      await $.env.get('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE'),
    )
    if (stage) {
      await $.fs.write(`${stage}/state.json`, report())

      return next(e)
    }

    $.clock.every(1000 / FPS, async () => {
      pending += 1 / FPS
      if (!isOn || !shown || isBusy) return
      // slower while nothing is happening
      const isActive =
        isWorking || isPainting(panorama) || panorama.worm !== null || panorama.storm > 0
      if (!isActive && pending < 1.4 / FPS) return
      const dt = Math.min(0.2, pending)
      pending = 0
      isBusy = true
      const { columns, rows, requestId } = shown
      try {
        if (mode === 'full') {
          await $.ui.blit({ requestId, key: 'sand', cells: cells(columns, rows, dt) })
        } else {
          const { data, source } = picture(columns, rows, dt)
          await $.fs.write(source.file, data)
          const { deny } = await $.ui.blit({ requestId, key: 'dune', source })
          refused = deny ? refused + 1 : 0
          // a terminal that draws no images keeps refusing: go behind the text
          if (refused >= 40) {
            mode = 'full'
            shown = null
            $.ui.toast('이 터미널은 이미지를 못 그려서 글자 뒤 사막으로 바꿨습니다.')
            $.ui.invalidate('ui.render')
          }
        }
      } finally {
        isBusy = false
      }
    })

    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    const before = used
    used = fill(
      await $.session.usage({ breakdown: 'summary' }),
      await $.env.get('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE'),
    )
    // a sharp drop is a compaction: the storm blows the desert away
    if (before - used > 0.2) {
      sweep(panorama)
      events.storms++
    }
    if (stage) await $.fs.write(`${stage}/state.json`, report())
    if (Math.round(before * 20) !== Math.round(used * 20)) $.ui.invalidate('ui.render')

    return next(e)
  })

  on('session.end', async ($, e, next) => {
    for (const name of ['0.rgba', '1.rgba', '2.rgba', '3.rgba', ''])
      await $.fs.remove(`${folder}/${name}`).catch(() => {})

    return next(e)
  })

  on('command.run', { command: 'dune' }, async ($, e) => {
    const [name = '', value = ''] = e.args.trim().split(/\s+/)
    const percent = Math.min(100, Math.max(0, Number(value))) / 100
    const hasPercent = value !== '' && !Number.isNaN(percent)
    let text: string

    if (name === '') {
      isOn = !isOn
      if (!stage) await $.store.set('isOn', isOn)
      text = isOn ? '사막을 켰습니다.' : '사막을 껐습니다.'
    } else if (stage && (name === 'band' || name === 'full')) {
      text = '전체화면 사막으로 실행 중입니다. 띠로 보려면 claude 로 다시 시작하세요.'
    } else if (name === 'band' || name === 'full') {
      mode = name
      shown = null
      refused = 0
      await $.store.set('mode', mode)
      text = mode === 'band' ? '프롬프트 위에 사막을 그립니다.' : '글자 뒤 전체에 사막을 그립니다.'
    } else if (name === 'opacity' && hasPercent) {
      opacity[mode] = percent
      const key = { band: 'bandOpacity', full: 'opacity', stage: 'stageOpacity' }[mode]
      await $.store.set(key, percent)
      text = `불투명도 ${Math.round(percent * 100)}%`
    } else if (name === 'bg' && /^#?[0-9a-f]{6}$/i.test(value)) {
      bg = parseInt(value.replace('#', ''), 16)
      await $.store.set('bg', bg)
      text = '배경색을 바꿨습니다.'
    } else if (name === 'level' && value === 'auto') {
      preview = null
      const { context } = await $.session.usage()
      text = `압축까지 ${Math.round(used * 100)}% 찼습니다 (컨텍스트 ${context.percent ?? 0}%).`
    } else if (name === 'level' && hasPercent) {
      preview = percent
      text = `미리보기 ${Math.round(percent * 100)}% — /dune level auto 로 되돌립니다.`
    } else if (name === 'worm') {
      summon(panorama)
      events.worms++
      text = '모래가 움직입니다…'
    } else if (name === 'storm') {
      sweep(panorama)
      events.storms++
      text = '모래폭풍이 옵니다.'
    } else {
      text = HELP
    }

    if (stage) await $.fs.write(`${stage}/state.json`, report())
    if (mode === 'full' && e.presentation.isFullscreen === false)
      text += '\n글자 뒤 사막은 전체화면 모드에서만 보입니다. /tui fullscreen 을 실행하세요.'
    $.ui.invalidate('ui.render')

    return { text }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // the first draw can come before session.start has set the mode
    if (mode !== 'band' || (await $.env.get('DUNE_STAGE'))) return next(e)
    const { hasSurvey, isCollapsed, maxRows, bodyColumns } = e.props
    const isShown = isOn && e.surface === 'terminal' && !hasSurvey && maxRows >= 3
    if (!isShown || isCollapsed) shown = null
    if (!isShown) return next(e)

    isWorking = e.props.isWorking
    // the band grows with the context
    const tallest = Math.min(maxRows, TALLEST)
    const least = Math.min(5, tallest)
    const rows = Math.round(least + (preview ?? used) * (tallest - least))
    const columns = Math.min(255, bodyColumns)
    const { data, source } = picture(columns, rows, 0)
    await $.fs.write(source.file, data)
    if (!isCollapsed) shown = { columns, rows, requestId: e.requestId }
    const { Box, Image } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        {await next(e)}
        <Image key="dune" source={source} columns={columns} rows={rows} alt="(사막)" />
      </Box>
    )
  })

  on('ui.render', { component: 'Underlay' }, ($, e, next) => {
    if (mode !== 'full') return next(e)
    if (!isOn || e.surface !== 'terminal') {
      shown = null

      return next(e)
    }
    isWorking = e.props.isWorking
    const { Raster } = $.ui.resolve(e)
    const columns = Math.min(512, e.props.columns)
    const rows = Math.min(256, e.props.rows)
    shown = { columns, rows, requestId: e.requestId }

    return <Raster key="sand" columns={columns} rows={rows} cells={cells(columns, rows, 0)} />
  })
}
