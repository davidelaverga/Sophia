// Goals on the table of the room and Tasks on its board (order-goals.ts, order-board.ts): everything is on it, nothing lies
// on anything else, what isn't seen is said, and what is open leaves the rest where it can be read.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Goal } from '@sophia/contracts'
import { aimAt } from './aim.ts'
import { arranged } from './arrange.ts'
import { onStageAll, type View } from './camera.ts'
import { boxAround, type Box, type Chart, type Spot } from './map-layout.ts'
import type { Island, TaskPiece } from './map-model.ts'
import type { Asked } from './order.ts'
import { onMapFrom } from './set/lie.ts'
import { BOARD, TABLE } from './set/place.ts'

const task = (id: string, standing: TaskPiece['standing']): TaskPiece => ({
  kind: 'task',
  key: `task:${id}`,
  id,
  title: `Task ${id}`,
  standing,
  note: 'Said of it',
  doer: null,
  by: null,
  asks: null,
  decisionId: null,
  waits: null,
  said: null,
  state: '',
})
const many = (n: number, standing: TaskPiece['standing']) =>
  Array.from({ length: n }, (_, i) => task(`${standing}${String(i)}`, standing))
const goal = (id: string, tasks: TaskPiece[]): Island => ({
  id,
  goal: { id, title: `Goal ${id}` } as Goal,
  title: `Goal ${id}`,
  outcome: null,
  done: 0,
  total: tasks.length,
  tasks,
  results: [],
})
const PROJECT = [
  goal('a', [...many(2, 'yours'), ...many(5, 'moving')]),
  goal('b', many(9, 'planned')),
  goal('c', [...many(14, 'done'), ...many(2, 'stopped')]),
  goal('d', many(3, 'waiting')),
]
const asked = (over: Partial<Asked> = {}): Asked => ({
  open: null,
  narrow: false,
  room: true,
  changed: new Map(),
  lines: [],
  year: 2026,
  ...over,
})
const DESKS: readonly View[] = [
  [1440, 840],
  [1280, 660],
  [1920, 1000],
  [1024, 700],
].map(([w = 0, h = 0]) => ({ w, h, clear: { left: 28, top: 116, right: 28, bottom: 74 } }))

const spotsOn = ({ lands }: Chart) => lands.flatMap((l) => l.spots)
const meet = (a: Box, b: Box) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
const apart = (spots: readonly Spot[]) =>
  spots.every((a, i) => spots.slice(i + 1).every((b) => !meet(boxAround([a]), boxAround([b]))))
const boardIn = (chart: Chart): Box => {
  const { lies } = chart
  assert.ok(lies)
  const at = (x: number, z: number) => onMapFrom(lies.lie, { x, y: BOARD.y, z })
  const [low, high] = [at(-BOARD.w / 2, BOARD.z - BOARD.h / 2), at(BOARD.w / 2, BOARD.z + BOARD.h / 2)]
  return { left: low.x, top: high.y, right: high.x, bottom: low.y }
}
const holds = (out: Box, box: Box) =>
  box.left >= out.left - 1 && box.right <= out.right + 1 && box.top >= out.top - 1 && box.bottom <= out.bottom + 1

describe('Tasks on the board', () => {
  const chart = arranged('work', PROJECT, asked())

  it('has every card on it, and none over another', () => {
    assert.equal(chart.lies?.on, 'board')
    assert.ok(apart(spotsOn(chart)))
    for (const s of spotsOn(chart)) assert.ok(holds(boardIn(chart), boxAround([s])), s.piece.key)
  })

  it('says how many it has besides what is seen, and shows them once it is opened', () => {
    const all = PROJECT.flatMap((i) => i.tasks).length
    assert.equal(spotsOn(chart).length + chart.lands.reduce((sum, l) => sum + l.beyond, 0), all)
    for (const land of chart.lands) {
      assert.equal(land.beyond > 0, land.more !== undefined, land.island.title)
      assert.equal(land.beyond > 0, land.enters === true, land.island.title)
    }
    const open = arranged('work', PROJECT, asked({ open: 'group:complete' }))
    assert.equal(spotsOn(open).length, 14)
    assert.ok(apart(spotsOn(open)) && spotsOn(open).every((s) => holds(boardIn(open), boxAround([s]))))
  })

  it('has what waits on the person first, and larger', () => {
    const [first, second] = chart.lands
    const [own, next] = [first?.spots[0], second?.spots[0]]
    assert.ok(own && next)
    assert.equal(first?.island.title, 'Waits on you')
    assert.ok(own.h > next.h && own.w > next.w)
  })

  it('opens a card beside its own column, with nothing over anything, all of it on the board', () => {
    for (const key of ['task:yours0', 'task:moving2', 'task:planned1', 'task:stopped0'])
      for (const h of [180, 420]) {
        const open = arranged('work', PROJECT, asked({ page: { key, w: 440, h } }))
        const page = spotsOn(open).find((s) => s.page)
        assert.equal(page?.piece.key, key)
        assert.ok(apart(spotsOn(open)), `${key} ${String(h)}`)
        assert.ok(
          spotsOn(open).every((s) => holds(boardIn(open), boxAround([s]))),
          `${key} ${String(h)}`,
        )
      }
  })

  it('is seen whole on any desk, and doesn’t move as a card opens', () => {
    for (const view of DESKS) {
      const look = { ...view, ...(chart.look && { pose: chart.look.pose }) }
      const seen = { land: null, spot: null, with: [], found: null }
      const c = aimAt(seen, chart, look)
      const on = onStageAll(c, look, [boardIn(chart)])
      assert.ok(on.left >= 0 && on.right <= view.w && on.top >= 100 && on.bottom <= view.h, JSON.stringify(on))
      const open = arranged('work', PROJECT, asked({ page: { key: 'task:moving2', w: 440, h: 300 } }))
      const spot = spotsOn(open).find((s) => s.page) ?? null
      assert.deepEqual(aimAt({ ...seen, spot }, open, look), c)
    }
  })
})

const rimOf = (chart: Chart) => {
  assert.ok(chart.lies)
  const middle = onMapFrom(chart.lies.lie, { x: 0, y: 0, z: TABLE.z })
  return { ...middle, r: TABLE.r * chart.lies.lie.metre }
}

describe('Goals on the table', () => {
  it('has every goal on it, whatever there are of them', () => {
    for (const n of [1, 2, 3, 4, 7, 12]) {
      const some = Array.from({ length: n }, (_, i) => goal(`g${String(i)}`, many(1 + (i % 5), 'done')))
      const chart = arranged('goals', some, asked())
      const rim = rimOf(chart)
      assert.equal(chart.lands.length, n)
      for (const { x, y } of spotsOn(chart)) assert.ok(Math.hypot(x - rim.x, y - rim.y) < rim.r, `${String(n)} goals`)
    }
  })

  it('has the table to itself, the one that is open', () => {
    const chart = arranged('goals', PROJECT, asked({ open: 'b' }))
    assert.deepEqual(
      chart.lands.map((l) => l.island.id),
      ['b'],
    )
    const rim = rimOf(chart)
    for (const { x, y } of spotsOn(chart)) assert.ok(Math.hypot(x - rim.x, y - rim.y) < rim.r)
  })

  it('has no room round it on a phone, nor as a list', () => {
    for (const order of ['goals', 'work'] as const)
      assert.equal(arranged(order, PROJECT, asked({ room: false, narrow: true })).lies, undefined)
  })
})
