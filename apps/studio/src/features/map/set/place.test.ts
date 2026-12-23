// The Studio's set on the page (place.ts): her light where the page has hers, no edge of the picture in sight, everyone's
// seat on the stage, and the project's model on the very table the picture has.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { onStage } from '../camera.ts'
import { onSet, onTable, placeIn, SEATS, seatOn, TABLE, underTable, type SetPlace } from './place.ts'

const at = (w: number, h: number, x = 0, y = 100) => ({ x, y, w, h })
const DESKS = [at(1440, 748), at(1280, 640), at(1920, 960), at(1024, 640), at(940, 748), at(2560, 1000)]
const PHONES = [at(390, 690), at(360, 600), at(412, 780), at(768, 940)]
const told = ({ w, h }: SetPlace['stage']) => `${String(w)}×${String(h)}`
const near = (a: number, b: number, by: number, why: string) => {
  assert.ok(Math.abs(a - b) <= by, `${why}: ${String(a)} and ${String(b)}`)
}

describe('the set on a stage', () => {
  it('has her light where the page has it, and covers all of the stage but what is over it', () => {
    for (const stage of [...DESKS, ...PHONES]) {
      const place = placeIn(stage)
      const her = onSet(place, { x: 0, y: 0, z: 1.27 })
      near(her.x, stage.w / 2, 0.5, told(stage))
      near(her.y, stage.h * 0.42, 0.5, told(stage))
      assert.ok(place.left <= 0 && place.left + place.w >= stage.w, told(stage))
      assert.ok(place.top <= 0 && place.top + place.h >= stage.h, told(stage))
    }
  })

  it('is seen from higher where the stage is upright', () => {
    for (const stage of DESKS) assert.equal(placeIn(stage).which, 'wide', told(stage))
    for (const stage of PHONES) assert.equal(placeIn(stage).which, 'tall', told(stage))
  })
})

const all = (stage: SetPlace['stage']) => {
  const place = placeIn(stage)
  return SEATS[place.which].flatMap((_, i) => ([-1, 1] as const).map((side) => seatOn(place, side, i)))
}

describe('a seat', () => {
  it('is on the stage, all eight of them, on a desk and on a phone', () => {
    for (const stage of [...DESKS, ...PHONES])
      for (const s of all(stage)) {
        assert.ok(s, told(stage))
        assert.ok(s.x - s.size * 0.3 >= 0 && s.x + s.size * 0.3 <= stage.w, `${told(stage)}: ${String(s.x)}`)
        assert.ok(s.foot - s.size > 0 && s.foot < stage.h * 0.86, `${told(stage)}: ${String(s.foot)}`)
      }
  })

  it('is as far to one side of her as the other, and leaves her light free', () => {
    for (const stage of [...DESKS, ...PHONES]) {
      const seats = all(stage)
      for (let i = 0; i < seats.length; i += 2) {
        const [left, right] = [seats[i], seats[i + 1]]
        assert.ok(left && right)
        near(stage.w / 2 - left.x, right.x - stage.w / 2, 0.01, told(stage))
        assert.ok(right.x - right.size * 0.3 > stage.w / 2 + 20, told(stage))
      }
    }
  })

  it('leaves the floor under the table for what is said, on a phone', () => {
    for (const stage of PHONES.slice(0, 3)) {
      const under = underTable(placeIn(stage))
      assert.ok(under > stage.h * 0.5 && under + 20 + 48 < stage.h - 90, `${told(stage)}: ${String(under)}`)
    }
  })

  it('has the table before whoever is behind it: their name is under its edge, never on them', () => {
    const place = placeIn(at(1440, 748))
    const [first, last] = [seatOn(place, 1, 0), seatOn(place, 1, 3)]
    assert.ok(first && last)
    assert.ok(first.ends < first.foot - 10)
    assert.equal(last.ends, last.foot)
  })
})

describe('the project’s model', () => {
  it('lies on the table of the picture, wherever the stage is in the window', () => {
    const box = { left: -100, top: 40, right: 1900, bottom: 640 }
    for (const stage of [at(1440, 748), at(940, 748, 0, 152), at(390, 690, 0, 60)]) {
      const place = placeIn(stage)
      const window = { w: stage.w + 200, h: stage.h + stage.y }
      const { c, view } = onTable(place, window, box)
      const metre = (box.right - box.left) / 2.2
      for (const [x, y] of [
        [0, 0],
        [-0.8, -0.3],
        [0.9, 0.35],
      ] as const) {
        const map = { x: (box.left + box.right) / 2 + x * metre, y: (box.top + box.bottom) / 2 - y * metre }
        const [drawn, table] = [onStage(c, view, map), onSet(place, { x, y: -1.02 + y, z: TABLE.z })]
        near(drawn.x, table.x + stage.x, 0.6, `${told(stage)} across`)
        near(drawn.y, table.y + stage.y, 0.6, `${told(stage)} down`)
      }
    }
  })
})
