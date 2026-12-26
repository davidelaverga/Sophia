import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { atRest, giveWay, laid, readable, rising, sprung, still } from './float.ts'
import type { Matrix } from './float.ts'

const near = (a: number, b: number, by = 0.001) => assert.ok(Math.abs(a - b) <= by, `${String(a)} and ${String(b)}`)
const put = ([a, b, c, d, e, f]: Matrix, x: number, y: number) => [a * x + c * y + e, b * x + d * y + f]

describe('how the things on Home move', () => {
  it('arrives where it heads and rests there', () => {
    let s = still(0)
    for (let i = 0; i < 180; i += 1) s = sprung(s, 100, 1 / 60, { pull: 130, drag: 17 })
    near(s.at, 100, 0.05)
    assert.ok(atRest(s, 100))
  })

  it('does not fly off after a frame that came very late', () => {
    const s = sprung({ at: 0, v: 0 }, 100, 5, { pull: 620, drag: 38 })
    assert.ok(s.at >= 0 && s.at <= 110, String(s.at))
  })

  it('turns round with the speed it had', () => {
    let s = still(0)
    for (let i = 0; i < 6; i += 1) s = sprung(s, 100, 1 / 60, { pull: 130, drag: 17 })
    const back = sprung(s, 0, 1 / 60, { pull: 130, drag: 17 })
    assert.ok(back.at > s.at, 'it carries on a little before it turns')
  })

  it('lays a card over its piece, corner on corner', () => {
    const lie = { x: 400, y: 500, along: [90, 6] as const, down: [-20, 30] as const }
    const m = laid(lie, 300, 200, 100, 50)
    assert.deepEqual(put(m, 0, 0), [300, 450])
    const [x, y] = put(m, 300, 200)
    near(x ?? 0, 300 + 90 - 20)
    near(y ?? 0, 450 + 6 + 30)
  })

  it('stands upright at its place at the end, and lies on its piece at the start', () => {
    const lie: Matrix = [0.3, 0.02, -0.1, 0.15, 300, 450]
    assert.deepEqual(
      rising(lie, 1, 5, -4).map((n) => Math.round(n * 1000) / 1000),
      [1, 0, 0, 1, 5, -4],
    )
    rising(lie, 0, 5, -4).forEach((n, i) => {
      near(n, lie[i] ?? Number.NaN)
    })
  })

  it('shows its words only once it is mostly up', () => {
    assert.equal(readable(0.3), 0)
    assert.equal(readable(1), 1)
    assert.ok(readable(0.6) > 0 && readable(0.6) < 1)
  })

  it('gives way along the line between the two, less the further it is, and not at all beyond', () => {
    const close = giveWay({ x: 0, y: 0 }, { x: 100, y: 0 }, 10, 500)
    const far = giveWay({ x: 0, y: 0 }, { x: 400, y: 0 }, 10, 500)
    assert.ok(close.x > far.x && far.x > 0)
    assert.equal(close.y, 0)
    near(giveWay({ x: 0, y: 0 }, { x: 900, y: 0 }, 10, 500).x, 0)
    assert.deepEqual(giveWay({ x: 3, y: 3 }, { x: 3, y: 3 }, 10, 500), { x: 0, y: 0 })
  })
})
