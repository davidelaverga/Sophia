// How the room lies about the map (lie.ts): the table under it, the board behind it, and the way from one to the other.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { rad, type Camera, type View } from '../camera.ts'
import { BOARD, eye3In, eyeIn, lieBetween, matrixOf, onBoard, onMapFrom, onTable, type Lie } from './lie.ts'
import { layFor, lookOf, placeIn, SEATED, TABLE, type Place3 } from './place.ts'

/** What lies on it is so far over it. */
const AIR = 0.0012

const near = (a: number, b: number, why: string) => {
  assert.ok(Math.abs(a - b) < 1e-3, `${why}: ${String(a)} and ${String(b)}`)
}
const same = (a: Place3, b: Place3, why: string) => {
  near(a.x, b.x, `${why}, x`)
  near(a.y, b.y, `${why}, y`)
  near(a.z, b.z, `${why}, z`)
}

const TABLED = onTable({ metre: 400, x: 500, y: 300 })
const BOARDED = onBoard({ metre: 290, x: 680, y: 311 })
const STRAIGHT: { c: Camera; view: View } = {
  c: { x: 680, y: 311, k: 0.9 },
  view: { w: 1440, h: 840, clear: { left: 0, top: 0, right: 0, bottom: 0 }, pose: { turn: 0, up: rad(90), held: 1 } },
}
const LOW: { c: Camera; view: View } = {
  c: { x: 500, y: 300, k: 0.8 },
  view: { ...STRAIGHT.view, pose: { turn: rad(-8), up: rad(35), held: 1 } },
}

const LEFT = { eye: eye3In(TABLED, LOW.c, LOW.view), metre: TABLED.metre }

describe('how the room lies', () => {
  it('has the map on its table, or on its board', () => {
    same(onMapFrom(TABLED, { x: 0, y: 0, z: TABLE.z }), { x: 500, y: 300, z: -AIR * 400 }, 'the middle of the table')
    same(
      onMapFrom(TABLED, { x: 1, y: 1, z: TABLE.z + 0.1 }),
      { x: 900, y: -100, z: 40 - AIR * 400 },
      'away on the table',
    )
    same(
      onMapFrom(BOARDED, { x: 0, y: BOARD.y, z: BOARD.z }),
      { x: 680, y: 311, z: -AIR * 290 },
      'the middle of the board',
    )
    // Higher on the board is up the map, and out from it is over it.
    same(
      onMapFrom(BOARDED, { x: 1, y: BOARD.y - 0.1, z: BOARD.z + 1 }),
      { x: 970, y: 21, z: 29 - AIR * 290 },
      'off the board',
    )
  })

  it('is seen from where one sits when the Studio looks at it', () => {
    const place = placeIn({ x: 0, y: 60, w: 1440, h: 780 })
    const lay = layFor({ left: 0, top: 0, right: 1800, bottom: 500 })
    const { c, view } = lookOf(place, SEATED.wide, lay, { w: 1440, h: 840 })
    same(eyeIn(onTable(lay), c, view), { ...SEATED.wide, z: SEATED.wide.z + AIR }, 'the eye')
  })

  it('has the board straight ahead', () => {
    const eye = eyeIn(BOARDED, STRAIGHT.c, STRAIGHT.view)
    near(eye.x, 0, 'across')
    near(eye.z, BOARD.z, 'as high')
    assert.ok(eye.y < BOARD.y - 2)
  })

  it('goes from where it was to the other without a jump, and never under the table', () => {
    const at = (t: number, how: typeof LOW) => lieBetween(LEFT, BOARDED, t, how)
    for (const how of [LOW, STRAIGHT]) {
      same(eyeIn(at(0, how), how.c, how.view), eyeIn(TABLED, LOW.c, LOW.view), 'at the beginning')
      same(eyeIn(at(0.999999, how), how.c, how.view), eyeIn(BOARDED, how.c, how.view), 'at the end')
      let last = eyeIn(at(0, how), how.c, how.view)
      for (let t = 0.02; t < 1; t += 0.02) {
        const is = eyeIn(at(t, how), how.c, how.view)
        // It is looked at straight by the time it is there.
        if (how === STRAIGHT) assert.ok(Math.hypot(is.x - last.x, is.y - last.y, is.z - last.z) < 0.4, String(t))
        assert.ok(t < 0.17 || t > 0.83 || is.z > 1.41, `${String(t)}: ${String(is.z)}`)
        last = is
      }
    }
  })

  it('stays a room on the way: nothing in it is stretched', () => {
    const { turned }: Lie = lieBetween(LEFT, BOARDED, 0.4, LOW)
    for (const way of turned) near(Math.hypot(...way), 1, 'as long')
    near(turned[0][0] * turned[1][0] + turned[0][1] * turned[1][1] + turned[0][2] * turned[1][2], 0, 'square')
  })

  it('tells the card the same as the page', () => {
    const m = matrixOf(BOARDED)
    const [x, y, z] = [0.4, 4.9, 1.8]
    const on = [0, 1, 2].map((i) => (m[i] ?? 0) * x + (m[4 + i] ?? 0) * y + (m[8 + i] ?? 0) * z + (m[12 + i] ?? 0))
    same({ x: on[0] ?? 0, y: on[1] ?? 0, z: on[2] ?? 0 }, onMapFrom(BOARDED, { x, y, z }), 'a place')
  })
})
