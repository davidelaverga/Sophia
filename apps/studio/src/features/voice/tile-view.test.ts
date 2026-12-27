import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { arrivalOrder, facesIn, GALLERY_TILES, gridFor, MOST_FACES, peopleTiles, tilesFor } from './tile-view.ts'

const person = (identity: string, over: { speaking?: boolean; local?: boolean } = {}) => ({
  identity,
  speaking: over.speaking ?? false,
  local: over.local ?? false,
})
const ids = (list: readonly { identity: string }[]) => list.map((p) => p.identity)
const nobody = { floor: null, showing: null, spokeAt: new Map<string, number>() }
const nine = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map((id) => person(id))

describe('tilesFor', () => {
  it('under the cap, everyone, in the order they came, and nobody past it', () => {
    const { shown, more } = tilesFor(nine.slice(0, 4), nobody, 4)
    assert.deepEqual(ids(shown), ['a', 'b', 'c', 'd'])
    assert.deepEqual(more, [])
  })

  it('past the cap, one tile fewer and the rest as more', () => {
    const { shown, more } = tilesFor(nine, nobody, 4)
    assert.deepEqual(ids(shown), ['a', 'b', 'c'])
    assert.deepEqual(ids(more), ['d', 'e', 'f', 'g', 'h', 'i'])
  })

  it('the floor, the one showing, whoever speaks and you keep a tile, in the order they came', () => {
    const people = [...nine.slice(0, 6), person('g', { speaking: true }), person('h', { local: true }), person('i')]
    const { shown } = tilesFor(people, { floor: 'f', showing: 'e', spokeAt: new Map() }, 4)
    assert.deepEqual(ids(shown), ['e', 'f', 'g'])
    const withYou = tilesFor(people, { floor: 'f', showing: null, spokeAt: new Map() }, 5)
    assert.deepEqual(ids(withYou.shown), ['f', 'g', 'h', 'a'].toSorted())
  })

  it('then whoever spoke most recently', () => {
    const spokeAt = new Map([
      ['i', 30],
      ['c', 20],
      ['h', 10],
    ])
    const { shown } = tilesFor(nine, { floor: null, showing: null, spokeAt }, 4)
    assert.deepEqual(ids(shown), ['c', 'h', 'i'])
  })

  it('then the order they came in, whatever order the list is in', () => {
    const arrived = ['i', 'g', 'e', 'c', 'a', 'b', 'd', 'f', 'h']
    const { shown, more } = tilesFor(nine, { ...nobody, arrived }, 4)
    // Shown in the list's order: the kept move only when who keeps a tile changes.
    assert.deepEqual(ids(shown), ['e', 'g', 'i'])
    assert.deepEqual(ids(more), ['a', 'b', 'c', 'd', 'f', 'h'])
  })
})

describe('a tile pinned (room-pin-fullscreen.md)', () => {
  it('the person pinned keeps a tile before anyone, whoever holds the floor or speaks', () => {
    const order = { ...nobody, floor: 'a', showing: 'b', pinned: 'i' }
    const { shown } = tilesFor(nine, order, 2)
    assert.deepEqual(ids(shown), ['i'])
  })
})

describe('arrivalOrder', () => {
  it('by when they joined, unknown last, ties by identity, whatever order LiveKit lists them in', () => {
    const people = [
      { identity: 'c', joinedAt: 30 },
      { identity: 'a' },
      { identity: 'd', joinedAt: 10 },
      { identity: 'b', joinedAt: 10 },
      { identity: '0' },
    ]
    assert.deepEqual(arrivalOrder(people), ['b', 'd', 'c', '0', 'a'])
  })
})

describe('the tiles people get (Codex P2 on #380)', () => {
  it('gives up one to «Your tile is hidden», so hiding your tile never adds one', () => {
    assert.equal(peopleTiles(false, false), 8)
    assert.equal(peopleTiles(false, true), 7)
    assert.equal(peopleTiles(true, false), 4)
    assert.equal(peopleTiles(true, true), 3)
  })
})

describe('how the faces lie', () => {
  const [DESK, SMALL, PHONE] = [
    { w: 1352, h: 700 },
    { w: 1200, h: 540 },
    { w: 362, h: 560 },
  ]
  it('has all of them in the room there is, each as large as they can be', () => {
    for (const room of [DESK, SMALL, PHONE])
      for (let count = 1; count <= 25; count += 1) {
        const { cols, rows, wide } = gridFor(count, room)
        assert.ok(cols * rows >= count && (cols - 1) * rows < count + rows, String(count))
        assert.ok(cols * wide + (cols - 1) * 10 <= room.w + 1 && rows * (wide / 1.6) + (rows - 1) * 10 <= room.h + 1)
      }
  })
  it('has two across on a phone', () => {
    assert.equal(gridFor(6, PHONE).cols, 2)
    assert.equal(gridFor(8, PHONE).cols, 2)
  })
  it('has as many faces as are still seen, and never fewer than before', () => {
    assert.ok(facesIn(DESK) >= 19, String(facesIn(DESK)))
    assert.ok(facesIn(PHONE) >= GALLERY_TILES)
    assert.equal(facesIn({ w: 9000, h: 9000 }), MOST_FACES)
  })
})
