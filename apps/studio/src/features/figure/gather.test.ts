// Where the people in the room are around Sophia's light (gather.ts): nobody is out of the stage, over someone else's name
// or on what is hers, at any size there is.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { gather, sided, WIDE, type Room, type Seat, type Sides } from './gather.ts'

const WIDES: readonly Room[] = [
  { width: 1024, from: 60, to: 590 },
  { width: 1280, from: 60, to: 580 },
  { width: 1440, from: 60, to: 715 },
  { width: 1920, from: 60, to: 900 },
]
const PHONES: readonly Room[] = [
  { width: 360, from: 380, to: 560 },
  { width: 390, from: 390, to: 610 },
  { width: 768, from: 500, to: 820 },
]
const NOBODY: Sides = { left: [], right: [] }
const named = (count: number) => Array.from({ length: count }, (_, i) => `p${String(i)}`)
const seated = (count: number, room: Room) => {
  const seats = gather(sided(NOBODY, named(count)), room)
  return seats && [...seats.values()]
}
const all = (rooms: readonly Room[], most = 13) =>
  rooms.flatMap((room) => Array.from({ length: most }, (_, i) => ({ room, count: i + 1, seats: seated(i + 1, room) })))
const told = ({ width }: Room, count: number) => `${String(count)} at ${String(width)}`
/** What someone takes of the stage: about half of a figure is air. */
const half = (s: Seat) => s.size * 0.27

describe('gathered around her', () => {
  it('a team has its place at every size: eight on a wide stage, five on a phone', () => {
    for (const room of WIDES) assert.equal(seated(8, room)?.length, 8, told(room, 8))
    for (const room of PHONES) assert.equal(seated(5, room)?.length, 5, told(room, 5))
  })

  it('nobody is out of the stage, nor over the dock', () => {
    for (const { room, count, seats } of all([...WIDES, ...PHONES]))
      for (const s of seats ?? []) {
        assert.ok(s.x - half(s) >= 0 && s.x + half(s) <= room.width, `${told(room, count)}: ${String(s.x)}`)
        assert.ok(s.foot <= room.to && s.foot - s.size >= room.from - 40, `${told(room, count)}: ${String(s.foot)}`)
      }
  })

  it('what is hers stays free between its two sides', () => {
    for (const { room, count, seats } of all(WIDES))
      for (const s of seats ?? []) assert.ok(Math.abs(s.x - room.width / 2) - half(s) > 190, told(room, count))
  })

  it('no name is under another, nor two in one place', () => {
    for (const { room, count, seats } of all([...WIDES, ...PHONES]))
      for (const [i, a] of (seats ?? []).entries())
        for (const b of (seats ?? []).slice(i + 1))
          assert.ok(Math.abs(a.x - b.x) >= 60 || Math.abs(a.foot - b.foot) >= 34, told(room, count))
  })

  it('nobody’s name is behind the head of someone nearer', () => {
    for (const { room, count, seats } of all([...WIDES, ...PHONES]))
      for (const near of seats ?? [])
        for (const far of (seats ?? []).filter((s) => s.foot < near.foot && Math.abs(s.x - near.x) < 50))
          assert.ok(near.foot - 36 - near.size * 0.88 >= far.foot, told(room, count))
  })

  it('her two sides are as close to her as each other', () => {
    for (const { room, count, seats } of all(WIDES)) {
      const near = [-1, 1].map((way) =>
        Math.min(...(seats ?? []).map((s) => (s.x - room.width / 2) * way).filter((d) => d > 0)),
      )
      if (count > 1 && seats) assert.ok(Math.abs((near[0] ?? 0) - (near[1] ?? 0)) < 60, told(room, count))
    }
  })

  it('the first is nearest to us, and who is beside her is farther and smaller', () => {
    const seats = seated(6, { width: 1440, from: 60, to: 715 }) ?? []
    const [first, last] = [seats[0], seats[2]]
    assert.ok(first && last && first.x < last.x && first.foot > last.foot && first.size > last.size)
  })

  it('is no place at all where they would be too small to be someone', () => {
    assert.equal(seated(0, { width: 1440, from: 60, to: 715 }), null)
    assert.equal(seated(3, { width: 390, from: 500, to: 580 }), null)
    assert.equal(seated(40, { width: WIDE, from: 60, to: 700 }), null)
  })
})

describe('at which side of her', () => {
  it('one at each, and you nearest to us', () => {
    assert.deepEqual(sided(NOBODY, ['you', 'a', 'b', 'c']), { left: ['you', 'b'], right: ['a', 'c'] })
  })

  it('someone who comes or goes moves nobody across', () => {
    const before = sided(NOBODY, ['you', 'a', 'b', 'c', 'd'])
    assert.deepEqual(sided(before, ['you', 'z', 'a', 'b', 'c', 'd']), { left: before.left, right: ['a', 'c', 'z'] })
    assert.deepEqual(sided(before, ['you', 'b', 'c', 'd']), { left: ['you', 'b'], right: ['c', 'd'] })
    assert.deepEqual(sided(before, ['you', 'a', 'c', 'd']), { left: ['you', 'd'], right: ['a', 'c'] })
  })
})
