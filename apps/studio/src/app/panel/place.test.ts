import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { beginsAt, placeOf, type Box } from './place.ts'

const DESK = { w: 1280, h: 800 }
const HAND = { w: 390, h: 844 }
const isIn = (b: Box, room: { w: number; h: number }) =>
  b.x >= 0 && b.y >= 0 && b.x + b.w <= room.w && b.y + b.h <= room.h

describe('where a panel is', () => {
  it('is by what was pressed, and all of it in the window', () => {
    const avatar = { x: 1214, y: 10, w: 28, h: 28 }
    const is = placeOf({ w: 400, h: 560 }, avatar, DESK)
    assert.ok(isIn(is, DESK))
    assert.equal(is.y, 8)
    assert.ok(is.x + is.w > avatar.x)
    const name = placeOf({ w: 380, h: 220 }, { x: 220, y: 12, w: 129, h: 24 }, DESK)
    assert.ok(name.x < 220 && name.x + name.w > 349)
    // As tall as the window leaves, wherever it was pressed.
    for (const y of [10, 300, 470, 760])
      assert.ok(isIn(placeOf({ w: 440, h: 778 }, { x: 40, y, w: 90, h: 30 }, DESK), DESK))
  })
  it('stands on what is at the foot of the window, and doesn’t cover it', () => {
    const dock = { x: 700, y: 740, w: 130, h: 34 }
    const is = placeOf({ w: 400, h: 420 }, dock, DESK)
    assert.ok(is.y + is.h <= dock.y)
  })
  it('begins where a row wider than it begins', () => {
    assert.equal(placeOf({ w: 440, h: 400 }, { x: 60, y: 200, w: 900, h: 60 }, DESK).x, 60)
  })
  it('is at the foot of a phone, whatever was pressed', () => {
    const is = placeOf({ w: 374, h: 500 }, { x: 330, y: 6, w: 36, h: 36 }, HAND)
    assert.deepEqual([is.x, is.y + is.h], [8, 836])
    // Out of what was pressed all the same; and from under the foot where nothing was.
    assert.equal(beginsAt(is, { x: 330, y: 6, w: 36, h: 36, r: 18 }, HAND).y, 6)
    assert.equal(beginsAt(is, null, HAND).y, HAND.h)
  })
  it('begins as what was pressed, and near its place with nothing pressed', () => {
    const [to, from] = [placeOf({ w: 400, h: 300 }, null, DESK), { x: 1214, y: 10, w: 28, h: 28, r: 14 }]
    assert.deepEqual(beginsAt(to, from, DESK), from)
    assert.ok(isIn(beginsAt(to, null, DESK), DESK))
  })
})
