// How far a list goes under the window for something to be in sight (use-roll.ts).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { onStage, type View } from './camera.ts'
import { hiddenOf, rolledTo, shows } from './use-roll.ts'

const VIEW: View = {
  w: 1440,
  h: 840,
  clear: { left: 54, right: 428, top: 140, bottom: 80 },
  pose: { turn: 0, up: Math.PI / 2, held: 1, leans: 0 },
}
const ROOM = 840 - 140 - 80
const BOX = { left: 0, top: 0, right: 958, bottom: 1600 }

describe('a list under the window', () => {
  it('begins where its section does, every column straight from its first row to its last', () => {
    for (const by of [0, 400, 980]) {
      const c = rolledTo(VIEW, BOX, by)
      for (const y of [0, 700, 1600])
        for (const x of [0, 500, 958]) {
          const at = onStage(c, VIEW, { x, y })
          assert.ok(
            Math.abs(at.x - (54 + x)) < 0.01 && Math.abs(at.y - (140 + y - by)) < 0.01,
            `${String(x)} ${String(y)}`,
          )
        }
    }
  })

  it('keeps still under a pointer', () => {
    const c = rolledTo(VIEW, BOX, 0)
    const at = onStage({ ...c, lean: { x: 1, y: -1 } }, VIEW, { x: 900, y: 600 })
    assert.ok(Math.abs(at.x - 954) < 0.01 && Math.abs(at.y - 740) < 0.01)
  })

  it('goes no farther than its end, and not at all when all of it is in sight', () => {
    assert.ok(hiddenOf(VIEW, BOX) >= 1600 - ROOM)
    assert.equal(hiddenOf(VIEW, { ...BOX, bottom: 300 }), 0)
  })

  it('moves for what is out of sight, as little as shows it, and its top first', () => {
    assert.equal(shows(200, { top: 300, bottom: 360 }, VIEW), 200)
    assert.ok(shows(200, { top: 100, bottom: 160 }, VIEW) < 100)
    const down = shows(0, { top: 900, bottom: 960 }, VIEW)
    assert.ok(down + ROOM >= 960 && down < 900)
    const tall = shows(0, { top: 500, bottom: 2000 }, VIEW)
    assert.ok(tall <= 500 && tall > 400)
    assert.equal(shows(0, { top: 5, bottom: 60 }, VIEW), 0)
  })
})
