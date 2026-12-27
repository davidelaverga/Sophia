// What makes the canvas feel alive (docs/plans/project-map.md): the wave and the rise under a hand, a wheel that is one move,
// a throw that slows, an edge that gives, and a drawing that gives up dots before it gives up smoothness.
import assert from 'node:assert/strict'
import { afterEach, before, describe, it } from 'node:test'
import { CLOSEST, type Camera } from './camera.ts'
import { carried, gives, isPast, speedOf, throwStep, zoomOn, zoomStep, type Zooming } from './momentum.ts'
import { LEVELS, paced, SHARP, type Sharp } from './scene/sharp.ts'
import { handAt, onStrike, stirred, strike, swellAt } from './touch.ts'

const HERE = { x: 100, y: 100 }
const least = 0.2
const all = (z: Zooming, dt: number) => {
  let [on, k, steps]: [Zooming | null, number, number] = [z, 1, 0]
  while (on && steps < 500) {
    const { by, next } = zoomStep(on, dt)
    ;[k, on, steps] = [k * by, next, steps + 1]
  }
  return { k, steps }
}
const far = (dt: number) => {
  let [speed, x]: [{ x: number; y: number } | null, number] = [{ x: 2, y: 0 }, 0]
  while (speed) {
    const { by, next } = throwStep(speed, dt)
    ;[x, speed] = [x + by.x, next]
  }
  return x
}
const box = { left: 0, top: 0, right: 1000, bottom: 1000 }
const c = (x: number): Camera => ({ x, y: 500, k: 1 })
const run = (gap: (s: Sharp) => number, frames = 200) => {
  let s = SHARP
  for (let i = 0; i < frames; i += 1) s = paced(s, gap(s))
  return s
}

describe('the model under a hand', () => {
  before(() => {
    Object.assign(globalThis, { window: { matchMedia: () => ({ matches: false }) } })
  })
  afterEach(() => handAt(HERE, 0))

  it('rises under it and less the farther off, and gives way under a press', () => {
    const now = performance.now()
    handAt(HERE, 1)
    const [under, beside, away] = [100, 220, 700].map((x) => swellAt({ x, y: 100 }, 200, now))
    assert.ok((under ?? 0) > 7 && (beside ?? 0) > 1 && (beside ?? 0) < (under ?? 0) && (away ?? 1) < 0.01)
    assert.ok(swellAt(HERE, 34, now) < swellAt(HERE, 200, now) / 4, 'a small model moves by as little')
    handAt(HERE, -0.75)
    assert.ok(swellAt(HERE, 200, now) < -5)
  })

  it('sends a wave out from a press: near first, then far, and then nothing', () => {
    let told = 0
    const quiet = onStrike(() => {
      told += 1
    })
    strike(HERE, 12)
    quiet()
    const now = performance.now()
    const at = (x: number, t: number) => swellAt({ x, y: 100 }, 200, now + t)
    assert.equal(told, 1)
    assert.ok(at(150, 40) > at(500, 40))
    assert.ok(at(500, 300) > at(150, 300) && at(500, 300) > 1)
    assert.ok(stirred(now + 100) && !stirred(now + 2000))
    assert.equal(at(500, 2000), 0)
  })
})

describe('what the camera does of itself after a hand', () => {
  it('comes as near as the wheel asked, in many small steps, however often it is drawn', () => {
    const asked = zoomOn(zoomOn(null, HERE, 1.2, 1, least), HERE, 1.1, 1, least)
    for (const dt of [8, 16, 40]) assert.ok(Math.abs(all(asked, dt).k - 1.32) < 0.002)
    assert.ok(all(asked, 16).steps > 10)
    assert.ok(zoomStep(asked, 14).by > 1.03, 'and something of it at once')
  })

  it('never goes nearer or farther than it may, and turns back without going through what was left', () => {
    let on: Zooming | null = null
    for (let i = 0; i < 40; i += 1) on = zoomOn(on, HERE, 1.3, 1, least)
    assert.ok(on && Math.abs(Math.exp(on.left) - CLOSEST) < 1e-9)
    assert.ok(zoomOn(on, HERE, 0.5, CLOSEST, least).left < 0)
  })

  it('is thrown as fast as the finger left, and not at all where the finger had stopped', () => {
    const trail = [0, 16, 32, 48].map((t) => ({ x: t * 2, y: 0, t }))
    assert.ok(Math.abs(speedOf(trail, 50).x - 1.92) < 0.01)
    assert.deepEqual(speedOf(trail, 400), { x: 0, y: 0 })
    assert.deepEqual(speedOf([], 10), { x: 0, y: 0 })
  })

  it('slows to nothing, and goes as far however often it is drawn', () => {
    assert.ok(far(8) > 500 && Math.abs(far(8) - far(33)) < 12, `${String(far(8))} ${String(far(33))}`)
  })

  it('gives past the edge, less than it is pulled, and follows whole on the way back', () => {
    assert.equal(gives(c(500), c(600), box).x, 600)
    const past = gives(c(1000), c(1100), box)
    assert.ok(past.x > 1020 && past.x < 1050 && isPast(past, box))
    assert.ok(gives(past, c(past.x + 100), box).x < past.x + 50)
    assert.equal(gives(past, c(past.x - 10), box).x, past.x - 10)
    assert.ok(gives(c(0), c(-100), box).x > -50 && gives(c(0), c(-100), box).x < 0)
  })

  it('turns with the speed it had, and has given it up by the end', () => {
    assert.equal(carried(2, 0), 0)
    assert.ok(Math.abs(carried(2, 1) - 2) < 0.05)
    assert.ok(carried(2, 700) < 0.1)
  })
})

describe('how finely it is drawn while it moves', () => {
  it('is drawn whole where the card keeps up, and with fewer dots until it does where it can’t', () => {
    assert.equal(run(() => 16.7).level, 0)
    // A card that is slow by how much it draws.
    const slow = run((s) => 40 * (LEVELS[s.level] ?? 1) ** 2)
    assert.ok(slow.level > 0 && !slow.settled && 40 * (LEVELS[slow.level] ?? 1) ** 2 <= 23)
  })

  it('goes back to all of them where fewer make it no quicker', () => {
    const s = run(() => 33)
    assert.deepEqual([s.level, s.settled], [0, true])
  })

  it('takes one hitch for one hitch', () => {
    let n = 0
    assert.equal(run(() => ((n += 1) % 9 === 0 ? 130 : 16.7)).level, 0)
  })

  it('takes a page that was away for nothing', () => {
    assert.equal(run(() => 900).level, 0)
  })
})
