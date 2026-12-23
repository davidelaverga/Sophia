// A person's projects as rooms (rooms.ts), the way out of one and into another (set/lie.ts, scene/hall.ts), and what the
// light in each says (scene/rooming.ts).
import { officeFor } from './set/office.ts'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fit, onStageAll, type View } from './camera.ts'
import { METRE, placesFor, roomsOf } from './rooms.ts'
import { hallOn, type Hall } from './scene/hall.ts'
import { rooming, type Room3 } from './scene/rooming.ts'
import { eyeIn, onTable } from './set/lie.ts'

const project = (id: string) => ({ id, title: `Project ${id}`, islands: [] })
const many = (n: number) => Array.from({ length: n }, (_, i) => project(String(i)))

describe('the rooms', () => {
  it('has one for each, in the order of the list, none in another', () => {
    for (let n = 1; n <= 12; n += 1) {
      const { rooms, chart } = roomsOf(many(n))
      assert.deepEqual(
        rooms.map((r) => r.id),
        many(n).map((p) => p.id),
      )
      const boxes = chart.lands.filter((l) => l.form === 'ground').map((l) => l.box)
      boxes.forEach((a, i) => {
        for (const b of boxes.slice(i + 1))
          assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)
      })
    }
  })

  it('has its rows even, and in the middle', () => {
    for (const n of [1, 3, 5, 7, 9, 12]) {
      const rows = Map.groupBy(placesFor(n), (p) => p.y)
      const has = [...rows.values()].map((r) => r.length)
      assert.ok(Math.max(...has) - Math.min(...has) <= 1 && Math.max(...has) <= 6 && has.length <= 2)
      for (const row of rows.values()) assert.ok(Math.abs(row.reduce((sum, p) => sum + p.x, 0)) < 1e-6)
    }
  })

  it('has all of them in sight, on a small window too', () => {
    for (const [w, h] of [
      [1280, 660],
      [1440, 840],
      [1024, 700],
    ] as const)
      for (const n of [1, 4, 5, 12]) {
        const { chart } = roomsOf(many(n))
        const pose = chart.look?.pose
        assert.ok(pose)
        const view: View = { w, h, pose, tall: h * 3.4, clear: { left: 44, right: 44, top: 140, bottom: 52 } }
        const boxes = chart.lands.map((l) => l.box)
        const at = onStageAll(fit(boxes, view, { most: chart.look?.most ?? 1 }), view, boxes)
        assert.ok(
          at.left >= 40 && at.right <= w - 40 && at.top >= 130 && at.bottom <= h - 44,
          `${String(n)} at ${String(w)}`,
        )
      }
  })
})

const room = (id: string, x: number, over: Partial<Room3> = {}): Room3 => ({
  id,
  x,
  y: 0,
  people: 0,
  office: officeFor(id),
  sophia: false,
  pointed: false,
  ...over,
})

describe('the light in them', () => {
  it('is on where someone is, one for each of them, and Sophia’s only while she is there', () => {
    const rooms = rooming()
    rooms.be({ main: 'a', all: [room('a', 0), room('b', 12, { people: 3, sophia: true })] }, 0, true)
    const [a, b] = rooms.shows(1)?.all ?? []
    assert.ok(a && b)
    assert.equal(a.voices.length, 0)
    assert.equal(b.voices.length, 3 * 4)
    assert.ok(b.lit > a.lit)
    assert.ok(b.hers > a.hers * 4)
  })

  it('is not that of people where it is only pointed at', () => {
    const rooms = rooming()
    rooms.be({ main: 'a', all: [room('a', 0, { pointed: true }), room('b', 12, { people: 1 })] }, 0, true)
    const [a, b] = rooms.shows(1)?.all ?? []
    assert.ok(a && b && a.lit < b.lit)
    assert.equal(a.voices.length, 0)
  })
})

describe('the way into one', () => {
  const view: View = {
    w: 1440,
    h: 840,
    tall: 2800,
    clear: { left: 44, right: 44, top: 140, bottom: 52 },
    pose: { turn: 0, up: 0.8, held: 1 },
  }
  const look = { c: { x: 600, y: 0, k: 0.25 }, view }
  const outside = (main: string): Hall => ({
    room: main,
    office: officeFor(main),
    which: 'wide',
    lie: onTable({ metre: METRE, x: main === 'a' ? 0 : 1300, y: 0 }),
    own: false,
    awake: false,
    behind: false,
    rooms: { main, all: [room('a', 0), room('b', 13)] },
  })
  const eyeAt = (hall: ReturnType<typeof hallOn>, now: number) => {
    const shown = hall.shows(now, 0, look)
    assert.ok(shown)
    return { shown, eye: eyeIn(shown.lie, look.c, look.view) }
  }

  it('begins where the eye is, whichever of them it was over', () => {
    const hall = hallOn()
    hall.be(outside('a'), 0, false)
    const before = eyeAt(hall, 3000)
    hall.be(outside('b'), 3000, false)
    const after = eyeAt(hall, 3001)
    assert.ok(Math.abs(before.eye.x - 13 - after.eye.x) < 0.01)
    assert.ok(Math.abs(before.eye.z - after.eye.z) < 0.01)
    assert.ok(!after.shown.swings, 'nothing moves for being pointed at')
  })

  it('goes down to it with no leap, its front wall down until one is in', () => {
    const hall = hallOn()
    hall.be(outside('a'), 0, false)
    eyeAt(hall, 3000)
    const inside: Hall = { ...outside('a'), lie: onTable({ metre: 700, x: 600, y: 0 }), rooms: undefined }
    hall.be(inside, 3000, false)
    let last = eyeAt(hall, 3001).eye
    for (let t = 3016; t < 4240; t += 16) {
      const { shown, eye } = eyeAt(hall, t)
      const far = Math.hypot(last.x, last.y, last.z)
      assert.ok(Math.hypot(eye.x - last.x, eye.y - last.y, eye.z - last.z) < far * 0.2 + 0.2, `at ${String(t)}`)
      if (t < 4100) assert.equal(shown.rooms?.cut, 1)
      last = eye
    }
    assert.equal(hall.shows(6000, 0, look)?.rooms, null)
  })
})
