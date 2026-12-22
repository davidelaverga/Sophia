// The project's model as Home has it (table.ts): which piece a card is about, the look at the table, and the thread.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { onStage } from './camera.ts'
import { chartOf } from './map-layout.ts'
import type { Island, TaskPiece } from './map-model.ts'
import { lyingOf, PHONE, pieceOf, tableAim, tableView, underPoint, wireOf } from './table.ts'
import type { Now } from './scene/solids.ts'

const task = (id: string): TaskPiece => ({
  kind: 'task',
  key: `task:${id}`,
  id,
  title: `Task ${id}`,
  standing: 'planned',
  note: 'Not started',
  doer: null,
  asks: null,
  decisionId: null,
  waits: null,
  said: null,
})
const island = (id: string): Island => ({
  id,
  goal: { id } as never,
  title: `Goal ${id}`,
  outcome: null,
  done: 0,
  total: 4,
  tasks: ['0', '1', '2', '3'].map((n) => task(`${id}-${n}`)),
  results: [],
})
const NOW: Now = {
  land: null,
  chosen: null,
  pointed: null,
  found: null,
  read: new Set(),
  making: null,
  low: new Set(),
}
const chart = chartOf(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(island))
const view = tableView(1440, 900, { top: 560, bottom: 820 })

describe('the project’s model on Home', () => {
  it('finds the piece a card is about, and only in its own project', () => {
    const spot = chart.lands[2]?.spots.find((s) => s.piece.kind === 'task')
    assert.ok(spot)
    const card = { id: 'x', ref: { projectId: 'p', at: { taskId: spot.piece.id } } }
    assert.equal(pieceOf(card, 'p', chart)?.piece.key, spot.piece.key)
    assert.equal(pieceOf(card, 'other', chart), null)
    assert.equal(pieceOf({ id: 'x', ref: { projectId: 'p' } }, 'p', chart), null)
    assert.equal(pieceOf(undefined, 'p', chart), null)
  })

  it('shows the whole table in the room the page leaves it', () => {
    const c = tableAim(chart, view, null)
    for (const { box } of chart.lands)
      for (const at of [
        { x: box.left, y: box.top },
        { x: box.right, y: box.bottom },
      ]) {
        const { x, y } = onStage(c, view, at)
        assert.ok(x >= 0 && x <= view.w, `across: ${String(x)}`)
        assert.ok(y >= view.clear.top - 1 && y <= view.h - view.clear.bottom + 1, `down: ${String(y)}`)
      }
  })

  it('comes close to the goal of an open card, and on a phone to the goal of the one in front', () => {
    const land = chart.lands[1]
    assert.ok(land)
    const whole = tableAim(chart, view, land)
    assert.deepEqual(whole, tableAim(chart, view, null), 'at rest on a desk the table is seen whole')
    assert.ok(tableAim(chart, view, land, true).k > whole.k)
    const phone = tableView(PHONE, 812, { top: 560, bottom: 700 })
    assert.ok(tableAim(chart, phone, land).k > tableAim(chart, phone, null).k)
  })

  it('says how a piece lies: its corner, and its two edges from there', () => {
    const spot = chart.lands[0]?.spots[0]
    assert.ok(spot)
    const c = tableAim(chart, view, null)
    const { x, y, along, down } = lyingOf(c, view, spot, NOW)
    assert.ok(along[0] > 0 && down[1] > 0, 'its top runs to the right and its side comes to the person')
    const middle = { x: x + along[0] / 2 + down[0] / 2, y: y + along[1] / 2 + down[1] / 2 }
    assert.equal(underPoint(c, view, middle, chart, NOW)?.spot?.piece.key, spot.piece.key)
  })

  it('lets a thread leave a card straight under it, and arrive at its piece from above', () => {
    const card = { left: 100, top: 100, right: 400, bottom: 300 }
    const to = { x: 700, y: 600 }
    const { from, d, xAt } = wireOf(card, to)
    assert.equal(from.x, 366, 'as near over the piece as the card goes, off its corner')
    assert.ok(d.startsWith('M366 300V304C366 ') && d.endsWith(' 700 600'))
    assert.ok(Math.abs(xAt(from.y + 1) - from.x) < 3 && Math.abs(xAt(to.y - 1) - to.x) < 3)
    let last = from.x
    for (let y = from.y; y <= to.y; y += 20) {
      assert.ok(xAt(y) >= last - 0.01, 'it never turns back')
      last = xAt(y)
    }
    assert.equal(wireOf(card, { x: 250, y: 600 }).from.x, 250, 'straight down when the piece is under the card')
  })
})
