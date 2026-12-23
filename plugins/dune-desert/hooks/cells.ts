// The behind-text picture: packs a panorama of columns*2 by rows*4 pixels into
// quadrant-block cells, faded into the terminal's background.

import type { Panorama } from './pixels'

const DEFAULT_COLOR = 0x01000000
// mask bits: 1 top left, 2 top right, 4 bottom left, 8 bottom right
const QUADRANTS = [
  32, 0x2598, 0x259d, 0x2580, 0x2596, 0x258c, 0x259e, 0x259b, 0x2597, 0x259a,
  0x2590, 0x259c, 0x2584, 0x2599, 0x259f, 0x2588,
]

/** Raster cells, `[codePoint, foreground, background]` for each of columns * rows. */
export function toCells(
  p: Panorama,
  columns: number,
  rows: number,
  opacity: number,
  bgColor: number,
): Uint32Array<ArrayBuffer> {
  const bg = [(bgColor >> 16) & 255, (bgColor >> 8) & 255, bgColor & 255]
  const { out, base, w, horizon, h } = p
  const cells = new Uint32Array(columns * rows * 3)
  const quad = new Float32Array(12)

  const average = (mask: number, want: boolean, step: number) => {
    let r = 0
    let g = 0
    let b = 0
    let n = 0
    for (let s = 0; s < 4; s++) {
      if (((mask >> s) & 1) !== (want ? 1 : 0)) continue
      r += quad[s * 3]!
      g += quad[s * 3 + 1]!
      b += quad[s * 3 + 2]!
      n++
    }
    // coarse steps keep the distinct color pairs within what Raster paints
    const q = (v: number) => Math.min(255, Math.round(v / n / step) * step)

    return (q(r) << 16) | (q(g) << 8) | q(b)
  }

  for (let row = 0, at = 0; row < rows; row++)
    for (let column = 0; column < columns; column++, at += 3) {
      let painted = 0
      let spread = 0
      let channel = 0
      const lo = [255, 255, 255]
      const hi = [0, 0, 0]
      for (let s = 0; s < 4; s++) {
        const y = row * 4 + (s >> 1) * 2
        const i = (y * w + column * 2 + (s & 1)) * 4
        const below = i + w * 4
        // empty sky stays clear for the text; whatever moves in it stays solid
        const isSky = y < horizon && out[i] === base[i] && out[i + 1] === base[i + 1]
        const seen = isSky ? Math.max(0, 1 - (horizon - y) / (h * 0.22)) : 1
        let off = 0
        for (let c = 0; c < 3; c++) {
          const value = bg[c]! + ((out[i + c]! + out[below + c]!) / 2 - bg[c]!) * opacity * seen
          quad[s * 3 + c] = value
          off += Math.abs(value - bg[c]!)
          lo[c] = Math.min(lo[c]!, value)
          hi[c] = Math.max(hi[c]!, value)
        }
        if (off > 5) painted |= 1 << s
      }
      for (let c = 0; c < 3; c++)
        if (hi[c]! - lo[c]! > spread) {
          spread = hi[c]! - lo[c]!
          channel = c
        }

      cells[at] = 32
      cells[at + 1] = DEFAULT_COLOR
      cells[at + 2] = DEFAULT_COLOR
      if (!painted) continue
      // smooth areas are a plain background, so no texture from the glyphs
      if (spread < 24 * Math.max(0.35, opacity)) {
        cells[at + 2] = average(0, false, 4)
        continue
      }
      const middle = (lo[channel]! + hi[channel]!) / 2
      let mask = 0
      for (let s = 0; s < 4; s++) if (quad[s * 3 + channel]! > middle) mask |= 1 << s
      // the half that is only sky stays the terminal's own background
      if ((mask & painted) === 0) mask ^= 15
      const rest = (mask ^ 15) & painted
      cells[at] = QUADRANTS[mask]!
      cells[at + 1] = average(mask, true, 8)
      cells[at + 2] = rest ? average(mask, false, 8) : DEFAULT_COLOR
    }

  return cells
}
