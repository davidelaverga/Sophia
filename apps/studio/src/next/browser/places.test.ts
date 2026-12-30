import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { bandsOf, tilesOf, type Tile } from './places.ts'

const ROOM = { w: 1576, h: 812 }
const isOff = (a: Tile, b: Tile) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y
/** Every one of them inside, and none over another. */
function areApart(all: readonly Tile[], { w, h }: { w: number; h: number }): boolean {
  const isInside = (a: Tile) => a.x >= 0 && a.y >= 0 && a.x + a.w <= w && a.y + a.h <= h + 1
  return all.every((a, i) => isInside(a) && all.slice(i + 1).every((b) => isOff(a, b)))
}
describe('all of the pages at once', () => {
  it('has every one of them inside, and none over another', () => {
    for (const many of [1, 2, 3, 4, 5, 7, 9]) {
      const all = tilesOf(many, ROOM, many - 1)
      assert.equal(all.length, many)
      assert.ok(areApart(all, ROOM), String(many))
    }
  })
  it('has the one that was seen larger than the others, while they are few', () => {
    const [a, b, c] = tilesOf(3, ROOM, 1)
    assert.ok(a && b && c && b.w > 2 * a.w && a.w === c.w)
  })
  it('keeps the shape of the page, and is empty where there is none', () => {
    for (const { w, h } of tilesOf(3, ROOM)) assert.ok(Math.abs(w / h - ROOM.w / ROOM.h) < 1e-9)
    assert.deepEqual(tilesOf(0, ROOM), [])
  })
})
describe('many of them, by what they are for', () => {
  for (const room of [ROOM, { w: 1200, h: 700 }, { w: 378, h: 640 }])
    it(`has every one apart from the others, and a name for each group, in ${String(room.w)}`, () => {
      for (const counts of [
        [5, 4, 3],
        [2, 1],
        [9, 6],
        [1, 1, 1, 1],
      ]) {
        const { tiles, heads } = bandsOf(counts, room)
        assert.equal(
          tiles.length,
          counts.reduce((a, b) => a + b),
        )
        assert.equal(heads.length, counts.length)
        assert.ok(areApart(tiles, room), counts.join(' '))
      }
    })
})
