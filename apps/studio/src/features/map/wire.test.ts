// The thread from a card on Home to its piece (wire.ts): it leaves and arrives straight, and never goes behind a card.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Box, Point } from './map-layout.ts'
import { wireOf, type Wire } from './wire.ts'

const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h })

/** Every place it passes is out of every card. */
function clear({ from, xAt }: Wire, to: Point, others: readonly Box[]) {
  for (let y = from.y; y < to.y; y += 3) {
    const x = xAt(y)
    for (const b of others)
      assert.ok(y < b.top || y > b.bottom || x < b.left || x > b.right, `${String(Math.round(x))},${String(y)}`)
  }
}

describe('the thread from a card to its piece', () => {
  it('leaves the card straight under it, and arrives at its piece from above', () => {
    const card = box(100, 100, 300, 200)
    const to = { x: 700, y: 600 }
    const { from, d, xAt } = wireOf(card, to)
    assert.equal(from.x, 366, 'as near over the piece as the card goes, off its corner')
    assert.ok(d.startsWith('M366 300L366 304V304C366 ') && d.endsWith(' 700 600'))
    assert.ok(Math.abs(xAt(from.y + 1) - from.x) < 3 && Math.abs(xAt(to.y - 1) - to.x) < 3)
    let last = from.x
    for (let y = from.y; y <= to.y; y += 20) {
      assert.ok(xAt(y) >= last - 0.01, 'it never turns back')
      last = xAt(y)
    }
    assert.equal(wireOf(card, { x: 250, y: 600 }).from.x, 250, 'straight down when the piece is under the card')
  })

  // The five of the demonstration at 1440 px, and the permission's piece, far on the left behind the decision.
  const PERMISSION = box(661, 124, 330, 209)
  const DECISION = box(133, 232, 420, 336)
  const MENTION = box(645, 422, 316, 146)
  const GUEST = box(1157, 124, 200, 245)
  const REPLY = box(1077, 438, 280, 146)
  const others = [DECISION, MENTION, GUEST, REPLY]

  it('goes down between two cards when one stands in its way', () => {
    const to = { x: 146, y: 775 }
    const wire = wireOf(PERMISSION, to, { others, wide: 1440 })
    clear(wire, to, others)
    const x = wire.xAt(500)
    assert.ok(x > DECISION.right && x < MENTION.left, `between the decision and the mention: ${String(x)}`)
    assert.ok(wire.from.x >= PERMISSION.left - 4 && wire.from.x <= PERMISSION.right)
    assert.ok(wire.d.endsWith(' 146 775'))
  })

  it('leaves by its side where the way down is beside it and the card under it is close', () => {
    // The same five at 1024 px: 22 px between the permission and the mention, whose writer's face is right under it.
    const card = box(465, 128, 270, 229)
    const near = [box(75, 237, 333, 310), box(465, 403, 266, 148), box(827, 128, 170, 242), box(776, 400, 228, 148)]
    const to = { x: 152, y: 676 }
    const wire = wireOf(card, to, { others: near, wide: 1024 })
    clear(wire, to, near)
    assert.ok(wire.from.x < card.left && wire.from.y < card.bottom, 'its ring is on the side, not on the corner')
    assert.ok(wire.xAt(500) > 408 && wire.xAt(500) < 465)
  })

  it('finds a way to any piece from any of them', () => {
    const all = [PERMISSION, ...others]
    for (const card of all)
      for (let x = 100; x <= 1340; x += 40) {
        const rest = all.filter((b) => b !== card)
        const to = { x, y: 700 }
        clear(wireOf(card, to, { others: rest, wide: 1440 }), to, rest)
      }
  })

  it('goes as it always did where nothing is in the way, or where there is no space beside it', () => {
    const to = { x: 200, y: 700 }
    assert.equal(wireOf(DECISION, to, { others: [MENTION, REPLY], wide: 1440 }).d, wireOf(DECISION, to).d)
    const wall = box(0, 400, 1440, 100)
    assert.equal(wireOf(PERMISSION, to, { others: [wall], wide: 1440 }).d, wireOf(PERMISSION, to).d)
  })
})
