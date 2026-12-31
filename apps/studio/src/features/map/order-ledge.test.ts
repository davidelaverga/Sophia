// Updates on the ledge of the window (order-ledge.ts), and Goals and Tasks with the room open and clear.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Goal } from '@sophia/contracts'
import { arranged } from './arrange.ts'
import type { Chart, Spot } from './map-layout.ts'
import type { Island, TaskPiece } from './map-model.ts'
import type { Asked } from './order.ts'
import { LEDGE, ON_LEDGE, onMapFrom } from './set/lie.ts'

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
const some = (n: number) =>
  goal(
    'a',
    Array.from({ length: n }, (_, i) => task(String(i), i === n - 1 ? 'yours' : 'done')),
  )
const ASKED: Asked = { open: null, narrow: false, changed: new Map(), lines: [], year: 2026, room: true }
const news = (n: number, more: Partial<Asked> = {}) =>
  arranged('updates', [some(n)], {
    ...ASKED,
    changed: new Map(Array.from({ length: n }, (_, i) => [`task:${String(i)}`, 'Done'])),
    ...more,
  })
const only = ({ lands }: Chart) => {
  const [land] = lands
  assert.ok(land && lands.length === 1)
  return land
}
const apart = (spots: readonly Spot[]) =>
  spots.every((a, i) =>
    spots.slice(i + 1).every((b) => Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2),
  )
const straight = ({ look, inside, lies, clear }: Chart) => {
  assert.equal(look?.pose.turn, 0)
  assert.equal(look.pose.up, Math.PI / 2)
  if (inside) assert.equal(inside.up, Math.PI / 2)
  assert.equal(lies, undefined)
  assert.equal(clear, true)
}

describe('what changed, on the ledge', () => {
  it('stands on it, what waits on the person first, none on another', () => {
    const chart = news(5)
    const { spots, beyond } = only(chart)
    assert.equal(spots.length, 5)
    assert.equal(beyond, 0)
    assert.equal(spots[0]?.piece.standing, 'yours')
    assert.ok(apart(spots))
    const lie = chart.lies?.lie
    assert.ok(lie)
    const middle = onMapFrom(lie, ON_LEDGE)
    for (const s of spots) {
      assert.ok(Math.abs(s.y + s.h / 2 - middle.y) < 1, `${s.piece.key} has its foot on the ledge`)
      assert.ok(Math.abs(s.x - middle.x) + s.w / 2 <= (LEDGE.w * lie.metre) / 2 + 1, `${s.piece.key} is on it`)
    }
  })

  it('counts what it has no place for, and all of it is there once that is pressed', () => {
    const { spots, beyond, more, enters } = only(news(12))
    assert.ok(spots.length < 12)
    assert.equal(spots.length + beyond, 12)
    assert.ok(more && enters)
    const all = arranged('updates', [some(12)], {
      ...ASKED,
      changed: new Map(Array.from({ length: 12 }, (_, i) => [`task:${String(i)}`, 'Done'])),
      open: only(news(12)).island.id,
    })
    const keys = new Set(all.lands.flatMap((l) => l.spots.map((s) => s.piece.key)))
    assert.equal(keys.size, 12)
  })

  it('has nothing on it with nothing new, and says so with no broken place', () => {
    const chart = news(0)
    assert.equal(only(chart).spots.length, 0)
    assert.ok(Object.values(chart.box).every(Number.isFinite))
  })

  it('has the same pieces with the room open and clear', () => {
    const keys = (c: Chart) => only(c).spots.map((s) => s.piece.key)
    const clear = news(5, { room: false, clear: true })
    straight(clear)
    assert.deepEqual(keys(clear), keys(news(5)))
  })
})

describe('Goals and Tasks with the room open and clear', () => {
  const goals = Array.from({ length: 5 }, (_, i) => ({ ...some(3 + i), id: `g${String(i)}` }))
  const clear = (order: 'goals' | 'work', of = goals, open: string | null = null) =>
    arranged(order, of, { ...ASKED, room: false, clear: true, open })

  it('are seen straight on, all of them and one that is open', () => {
    straight(clear('goals'))
    straight(clear('goals', goals, 'g2'))
    straight(clear('work'))
  })

  it('has every goal with all of its work, none on another', () => {
    const { lands } = clear('goals')
    assert.equal(lands.length, goals.length)
    for (const g of goals) assert.equal(lands.find((l) => l.island.id === g.id)?.spots.length, g.tasks.length)
    assert.ok(apart(lands.flatMap((l) => l.spots)))
  })

  it('has a place for a project with no goal yet', () => {
    assert.ok(Object.values(clear('goals', []).box).every(Number.isFinite))
  })
})
