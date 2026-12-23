// The room as it comes, wakes and is spoken in (hall.ts).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { onBoard, onTable, sameLie } from '../set/lie.ts'
import { layFor } from '../set/place.ts'
import { hallOn } from './hall.ts'

const room = { which: 'wide', lie: onTable(layFor({ left: 0, top: 0, right: 900, bottom: 300 })), own: true } as const
const LOOK = { c: { x: 450, y: 150, k: 1 }, view: { w: 1440, h: 840, clear: { left: 0, top: 0, right: 0, bottom: 0 } } }
const LATER = 10_000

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

  it('goes as it came, and is still drawn on its way', () => {
    const hall = hallOn()
    hall.be({ ...room, awake: true, behind: false }, 0, false)
    hall.be(null, LATER, false)
    assert.ok((hall.shows(LATER + 80, 0, LOOK)?.there ?? 0) > 0.3)
    assert.equal(hall.shows(2 * LATER, 0, LOOK), null)
    assert.equal(hall.goes(2 * LATER), false)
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
