import { expect, test } from 'claude-code/testing'

import { createPanorama, frame, resize, summon } from './pixels'

test('the walker keeps no beat, and holds still while a worm is near', () => {
  const p = createPanorama()
  p.nextWorm = 1e9
  resize(p, 60, 40, 0.6, 50, 40, true)
  frame(p, 0.1)

  const starts: number[] = []
  let was = p.walker!.t
  const begun = p.walker!.x
  for (let i = 0; i < 300; i++) {
    frame(p, 0.1)
    if (p.walker!.t < was) starts.push(p.time)
    was = p.walker!.t
  }
  const gaps = starts.slice(1).map((t, i) => t - starts[i]!)
  expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.6)
  expect(p.walker!.x).toBeGreaterThan(begun)

  summon(p)
  for (let i = 0; i < 20; i++) frame(p, 0.1)
  const feet = [...p.walker!.feet]
  for (let i = 0; i < 50; i++) frame(p, 0.1)
  expect(p.worm).not.toBeNull()
  expect(p.walker!.feet).toEqual(feet)
})
