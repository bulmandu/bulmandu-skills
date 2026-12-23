// Real-pixel desert. The land is painted once per width and lens, a slice at a
// time, and only slides as the level moves; each frame copies the still picture
// and adds what moves (blown sand, the worm, two walkers, storms).

// the mod runtime looks up the global Math slowly, and painting calls it millions of times
const M = {
  PI: Math.PI,
  abs: Math.abs,
  atan2: Math.atan2,
  ceil: Math.ceil,
  cos: Math.cos,
  exp: Math.exp,
  floor: Math.floor,
  hypot: Math.hypot,
  imul: Math.imul,
  max: Math.max,
  min: Math.min,
  pow: Math.pow,
  random: Math.random,
  round: Math.round,
  sin: Math.sin,
  sqrt: Math.sqrt,
}

type Rgb = [number, number, number]

type Grain = {
  x: number
  y: number
  vx: number
  vy: number
  g: number
  r: number
  z: number
  life: number
  max: number
  alpha: number
  stretch: number
}

type Worm = { t: number; x: number; z: number; dir: number }

// the ground below the horizon: color with coverage in alpha, row 0 at the horizon
type Land = {
  w: number
  rows: number
  focal: number
  color: Uint8ClampedArray
  depth: Float32Array
  crests: number[]
  // columns in the order they get painted, and how far along that is
  order: { x: number; width: number }[]
  next: number
}

// every fourth column first, stretched over its neighbors, then the gaps:
// the whole desert shows early and then sharpens
function paintOrder(w: number) {
  const order: Land['order'] = []
  for (const [from, step, width] of [
    [0, 4, 4],
    [2, 4, 2],
    [1, 2, 1],
  ] as const)
    for (let x = from; x < w; x += step) order.push({ x, width: M.min(width, w - x) })

  return order
}

export const isPainting = (p: Panorama) => !!p.land && p.land.next < p.land.order.length

type Walker = {
  x: number
  low: number
  // where each foot stands, and the move one of them is making
  feet: [number, number]
  foot: 0 | 1
  from: number
  to: number
  kind: 'stop' | 'drag' | 'sweep' | 'back' | 'step'
  t: number
  span: number
  marks: { x: number; from: number; arc: number; age: number }[]
}

export type Panorama = {
  w: number
  h: number
  level: number
  isFull: boolean
  horizon: number
  focal: number
  land: Land | null
  base: Uint8ClampedArray
  out: Uint8ClampedArray
  depth: Float32Array
  crests: number[]
  grains: Grain[]
  worm: Worm | null
  // Chani leads, Paul follows
  walkers: Walker[]
  nextWorm: number
  time: number
  storm: number
}

const CAM = 24
const FAR = 900
const SIGN = 4.5
const BREACH = 5

const SUN = normalize(-0.88, 0.3, 0.3)
const SHADE: Rgb = [66, 32, 38]
const LIT: Rgb = [216, 130, 62]
const GLOW: Rgb = [255, 196, 122]
const HAZE: Rgb = [208, 146, 104]

function normalize(x: number, y: number, z: number): Rgb {
  const n = M.hypot(x, y, z)

  return [x / n, y / n, z / n]
}

const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v)
const smooth = (v: number) => {
  const t = clamp(v)

  return t * t * (3 - 2 * t)
}

function hash(x: number, y: number) {
  let h = M.imul(x | 0, 374761393) ^ M.imul(y | 0, 668265263)
  h = M.imul(h ^ (h >>> 13), 1274126177)

  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function noise(x: number, y: number) {
  const xi = M.floor(x)
  const yi = M.floor(y)
  const u = smooth(x - xi)
  const v = smooth(y - yi)
  const a = hash(xi, yi)
  const b = hash(xi + 1, yi)
  const c = hash(xi, yi + 1)
  const d = hash(xi + 1, yi + 1)

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

// long windward slope, sharp crest, short steep slip face
function profile(u: number) {
  const p = u - M.floor(u)

  return p < 0.74 ? M.pow(p / 0.74, 1.7) : M.pow((1 - p) / 0.26, 1.25)
}

export function ground(x: number, z: number) {
  // bend the crest lines into long S curves
  const wx = x + 90 * noise(x / 150, z / 150)
  const wz = z + 90 * noise(x / 150 + 7, z / 150 + 3)
  const amp = 3 + 12 * smooth(noise(x / 170 + 11, z / 170) * 1.5 - 0.25)
  const big = profile((wx * 0.86 + wz * 0.5) / 105 + 0.5 * noise(wx / 210, wz / 210))
  // small dunes die out with distance, where they would only alias
  const near = clamp(1.6 - z / 150)
  if (near === 0) return amp * big - 6
  const small = profile((wx * 0.5 - wz * 0.86) / 34 + 1.1 * noise(wx / 70, wz / 70))

  return amp * big + 0.9 * small * small * (1 - big) * noise(x / 90, z / 90 + 5) * near - 6
}

function skyColor(p: Panorama, x: number, y: number): Rgb {
  const t = clamp(y / M.max(1, p.horizon))
  const stops: [number, Rgb][] = [
    [0, [38, 38, 62]],
    [0.4, [86, 62, 84]],
    [0.72, [168, 100, 84]],
    [1, [236, 170, 112]],
  ]
  let i = 1
  while (i < stops.length - 1 && t > stops[i]![0]) i++
  const [t0, a] = stops[i - 1]!
  const [t1, b] = stops[i]!
  const k = clamp((t - t0) / (t1 - t0))

  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}

function paintSky(p: Panorama) {
  const { w, h, horizon, base } = p
  const sunX = w * 0.17
  const sunY = horizon - h * 0.07
  const sunR = M.max(5, h * 0.055)
  const moons = [
    { x: w * 0.79, y: horizon * 0.3, r: M.max(3, h * 0.05) },
    { x: w * 0.855, y: horizon * 0.5, r: M.max(2, h * 0.024) },
  ]
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (y > horizon + 2) {
        base.set([HAZE[0], HAZE[1], HAZE[2], 255], (y * w + x) * 4)
        continue
      }
      let [r, g, b] = y < horizon ? skyColor(p, x, y) : HAZE
      const dx = x - sunX
      const dy = (y - sunY) * 1.6
      const d = M.hypot(dx, dy)
      const halo = M.exp(-d / (h * 0.55)) * 0.75
      r += (255 - r) * halo
      g += (214 - g) * halo
      b += (150 - b) * halo
      const disc = clamp(sunR - M.hypot(x - sunX, y - sunY) + 0.5)
      r += (255 - r) * disc
      g += (180 - g) * disc
      b += (96 - b) * disc

      // thin high dust, stretched along the wind
      const veil = smooth((noise(x / 210, y / 7) * 0.65 + noise(x / 60, y / 3) * 0.35 - 0.52) * 3.2)
      const fade = veil * 0.33 * clamp(1 - y / M.max(1, horizon))
      r += (232 - r) * fade
      g += (160 - g) * fade
      b += (124 - b) * fade

      for (const m of moons) {
        const inside = clamp(m.r - M.hypot(x - m.x, y - m.y) + 0.5)
        if (inside <= 0 || y >= horizon) continue
        // lit from the sun's side
        const side = clamp(0.5 - (x - m.x) / m.r + 0.35 * noise(x / 3, y / 3))
        const a = inside * (0.15 + 0.6 * side)
        r += (236 - r) * a
        g += (206 - g) * a
        b += (186 - b) * a
      }

      const i = (y * w + x) * 4
      base[i] = r
      base[i + 1] = g
      base[i + 2] = b
      base[i + 3] = 255
    }
  }

  // two ranges of distant rock
  const ranges = [
    { tall: h * 0.13, scale: 95, seed: 3, color: [170, 108, 98] as Rgb, cut: 0.5 },
    { tall: h * 0.075, scale: 55, seed: 19, color: [128, 76, 78] as Rgb, cut: 0.56 },
  ]
  for (const range of ranges) {
    for (let x = 0; x < w; x++) {
      const u = (x * (1040 / w)) / range.scale + range.seed
      const mass = smooth((noise(u * 0.37, range.seed) - range.cut) * 5)
      const jag = 0.45 + 0.4 * noise(u, 0.5) + 0.15 * noise(u * 5, 2.5)
      const top = horizon - range.tall * mass * jag
      for (let y = M.max(0, M.floor(top)); y < horizon; y++) {
        const cover = clamp(y + 1 - top)
        const air = clamp(1 - (horizon - y) / range.tall) * 0.65
        const face = 0.86 + 0.28 * noise(u * 9 + y * 0.12, y / 9)
        const i = (y * w + x) * 4
        for (let c = 0; c < 3; c++) {
          const rock = range.color[c]! * face
          const color = rock + (HAZE[c]! - rock) * air
          base[i + c] = base[i + c]! + (color - base[i + c]!) * cover
        }
      }
    }
  }
}

function sandColor(x: number, z: number, y: number, footprint: number): Rgb {
  const e = M.max(0.35, footprint)
  // slopes are read on the eye's side: across a crest they would show the far face
  let sx = x > 0 ? (ground(x - e, z) - y) / e : (y - ground(x + e, z)) / e
  let sz = (ground(x, z - e) - y) / e

  // wind ripples, only while a ripple is wider than a couple of pixels
  const near = clamp((0.55 - footprint) / 0.4)
  if (near > 0) {
    const phase = (x * 0.55 + z * 0.83) * 3.3 + 5 * noise(x / 6, z / 6)
    const bump = M.cos(phase) * 0.17 * near * (0.4 + noise(x / 14, z / 14))
    sx += bump * 0.55
    sz += bump * 0.83
  }
  const [nx, ny, nz] = normalize(sx, 1, sz)
  const lambert = M.max(0, nx * SUN[0] + ny * SUN[1] + nz * SUN[2])

  let open = 1
  for (let t = 2; t < 70 && open > 0; t *= 1.8) {
    const clearance = y + SUN[1] * t - ground(x + SUN[0] * t, z + SUN[2] * t)
    open = M.min(open, clamp(0.5 + (clearance * 5) / t))
  }
  const lit = smooth(lambert * 1.75 - 0.05) * open
  const shine = M.pow(clamp(lambert * 1.25), 4) * open
  // the skylight fills what the sun misses, more on faces turned up
  const sky = (1 - lit) * ny
  const streak = 0.93 + 0.14 * noise(x / 3.5 + z / 19, z / 8)
  const out: Rgb = [0, 0, 0]
  const tint = [8, 4, 18]
  for (let c = 0; c < 3; c++) {
    const body = SHADE[c]! + (LIT[c]! - SHADE[c]!) * lit
    out[c] = (body + (GLOW[c]! - body) * shine * 0.7) * streak + tint[c]! * sky
  }

  return out
}

// one column of the land, marching away from the eye
function paintColumn(land: Land, px: number, isFine = false) {
  const { w, rows, focal, color: out, depth } = land
  const acc = new Float32Array(rows * 4)
  const slope = (px + 0.5 - w / 2) / focal
  // rows are counted down from the horizon
  let top = rows
  let prevZ = 0
  for (let z = M.max(6, (CAM * focal) / (rows * 1.6)); z < FAR && top > 0; ) {
    const at = z
    // fine: at most about a row at a time, or thin shadows behind a crest break up
    const step = M.max(0.3, z * 0.0045)
    z += isFine ? M.min(step, M.max(0.03, (z * z) / (CAM * focal))) : step
    const x = slope * at
    const y = ground(x, at)
    const sy = ((CAM - y) * focal) / at
    // wait until there is a third of a pixel to paint: shading is the cost
    if (sy > top - 0.34) continue
    const color = sandColor(x, at, y, at / focal)
    const air = 1 - M.exp(-M.max(0, at - 70) / 420)
    const sunny = M.exp(-M.abs(px - w * 0.17) / (w * 0.22))
    for (let c = 0; c < 3; c++) {
      const haze = HAZE[c]! + (GLOW[c]! - HAZE[c]!) * sunny * 0.6
      color[c] = color[c]! + (haze - color[c]!) * air
    }
    // a jump in distance right above means the previous surface was a crest
    if (prevZ > 0 && at - prevZ > M.max(6, prevZ * 0.09) && at < 320 && hash(px, at | 0) < 0.3)
      land.crests.push(px, top, prevZ)
    for (let row = M.max(0, M.floor(sy)); row < M.min(rows, M.ceil(top)); row++) {
      const cover = M.min(top, row + 1) - M.max(sy, row)
      if (cover <= 0) continue
      acc[row * 4] = acc[row * 4]! + color[0] * cover
      acc[row * 4 + 1] = acc[row * 4 + 1]! + color[1] * cover
      acc[row * 4 + 2] = acc[row * 4 + 2]! + color[2] * cover
      acc[row * 4 + 3] = acc[row * 4 + 3]! + cover
      if (cover > 0.5 || depth[row * w + px]! > 1e8) depth[row * w + px] = at
    }
    top = sy
    prevZ = at
  }
  for (let row = 0; row < rows; row++) {
    const cover = acc[row * 4 + 3]!
    if (cover <= 0) continue
    const i = (row * w + px) * 4
    const grain = (hash(px, row) - 0.5) * 9
    for (let c = 0; c < 3; c++) out[i + c] = acc[row * 4 + c]! / cover + grain
    out[i + 3] = cover * 255
  }
}

// lays the painted columns [from, to) over the sky at the current horizon
function compose(p: Panorama, from: number, to: number) {
  const { w, h, horizon, base, depth, land } = p
  if (!land) return
  for (let y = horizon; y < h && y - horizon < land.rows; y++)
    for (let x = from; x < to; x++) {
      const s = ((y - horizon) * w + x) * 4
      const cover = land.color[s + 3]! / 255
      if (cover <= 0) continue
      const i = (y * w + x) * 4
      // soften with the neighbors, or thin crest shadows come out as stair steps
      const left = x > 0 && land.color[s - 1]! > 0 ? s - 4 : s
      const right = x < w - 1 && land.color[s + 7]! > 0 ? s + 4 : s
      const up = y > horizon && land.color[s - w * 4 + 3]! > 0 ? s - w * 4 : s
      const down = y - horizon < land.rows - 1 && land.color[s + w * 4 + 3]! > 0 ? s + w * 4 : s
      for (let c = 0; c < 3; c++) {
        const color =
          (4 * land.color[s + c]! +
            land.color[left + c]! +
            land.color[right + c]! +
            land.color[up + c]! +
            land.color[down + c]!) /
          8
        base[i + c] = base[i + c]! + (color - base[i + c]!) * cover
      }
      depth[y * w + x] = land.depth[s / 4]!
    }
}

/** Paints more of the land for up to `budget` milliseconds. */
export function develop(p: Panorama, budget: number) {
  const { land } = p
  if (!land || !isPainting(p)) return
  const start = Date.now()
  do {
    const { x, width } = land.order[land.next++]!
    paintColumn(land, x)
    for (let row = 0; row < land.rows; row++) {
      const at = row * land.w + x
      for (let n = 1; n < width; n++) {
        land.color.copyWithin((at + n) * 4, at * 4, at * 4 + 4)
        land.depth[at + n] = land.depth[at]!
      }
    }
    compose(p, x, x + width)
  } while (isPainting(p) && Date.now() - start < budget)
  p.crests = land.crests
  if (!isPainting(p)) {
    paintSky(p)
    compose(p, 0, land.w)
  }
}

/** Paints the whole land at once from twice the detail: slow, but without stair steps. */
export function refine(p: Panorama) {
  const { land } = p
  if (!land || !isPainting(p)) return
  const { w, rows } = land
  const fine: Land = {
    w: w * 2,
    rows: rows * 2,
    focal: land.focal * 2,
    color: new Uint8ClampedArray(w * rows * 16),
    depth: new Float32Array(w * rows * 4).fill(1e9),
    crests: [],
    order: [],
    next: 0,
  }
  for (let x = 0; x < fine.w; x++) paintColumn(fine, x, true)
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < w; x++) {
      const at = (y * fine.w + x) * 2
      const to = y * w + x
      let cover = 0
      const sum = [0, 0, 0]
      for (const s of [at, at + 1, at + fine.w, at + fine.w + 1]) {
        const a = fine.color[s * 4 + 3]!
        cover += a
        for (let c = 0; c < 3; c++) sum[c] = sum[c]! + fine.color[s * 4 + c]! * a
      }
      if (cover > 0) for (let c = 0; c < 3; c++) land.color[to * 4 + c] = sum[c]! / cover
      land.color[to * 4 + 3] = cover / 4
      land.depth[to] = fine.depth[at + fine.w]!
    }
  // the farthest sand closes the gap up to the horizon
  for (let x = 0; x < w; x++) {
    let y = 0
    while (y < rows && land.color[(y * w + x) * 4 + 3]! < 255) y++
    if (y < rows && y < 8)
      for (let up = 0; up < y; up++) {
        const from = (y * w + x) * 4
        land.color.copyWithin((up * w + x) * 4, from, from + 4)
        land.depth[up * w + x] = land.depth[y * w + x]!
      }
  }
  for (let i = 0; i < fine.crests.length; i += 6)
    land.crests.push(fine.crests[i]! / 2, fine.crests[i + 1]! / 2, fine.crests[i + 2]!)
  land.next = land.order.length
  p.crests = land.crests
  paintSky(p)
  compose(p, 0, w)
}

export function createPanorama(): Panorama {
  return {
    w: 0,
    h: 0,
    level: -1,
    isFull: false,
    horizon: 0,
    focal: 1,
    land: null,
    base: new Uint8ClampedArray(0),
    out: new Uint8ClampedArray(0),
    depth: new Float32Array(0),
    crests: [],
    grains: [],
    worm: null,
    walkers: [],
    nextWorm: 6,
    time: 0,
    storm: 0,
  }
}

/**
 * Sets the picture's size and level. `focal` is the lens and `deepest` the most
 * rows the picture will ever have: while both hold, the painted land is reused.
 * `isFull` is the whole-window picture, where the sand climbs from the bottom
 * edge to the top.
 */
export function resize(
  p: Panorama,
  w: number,
  h: number,
  level: number,
  focal: number,
  deepest: number,
  isFull = false,
) {
  const step = M.round(clamp(level) * 20) / 20
  const land = p.land
  const isNewLand = !land || land.w !== w || land.focal !== focal || land.rows < deepest
  if (isNewLand)
    p.land = {
      w,
      rows: deepest,
      focal,
      color: new Uint8ClampedArray(w * deepest * 4),
      depth: new Float32Array(w * deepest).fill(1e9),
      crests: [],
      order: paintOrder(w),
      next: 0,
    }
  else if (p.w === w && p.h === h && p.level === step && p.isFull === isFull) return
  if (p.w !== w || p.h !== h) {
    p.base = new Uint8ClampedArray(w * h * 4)
    p.out = new Uint8ClampedArray(w * h * 4)
    p.depth = new Float32Array(w * h)
    p.grains = []
  }
  p.w = w
  p.h = h
  p.level = step
  p.isFull = isFull
  p.focal = focal
  // the fuller the context, the higher the sand stands
  p.horizon = M.round(h * (isFull ? 0.9 - 0.86 * step : 0.62 - 0.38 * step))
  p.crests = p.land!.crests
  p.depth.fill(1e9)
  paintSky(p)
  compose(p, 0, w)
}

export function summon(p: Panorama) {
  if (p.worm || p.w === 0) return
  const dir = M.random() < 0.5 ? 1 : -1
  const z = 118 + M.random() * 34
  // screen position first, so it always surfaces in view
  const at = 0.5 - dir * (0.1 + M.random() * 0.14)
  p.worm = { t: 0, z, dir, x: ((at - 0.5) * p.w * z) / p.focal }
}

// soft round (or wind-stretched) spot, hidden behind anything nearer than z
function spot(
  p: Panorama,
  cx: number,
  cy: number,
  r: number,
  stretch: number,
  color: Rgb,
  alpha: number,
  z: number,
) {
  const rx = r * stretch
  const x0 = M.max(0, M.floor(cx - rx))
  const x1 = M.min(p.w - 1, M.ceil(cx + rx))
  const y0 = M.max(0, M.floor(cy - r))
  const y1 = M.min(p.h - 1, M.ceil(cy + r))
  const out = p.out
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - cy) / r
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx
      const d = dx * dx + dy * dy
      if (d >= 1 || p.depth[y * p.w + x]! < z * 0.96) continue
      const a = alpha * (1 - d) * (1 - d)
      const i = (y * p.w + x) * 4
      out[i] = out[i]! + (color[0] - out[i]!) * a
      out[i + 1] = out[i + 1]! + (color[1] - out[i + 1]!) * a
      out[i + 2] = out[i + 2]! + (color[2] - out[i + 2]!) * a
    }
  }
}

function project(p: Panorama, x: number, y: number, z: number) {
  return {
    x: p.w / 2 + (x * p.focal) / z,
    y: p.horizon + ((CAM - y) * p.focal) / z,
    k: p.focal / z,
  }
}

function burst(p: Panorama, x: number, y: number, z: number, n: number, force: number) {
  const at = project(p, x, y, z)
  for (let i = 0; i < n; i++) {
    const max = 0.6 + M.random() * 1.3
    p.grains.push({
      x: at.x + (M.random() - 0.5) * at.k * 9,
      y: at.y + M.random() * at.k * 1.5,
      vx: (M.random() - 0.5) * at.k * 9 * force,
      vy: -M.random() * at.k * 10 * force,
      g: at.k * 7,
      r: at.k * (0.5 + M.random() * 2),
      z: z - 4,
      life: max,
      max,
      alpha: 0.6,
      stretch: 1.4,
    })
  }
}

// the slow billow that hangs where something huge broke the sand
function cloud(p: Panorama, x: number, y: number, z: number) {
  const at = project(p, x, y, z)
  const max = 1.8 + M.random() * 1.6
  p.grains.push({
    x: at.x + (M.random() - 0.5) * at.k * 16,
    y: at.y - M.random() * at.k * 3,
    vx: (M.random() - 0.3) * at.k * 5,
    vy: -M.random() * at.k * 4,
    g: at.k * 0.8,
    r: at.k * (2 + M.random() * 4),
    z: z - 8,
    life: max,
    max,
    alpha: 0.4,
    stretch: 1.3,
  })
}

// one ring of the body: a lit sphere with grooves, clipped where it is under sand
function segment(
  p: Panorama,
  cx: number,
  cy: number,
  r: number,
  z: number,
  floor: number,
  band: number,
) {
  const out = p.out
  const air = 1 - M.exp(-M.max(0, z - 45) / 330)
  for (let y = M.max(0, M.floor(cy - r)); y <= M.min(p.h - 1, M.ceil(cy + r)); y++) {
    if (y > floor) break
    for (let x = M.max(0, M.floor(cx - r)); x <= M.min(p.w - 1, M.ceil(cx + r)); x++) {
      const nx = (x + 0.5 - cx) / r
      const ny = (y + 0.5 - cy) / r
      const d = nx * nx + ny * ny
      if (d >= 1 || p.depth[y * p.w + x]! < z - 6) continue
      const nz = M.sqrt(1 - d)
      const lambert = M.max(0, nx * SUN[0] - ny * SUN[1] - nz * SUN[2] * 0.55)
      const rim = M.pow(clamp(-nx * 0.9 - ny * 0.45), 3) * (1 - nz)
      const skin = 0.8 + 0.4 * noise(x / 2.6, y / 2.6)
      const lit = (0.46 + lambert * 0.95 + M.max(0, -ny) * 0.28) * band * skin
      const edge = clamp((1 - M.sqrt(d)) * r)
      const i = (y * p.w + x) * 4
      const body = [150 * lit + 190 * rim, 98 * lit + 122 * rim, 77 * lit + 70 * rim]
      for (let c = 0; c < 3; c++) {
        const color = body[c]! + (HAZE[c]! - body[c]!) * air
        out[i + c] = out[i + c]! + (color - out[i + c]!) * edge
      }
    }
  }
}

// the open maw seen at three quarters: petal-thin lip, rows of needle teeth
function maw(p: Panorama, cx: number, cy: number, r: number, z: number, tx: number, ty: number, floor: number) {
  const out = p.out
  const reach = r * 1.18
  for (let y = M.max(0, M.floor(cy - reach)); y <= M.min(p.h - 1, M.ceil(cy + reach)); y++) {
    if (y > floor) break
    for (let x = M.max(0, M.floor(cx - reach)); x <= M.min(p.w - 1, M.ceil(cx + reach)); x++) {
      if (p.depth[y * p.w + x]! < z - 6) continue
      const dx = (x + 0.5 - cx) / r
      const dy = (y + 0.5 - cy) / r
      // squashed along the body's axis
      const a = (dx * tx + dy * ty) / 0.62
      const b = -dx * ty + dy * tx
      const d = M.hypot(a, b)
      if (d >= 1.1) continue
      const angle = M.atan2(a, b)
      let color: Rgb
      if (d > 0.9) {
        const k = 0.6 + 0.5 * clamp(-dx - dy)
        color = [176 * k, 112 * k, 86 * k]
      } else {
        const throat = smooth(d / 0.9)
        color = [14 + 84 * throat, 6 + 30 * throat, 8 + 24 * throat]
        for (const [from, to, count] of [
          [0.9, 0.58, 30],
          [0.62, 0.4, 22],
        ] as const) {
          const tooth = M.abs(((angle / (M.PI * 2)) * count + 40) % 1 - 0.5) * 2
          const tip = clamp((d - to) / (from - to))
          if (d <= from && d >= to && tooth < tip * 0.8) {
            const k = 0.45 + 0.55 * tip * clamp(0.7 - b * 0.4)
            color = [238 * k, 206 * k, 168 * k]
          }
        }
      }
      const edge = clamp((1.1 - d) * r * 0.8)
      const i = (y * p.w + x) * 4
      for (let c = 0; c < 3; c++) out[i + c] = out[i + c]! + (color[c]! - out[i + c]!) * edge
    }
  }
}

function mound(p: Panorama, head: number, z: number, dir: number, t: number) {
  const out = p.out
  const k = p.focal / z
  const a = project(p, head - dir * 46, 0, z).x
  const b = project(p, head + dir * 5, 0, z).x
  for (let x = M.max(0, M.floor(M.min(a, b))); x < M.min(p.w, M.max(a, b)); x++) {
    const wx = ((x + 0.5 - p.w / 2) * z) / p.focal
    const behind = (head - wx) * dir
    const env = behind < 0 ? smooth(1 + behind / 5) : M.exp(-behind / 15)
    const lump = 0.6 + 0.8 * noise(wx * 0.45, t * 5) * (0.5 + env)
    const tall = 3.6 * env * lump * k
    const foot = project(p, wx, ground(wx, z), z).y + k * 0.7
    const under = tall * 0.45
    for (let y = M.max(0, M.floor(foot - tall)); y < M.min(p.h, foot + under); y++) {
      if (p.depth[y * p.w + x]! < z * 0.9) continue
      const up = (foot - y) / M.max(0.001, tall)
      const grain = (hash(x + ((t * 40) | 0), y) - 0.5) * 24
      // lit crown over a dark undercut
      const color =
        up > 0
          ? [120 + 126 * up + grain, 62 + 112 * up + grain, 44 + 70 * up + grain]
          : [72, 34, 36]
      const alpha = up > 0 ? clamp(y + 1 - (foot - tall)) * clamp(env * 3) : clamp(env * 1.4) * (1 + up / 0.45) * 0.7
      const i = (y * p.w + x) * 4
      for (let c = 0; c < 3; c++) out[i + c] = out[i + c]! + (color[c]! - out[i + c]!) * clamp(alpha)
    }
  }
}

function drawWorm(p: Panorama, worm: Worm) {
  const { t, x, z, dir } = worm
  if (t < SIGN) {
    // wormsign: the sand bulges and churns as something travels beneath it
    const head = x - dir * (SIGN - t) * 13
    mound(p, head, z, dir, t)
    burst(p, head, ground(head, z) + 2, z, 2, 0.4)
    if (M.random() < 0.2) cloud(p, head - dir * 8, ground(head, z), z)

    return
  }
  const u = (t - SIGN) / BREACH
  const base = ground(x, z)
  const span = 56
  const height = 34
  // the body follows one arc: up out of the sand, over, and back down
  const at = (s: number) => ({
    x: x + dir * (s - 0.5) * span,
    y: base - 5 + M.sin(clamp(s) * M.PI) * height,
  })
  const head = u * 1.75
  const length = 0.72
  const rings = 70
  let front: { x: number; y: number; r: number; tx: number; ty: number; floor: number } | null = null
  for (let i = rings; i >= 0; i--) {
    const s = head - (i / rings) * length
    if (s < 0 || s > 1) continue
    const here = at(s)
    const next = at(s + 0.01)
    const pos = project(p, here.x, here.y, z)
    const taper = 1 - M.pow(i / rings, 2.2) * 0.55
    const radius = 7.4 * taper * pos.k * (i % 7 === 6 ? 1.07 : i % 7 === 0 ? 0.95 : 1)
    const floor = project(p, here.x, ground(here.x, z), z).y + pos.k * 0.6
    const to = project(p, next.x, next.y, z)
    const len = M.hypot(to.x - pos.x, to.y - pos.y) || 1
    const tx = (to.x - pos.x) / len
    const ty = (to.y - pos.y) / len
    segment(p, pos.x, pos.y, radius, z, floor, i % 7 === 0 ? 0.5 : i % 7 === 6 ? 1.3 : 1)
    if (i === 0) front = { x: pos.x, y: pos.y, r: radius, tx, ty, floor }
  }
  if (front) maw(p, front.x + front.tx * front.r * 0.62, front.y + front.ty * front.r * 0.62, front.r * 0.98, z, front.tx, front.ty, front.floor)
  // sand erupts where the body crosses the surface
  for (const [end, busy] of [
    [-0.43, u < 0.6],
    [0.43, head > 0.88 && head - length < 0.96],
  ] as const) {
    if (!busy) continue
    const bx = x + end * dir * span
    const by = ground(bx, z)
    burst(p, bx, by, z, 14, 1.15)
    cloud(p, bx, by, z)
  }
}

type Point = [number, number]

// crisp filled outline, lit from the left like everything under this sun
function shape(p: Panorama, points: Point[], lit: Rgb, shade: Rgb, z: number, folds = 0) {
  const xs = points.map(q => q[0])
  const ys = points.map(q => q[1])
  const left = M.min(...xs)
  const wide = M.max(1, M.max(...xs) - left)
  const top = M.min(...ys)
  for (let y = M.max(0, M.floor(top)); y <= M.min(p.h - 1, M.ceil(M.max(...ys))); y++)
    for (let x = M.max(0, M.floor(left)); x <= M.min(p.w - 1, M.ceil(left + wide)); x++) {
      if (p.depth[y * p.w + x]! < z * 0.96) continue
      let hits = 0
      for (let n = 0; n < 9; n++) {
        const sx = x + ((n % 3) + 0.5) / 3
        const sy = y + (M.floor(n / 3) + 0.5) / 3
        let isIn = false
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const [ax, ay] = points[i]!
          const [bx, by] = points[j]!
          if (ay > sy !== by > sy && sx < ((bx - ax) * (sy - ay)) / (by - ay) + ax) isIn = !isIn
        }
        if (isIn) hits++
      }
      if (!hits) continue
      const across = (x + 0.5 - left) / wide
      const light = clamp(1.05 - across * 1.25 + (noise(across * 7, (y - top) / 14) - 0.5) * folds)
      const i = (y * p.w + x) * 4
      for (let c = 0; c < 3; c++)
        p.out[i + c] = p.out[i + c]! + (shade[c]! + (lit[c]! - shade[c]!) * light - p.out[i + c]!) * (hits / 9)
    }
}

// a limb: round at both ends, thinning from ra to rb
function limb(ax: number, ay: number, bx: number, by: number, ra: number, rb: number) {
  const turn = M.atan2(by - ay, bx - ax)
  const points: Point[] = []
  for (let i = 0; i <= 4; i++) {
    const a = turn + M.PI * (0.5 + i / 4)
    points.push([ax + M.cos(a) * ra, ay + M.sin(a) * ra])
  }
  for (let i = 0; i <= 4; i++) {
    const a = turn + M.PI * (i / 4 - 0.5)
    points.push([bx + M.cos(a) * rb, by + M.sin(a) * rb])
  }

  return points
}

const WALK_Z = 105
const BODY = 7
const GAP = BODY * 1.3

// The sandwalk: drags, sweeps, slips back and stops in no order, so that no beat
// reaches a worm. While one is near, nobody takes another step.
// Distances run forward, which on screen is leftward, into the wind.
function sandwalk(p: Panorama, dt: number) {
  const edge = ((p.w / 2) * WALK_Z) / p.focal + BODY
  const last = p.walkers[1]
  if (!last || last.x > edge) {
    const start = last ? -edge : -edge * 0.35
    p.walkers = [start, start - GAP].map(x => (
      { x, low: 0.05, feet: [x - 0.6, x + 0.6], foot: 0, from: x - 0.6, to: x - 0.6, kind: 'stop', t: 0, span: 0.5, marks: [] }
    ))
  }
  // each in their own time, but never far apart: the one behind keeps a distance,
  // the one ahead waits
  const [chani, paul] = p.walkers as [Walker, Walker]
  const apart = chani.x - paul.x
  move(p, chani, dt, chani.x + (GAP * 1.35 - apart))
  move(p, paul, dt, paul.x + (apart - GAP * 0.85))
}

function move(p: Panorama, it: Walker, dt: number, limit: number) {
  it.t += dt
  if (it.t >= it.span && !p.worm) {
    if (it.kind !== 'stop') it.marks.push({ x: it.to, from: it.kind === 'step' ? it.to : it.from, arc: it.kind === 'sweep' ? 1 : 0, age: 0 })
    // now and then the same foot goes again
    if (M.random() < 0.78) it.foot = it.foot ? 0 : 1
    const own = it.feet[it.foot]!
    const other = it.feet[it.foot ? 0 : 1]!
    // never two stops in a row, or it looks stuck
    const roll = it.x > limit ? 0 : it.kind === 'stop' ? 0.2 + M.random() * 0.8 : M.random()
    const some = M.random()
    it.kind = roll < 0.2 ? 'stop' : roll < 0.45 ? 'drag' : roll < 0.72 ? 'sweep' : roll < 0.84 ? 'back' : 'step'
    it.t = 0
    it.from = own
    if (it.kind === 'stop') [it.to, it.span] = [own, 0.3 + some * 1.3]
    else if (it.kind === 'drag') [it.to, it.span] = [M.max(own, other + 0.4 + some * 0.9), 0.9 + some * 0.8]
    else if (it.kind === 'sweep') [it.to, it.span] = [M.max(own, other + 1.1 + some * 1.1), 0.9 + M.random() * 0.7]
    else if (it.kind === 'back') [it.to, it.span] = [M.max(own - 0.9, other - 2.4), 0.5 + some * 0.4]
    else [it.to, it.span] = [M.max(own, other + 0.6 + some * 1.5), 0.3 + some * 0.25]
  }
  it.feet[it.foot] = it.from + (it.to - it.from) * smooth(it.t / it.span)
  it.x += ((it.feet[0]! + it.feet[1]!) / 2 - it.x) * M.min(1, dt * 4)
  const low = p.worm ? 0.2 : it.kind === 'stop' ? 0.05 : it.kind === 'sweep' ? 0.1 : 0.075
  it.low += (low - it.low) * M.min(1, dt * 3)
  for (const mark of it.marks) mark.age += dt
  while (it.marks.length && it.marks[0]!.age > 24) it.marks.shift()
}

type Look = {
  size: number
  cloak: Rgb
  robe: Rgb
  sash: Rgb
  hair: Rgb
  skin: Rgb
}
const CHANI: Look = {
  size: 0.97, cloak: [206, 164, 124], robe: [146, 126, 112], sash: [52, 104, 156], hair: [74, 44, 36], skin: [204, 144, 106],
}
const PAUL: Look = {
  size: 1.04, cloak: [82, 62, 58], robe: [112, 88, 78], sash: [46, 32, 32], hair: [44, 30, 32], skin: [226, 172, 136],
}
const DARK: Rgb = [34, 20, 24]

function walkers(p: Panorama, dt: number) {
  sandwalk(p, dt)
  if (project(p, 0, ground(0, WALK_Z), WALK_Z).k * BODY < 6) return
  for (const it of p.walkers) trail(p, it)
  figure(p, dt, p.walkers[1]!, PAUL)
  figure(p, dt, p.walkers[0]!, CHANI)
}

const place = (p: Panorama, x: number) => project(p, -x, ground(-x, WALK_Z), WALK_Z)

function trail(p: Panorama, it: Walker) {
  const near = WALK_Z - 2
  const at = place(p, it.x)
  const tall = at.k * BODY
  // the uneven trail left behind
  for (const mark of it.marks) {
    const n = mark.from === mark.x ? 1 : 7
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? i / (n - 1) : 1
      const x = mark.from + (mark.x - mark.from) * u
      const dot = place(p, x)
      const dip = mark.arc * M.sin(u * M.PI) * tall * 0.07
      spot(p, dot.x, dot.y + dip, tall * 0.035, 2, DARK, 0.34 * (1 - mark.age / 24), near)
    }
  }
  // shadow thrown away from the low sun
  for (let i = 0; i < 12; i++)
    spot(p, at.x + (i * 0.13 + 0.05) * tall, at.y + i * tall * 0.004, tall * (0.075 - i * 0.003), 2.2, DARK, 0.42 - i * 0.02, near)
}

function figure(p: Panorama, dt: number, it: Walker, look: Look) {
  const at = place(p, it.x)
  const tall = at.k * BODY * look.size
  const near = WALK_Z - 2
  const dark = DARK
  const on = (x: number, y: number): Point => [at.x - x * tall, at.y - y * tall]
  const part = (points: Point[], lit: Rgb, shade: Rgb, folds = 0) =>
    shape(p, points.map(([x, y]) => on(x, y)), lit, shade, near, folds)
  const dim = (c: Rgb, by = 0.36): Rgb => [c[0] * by + 8, c[1] * by + 4, c[2] * by + 6]

  const u = clamp(it.t / it.span)
  const isMoving = it.t < it.span && it.kind !== 'stop'
  const hip: Point = [0, 0.47 - it.low]
  const lean = 0.035 + it.low * 0.55
  const chest = 0.8 - it.low
  const wind = 0.75 + 0.5 * noise(p.time * 0.9, 3)
  const flap = (s: number) => (noise(p.time * 1.7 - s * 2.4, s * 2) - 0.5) * 0.13 * s

  const isChani = look === CHANI
  // the cloak behind, pulled out by the wind; hers is a short wrap of gauze
  const [fly, fall] = isChani ? [0.3, 0.33] : [0.36, 0.13]
  const cloak: Point[] = [[lean + 0.06, chest + 0.03], [lean - 0.06, chest + 0.02]]
  for (let i = 1; i <= 7; i++) {
    const s = i / 7
    cloak.push([lean * (1 - s) - 0.07 - fly * wind * s ** 1.5 + flap(s), chest * (1 - s) + (fall + 0.1 * wind) * s + flap(s + 0.4) * 0.7])
  }
  if (isChani) cloak.push([-0.17 * wind + flap(1.1), 0.3 + 0.03 * wind], [-0.07 + flap(0.9) * 0.5, 0.36], [0, chest - 0.16])
  else cloak.push([-0.27 * wind + flap(1.1), 0.12 + 0.03 * wind], [-0.12 + flap(0.9) * 0.5, 0.1], [0.02, 0.15], [0.06, 0.45 - it.low * 0.8])
  part(cloak, look.cloak, dim(look.cloak), 1)

  // legs in the stillsuit, bent at the knee
  for (const foot of [1, 0] as const) {
    const swing = isMoving && it.foot === foot ? M.sin(u * M.PI) : 0
    const spotAt = place(p, it.feet[foot]!)
    const lift = it.kind === 'step' ? swing * 0.07 : 0
    const out = it.kind === 'sweep' ? swing * 0.07 : 0
    const fx = (at.x - spotAt.x) / tall
    const fy = (at.y - spotAt.y) / tall + 0.03 + lift - out
    const reach = M.hypot(fx - hip[0], hip[1] - fy)
    const bend = M.sqrt(M.max(0, 0.25 ** 2 - (reach / 2) ** 2))
    const kx = (hip[0] + fx) / 2 + ((hip[1] - fy) / reach) * bend
    const ky = (hip[1] + fy) / 2 + ((fx - hip[0]) / reach) * bend
    const suit: Rgb = isChani ? (foot ? [80, 68, 62] : [130, 112, 100]) : foot ? [58, 40, 40] : [92, 66, 58]
    part(limb(hip[0], hip[1], kx, ky, 0.055, 0.042), suit, dark)
    part(limb(kx, ky, fx, fy, 0.042, 0.03), suit, dark)
    part(limb(fx - 0.015, fy - 0.008, fx + 0.06, fy - 0.014, 0.027, 0.017), [74, 50, 42], dark)
    // a dragged foot pushes a little sand along
    if (swing > 0.3 && it.kind !== 'step' && M.random() < dt * 14)
      p.grains.push({
        x: spotAt.x - tall * 0.04, y: spotAt.y + out * tall, vx: tall * 0.15, vy: -tall * 0.12, g: tall * 0.3,
        r: tall * 0.035, z: near - 2, life: 0.8, max: 0.8, alpha: 0.4, stretch: 1.6,
      })
  }

  // robe, sash and arms
  const sway = clamp((it.feet[1]! - it.feet[0]!) / BODY, -0.3, 0.3)
  const hem = 0.27 - it.low * 0.45
  if (isChani) {
    // a grey stillsuit, close to the body, with its ribs and tubes
    part(
      [
        [lean - 0.07, chest - 0.01], [lean - 0.02, chest + 0.035], [lean + 0.04, chest + 0.025], [lean + 0.072, chest - 0.05], [lean + 0.058, chest - 0.12],
        [0.052, hip[1] + 0.1], [0.07, hip[1] + 0.02], [0.06, hip[1] - 0.06], [-0.05, hip[1] - 0.06], [-0.075, hip[1] + 0.02], [-0.04, hip[1] + 0.1], [lean - 0.075, chest - 0.1],
      ],
      look.robe, dim(look.robe), 0.5,
    )
    for (let i = 0; i < 4; i++) {
      const s = 0.2 + i * 0.2
      const [x, y] = [lean * (1 - s), chest * (1 - s) + hip[1] * s]
      part(limb(x - 0.045, y - 0.012, x + 0.05, y, 0.0065, 0.0065), dim(look.robe, 0.55), dim(look.robe))
    }
  } else {
    part(
      [
        [lean - 0.085, chest - 0.02], [lean - 0.03, chest + 0.035], [lean + 0.045, chest + 0.03], [lean + 0.09, chest - 0.03],
        [0.07, hip[1] + 0.06], [0.105 + sway * 0.3, hem + 0.05], [0.085 + sway * 0.3, hem - 0.01], [0.03, hem + 0.045],
        [-0.03, hem - 0.02], [-0.13 + flap(0.8), hem - 0.045], [-0.12 + flap(0.5), hem + 0.05], [-0.075, hip[1] + 0.06],
      ],
      look.robe, dim(look.robe), 0.8,
    )
    part(limb(-0.07, hip[1] + 0.05, 0.072, hip[1] + 0.045, 0.014, 0.014), look.sash, dim(look.sash))
  }
  const hand: Point = [lean + 0.1 + sway * 0.45, hip[1] + 0.06 + M.abs(sway) * 0.25]
  const elbow: Point = [lean - 0.035 + sway * 0.25, chest - 0.17]
  part(limb(lean - 0.02, chest - 0.03, elbow[0], elbow[1], 0.042, 0.034), dim(look.robe, 0.88), dim(look.robe))
  part(limb(elbow[0], elbow[1], hand[0], hand[1], 0.034, 0.022), dim(look.robe, 0.76), dim(look.robe))

  // hoods down: her long hair and his short curls tell them apart from far away
  const [hx, hy] = [lean + 0.022, chest + 0.1]
  // a lock of hair or cloth, from (x, y) back along the wind
  const lock = (x: number, y: number, long: number, thick: number, drop: number, c: Rgb) => {
    const top: Point[] = []
    for (let i = 0; i <= 6; i++) {
      const s = i / 6
      top.push([x - long * wind * s, y - drop * s ** 1.4 + flap(s) * 0.8])
    }
    part([...top, ...top.map(([a, b], i): Point => [a, b - thick * (1 - (i / 6) ** 2 * 0.85)]).reverse()], c, dim(c, 0.45))
  }
  if (isChani) {
    lock(hx - 0.02, hy + 0.06, 0.3, 0.12, 0.13, look.hair)
    lock(hx - 0.02, hy + 0.01, 0.25, 0.11, 0.17, dim(look.hair, 0.85))
  }
  part(limb(lean + 0.005, chest + 0.01, hx, hy - 0.04, 0.034, 0.03), look.skin, dim(look.skin, 0.5))
  // cloth round the neck: his hood, her gauze lying over the shoulders
  if (isChani)
    part(
      [
        [lean - 0.1, chest - 0.05], [lean - 0.095, chest + 0.03], [lean - 0.05, chest + 0.068], [lean + 0.01, chest + 0.05], [lean + 0.06, chest + 0.045],
        [lean + 0.088, chest], [lean + 0.06, chest - 0.055], [lean + 0.01, chest - 0.03], [lean - 0.05, chest - 0.085],
      ],
      look.cloak, dim(look.cloak, 0.5), 1,
    )
  else
    part(
      [[lean - 0.1, chest + 0.015], [lean - 0.07, chest + 0.065], [lean - 0.01, chest + 0.05], [lean + 0.055, chest + 0.045], [lean + 0.075, chest + 0.005], [lean, chest - 0.02]],
      dim(look.robe, 0.92), dim(look.robe),
    )
  const jaw = isChani ? 0 : 0.008
  part(
    [
      [hx - 0.045, hy - 0.035], [hx - 0.05, hy + 0.03], [hx, hy + 0.066], [hx + 0.043, hy + 0.05], [hx + 0.05, hy + 0.014],
      [hx + 0.066, hy - 0.01], [hx + 0.051, hy - 0.02], [hx + 0.05 + jaw, hy - 0.05 - jaw], [hx + 0.02, hy - 0.062 - jaw],
    ],
    look.skin, dim(look.skin, 0.5),
  )
  if (isChani) {
    part(
      [[hx - 0.05, hy - 0.05], [hx - 0.075, hy], [hx - 0.066, hy + 0.055], [hx - 0.02, hy + 0.088], [hx + 0.03, hy + 0.078], [hx + 0.05, hy + 0.045], [hx + 0.01, hy + 0.035], [hx - 0.012, hy - 0.01]],
      look.hair, dim(look.hair, 0.45),
    )
    // her blue scarf, over the top of the head and tied behind, its ends in the wind
    lock(hx - 0.06, hy + 0.05, 0.2, 0.04, 0.05, look.sash)
    lock(hx - 0.06, hy + 0.035, 0.15, 0.034, 0.09, dim(look.sash, 0.8))
    part(
      [[hx - 0.076, hy + 0.02], [hx - 0.074, hy + 0.066], [hx - 0.03, hy + 0.098], [hx + 0.022, hy + 0.092], [hx + 0.054, hy + 0.058], [hx + 0.046, hy + 0.04], [hx - 0.01, hy + 0.05]],
      [72, 128, 178], dim(look.sash, 0.6), 0.4,
    )
  } else {
    part(
      [
        [hx - 0.04, hy - 0.04], [hx - 0.078, hy - 0.03 + flap(0.6) * 0.3], [hx - 0.066, hy], [hx - 0.094, hy + 0.024 + flap(0.8) * 0.4], [hx - 0.074, hy + 0.045],
        [hx - 0.082, hy + 0.08 + flap(0.9) * 0.4], [hx - 0.04, hy + 0.082], [hx - 0.018, hy + 0.108], [hx + 0.016, hy + 0.09], [hx + 0.048, hy + 0.094],
        [hx + 0.05, hy + 0.066], [hx + 0.068, hy + 0.044], [hx + 0.036, hy + 0.036], [hx + 0.004, hy + 0.038], [hx - 0.016, hy + 0.002],
      ],
      look.hair, dim(look.hair, 0.45),
    )
  }
  // the eyes of Ibad
  const eye = on(hx + 0.038, hy + 0.012)
  spot(p, eye[0], eye[1], M.max(1, tall * 0.016), 1.3, [70, 170, 255], 1, near)
}

function storm(p: Panorama, t: number) {
  const { w, h, out } = p
  const cell = 4
  const cols = M.ceil(w / cell) + 2
  const rows = M.ceil(h / cell) + 2
  const density = new Float32Array(cols * rows)
  const tone = new Float32Array(cols * rows)
  const front = w * (1.1 - t * 0.42)
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = i * cell
      const y = j * cell
      const u = x / h + p.time * 2.4
      const v = y / h
      const wu = u + noise(u * 1.3, v * 2.1) * 0.35
      const wv = v + noise(u * 1.1 + 5, v * 1.7) * 0.18
      const billow =
        noise(wu * 1.6 + wv, wv * 4.5) * 0.46 +
        noise(wu * 4.3 - wv * 2, wv * 11 + wu) * 0.27 +
        noise(wu * 11 + wv * 3, wv * 27 - wu * 2) * 0.15 +
        // long streaks dragged out by the wind
        noise(wu * 1.2, wv * 34) * 0.12
      const edge = smooth((x - front + (billow - 0.5) * h * 2.2) / (h * 0.9))
      const tail = smooth((front + w * 1.25 - x) / (w * 0.35))
      // thinner up high, so the sky still shows at the top of the wall
      const lift = clamp(0.45 + v * 0.9 + (billow - 0.5) * 1.4)
      density[j * cols + i] = edge * tail * lift
      tone[j * cols + i] = clamp((noise(wu * 1.8 + 9 - wv, wv * 5.5) * 0.65 + noise(wu * 5.5 + wv * 2, wv * 14) * 0.35) * 2 - 0.5)
    }
  for (let y = 0; y < h; y++) {
    const gy = y / cell
    const j = gy | 0
    const fy = gy - j
    for (let x = 0; x < w; x++) {
      const gx = x / cell
      const i = gx | 0
      const fx = gx - i
      const n = j * cols + i
      const top = density[n]! + (density[n + 1]! - density[n]!) * fx
      const low = density[n + cols]! + (density[n + cols + 1]! - density[n + cols]!) * fx
      const a = (top + (low - top) * fy) * 0.94
      if (a <= 0.004) continue
      const k = tone[n]! + (tone[n + 1]! - tone[n]!) * fx
      const m = k + (tone[n + cols]! + (tone[n + cols + 1]! - tone[n + cols]!) * fx - k) * fy
      const speck = (hash(x + ((p.time * 700) | 0), y) - 0.5) * 8
      const at = (y * w + x) * 4
      out[at] = out[at]! + (134 + 76 * m + speck - out[at]!) * a
      out[at + 1] = out[at + 1]! + (83 + 58 * m + speck - out[at + 1]!) * a
      out[at + 2] = out[at + 2]! + (66 + 36 * m + speck - out[at + 2]!) * a
    }
  }
}

export function sweep(p: Panorama, seconds = 6) {
  p.storm = seconds
}

/** Advances by dt seconds and returns the frame's RGBA pixels. */
export function frame(p: Panorama, dt: number): Uint8ClampedArray {
  develop(p, 45)
  p.time += dt
  p.out.set(p.base)
  const { w, h, horizon } = p

  // wind lifting sand off the crests
  const crests = p.crests.length / 3
  for (let n = 0; n < w * dt * 0.12 && crests > 0 && p.grains.length < 900; n++) {
    const i = M.floor(M.random() * crests) * 3
    const z = p.crests[i + 2]!
    const gust = 0.3 + noise(p.crests[i]! / 160 - p.time * 0.5, p.time * 0.2)
    const max = 0.8 + M.random() * 1.4
    p.grains.push({
      x: p.crests[i]!,
      y: p.horizon + p.crests[i + 1]!,
      vx: (14 + M.random() * 30) * gust * M.min(2, 80 / z),
      vy: (-2 - M.random() * 6) * gust,
      g: 4,
      r: 0.8 + M.random() * M.min(1.8, 90 / z),
      z: z - 2,
      life: max,
      max,
      alpha: 0.36 * gust,
      stretch: 7,
    })
  }

  // low veils of dust crawling along the horizon
  for (let i = 0; i < 7; i++) {
    const x = ((hash(i, 1) * w + p.time * (7 + i * 2.5)) % (w * 1.3)) - w * 0.15
    const y = horizon + h * (0.02 + hash(i, 2) * 0.16)
    spot(p, x, y, h * (0.018 + hash(i, 3) * 0.03), 13, [240, 180, 126], 0.3, 130 + hash(i, 4) * 150)
  }

  if (p.worm) {
    p.worm.t += dt
    drawWorm(p, p.worm)
    if (p.worm.t > SIGN + BREACH) {
      p.worm = null
      p.nextWorm = p.time + 14 + M.random() * 20
    }
  } else if (p.time > p.nextWorm) summon(p)

  walkers(p, dt)

  let kept = 0
  for (const s of p.grains) {
    s.life -= dt
    if (s.life <= 0) continue
    s.x += s.vx * dt
    s.y += s.vy * dt
    s.vy += s.g * dt
    const age = 1 - s.life / s.max
    const fade = M.min(1, age * 6) * (1 - age)
    const r = s.r * (1 + age * 1.6)
    const a = s.alpha * fade * 1.4
    if (s.stretch < 2) {
      spot(p, s.x + r * 0.3, s.y + r * 0.35, r, s.stretch, [146, 82, 62], a * 0.8, s.z)
      spot(p, s.x - r * 0.18, s.y - r * 0.2, r * 0.8, s.stretch, [244, 188, 126], a, s.z)
    } else spot(p, s.x, s.y, r, s.stretch, [232, 164, 104], a, s.z)
    p.grains[kept++] = s
  }
  p.grains.length = kept

  // compaction: a billowing wall of sand crosses the view, right to left
  if (p.storm > 0) {
    p.storm -= dt
    storm(p, 6 - p.storm)
  }

  return p.out
}

/** Fades a frame toward the terminal's background. */
export function fadeTo(pixels: Uint8ClampedArray, opacity: number, bg: number) {
  if (opacity >= 1) return pixels
  const r = (bg >> 16) & 255
  const g = (bg >> 8) & 255
  const b = bg & 255
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = r + (pixels[i]! - r) * opacity
    pixels[i + 1] = g + (pixels[i + 1]! - g) * opacity
    pixels[i + 2] = b + (pixels[i + 2]! - b) * opacity
  }

  return pixels
}
