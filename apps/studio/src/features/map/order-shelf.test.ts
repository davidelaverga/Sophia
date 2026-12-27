// Knowledge on the shelves (order-shelf.ts): every report is on one of them, or counted.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { arranged } from './arrange.ts'
import type { Chart } from './map-layout.ts'
import type { Island, ReportPiece } from './map-model.ts'
import type { Asked } from './order.ts'
import { onMapFrom, SHELF } from './set/lie.ts'

const report = (i: number): ReportPiece => ({
  kind: 'report',
  key: `report:${String(i)}`,
  id: String(i),
  title: `Report ${String(i)}`,
  standing: 'done',
  note: 'Nov 3',
  artifactId: String(i),
  versionId: String(i),
  versionNumber: 1,
  createdAt: new Date(Date.UTC(2026, 9, 1 + i)).toISOString(),
  sourceId: String(i),
  cited: 3,
  taskId: null,
})
const project = (n: number): Island[] => [
  {
    id: 'loose',
    goal: null,
    title: 'Outside any goal',
    outcome: null,
    done: 0,
    total: 0,
    tasks: [],
    results: Array.from({ length: n }, (_, i) => report(i)),
  },
]
const ASKED: Asked = { open: null, narrow: false, changed: new Map(), lines: [], year: 2026, room: true }
const know = (n: number, more: Partial<Asked> = {}): Chart => arranged('knowledge', project(n), { ...ASKED, ...more })
const only = ({ lands }: Chart) => {
  const [land] = lands
  assert.ok(land && lands.length === 1)
  return land
}

describe('the reports on the shelves', () => {
  it('stand on them, the last one first, none on another', () => {
    const chart = know(13)
    const { spots, beyond } = only(chart)
    assert.equal(spots.length, 13)
    assert.equal(beyond, 0)
    assert.equal(spots[0]?.piece.key, 'report:12')
    const lie = chart.lies?.lie
    assert.ok(lie)
    const foot = (row: number) => onMapFrom(lie, { x: SHELF.x, y: SHELF.y, z: SHELF.z - row * SHELF.step }).y
    for (const s of spots) {
      const under = s.y + s.h / 2
      assert.ok(
        [0, 1].some((row) => Math.abs(under - foot(row)) < 1),
        `${s.piece.key} is on a shelf`,
      )
      for (const o of spots.filter((other) => other !== s))
        assert.ok(Math.abs(o.x - s.x) >= s.w || Math.abs(o.y - s.y) >= s.h, `${s.piece.key} ${o.piece.key}`)
    }
  })

  it('are counted where they don’t fit, and all there once that is pressed', () => {
    const chart = know(30)
    const land = only(chart)
    assert.equal(land.spots.length + land.beyond, 30)
    assert.ok(land.enters && land.more)
    const all = know(30, { open: land.island.id })
    assert.equal(all.lands.flatMap((l) => l.spots).length, 30)
    assert.equal(all.lies, undefined)
  })

  it('stand the same with the room open, and on the floor where there is none', () => {
    const [room, clear] = [know(9), know(9, { room: false, clear: true })]
    assert.deepEqual(only(clear).spots, only(room).spots)
    assert.equal(clear.lies, undefined)
    assert.ok(know(9, { room: false }).lands.length > 0)
  })

  it('have the one that is open before them all', () => {
    const { spots } = only(know(9, { page: { key: 'report:4', w: 520, h: 600 } }))
    const page = spots.find((s) => s.page)
    assert.equal(page?.piece.key, 'report:4')
    assert.equal(spots.length, 9)
    assert.ok(spots.every((s) => s === page || (s.foot ?? 0) + (s.tall ?? 0) < (page?.foot ?? 0)))
  })
})
