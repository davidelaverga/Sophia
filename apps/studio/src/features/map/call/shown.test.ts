import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { OWN } from '../make/laid.ts'
import { BOARD } from '../set/place.ts'
import { besideAt, between, cornersOf, KEYS, onBoardAt, shapeOf, shownOn, type Showing } from './shown.ts'

const SHAPES = [0.5, 9 / 16, 1, 4 / 3, 16 / 10, 16 / 9, 21 / 9, 2.6]
const measure = (text: string, size: number) => text.length * size * 0.52
const IS: Showing = {
  head: 'Marco is presenting',
  mine: false,
  keeps: false,
  sees: false,
  weak: null,
  opened: false,
  under: { text: '2 things wait on you', says: null, why: 'yours' },
  over: null,
}

describe('what is shared, on the wall', () => {
  it('keeps the shape it comes with wherever it hangs', () => {
    for (const shape of SHAPES)
      for (const { w, h } of [onBoardAt(shape, OWN), onBoardAt(shape, { w: 200, h: 90 }), besideAt(shape, 1)])
        assert.ok(Math.abs((w * BOARD.w) / (h * BOARD.h) - shape) < 1e-6, String(shape))
  })
  it('is on the board, clear of what is written there', () => {
    for (const shape of SHAPES) {
      const { x, y, w, h } = onBoardAt(shape, OWN)
      assert.ok(x >= 0 && y >= 0 && x + w <= 1 && y + h <= 1, String(shape))
      const words = shownOn({ ...IS, weak: 'Marco’s connection is weak', mine: true, keeps: true }, OWN, measure).words
      for (const word of words) {
        const wide = measure(word.text, word.size)
        const right = word.from === 'middle' ? word.x + wide / 2 : word.x + wide
        assert.ok(right <= x * OWN.w, `${word.text} ${String(shape)}`)
      }
    }
  })
  it('has the others beside the board, each clear of the next', () => {
    for (const shape of SHAPES) {
      const [a, b] = [besideAt(shape, 0), besideAt(shape, 1)]
      assert.ok(a.x + a.w <= -0.01 && a.y + a.h < b.y)
    }
  })
  it('says who shows it, whether Sophia sees it, and what waits under it', () => {
    const { words, rows } = shownOn(IS, OWN, measure)
    const all = words.map((w) => w.text).join(' ')
    assert.match(all, /Marco is presenting .*Sophia can’t see it .*Open it .*2 things wait on you/u)
    assert.deepEqual(
      rows.map((r) => r.key),
      [KEYS.open, KEYS.under],
    )
    assert.deepEqual(
      shownOn({ ...IS, mine: true, under: null }, OWN, measure).rows.map((r) => r.key),
      [KEYS.stop],
    )
  })
  it('opened has nothing written beside it', () => {
    assert.deepEqual(shownOn({ ...IS, opened: true }, OWN, measure), { words: [], marks: [], rows: [] })
  })
  it('has none of its lines over another', () => {
    const { words, rows } = shownOn(
      { ...IS, mine: true, weak: 'Your connection is weak. They may see an older picture' },
      OWN,
      measure,
    )
    const lines = words.map((w) => w.y).toSorted((a, b) => a - b)
    lines.slice(1).forEach((y, i) => assert.ok(y - (lines[i] ?? 0) >= 11, `${String(lines[i])} ${String(y)}`))
    assert.ok(rows.every((r) => r.y + r.h <= OWN.h))
  })
  it('has only a shape that can be hung', () => {
    assert.equal(shapeOf(0, 0), 16 / 9)
    assert.equal(shapeOf(100, 1000), 0.5)
  })
  it('sets out from where they sit and ends where it hangs', () => {
    const [from, to] = [cornersOf({ x: 0, y: 0, w: 10, h: 5 }), cornersOf({ x: 100, y: 50, w: 80, h: 40 })]
    assert.deepEqual(between(from, to, 0, 30), from)
    const end = between(from, to, 1, 30)
    end.forEach(({ x, y }, i) =>
      assert.ok(Math.abs(x - (to[i]?.x ?? 0)) < 1e-6 && Math.abs(y - (to[i]?.y ?? 0)) < 1e-6),
    )
  })
})
