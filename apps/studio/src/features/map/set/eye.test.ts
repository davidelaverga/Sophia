// The person's eye in the Studio's set (eye.ts): never past the edge of the picture, and always with a way back.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AT_SEAT, kept, leaning, middleOf, nearer, sameEye, seenFrom, toward, withThem, type Eye } from './eye.ts'
import { placeIn, SEATS, seatOn, type SetPlace } from './place.ts'

const PLACES = [
  [1440, 748],
  [1280, 640],
  [940, 748],
  [390, 690],
].map(([w = 0, h = 0]) => placeIn({ x: 0, y: 100, w, h }))

const covers = (eye: Eye, place: SetPlace) => {
  const [a, b] = [
    seenFrom(eye, { x: place.left, y: place.top }, place),
    seenFrom(eye, { x: place.left + place.w, y: place.top + place.h }, place),
  ]
  const { w, h } = place.stage
  return a.x <= 0.01 && a.y <= 0.01 && b.x >= w - 0.01 && b.y >= h - 0.01
}

describe('the eye in the set', () => {
  it('never sees past the picture, however it is moved', () => {
    const far = [-9000, 0, 9000]
    const eyes = far.flatMap((x) => far.flatMap((y) => [0.2, 1, 1.3, 9].map((z) => ({ x, y, z }))))
    for (const place of PLACES)
      assert.ok(
        eyes.every((eye) => covers(kept(eye, place), place)),
        String(place.stage.w),
      )
  })

  it('comes nearer to what is under the pointer', () => {
    for (const place of PLACES) {
      const at = { x: place.stage.w * 0.45, y: place.stage.h * 0.4 }
      const eye = nearer(AT_SEAT, 1.3, at, place)
      const is = seenFrom(eye, at, place)
      assert.ok(Math.hypot(is.x - at.x, is.y - at.y) < 1, `${String(is.x)} ${String(at.x)}`)
      assert.equal(eye.z, 1.3)
    }
  })

  it('goes to someone, and they are on the stage', () => {
    for (const place of PLACES)
      for (const [i] of SEATS[place.which].entries()) {
        const seat = seatOn(place, 1, i)
        assert.ok(seat)
        const head = { x: seat.x, y: seat.foot - seat.size * 0.7 }
        const eye = withThem(head, place)
        const is = seenFrom(eye, head, place)
        assert.ok(eye.z > 1.4 && covers(eye, place))
        assert.ok(is.x > 20 && is.x < place.stage.w - 20 && is.y > 60 && is.y < place.stage.h * 0.7)
      }
  })

  it('by itself leans a little to who speaks, and rests when nobody does', () => {
    const [place] = PLACES
    assert.ok(place)
    const right = leaning({ x: place.stage.w * 0.8 }, false, place)
    assert.ok(right.x < 0 && Math.abs(right.x) < 90 && right.z < 1.1)
    assert.deepEqual(leaning(null, false, place), AT_SEAT)
    assert.ok(leaning(null, true, place).z > 1)
    assert.ok(middleOf(place).x === place.stage.w / 2)
  })

  it('gets there, and stops', () => {
    let eye: Eye = { x: -400, y: 30, z: 1.5 }
    for (let i = 0; i < 400; i += 1) eye = toward(eye, AT_SEAT, 16, 'goes')
    assert.ok(sameEye(eye, AT_SEAT))
  })
})
