// The person's eye in the Studio's room (eye.ts): inside its walls and over its table however it is moved, and with a way back.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { before, beforeBoard, kept, leaning, nearer, sameEye, step, withThem } from './eye.ts'
import { BOARD, HERS, onSet, placeIn, SEATED, SEATS, seen, sitsAt, TABLE, type Eye, type Which } from './place.ts'

const PLACES = [
  [1440, 748],
  [1280, 640],
  [940, 748],
  [390, 690],
].map(([w = 0, h = 0]) => placeIn({ x: 0, y: 100, w, h }))
const BOTH: readonly Which[] = ['wide', 'tall']
const WALL = 5.6

describe('the eye in the room', () => {
  it('stays inside the walls, over the table and out of her light, however it is moved', () => {
    const far = [-90, -1, 0, 1, 90]
    const eyes = far.flatMap((x) =>
      far.flatMap((y) => far.flatMap((z) => far.map((turn) => ({ x, y, z, turn, down: z })))),
    )
    for (const eye of eyes.map(kept)) {
      assert.ok(Math.hypot(eye.x, eye.y) < WALL, JSON.stringify(eye))
      assert.ok(eye.z > TABLE.z + 0.3 && eye.down > 0, JSON.stringify(eye))
      assert.ok(Math.hypot(eye.x - HERS.x, eye.y - HERS.y) > 0.9, JSON.stringify(eye))
    }
  })

  it('is where one sits to begin with, and that is a place it can be', () => {
    for (const which of BOTH) assert.ok(sameEye(kept(SEATED[which]), SEATED[which]), which)
  })

  it('comes nearer the way it looks, and back', () => {
    const eye = nearer(SEATED.wide, 1)
    assert.ok(eye.y > SEATED.wide.y + 0.9 && eye.x === 0)
    assert.ok(Math.abs(nearer(eye, -1).y - SEATED.wide.y) < 1e-9)
  })

  it('goes to someone, and they are on the stage, whole and larger', () => {
    for (const place of PLACES)
      for (const [i] of SEATS[place.which].entries())
        for (const side of [-1, 1] as const) {
          const foot = sitsAt(place.which, side, i)
          assert.ok(foot)
          const eye = withThem(place.which, foot)
          const face = { ...foot, z: foot.z + 0.5 }
          const [is, was] = [onSet(place, face, eye), onSet(place, face)]
          const why = `${place.which} ${String(side)} ${String(i)}: ${JSON.stringify(is)}`
          assert.ok(before(eye, foot) && is.metre > was.metre * 1.2, why)
          assert.ok(is.x > place.stage.w * 0.3 && is.x < place.stage.w * 0.7, why)
          assert.ok(is.y > place.stage.h * 0.15 && is.y < place.stage.h * 0.7, why)
        }
  })

  it('by itself leans a little to who speaks, and rests when nobody does', () => {
    const right = sitsAt('wide', 1, 1)
    assert.ok(right)
    const eye = leaning('wide', right, false)
    assert.ok(eye.turn > 0 && eye.turn < 0.15 && eye.y > SEATED.wide.y)
    assert.ok(sameEye(leaning('wide', null, false), SEATED.wide))
    assert.ok(leaning('wide', null, true).y > SEATED.wide.y)
  })

  it('knows what is behind it', () => {
    const turned = { ...SEATED.wide, x: 0, y: 2, turn: 0 }
    assert.ok(!before(turned, { x: 0, y: 0, z: 1 }) && before(turned, { x: 0, y: 4, z: 1 }))
  })

  it('gets there, and stops', () => {
    let eye: Eye = { x: -2, y: 1, z: 2.4, turn: 0.8, down: 0.3 }
    for (let i = 0; i < 400; i += 1) eye = step(eye, SEATED.wide, 16, 'goes')
    assert.ok(sameEye(eye, SEATED.wide))
  })
})

describe('an eye before the board', () => {
  const place = placeIn({ x: 0, y: 48, w: 1440, h: 852 })
  const at = { part: 0.66, down: 0.335, looks: 4.1 }
  const corner = (x: number, z: number) =>
    onSet(place, { x: (x * BOARD.w) / 2, y: BOARD.y, z: BOARD.z + (z * BOARD.h) / 2 }, beforeBoard(place, at))

  it('has it as wide as was asked, and its middle where that was asked', () => {
    const [left, right] = [corner(-1, 0), corner(1, 0)]
    assert.ok(Math.abs((right.x - left.x) / 1440 - at.part) < 0.01)
    assert.ok(Math.abs(corner(0, 0).y / 852 - at.down) < 0.01)
  })

  it('is over the table on every stage: from under it there is no room to be seen', () => {
    for (const on of PLACES)
      for (const part of [0.66, 0.95, 1.3, 1.5]) {
        const eye = beforeBoard(on, { part, down: 0.3, looks: 4 })
        assert.ok(eye.z > TABLE.z + 0.3 && eye.down > 0, JSON.stringify(eye))
      }
  })

  it('has it all but square, and whoever sits there near enough to be drawn', () => {
    const wide = (z: number) => corner(1, z).x - corner(-1, z).x
    assert.ok(Math.abs(wide(1) / wide(-1) - 1) < 0.03)
    // What is nearer than an eighth of what an eye looks at isn't drawn whole (scene/shaders.ts).
    const eye = beforeBoard(place, at)
    const looksAt = (eye.z - TABLE.z) / Math.sin(eye.down)
    const nearest = sitsAt('wide', 1, 1)
    assert.ok(nearest && seen(eye, nearest).far > looksAt * 0.118)
  })
})
