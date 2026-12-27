import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { body, neck, roundOf, type Sides } from './outline.ts'

const STILL: Sides = { left: 0, top: 0, right: 0, foot: 0 }
const at: Sides = { left: 100, top: 60, right: 392, foot: 460 }
/** Every point of it: one that goes straight across or down says only that. */
const spread = (d: string) => {
  const [xs, ys]: [number[], number[]] = [[], []]
  for (const [, kind = '', rest = ''] of d.matchAll(/([MHVCQL])([^MHVCQLZ]*)/g)) {
    const all = [...rest.matchAll(/-?\d+\.\d+/g)].map(([x]) => Number(x))
    if (kind === 'H') xs.push(...all)
    else if (kind === 'V') ys.push(...all)
    else for (const [i, x] of all.entries()) (i % 2 === 0 ? xs : ys).push(x)
  }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

describe('the edge of a panel', () => {
  it('is its box where it is still', () => {
    assert.deepEqual(spread(body(at, STILL, 28)), [100, 60, 392, 460])
  })
  it('bows the way a side goes, and no farther than so much', () => {
    const [, , , foot] = spread(body(at, { ...STILL, foot: 600 }, 28))
    assert.ok((foot ?? 0) > 466 && (foot ?? 0) <= 480)
    const [, , , fast] = spread(body(at, { ...STILL, foot: 90_000 }, 28))
    assert.ok((fast ?? 0) > 478 && (fast ?? 0) <= 480)
  })
  it('is held by what it came out of until it is far enough from it', () => {
    const from = { x: 352, y: 10, w: 28, h: 28, r: 14 }
    assert.equal(neck({ ...at, top: 20 }, from), '')
    assert.notEqual(neck({ ...at, top: 44 }, from), '')
    assert.equal(neck({ ...at, top: 104 }, from), '')
    // Also up out of what is under it.
    assert.notEqual(neck({ ...at, foot: 700 }, { ...from, y: 712 }), '')
    assert.equal(neck(at, null), '')
  })
  it('is a drop while it is small, and has a panel’s corners as it gets there', () => {
    const to = { x: 100, y: 60, w: 292, h: 400, r: 28 }
    assert.ok(Math.abs(roundOf(at, to, 14) - 28) < 0.01)
    const small = roundOf({ left: 350, top: 10, right: 420, foot: 90 }, to, 14)
    assert.ok(small > 30 && small <= 35.01)
  })
  it('has no corner anywhere while it goes', () => {
    const d = body({ left: 350, top: 10, right: 420, foot: 90 }, { left: -900, top: 0, right: 300, foot: 1400 }, 35)
    const ends = [...d.matchAll(/Q(\S+) (\S+) (\S+) (\S+?)(?=[QZ])/g)].map((m) => m.slice(1).map(Number))
    // From one stretch to the next it turns by little.
    const turns = ends.map(([cx = 0, cy = 0, x = 0, y = 0], i) => {
      const [nextX = 0, nextY = 0] = ends[(i + 1) % ends.length] ?? []
      const by = Math.atan2(nextY - y, nextX - x) - Math.atan2(y - cy, x - cx)
      return Math.abs(Math.atan2(Math.sin(by), Math.cos(by)))
    })
    // But for what is lost as it is written to a hundredth of a pixel.
    assert.ok(Math.max(...turns) < 0.08, String(Math.max(...turns)))
  })
})
