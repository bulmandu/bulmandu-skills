import { expect, test } from 'claude-code/testing'

import { createPanorama, frame, resize, summon } from './pixels'

test('the walkers keep no beat, and hold still while a worm is near', () => {
  const p = createPanorama()
  p.nextWorm = 1e9
  resize(p, 60, 40, 0.6, 50, 40, true)
  frame(p, 0.1)

  const starts: number[] = []
  let was = p.walkers[0]!.t
  const begun = p.walkers[0]!.x
  for (let i = 0; i < 300; i++) {
    frame(p, 0.1)
    if (p.walkers[0]!.t < was) starts.push(p.time)
    was = p.walkers[0]!.t
  }
  const gaps = starts.slice(1).map((t, i) => t - starts[i]!)
  expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.6)
  expect(p.walkers[0]!.x).toBeGreaterThan(begun)

  summon(p)
  for (let i = 0; i < 20; i++) frame(p, 0.1)
  const feet = p.walkers.map(it => [...it.feet])
  for (let i = 0; i < 50; i++) frame(p, 0.1)
  expect(p.worm).not.toBeNull()
  expect(p.walkers.map(it => it.feet)).toEqual(feet)
})

test('Paul stays behind Chani, close but never on her heels, all the way across', () => {
  const p = createPanorama()
  p.nextWorm = 1e9
  resize(p, 60, 40, 0.6, 50, 40, true)
  frame(p, 0.1)

  let crossings = 0
  let was = p.walkers[0]!.x
  for (let i = 0; i < 6000; i++) {
    frame(p, 0.1)
    const [chani, paul] = p.walkers
    if (chani!.x < was - 20) crossings++
    was = chani!.x
    expect(chani!.x - paul!.x).toBeGreaterThan(5)
    expect(chani!.x - paul!.x).toBeLessThan(15)
  }
  expect(crossings).toBeGreaterThan(1)
})
