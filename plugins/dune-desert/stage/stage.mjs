// Draws the whole-window desert. Each line on stdin, "<columns> <rows>", asks for
// one frame; the answer is "<file> <width> <height>", or "off" while it is hidden.
// Level, opacity and events come from the state file the mod writes.

import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'

import { createPanorama, frame, refine, resize, summon, sweep } from '../hooks/pixels.ts'

const folder = process.argv[2]
const MOST_PIXELS = 700_000
const state = { isOn: true, level: 0, opacity: 0.3, bg: 0x282c34, worms: 0, storms: 0 }
const seen = { worms: 0, storms: 0 }
const panorama = createPanorama()
let last = Date.now()
let count = 0
let level = -1

for await (const line of readline.createInterface({ input: process.stdin })) {
  try {
    Object.assign(state, JSON.parse(fs.readFileSync(path.join(folder, 'state.json'), 'utf8')))
  } catch {
    // not written yet
  }
  const now = Date.now()
  const dt = Math.min(0.2, (now - last) / 1000)
  last = now
  if (!state.isOn) {
    console.log('off')
    continue
  }

  const [columns, rows] = line.split(' ').map(Number)
  const scale = Math.min(1, Math.sqrt(MOST_PIXELS / (columns * 8 * rows * 17)))
  const w = Math.round(columns * 8 * scale)
  // whole pixels per row, as the relay sends the top rows apart from the rest
  const h = Math.max(1, Math.round(17 * scale)) * rows
  // the sand climbs to a new level instead of jumping there
  const goal = Math.round(state.level * 20) / 20
  level = level < 0 ? goal : level + Math.sign(goal - level) * Math.min(0.05, Math.abs(goal - level))
  resize(panorama, w, h, level, Math.max(h * 1.25, w * 0.55), h, true)
  refine(panorama)
  if (state.worms > seen.worms) summon(panorama)
  if (state.storms > seen.storms) sweep(panorama)
  seen.worms = state.worms
  seen.storms = state.storms

  // no sky: above the sand is the terminal's own background, the farthest sand
  // melts into it, and only what rises there, a worm or a storm, is shown
  const { horizon, base } = panorama
  const bg = [state.bg >> 16, (state.bg >> 8) & 255, state.bg & 255]
  const edge = Math.min(h, horizon + Math.ceil(h * 0.05)) * w * 4
  const clean = base.slice(0, edge)
  for (let i = 0; i < edge; i += 4) {
    const share = Math.max(0, (Math.floor(i / 4 / w) - horizon + 1) / (h * 0.05))
    for (let c = 0; c < 3; c++) base[i + c] = bg[c] + (clean[i + c] - bg[c]) * Math.min(1, share)
  }
  const pixels = new Uint8ClampedArray(frame(panorama, dt))
  base.set(clean)
  for (let i = 0; i < pixels.length; i += 4) {
    const change =
      Math.abs(pixels[i] - bg[0]) + Math.abs(pixels[i + 1] - bg[1]) + Math.abs(pixels[i + 2] - bg[2])
    pixels[i + 3] = state.opacity * 255 * (i < edge ? Math.min(1, change / 60) : 1)
  }
  const file = path.join(folder, `${count++ % 4}.rgba`)
  fs.writeFileSync(file, pixels)
  console.log(`${file} ${w} ${h}`)
}
