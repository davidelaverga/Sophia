// The room as it comes, wakes and is spoken in (hall.ts).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { eyeIn, onBoard, onTable, sameLie } from '../set/lie.ts'
import { layFor } from '../set/place.ts'
import { officeFor } from '../set/office.ts'
import { hallOn, type Seated3 } from './hall.ts'

const room = {
  room: 'one',
  office: officeFor('one'),
  which: 'wide',
  lie: onTable(layFor({ left: 0, top: 0, right: 900, bottom: 300 })),
  own: true,
} as const
const LOOK = { c: { x: 450, y: 150, k: 1 }, view: { w: 1440, h: 840, clear: { left: 0, top: 0, right: 0, bottom: 0 } } }
const LATER = 10_000

const who = (id: string): Seated3 => ({
  id,
  from: {} as HTMLCanvasElement,
  at: { x: 0, y: 0, z: 0 },
  size: 1,
  is: () => ({ turn: 0, up: 0, tall: 0 }),
})

describe('the Studio’s room', () => {
  it('isn’t there until it is asked for, and comes', () => {
    const hall = hallOn()
    assert.equal(hall.shows(0, 0, LOOK), null)
    hall.be({ ...room, awake: false, behind: false }, 0, false)
    const [soon, there] = [hall.shows(200, 0, LOOK), hall.shows(LATER, 0, LOOK)]
    assert.ok(soon && soon.there > 0 && soon.there < 1)
    assert.equal(there?.there, 1)
  })

  it('has her light come up when the person is in the room, and more as she speaks', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: false, behind: false }, 0, false)
    const asleep = hall.shows(LATER, 0, LOOK)?.hers ?? 0
    hall.be({ ...room, awake: true, behind: false }, LATER, false)
    const awake = hall.shows(2 * LATER, 0, LOOK)?.hers ?? 0
    const loud = hall.shows(2 * LATER, 1, LOOK)?.hers ?? 0
    assert.ok(
      asleep > 0 && awake > asleep * 1.5 && loud > awake * 1.5,
      `${String(asleep)} ${String(awake)} ${String(loud)}`,
    )
  })

  it('turns to paper and back softly, and is as far as a hand has it', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: true, behind: false }, 0, false)
    const bareAt = (now: number) => hall.shows(now, 0, LOOK)?.bare ?? -1
    assert.equal(bareAt(LATER), 0)
    hall.marks.bares(1, LATER, 'goes')
    const [soon, half, there] = [bareAt(LATER + 100), bareAt(LATER + 950), bareAt(2 * LATER)]
    assert.ok(soon > 0 && soon < 0.05 && Math.abs(half - 0.5) < 0.02, `${String(soon)} ${String(half)}`)
    assert.equal(there, 1)
    // Taken by a hand on its way it is where that is, and goes back from there in less time than from the end.
    hall.marks.bares(0.3, 2 * LATER, 'is')
    assert.equal(bareAt(2 * LATER), 0.3)
    assert.equal(hall.goes(2 * LATER + 1), false)
    hall.marks.bares(0, 2 * LATER, 'goes')
    assert.ok(hall.goes(2 * LATER + 200))
    assert.equal(bareAt(2 * LATER + 1000), 0)
  })

  it('is paper in every section, from where she is there and as far as one sees', () => {
    const hall = hallOn()
    hall.marks.bares(1, 0, 'is')
    hall.be({ ...room, own: false, awake: false, behind: false }, 0, false)
    const at = (x: number, y: number) => hall.shows(LATER, 0, { ...LOOK, lamp: { x, y } })
    const [left, right] = [at(60, 80), at(1380, 80)]
    assert.ok(left && right)
    assert.equal(left.bare, 1)
    // On the table, where her light is over it.
    assert.ok(Math.abs(left.from.z - 0.74) < 0.01 && left.from.x < -1 && right.from.x > 1)
    // The corner across from her is reached before the last of it.
    const across = Math.hypot(right.from.x - left.from.x, right.from.y - left.from.y)
    assert.ok(left.front > across, `${String(left.front)} ${String(across)}`)
  })

  it('has whoever is drawn anew as they last were, until that is drawn', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: true, behind: false }, 0, false)
    const as = (turn: number) => ({
      ...who('mara'),
      from: {} as HTMLCanvasElement,
      is: () => ({ turn, up: 0, tall: 0 }),
    })
    const [first, empty, next] = [as(4), as(0), as(1)]
    const seen = (now: number) => hall.shows(now, 0, LOOK)?.seats[0]
    hall.seat([first], 0, false)
    hall.seat([empty], LATER, false)
    assert.equal(seen(LATER)?.from, first.from)
    assert.equal(seen(LATER)?.is().turn, 4)
    hall.seat([next], 2 * LATER, false)
    assert.equal(seen(2 * LATER)?.from, next.from)
  })

  it('has a ring of her light go out once, and be spent', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: true, behind: false }, 0, false)
    hall.marks.rings(LATER)
    assert.ok((hall.shows(LATER + 700, 0, LOOK)?.ring ?? 0) > 0.4)
    assert.equal(hall.shows(LATER + 2000, 0, LOOK)?.ring, 0)
    assert.equal(hall.goes(2 * LATER), false)
  })

  it('goes as it came, and is still drawn on its way', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: true, behind: false }, 0, false)
    hall.be(null, LATER, false)
    assert.ok((hall.shows(LATER + 80, 0, LOOK)?.there ?? 0) > 0.3)
    assert.equal(hall.shows(2 * LATER, 0, LOOK), null)
    assert.equal(hall.goes(2 * LATER), false)
  })

  it('is kept for the section that comes next, and not where none has it', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: true, behind: false }, 0, false)
    hall.shows(LATER, 0, LOOK)
    hall.be(null, LATER, false)
    assert.equal(hall.shows(LATER + 500, 0, LOOK)?.there, 1)
    hall.be('gone', LATER + 500, false)
    assert.ok((hall.shows(LATER + 900, 0, LOOK)?.there ?? 1) < 0.9)
  })

  it('stays as it was seen while the map’s camera goes elsewhere', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: true, behind: false }, 0, false)
    const was = hall.shows(LATER, 0, LOOK)
    hall.be('gone', LATER, false)
    const away = { ...LOOK, c: { x: 2000, y: -900, k: 0.3 } }
    const now = hall.shows(LATER + 200, 0, away)
    assert.ok(was && now)
    const [a, b] = [eyeIn(was.lie, LOOK.c, LOOK.view), eyeIn(now.lie, away.c, away.view)]
    for (const way of ['x', 'y', 'z'] as const) assert.ok(Math.abs(a[way] - b[way]) < 0.001, way)
  })

  it('is come into over the table, never by the floor, wherever the camera was', () => {
    const hall = hallOn()
    const board = onBoard({ metre: 290, x: 0, y: 0 })
    hall.be({ ...room, lie: board, awake: true, behind: false }, 0, false)
    for (let t = 20; t < 800; t += 40) {
      const look = { ...LOOK, c: { x: 3000 - t, y: 1500 - t, k: 0.2 + t / 1000 } }
      const lie = hall.shows(t, 0, look)?.lie
      const eye = lie && eyeIn(lie, look.c, look.view)
      assert.ok(eye && eye.z > 1.2 && eye.y > -7 && eye.y < 4.4 && Math.abs(eye.x) < 3.4, JSON.stringify([t, eye]))
    }
  })

  it('has people come up onto their seats one after another, and go down as they leave', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: true, behind: false }, 0, true)
    hall.seat([who('a'), who('b'), who('c')], 0, false)
    const soon = hall.shows(800, 0, LOOK)?.seats.map((s) => s.there) ?? []
    assert.ok((soon[0] ?? 0) > (soon[1] ?? 1) && (soon[1] ?? 0) > (soon[2] ?? 1), String(soon))
    assert.deepEqual(
      hall.shows(LATER, 0, LOOK)?.seats.map((s) => s.there),
      [1, 1, 1],
    )
    hall.seat([who('a')], LATER, false)
    assert.deepEqual(
      hall.shows(2 * LATER, 0, LOOK)?.seats.map((s) => s.id),
      ['a'],
    )
  })

  it('is simply there where less motion is asked for', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: true, behind: false }, 5, true)
    assert.equal(hall.shows(5, 0, LOOK)?.there, 1)
    assert.equal(hall.goes(5), false)
  })

  it('lights the table before whoever is heard, on their own side, and no longer than that', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: true, behind: false }, 0, false)
    hall.hear([{ side: -1, seat: 1, gives: 1 }], 0, false)
    const [x = 0, , gives] = hall.shows(LATER, 0, LOOK)?.voices ?? []
    assert.ok(x < -0.5)
    assert.equal(gives, 1)
    hall.hear([], LATER, false)
    assert.equal(hall.shows(2 * LATER, 0, LOOK)?.voices[2], 0)
  })

  it('goes out of focus behind faces on video, and comes back', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: true, behind: false }, 0, false)
    assert.equal(hall.shows(LATER, 0, LOOK)?.soft, 0)
    hall.be({ ...room, awake: true, behind: true }, LATER, false)
    assert.equal(hall.shows(2 * LATER, 0, LOOK)?.soft, 1)
    hall.be({ ...room, awake: true, behind: false }, 2 * LATER, false)
    assert.equal(hall.shows(3 * LATER, 0, LOOK)?.soft, 0)
  })

  it('swings from its table to its board, and rests there', () => {
    const hall = hallOn()
    const [table, board] = [room.lie, onBoard({ metre: 290, x: 0, y: 0 })]
    hall.be({ ...room, awake: true, behind: false }, 0, false)
    assert.deepEqual(hall.shows(LATER, 0, LOOK)?.lie, table)
    hall.be({ ...room, lie: board, awake: true, behind: false }, LATER, false)
    const between = hall.shows(LATER + 300, 0, LOOK)?.lie
    assert.ok(between && !sameLie(between, table) && !sameLie(between, board) && hall.goes(LATER + 300))
    assert.deepEqual(hall.shows(2 * LATER, 0, LOOK)?.lie, board)
    assert.equal(hall.goes(2 * LATER), false)
  })
})

describe('the room as it opens', () => {
  it('is seen from ever higher while its walls lie down, and then is gone', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: true, behind: false }, 0, false)
    hall.shows(LATER, 0, LOOK)
    hall.be('opens', LATER, false)
    const seen = [100, 500, 900].map((t) => hall.shows(LATER + t, 0, LOOK))
    const high = seen.map((s) => (s ? eyeIn(s.lie, LOOK.c, LOOK.view).z : 0))
    assert.ok((high[0] ?? 0) < (high[1] ?? 0) && (high[1] ?? 0) < (high[2] ?? 0), String(high))
    assert.ok(seen.every((s, i) => s && s.there === 1 && s.open > (seen[i - 1]?.open ?? 0)))
    assert.equal(hall.shows(2 * LATER, 0, LOOK), null)
    assert.equal(hall.goes(2 * LATER), false, 'and nothing is drawn for it any more')
  })

  it('is there again with its walls up', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: true, behind: false }, 0, false)
    hall.be('opens', LATER, false)
    hall.be({ ...room, awake: true, behind: false }, 2 * LATER, false)
    assert.ok((hall.shows(2 * LATER + 200, 0, LOOK)?.open ?? 0) > 0.3)
    const there = hall.shows(3 * LATER, 0, LOOK)
    assert.ok(there?.there === 1 && there.open === 0)
  })
})

describe('the room from over it', () => {
  const plain = { ...room, own: false, awake: false, behind: false }
  const cutAt = (hall: ReturnType<typeof hallOn>, now: number) => hall.shows(now, 0, LOOK)?.rooms?.cut ?? 0
  it('has its walls down as the eye goes up, and up again only after it is in', () => {
    const hall = hallOn()
    hall.be(plain, 0, false)
    assert.equal(cutAt(hall, LATER), 0)
    hall.be({ ...plain, above: true }, LATER, false)
    assert.ok(cutAt(hall, LATER + 200) > 0 && cutAt(hall, LATER + 200) < 1)
    assert.equal(cutAt(hall, LATER + 600), 1)
    hall.be(plain, 2 * LATER, false)
    assert.equal(cutAt(hall, 2 * LATER + 800), 1)
    assert.equal(cutAt(hall, 3 * LATER), 0)
  })
  it('is the same room, by itself and with its own light', () => {
    const hall = hallOn()
    hall.be({ ...plain, above: true }, 0, false)
    const is = hall.shows(LATER, 0, LOOK)
    assert.equal(is?.rooms?.all.length, 1)
    assert.equal(is.rooms.apart, 0)
    assert.equal(is.pieces, 1)
  })
  it('is so at once where one begins there', () => {
    const hall = hallOn()
    hall.be({ ...plain, above: true }, 0, false)
    assert.equal(cutAt(hall, 100), 1)
  })
})

describe('from one of the rooms into another', () => {
  const own = {
    ...room,
    room: 'other',
    office: { ...officeFor('one'), building: 'garden' as const },
    own: false,
    awake: true,
    behind: false,
  }
  const next = { ...room, awake: true, behind: false }
  it('goes out of the one before the other is seen, and never has both', () => {
    const hall = hallOn()
    hall.be(own, 0, false)
    hall.be(next, LATER, false)
    const [first, then, there] = [100, 500, LATER].map((ms) => hall.shows(LATER + ms, 0, LOOK))
    assert.equal(first?.office.building, 'garden')
    assert.ok(first && first.mist > 0 && first.there === 1)
    assert.notEqual(then?.office.building, 'garden')
    assert.ok(then && then.mist > 0 && then.there === 1)
    assert.deepEqual([there?.there, there?.mist], [1, 0])
  })

  it('has its table clear once one is in it: the map’s own pieces are off it', () => {
    const hall = hallOn()
    hall.be(own, 0, false)
    assert.equal(hall.shows(LATER, 0, LOOK)?.pieces, 1)
    hall.be(next, LATER, false)
    assert.equal(hall.shows(3 * LATER, 0, LOOK)?.pieces, 0)
  })

  it('furnished otherwise, is the same room: nobody is taken out of it', () => {
    const hall = hallOn()
    hall.be(next, 0, false)
    hall.be({ ...next, office: { ...next.office, chairs: 'library' } }, LATER, false)
    assert.equal(hall.shows(LATER + 16, 0, LOOK)?.there, 1)
    assert.equal(hall.shows(LATER + 16, 0, LOOK)?.office.chairs, 'library')
  })
})
