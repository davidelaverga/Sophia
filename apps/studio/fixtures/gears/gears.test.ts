// The two gears (shape.ts, mesh.ts, stands.ts): what is drawn, what is solid and what is cut out are the same two, and they mesh.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { FLOATS, gear, plate, board } from './mesh.ts'
import { Paint, rgb } from './finish.ts'
import { BIG, cutOf, pairOf, pathOf } from './shape.ts'

const SMALL = [6, 8, 10, 12]
const far = ({ x, y }: { x: number; y: number }) => Math.hypot(x, y)

describe('a gear', () => {
  it('goes once round its middle, so that its face can be made of rings', () => {
    for (const teeth of [...SMALL, BIG]) {
      const { outline } = cutOf(teeth)
      const turns = outline.map((p, i) => {
        const q = outline[(i + 1) % outline.length] ?? p
        return Math.atan2(p.x * q.y - p.y * q.x, p.x * q.x + p.y * q.y)
      })
      assert.ok(
        turns.every((by) => by > 0),
        `${String(teeth)} teeth: it turns back on itself`,
      )
      assert.ok(Math.abs(turns.reduce((a, b) => a + b, 0) - 2 * Math.PI) < 1e-6)
    }
  })
  it('has its holes in its body, away from its teeth and its axle', () => {
    for (const teeth of [...SMALL, BIG]) {
      const { holes, root } = cutOf(teeth)
      const [axle, ...others] = holes
      for (const hole of others) {
        assert.ok(far(hole) + hole.r < root, `${String(teeth)} teeth: a hole is in the teeth`)
        assert.ok(far(hole) - hole.r > (axle?.r ?? 0), `${String(teeth)} teeth: a hole is in the axle`)
      }
    }
  })
  it('is solid: whole triangles, and every face looks out by one', () => {
    for (const all of [gear(cutOf(8)), gear(cutOf(BIG)), plate(board(8.9, 5.55, 0.42))]) {
      assert.equal(all.length % (FLOATS * 3), 0)
      for (let i = 0; i < all.length; i += FLOATS)
        assert.ok(Math.abs(Math.hypot(all[i + 4] ?? 0, all[i + 5] ?? 0, all[i + 6] ?? 0) - 1) < 1e-3)
    }
  })
  it('is cut along a line that is closed, once for it and once for each hole', () => {
    const path = pathOf(cutOf(8), 32)
    assert.equal(path.match(/M/gu)?.length, path.match(/Z/gu)?.length)
    assert.equal(path.match(/Z/gu)?.length, 1 + cutOf(8).holes.length)
    assert.ok(!/NaN|Infinity/u.test(path))
  })
})
const isIn = (p: { x: number; y: number }, all: readonly { x: number; y: number }[]) =>
  all.reduce((is, a, i) => {
    const b = all[(i + 1) % all.length] ?? a
    return a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x ? !is : is
  }, false)
type Point = { x: number; y: number }
/** How far that is from the nearest side of it. */
const from = (p: Point, all: readonly Point[]) =>
  all.reduce((least, a, i) => {
    const b = all[(i + 1) % all.length] ?? a
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
    return Math.min(least, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy))
  }, Infinity)
const on = (of: number, at: { x: number }, by: number) =>
  cutOf(of).outline.map((p) => ({
    x: at.x + p.x * Math.cos(by) - p.y * Math.sin(by),
    y: p.x * Math.sin(by) + p.y * Math.cos(by),
  }))
describe('the two of them', () => {
  it('touch all the way round, and never run into each other: what is cut along that line turns', () => {
    for (const teeth of SMALL)
      for (let k = 0; k < 8; k++) {
        const turn = (k / 8) * ((2 * Math.PI) / teeth)
        const [pair, turns] = [pairOf(teeth), { small: turn + Math.PI / teeth, big: (-turn * teeth) / BIG }]
        const [small, big] = [on(teeth, pair.small, turns.small), on(BIG, pair.big, turns.big)]
        const where = `${String(teeth)} teeth, turned ${turn.toFixed(2)}`
        assert.equal([...small.filter((p) => isIn(p, big)), ...big.filter((p) => isIn(p, small))].length, 0, where)
        const gap = small.reduce((least, p) => Math.min(least, from(p, big)), Infinity)
        assert.ok(gap < 0.08, `${where}: they are apart by ${gap.toFixed(3)}`)
      }
  })
})

const runs = (paint: Paint, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) paint.step(1 / 60, 10)
}
describe('its paint', () => {
  // A spring asks the page whether it may move.
  before(() => Object.assign(globalThis, { window: { matchMedia: () => ({ matches: false }) } }))
  after(() => Reflect.deleteProperty(globalThis, 'window'))
  it('is all over it once it has spread, and off its teeth where it is bare', () => {
    const paint = new Paint('big')
    paint.is('#4a7fd0', false)
    runs(paint, 3)
    assert.ok(paint.coats.top.upTo > cutOf(BIG).tip)
    paint.is('#4a7fd0', true)
    runs(paint, 3)
    assert.ok(paint.coats.top.upTo < cutOf(BIG).root)
  })
  it('comes back where one looked at the version before for a moment', () => {
    for (const looked of [0.05, 0.4, 1.3, 4]) {
      const paint = new Paint('big')
      paint.is('#4a7fd0', false)
      runs(paint, 3)
      paint.is(null, false)
      runs(paint, looked)
      paint.is('#4a7fd0', false)
      runs(paint, 3)
      assert.deepEqual(paint.coats.top.colour, rgb('#4a7fd0'), String(looked))
      assert.ok(paint.coats.top.upTo > cutOf(BIG).tip, String(looked))
    }
  })
})
