import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { GAP, scatter } from './scatter.ts'
import type { Box, Sized } from './scatter.ts'

// The sizes the five things of the demonstration have on a 984 px window.
const DECISION: Sized = { id: 'decision', w: 330, h: 336 }
const PERMISSION: Sized = { id: 'permission', w: 268, h: 225 }
const GUEST: Sized = { id: 'guest', w: 168, h: 265 }
const MENTION: Sized = { id: 'mention', w: 264, h: 146 }
const REPLY: Sized = { id: 'reply', w: 226, h: 146 }
const FIVE = [DECISION, PERMISSION, GUEST, MENTION, REPLY]
const SAYS: Box = { left: 0, top: 0, right: 264, bottom: 86 }

const apart = (a: Box, b: Box) =>
  a.left >= b.right + GAP || b.left >= a.right + GAP || a.top >= b.bottom + GAP || b.top >= a.bottom + GAP

function sound(boxes: readonly Box[], fixed: readonly Box[], air: { w: number; h: number }) {
  boxes.forEach((box, i) => {
    assert.ok(box.left >= 0 && box.top >= 0 && box.right <= air.w && box.bottom <= air.h, `inside: ${String(i)}`)
    for (const other of [...boxes.slice(i + 1), ...fixed]) assert.ok(apart(box, other), `apart: ${String(i)}`)
  })
}

const placesOf = (o: ReturnType<typeof scatter>) => [...o.places.values()]
const standing = (things: readonly Sized[], o: ReturnType<typeof scatter>) =>
  things.map((t) => ({ ...t, was: o.places.get(t.id) }))

describe('placing the things on Home', () => {
  it('places all of them inside the air, none over another nor over what Sophia says', () => {
    for (const w of [780, 900, 915, 1100, 1352])
      for (const h of [300, 460, 700])
        for (let n = 1; n <= FIVE.length; n += 1) {
          const things = FIVE.slice(0, n)
          const o = scatter(things, { w, h }, [SAYS])
          assert.equal(o.places.size, n)
          sound(placesOf(o), [SAYS], { w, h: o.h })
        }
  })

  it('takes no more air than there is while they fit, and grows downwards when they do not', () => {
    assert.equal(scatter(FIVE, { w: 1352, h: 700 }, [SAYS]).h, 700)
    assert.ok(scatter(FIVE, { w: 915, h: 300 }, [SAYS]).h > 300)
  })

  it('is the same for the same things', () => {
    const air = { w: 1100, h: 500 }
    assert.deepEqual([...scatter(FIVE, air).places], [...scatter(FIVE, air).places])
  })

  it('leaves everything where it stands when one arrives and there is room', () => {
    const air = { w: 1352, h: 700 }
    const before = scatter(FIVE.slice(0, 4), air, [SAYS])
    const after = scatter([...standing(FIVE.slice(0, 4), before), REPLY], air, [SAYS])
    for (const { id } of FIVE.slice(0, 4)) assert.deepEqual(after.places.get(id), before.places.get(id))
    sound(placesOf(after), [SAYS], { w: air.w, h: after.h })
  })

  it('starts over rather than growing the page a great deal to keep them still', () => {
    // At 915 px the arrival, wider than the one it took the place of, only fits beside the others closer together.
    const air = { w: 915, h: 380 }
    const before = scatter(FIVE, air, [SAYS])
    const arrival: Sized = { id: 'arrival', w: 264, h: 146 }
    const after = scatter([...standing(FIVE.slice(0, 4), before), arrival], air, [SAYS])
    sound(placesOf(after), [SAYS], { w: air.w, h: after.h })
    assert.ok(after.h < 500, String(after.h))
  })

  it('puts one where a person left it, and the others make room', () => {
    const air = { w: 1352, h: 700 }
    const o = scatter([DECISION, { ...PERMISSION, at: { x: 0.2, y: 0.6 } }, GUEST], air)
    const left = o.places.get('permission')
    assert.equal(left && Math.round((left.left + left.right) / 2), Math.round(0.2 * air.w))
    sound(placesOf(o), [], { w: air.w, h: o.h })
  })

  it('moves nothing when the one in the hand is let go', () => {
    const air = { w: 1352, h: 520 }
    const before = scatter(FIVE, air, [SAYS])
    const at = { x: 0.6, y: 0.3 }
    const inHand = standing(FIVE, before).map((t) => (t.id === 'reply' ? { ...t, at } : t))
    const carried = scatter(inHand, air, [SAYS], 'reply')
    const left = standing(FIVE, carried).map((t) => (t.id === 'reply' ? { ...t, at } : t))
    const after = scatter(left, air, [SAYS])
    for (const { id } of FIVE) assert.deepEqual(after.places.get(id), carried.places.get(id), id)
  })

  it('never lets the hand carry one out of the air, and gives it its place before the others', () => {
    const air = { w: 1100, h: 600 }
    const things = [DECISION, { ...REPLY, at: { x: 3, y: -2 } }, { ...GUEST, at: { x: 0.95, y: 0.1 } }]
    const o = scatter(things, air, [], 'reply')
    assert.deepEqual(o.places.get('reply'), { left: air.w - REPLY.w, top: 0, right: air.w, bottom: REPLY.h })
    sound(placesOf(o), [], { w: air.w, h: o.h })
  })
})
