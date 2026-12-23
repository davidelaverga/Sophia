// The set as it comes, wakes and is spoken in (hall.ts).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { placeIn } from '../set/place.ts'
import { hallOn } from './hall.ts'

const place = placeIn({ x: 0, y: 100, w: 1440, h: 748 })
const LATER = 10_000

describe('the Studio’s set', () => {
  it('isn’t there until it is asked for, and comes from her light outward', () => {
    const hall = hallOn()
    assert.equal(hall.shows(0, 0), null)
    hall.be({ place, awake: false, behind: false }, 0, false)
    const [soon, there] = [hall.shows(200, 0), hall.shows(LATER, 0)]
    assert.ok(soon && soon.there > 0 && soon.there < 1 && soon.near > 0.3)
    assert.ok(there)
    assert.deepEqual([there.there, there.near], [1, 0])
  })

  it('has her light come up when the person is in the room, and more as she speaks', () => {
    const hall = hallOn()
    hall.be({ place, awake: false, behind: false }, 0, false)
    const asleep = hall.shows(LATER, 0)?.hers ?? 0
    hall.be({ place, awake: true, behind: false }, LATER, false)
    const awake = hall.shows(2 * LATER, 0)?.hers ?? 0
    const loud = hall.shows(2 * LATER, 1)?.hers ?? 0
    assert.ok(
      asleep > 0 && awake > asleep * 1.5 && loud > awake * 1.5,
      `${String(asleep)} ${String(awake)} ${String(loud)}`,
    )
  })

  it('goes as it came, and is still drawn on its way', () => {
    const hall = hallOn()
    hall.be({ place, awake: true, behind: false }, 0, false)
    hall.be(null, LATER, false)
    assert.ok((hall.shows(LATER + 80, 0)?.there ?? 0) > 0.3)
    assert.equal(hall.shows(2 * LATER, 0), null)
    assert.equal(hall.goes(2 * LATER), false)
  })

  it('is simply there where less motion is asked for', () => {
    const hall = hallOn()
    hall.be({ place, awake: true, behind: false }, 5, true)
    const shown = hall.shows(5, 0)
    assert.deepEqual([shown?.there, shown?.near], [1, 0])
    assert.equal(hall.goes(5), false)
  })

  it('lights the table before whoever is heard, on their own side, and no longer than that', () => {
    const hall = hallOn()
    hall.be({ place, awake: true, behind: false }, 0, false)
    hall.hear([{ side: -1, seat: 1, gives: 1 }], 0, false)
    const [x = 0, , gives] = hall.shows(LATER, 0)?.voices ?? []
    assert.ok(x < -0.5)
    assert.equal(gives, 1)
    hall.hear([], LATER, false)
    assert.equal(hall.shows(2 * LATER, 0)?.voices[2], 0)
  })

  it('goes out of focus behind faces on video, and comes back', () => {
    const hall = hallOn()
    hall.be({ place, awake: true, behind: false }, 0, false)
    assert.equal(hall.shows(LATER, 0)?.soft, 0)
    hall.be({ place, awake: true, behind: true }, LATER, false)
    assert.equal(hall.shows(2 * LATER, 0)?.soft, 1)
    hall.be({ place, awake: true, behind: false }, 2 * LATER, false)
    assert.equal(hall.shows(3 * LATER, 0)?.soft, 0)
  })
})
