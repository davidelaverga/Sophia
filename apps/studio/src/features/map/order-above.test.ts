// The room from over it, and a pile of its table from near (order-above.ts), as the page sees them.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Goal } from '@sophia/contracts'
import { aimAt } from './aim.ts'
import { onMap, onStage, type View } from './camera.ts'
import type { Box, Chart } from './map-layout.ts'
import type { Island, Standing, TaskPiece } from './map-model.ts'
import { aboveOf, type AskedAbove } from './order-above.ts'
import type { Asked } from './order.ts'
import { onMapFrom } from './set/lie.ts'
import { BOARD, TABLE } from './set/place.ts'

const task = (id: string, standing: Standing, after: string[] = []): TaskPiece => ({
  kind: 'task',
  key: `task:${id}`,
  id,
  title: `Do ${id}`,
  standing,
  note: '',
  state: standing === 'done' ? 'Done' : 'Not started',
  doer: null,
  by: null,
  asks: standing === 'yours' ? `Which ${id}?` : null,
  decisionId: standing === 'yours' ? `d-${id}` : null,
  waits: null,
  said: null,
  after,
})
const goal = (id: string, tasks: TaskPiece[], status: Goal['status'] = 'running'): Island => ({
  id,
  goal: { id, status } as Goal,
  title: `The goal ${id}`,
  outcome: null,
  done: 0,
  total: tasks.length,
  tasks,
  results: [],
})
const asks = (id: string) =>
  goal(id, [task(`${id}1`, 'done'), task(`${id}2`, 'yours'), task(`${id}3`, 'planned', [`${id}2`])])
const moves = (id: string) => goal(id, [task(`${id}1`, 'moving'), task(`${id}2`, 'planned', [`${id}1`])])

const SIZES = {
  desk: { w: 1440, h: 900 },
  wide: { w: 1920, h: 1080 },
  small: { w: 1024, h: 700 },
  low: { w: 1280, h: 720 },
  hand: { w: 390, h: 844 },
}
const above = (
  all: readonly Island[],
  rest: Partial<Omit<Asked, 'above'>> = {},
  more: Partial<AskedAbove> = {},
): Chart => {
  const front = new Set(all.filter((i) => i.tasks.some((t) => t.standing === 'yours')).map((i) => i.id))
  return aboveOf(all, {
    open: null,
    narrow: false,
    changed: new Map(),
    lines: [],
    year: 2026,
    room: true,
    ...rest,
    above: { size: SIZES.desk, order: all.map((i) => i.id), front, ...more },
  })
}
const goalsOn = (chart: Chart) => chart.above?.goals ?? []
const idsOn = (chart: Chart, named: boolean) =>
  goalsOn(chart)
    .filter((g) => g.named === named)
    .map((g) => g.goal.island.id)
    .join(' ')

/** The stage as the page has it: the bar over it and what is at its foot (use-flights.ts). */
const viewOf = ({ w, h }: { w: number; h: number }, { look }: Chart): View => ({
  w,
  h,
  clear: w < 720 ? { left: 10, right: 10, top: 178, bottom: 148 } : { left: 28, right: 28, top: 66, bottom: 96 },
  ...(look && { pose: look.pose, tall: Math.max(h, w * 0.6) * (look.lens ?? 1) }),
})
function seenIn(chart: Chart, size: { w: number; h: number }) {
  const view = viewOf(size, chart)
  const c = aimAt({ land: null, spot: null, with: [], found: null }, chart, view)
  const lie = chart.lies?.lie
  assert.ok(lie)
  return {
    c,
    /** A place of the room, in metres. */
    room: (x: number, y: number, z: number) => {
      const at = onMapFrom(lie, { x, y, z })
      return onStage(c, view, at, at.z)
    },
    map: (x: number, y: number, z = 0) => onStage(c, view, { x, y }, z),
    /** How far from the middle of the table what is behind a place of the window is, in metres. */
    behind: (x: number, y: number) => {
      const at = onMap(c, view, { x, y })
      return Math.hypot(at.x, at.y) / 300
    },
  }
}

const touch = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

describe('the room from over it', () => {
  const project = [asks('a'), moves('m'), asks('b'), goal('n', [task('n1', 'planned')]), goal('o', [], 'completed')]
  it('has in front, by its name, what waits for this person; and all else behind it', () => {
    const chart = above(project)
    assert.equal(idsOn(chart, true), 'a b')
    assert.equal(idsOn(chart, false), 'm n o')
    const ys = (named: boolean) => goalsOn(chart).flatMap((g) => (g.named === named ? [g.y] : []))
    assert.ok(Math.min(...ys(true)) > Math.max(...ys(false)) + 104)
  })
  it('has the first there are in front where nothing waits', () => {
    assert.equal(idsOn(above([moves('m'), moves('k')]), true), 'm k')
  })
  it('keeps each where it was once it is answered', () => {
    const was = above(project)
    const after = project.map((i) => (i.id === 'a' ? goal('a', [task('a1', 'done'), task('a2', 'moving')]) : i))
    const is = above(after, {}, { front: new Set(['a', 'b']) })
    assert.deepEqual(
      goalsOn(is).map((g) => [g.goal.island.id, g.x, g.y]),
      goalsOn(was).map((g) => [g.goal.island.id, g.x, g.y]),
    )
  })
  it('says how many it has no room for, and has a place for one of them that is gone to', () => {
    const many = Array.from({ length: 20 }, (_, i) => (i < 5 ? asks(`y${String(i)}`) : moves(`m${String(i)}`)))
    const chart = above(many)
    assert.equal(goalsOn(chart).length, 8)
    assert.equal(chart.above?.beyond, 12)
    assert.equal(above(many, { open: 'm19' }).above?.open?.goal.island.id, 'm19')
  })
  it('has every pile on the table, whole, and none on another', () => {
    for (const n of [1, 2, 3, 5, 8]) {
      const all = Array.from({ length: n }, (_, i) => (i % 2 === 0 ? asks(`y${String(i)}`) : moves(`m${String(i)}`)))
      const boxes = above(all).lands.map((l) => l.box)
      const far = boxes.flatMap((b) => [b.left, b.right].flatMap((x) => [b.top, b.bottom].map((y) => Math.hypot(x, y))))
      assert.ok(Math.max(...far) < TABLE.r * 300, `${String(n)}: off the table`)
      const on = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => touch(a, b)))
      assert.equal(on.length, 0, `${String(n)}: one on another`)
    }
  })
  it('is seen whole: the board under the app’s bar, and what is in front over the foot of the window', () => {
    for (const [name, size] of Object.entries(SIZES)) {
      const narrow = size.w < 720
      const { room } = seenIn(above(project, { narrow }, { size }), size)
      const [top, near] = [room(0, BOARD.y, BOARD.z + BOARD.h / 2), room(0, -TABLE.r, TABLE.z)]
      assert.ok(top.y > (narrow ? 160 : 48), `${name}: the board begins at ${top.y.toFixed(0)}`)
      assert.ok(near.y < size.h - (narrow ? 150 : 76), `${name}: the table ends at ${near.y.toFixed(0)}`)
      for (const side of [-1, 1]) {
        const { x } = room((side * BOARD.w) / 2, BOARD.y, BOARD.z)
        assert.ok(x > 0 && x < size.w, `${name}: the board goes to ${x.toFixed(0)}`)
      }
    }
  })
})

/** The tasks of the pile that is open, from under it up. */
const upFrom = (chart: Chart) =>
  chart.lands[0]?.spots
    .toSorted((a, b) => (a.foot ?? 0) - (b.foot ?? 0))
    .map((s) => s.piece.id)
    .join(' ')

describe('a pile from near', () => {
  it('has what is done under what is there now, and over that, apart, what waits for it', () => {
    const chart = above([asks('a')], { open: 'a' })
    assert.equal(upFrom(chart), 'a1 a2 a3')
    const { open } = chart.above ?? {}
    assert.deepEqual(
      open?.over.map((o) => [o.piece.id, o.waits]),
      [['a3', true]],
    )
    assert.ok((open?.over[0]?.z ?? 0) - (open?.z ?? 0) > 80)
  })
  it('is of any length: as many of what comes after as there is room for have their words, and the rest are counted', () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      task(`t${String(i)}`, i < 11 ? 'done' : i === 11 ? 'yours' : 'planned', i > 0 ? [`t${String(i - 1)}`] : []),
    )
    for (const [name, words] of [
      ['wide', 3],
      ['desk', 2],
      ['small', 2],
      ['low', 1],
    ] as const) {
      const { open } = above([goal('g', many)], { open: 'g' }, { size: SIZES[name] }).above ?? {}
      assert.equal(open?.over.length, words, name)
      assert.equal(open.more?.count, 18 - words, name)
    }
  })
  it('is in the window, with room beside it for what is to be done, wherever on the table it lay', () => {
    const three = [asks('a'), asks('b'), asks('c'), moves('m')]
    for (const [name, size] of Object.entries(SIZES)) {
      const narrow = size.w < 720
      for (const id of ['a', 'b', 'c', 'm']) {
        const chart = above(three, { open: id, narrow }, { size })
        const { map, behind } = seenIn(chart, size)
        const [spots, open] = [chart.lands[0]?.spots ?? [], chart.above?.open]
        assert.ok(open)
        const corners = spots.flatMap((s) =>
          [s.x - s.w / 2, s.x + s.w / 2].flatMap((x) =>
            [s.y - s.h / 2, s.y + s.h / 2].map((y) => map(x, y, (s.foot ?? 0) + (s.tall ?? 0))),
          ),
        )
        const at = `${name}, ${id}`
        assert.ok(Math.min(...corners.map((p) => p.x)) > 0, `${at}: past the left`)
        assert.ok(Math.min(...corners.map((p) => p.y)) > (narrow ? 150 : 100), `${at}: under the head`)
        assert.ok(Math.max(...corners.map((p) => p.y)) < (narrow ? 420 : size.h - 90), `${at}: under the foot`)
        const beside = map(open.x + 26, open.y, open.z)
        if (!narrow) assert.ok(beside.x + Math.min(520, size.w * 0.42) < size.w - 20, `${at}: ${beside.x.toFixed(0)}`)
        // Behind the pile and what is said of it there is only the table.
        const right = narrow ? size.w : beside.x + Math.min(520, size.w * 0.42)
        for (const x of [Math.min(...corners.map((p) => p.x)), right])
          assert.ok(behind(x, beside.y) < TABLE.r, `${at}: ${behind(x, beside.y).toFixed(2)} m from the middle`)
      }
    }
  })
  it('has none of the others with it, nor needs any plan to be gone to', () => {
    assert.equal(above([asks('a'), asks('b')], { open: 'b' }).lands.length, 1)
    assert.equal(above([goal('g', [])], { open: 'g' }).above?.open?.goal.tip, null)
  })
})
