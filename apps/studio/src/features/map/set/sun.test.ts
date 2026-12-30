import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { sunAt, type Sun } from './sun.ts'

const PLACES = ['early', 'morning', 'noon', 'afternoon', 'late']
/** How far on it is: 0 at the first of them, 4 at the last. */
const far = ({ from, much }: Sun) => PLACES.indexOf(from) + much
const MINUTE = 1 / 60

describe('where the sun is by the hour', () => {
  it('is in each of its places at that hour, and in the first and the last beyond them', () => {
    const at = [5, 7.5, 9.75, 12, 14.5, 17, 19].map((hour) => sunAt(hour))
    assert.deepEqual(
      at.map((sun) => sun.from),
      ['early', ...PLACES, 'late'],
    )
    for (const { much } of at) assert.equal(much, 0)
  })

  it('goes on to the next so slowly that from one time it is looked at to the next nobody sees it, and never back', () => {
    for (let hour = 5; hour < 20; hour += 2 * MINUTE) {
      const goes = far(sunAt(hour + 2 * MINUTE)) - far(sunAt(hour))
      assert.ok(goes > -1e-9 && goes < 0.07, `${hour.toFixed(2)}: ${goes.toFixed(3)}`)
    }
  })

  it('is seldom between two of them, where what it lights is seen twice', () => {
    const minutes = Array.from({ length: 10 * 60 }, (_, i) => sunAt(8 + i * MINUTE))
    assert.ok(minutes.filter((sun) => sun.much > 0).length <= 4 * 30)
  })
})
