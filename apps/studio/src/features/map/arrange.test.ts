// The orders of the one canvas (docs/plans/project-map.md): the same pieces, set out for what each section is asked. What
// is checked is what a person counts on: nothing is lost from one order to the next, nothing stands on something else, and
// what waits on them is nearest.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import type { Since } from '../../api/vision.ts'
import type { Goal } from '@sophia/contracts'
import type { Order } from '../../app/map.ts'
import { aimAt } from './aim.ts'
import { arranged } from './arrange.ts'
import type { Asked } from './order.ts'
import { onStage, onStageAll, type View } from './camera.ts'
import type { Box, Chart, Land, Spot } from './map-layout.ts'
import { piecesOf, type Island, type ReportPiece, type TaskPiece } from './map-model.ts'
import { rowsIn } from './order-rows.ts'
import { FACING } from './page.ts'
import { crossed, sizeAt, wayFrom, type Words } from './scene/way.ts'
import { lagging, leanOf, sendTo, valueAt, still, type Going } from './scene/tween.ts'
import { shelfOf, smaller } from './shelf.ts'
import { toldOn } from './use-digest.ts'

// ── What is given ────────────────────────────────────────────────────────────────────────────────────────────────────

const task = (id: string, standing: TaskPiece['standing'], over: Partial<TaskPiece> = {}): TaskPiece => ({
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
  ...over,
})
const report = (id: string, createdAt: string | null, over: Partial<ReportPiece> = {}): ReportPiece => ({
  kind: 'report',
  key: `report:${id}`,
  id,
  title: `Report ${id}`,
  standing: 'done',
  note: 'Said of it',
  artifactId: id,
  versionId: `v-${id}`,
  versionNumber: 1,
  createdAt,
  sourceId: `text-${id}`,
  cited: 0,
  taskId: null,
  ...over,
})
const island = (id: string, tasks: TaskPiece[], results: ReportPiece[] = [], loose = false): Island => ({
  id,
  goal: loose ? null : ({ id, title: `Goal ${id}` } as Goal),
  title: `Goal ${id}`,
  outcome: null,
  done: tasks.filter((t) => t.standing === 'done').length,
  total: tasks.length,
  tasks,
  results,
})

const PROJECT: readonly Island[] = [
  island(
    'a',
    [task('a1', 'done'), task('a2', 'moving'), task('a3', 'planned')],
    [report('r1', '2026-10-04T00:00:00Z')],
  ),
  island('b', [task('b1', 'yours'), task('b2', 'done')], [report('r2', '2026-12-11T00:00:00Z')]),
  island('c', [task('c1', 'done'), task('c2', 'done')], [report('r3', '2026-12-02T00:00:00Z'), report('r4', null)]),
  island('d', [task('d1', 'planned'), task('d2', 'stopped')]),
  island('loose', [], [report('r5', '2025-12-30T00:00:00Z')], true),
]
const asked = (over: Partial<Asked> = {}): Asked => ({
  open: null,
  narrow: false,
  changed: new Map(),
  lines: [],
  year: 2026,
  ...over,
})
const ORDERS: readonly Order[] = ['map', 'goals', 'work', 'knowledge', 'updates']
const DESK: View = { w: 1440, h: 840, clear: { left: 28, top: 116, right: 28, bottom: 74 } }
const HAND: View = { w: 390, h: 786, clear: { left: 10, top: 164, right: 10, bottom: 148 } }

const keysOn = ({ lands }: Chart) => lands.flatMap((l) => l.spots.map((s) => s.piece.key)).toSorted()
const landNamed = ({ lands }: Chart, title: string): Land => {
  const land = lands.find((l) => l.island.title === title)
  assert.ok(land, `${title} is there`)
  return land
}
const meet = (a: Box, b: Box) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
const boxOfSpot = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }): Box => ({
  left: x - w / 2,
  top: y - h / 2,
  right: x + w / 2,
  bottom: y + h / 2,
})
const dayOf = (month: number, day: number) => new Date(Date.UTC(2026, month, day)).toISOString()
/** Two that stand on the same place: those of a pile do, one over the other. */
const clashes = (chart: Chart) =>
  chart.lands.flatMap((land) => {
    const spots = land.spots.filter((s) => !s.piled)
    return spots.flatMap((a, i) =>
      spots
        .slice(i + 1)
        .filter((b) => meet(boxOfSpot(a), boxOfSpot(b)))
        .map(() => land.island.id),
    )
  })

// ── The orders ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** How far something goes along the table in the next millisecond. */
const goes = (g: Going, t: number) => (valueAt(g, t + 1)[0] ?? 0) - (valueAt(g, t)[0] ?? 0)

const deepOf = ({ box }: Land) => box.bottom - box.top

describe('the orders of the canvas', () => {
  const changed = new Map([
    ['task:b1', 'Waits on you'],
    ['report:r2', 'New report'],
    ['task:a1', 'Done'],
  ])

  it('keeps what stands apart apart, on a desk and on a phone', () => {
    for (const narrow of [false, true])
      for (const order of ORDERS) {
        const chart = arranged(order, PROJECT, asked({ narrow, changed }))
        const boxes = chart.lands.map((l) => l.box)
        const over = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => meet(a, b)))
        assert.equal(over.length, 0, `${order}, narrow: ${String(narrow)}`)
        assert.deepEqual(clashes(chart), [], `${order}, narrow: ${String(narrow)}`)
      }
  })

  it('has every piece no more than once', () => {
    for (const order of ORDERS) {
      const keys = keysOn(arranged(order, PROJECT, asked({ changed })))
      assert.equal(new Set(keys).size, keys.length, order)
    }
  })

  it('Tasks has every task and Knowledge every report', () => {
    const all = PROJECT.flatMap(piecesOf)
    const of = (kind: string) =>
      all
        .filter((p) => p.kind === kind)
        .map((p) => p.key)
        .toSorted()
    assert.deepEqual(keysOn(arranged('work', PROJECT, asked())), of('task'))
    assert.deepEqual(keysOn(arranged('knowledge', PROJECT, asked())), of('report'))
  })

  it('Goals has the goals, and not what belongs to none', () => {
    const { lands } = arranged('goals', PROJECT, asked())
    assert.deepEqual(lands.map((l) => l.island.id).toSorted(), ['a', 'b', 'c', 'd'])
  })

  it('puts what waits on the person nearest: in front on a desk, first on a phone', () => {
    const goals = arranged('goals', PROJECT, asked())
    const nearest = Math.max(...goals.lands.map((l) => l.box.bottom))
    assert.equal(landNamed(goals, 'Goal b').box.bottom, nearest)
    const tasks = arranged('work', PROJECT, asked())
    const yours = landNamed(tasks, 'Waits on you')
    // On the line all the groups come up to, the first of them, and larger than the rest.
    assert.equal(yours.box.bottom, Math.max(...tasks.lands.map((l) => l.box.bottom)))
    assert.equal(yours.box.left, Math.min(...tasks.lands.map((l) => l.box.left)))
    assert.ok((yours.spots[0]?.w ?? 0) > (landNamed(tasks, 'Active').spots[0]?.w ?? 0))
    assert.equal(arranged('work', PROJECT, asked({ narrow: true })).lands[0]?.island.title, 'Waits on you')
  })

  it('stacks what is done, and lays it out when it is opened', () => {
    const heap = landNamed(arranged('work', PROJECT, asked()), 'Complete')
    assert.ok(heap.spots.every((s) => s.piled))
    const open = landNamed(arranged('work', PROJECT, asked({ open: heap.island.id })), 'Complete')
    assert.ok(open.spots.every((s) => !s.piled))
    assert.equal(open.spots.length, heap.spots.length)
  })

  it('stands on the floor in every section, or on what does', () => {
    for (const order of ORDERS)
      for (const land of arranged(order, PROJECT, asked({ changed, narrow: true })).lands)
        for (const spot of land.spots) {
          const foot = spot.foot ?? 0
          const under = land.spots.some((s) => meet(boxOfSpot(s), boxOfSpot(spot)) && (s.foot ?? 0) < foot)
          assert.ok(foot === 0 || under, `${order} ${spot.piece.key}`)
        }
  })

  it('leaves each name its own room, at the side of its piece', () => {
    const many = [
      island(
        'a',
        [...Array(11).keys()].map((i) => task(`m${String(i)}`, i < 9 ? 'planned' : 'yours')),
      ),
    ]
    for (const narrow of [false, true])
      for (const { spots } of arranged('work', many, asked({ narrow })).lands) {
        const rooms = spots.map((s) => ({ ...boxOfSpot(s), right: s.x + s.w / 2 + (s.named ?? 0) }))
        assert.ok(spots.every((s) => (s.named ?? 0) > 200))
        assert.ok(rooms.every((r, i) => rooms.slice(i + 1).every((other) => !meet(r, other))))
      }
  })

  it('leaves each report’s name its own room, before its sheets and clear of the row in front', () => {
    const some = [5, 8, 1, 14].flatMap((n, month) =>
      [...Array(n).keys()].map((i) => report(`k${String(month)}-${String(i)}`, dayOf(8 + month, 1 + i))),
    )
    const spots = arranged('knowledge', [island('a', [], some)], asked()).lands.flatMap((l) => l.spots)
    assert.equal(spots.length, some.length)
    // Two lines of a name, as near as they are read.
    const rooms = spots.map((s) => {
      const { left, bottom } = boxOfSpot(s)
      return { left, top: bottom, right: left + (s.named ?? 0), bottom: bottom + 60 }
    })
    assert.ok(rooms.every((r, i) => rooms.slice(i + 1).every((other) => !meet(r, other))))
    assert.ok(rooms.every((r) => spots.every((s) => !meet(r, boxOfSpot(s)))))
  })

  it('is as thick as what it rests on', () => {
    const chart = arranged(
      'knowledge',
      [
        island(
          'a',
          [],
          [1, 4, 30].map((cited) => report(`c${String(cited)}`, null, { cited })),
        ),
      ],
      asked(),
    )
    const tall = (id: string) => chart.lands.flatMap((l) => l.spots).find((s) => s.piece.id === id)?.tall ?? 0
    assert.ok(tall('c1') < tall('c4') && tall('c4') < tall('c30'))
  })

  it('has the group that is open to itself: the others are out of the window', () => {
    for (const [narrow, view] of [
      [false, DESK],
      [true, HAND],
    ] as const) {
      const chart = arranged('work', PROJECT, asked({ open: 'group:complete', narrow }))
      const land = landNamed(chart, 'Complete')
      const c = aimAt({ land, spot: null, with: [], found: null }, chart, view)
      for (const other of chart.lands.filter((l) => l !== land)) {
        const at = onStageAll(c, view, [other.box])
        assert.ok(at.right < 0 || at.left > view.w || at.bottom < 0 || at.top > view.h, other.island.title)
      }
    }
  })

  it('can be pressed in every section: no sheet turns the canvas off', () => {
    const sheet = readFileSync(new URL('./section-stage.css', import.meta.url), 'utf8')
    const off = [...sheet.matchAll(/([^{}]+)\{[^{}]*pointer-events: none;[^{}]*\}/g)].map((m) => (m[1] ?? '').trim())
    assert.ok(off.length > 0)
    assert.deepEqual(
      off.filter((rule) => rule.endsWith('> main.page')),
      [],
    )
  })

  it('has the last month in front, another year’s said with its year, and what has no date apart', () => {
    const { lands } = arranged('knowledge', PROJECT, asked())
    const front = lands.toSorted((a, b) => b.box.bottom - a.box.bottom).map((l) => l.island.title)
    assert.deepEqual(front, ['December', 'October', 'December 2025', 'Earlier'])
    // Each behind the one that came after it, and the last report of all is the largest.
    const rows = lands.toSorted((a, b) => b.box.bottom - a.box.bottom)
    assert.ok(rows.every((l, i) => i === 0 || l.box.bottom < (rows[i - 1]?.box.top ?? 0)))
    const spots = lands.flatMap((l) => l.spots)
    const largest = spots.toSorted((a, b) => b.w - a.w)[0]
    assert.equal(largest?.piece.key, 'report:r2')
    assert.equal(spots.filter((s) => s.called).length, 1)
  })

  it('Updates brings forward what changed, the person’s own first, and says what else the list has', () => {
    const chart = arranged(
      'updates',
      PROJECT,
      asked({ changed, lines: ['x', 'y'].map((key) => ({ key, text: key, by: null })) }),
    )
    const tray = landNamed(chart, 'Since you last looked')
    assert.equal(tray.spots[0]?.piece.key, 'task:b1')
    assert.deepEqual(tray.spots.map((s) => s.says ?? '').toSorted(), ['Done', 'New report', 'Waits on you'])
    assert.deepEqual([tray.lines?.map((l) => l.key), tray.beyond], [['x', 'y'], 0])
  })

  it('says in words what else is new and is no piece, as much as the table takes, clear of the pieces', () => {
    const lines = Array.from({ length: 6 }, (_, i) => ({ key: String(i), text: `Line ${String(i)}`, by: null }))
    for (const over of [{}, { narrow: true }, { rows: rowsIn(1440) }, { rows: rowsIn(390), narrow: true }]) {
      const said = landNamed(arranged('updates', PROJECT, asked({ changed, lines, ...over })), 'Since you last looked')
      const alone = landNamed(arranged('updates', PROJECT, asked({ changed, ...over })), 'Since you last looked')
      assert.deepEqual([said.lines?.length, said.beyond], [4, 2])
      // The floor they are written on is theirs: before all of it on a desk, and between the name and the rest elsewhere.
      assert.ok(deepOf(said) >= deepOf(alone) + 4 * 30, JSON.stringify(over))
      const only = arranged('updates', PROJECT, asked({ lines, ...over }))
      assert.equal(landNamed(only, 'Since you last looked').lines?.length, 4)
    }
  })

  it('and with nothing new shows the project where the map has it', () => {
    for (const narrow of [false, true])
      assert.deepEqual(arranged('updates', PROJECT, asked({ narrow })), arranged('map', PROJECT, asked({ narrow })))
  })

  it('has nothing to set out in an empty project', () => {
    for (const order of ORDERS) assert.equal(arranged(order, [], asked()).lands.length, 0, order)
  })
})

describe('where a section is seen from', () => {
  const seen = { land: null, spot: null, with: [], found: null }
  const sections = ORDERS.filter((o): o is Exclude<Order, 'map'> => o !== 'map')
  const changed = new Map([['task:b1', 'Waits on you']])

  it('is whole within what is free of the window on a desk', () => {
    for (const order of sections) {
      const chart = arranged(order, PROJECT, asked({ changed }))
      const view = { ...DESK, ...(chart.look && { pose: chart.look.pose }) }
      const all = onStageAll(
        aimAt(seen, chart, view),
        view,
        chart.lands.map((l) => l.box),
      )
      assert.ok(all.left >= 27 && all.right <= DESK.w - 27, `${order}: ${String(all.left)} to ${String(all.right)}`)
      assert.ok(all.top >= DESK.clear.top - 1 && all.bottom <= DESK.h - DESK.clear.bottom + 1, `${order}: down`)
    }
  })

  it('begins at the top of a phone, its first land whole across', () => {
    for (const order of sections) {
      const chart = arranged(order, PROJECT, asked({ narrow: true, changed }))
      const view = { ...HAND, ...(chart.look && { pose: chart.look.pose }) }
      const [first] = chart.lands
      assert.ok(first, order)
      const at = onStageAll(aimAt(seen, chart, view), view, [first.box])
      assert.ok(at.left >= 0 && at.right <= HAND.w, `${order}: ${String(at.left)} to ${String(at.right)}`)
      assert.ok(at.top >= HAND.clear.top - 1 && at.top < HAND.clear.top + 120, `${order}: from ${String(at.top)}`)
    }
  })
})

// ── Projects ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// ── The map's words ──────────────────────────────────────────────────────────────────────────────────────────────────

/** A project as large as they come here: goals with a lot of work and many reports, and reports outside them all. */
const FULL: readonly Island[] = [
  ...['a', 'b', 'c', 'd', 'e'].map((g, i) =>
    island(
      g,
      Array.from({ length: 2 + i * 2 }, (_, n) => task(`${g}-t${String(n)}`, n % 3 === 0 ? 'done' : 'planned')),
      Array.from({ length: i }, (_, n) => report(`${g}-r${String(n)}`, null)),
    ),
  ),
  island('loose', [], [report('x', null), report('y', null)], true),
]
/** How tall what is said before a goal's pieces is at the most (map.css): two lines of its name, and two of what changed. */
const WINDOWS = [
  { view: DESK, narrow: false, said: 2 * 21.25 + 2 + 2 * 17.55 + 1 },
  { view: HAND, narrow: true, said: 2 * 17.5 + 2 + 2 * 17.55 + 1 },
]

/** Where each goal's words are on the screen, and each piece, as the map looks at them. */
function onScreen(chart: Chart, view: View, said: number) {
  const seen: View = { ...view, ...(chart.look && { pose: chart.look.pose }) }
  const at = aimAt({ land: null, spot: null, with: [], found: null }, chart, seen)
  const names = chart.lands.map(({ name }) => {
    const { x, y } = onStage(at, seen, name)
    return { left: x, top: y, right: x + (name.w ?? 0) * at.k, bottom: y + said }
  })
  const pieces = chart.lands.flatMap((l) => l.spots.map((s) => onStageAll(at, seen, [boxOfSpot(s)])))
  return { names, pieces }
}

describe('the words of the map', () => {
  it('keep clear of each other and of every piece, on a desk and in a hand', () => {
    for (const { view, narrow, said } of WINDOWS) {
      const { names, pieces } = onScreen(arranged('map', FULL, asked({ narrow })), view, said)
      assert.ok(names.length === FULL.length && pieces.length > 20)
      const over = names.flatMap((a, i) => [
        ...names.slice(i + 1).filter((b) => meet(a, b)),
        ...pieces.filter((b) => meet(a, b)),
      ])
      assert.deepEqual(over, [], narrow ? 'in a hand' : 'on a desk')
    }
  })

  it('stay where they are when a goal is opened to be read, which leaves the others out of sight', () => {
    for (const { view, narrow } of WINDOWS) {
      const chart = arranged('map', FULL, asked({ narrow, open: 'c' }))
      const land = landNamed(chart, 'Goal c')
      const seen: View = { ...view, ...(chart.inside && { pose: chart.inside }) }
      const at = aimAt({ land, spot: null, with: [], found: null }, chart, seen)
      const window: Box = { left: 0, top: 0, right: view.w, bottom: view.h }
      const others = chart.lands.filter((l) => l !== land).flatMap((l) => l.spots.map(boxOfSpot))
      assert.ok(others.length > 0)
      assert.deepEqual(
        others.filter((b) => meet(onStageAll(at, seen, [b]), window)),
        [],
      )
    }
  })
})

const word = (left: number, top: number, w = 200, h = 50): Words => ({ left, top, right: left + w, bottom: top + h })

describe('the way her light takes', () => {
  const PAGE: Words = { left: 0, top: 0, right: 1440, bottom: 840 }
  const [from, to, r] = [{ x: 200, y: 400 }, { x: 900, y: 400 }, 18] as const

  it('is straight where nothing is written on it', () => {
    const { bow, sway } = wayFrom(from, to, r, [word(400, 600)], PAGE)
    assert.deepEqual(
      [bow, sway].map(({ x, y }) => Math.abs(x) + Math.abs(y)),
      [0, 0],
    )
  })

  it('goes round what is written, and between two that a single curve can’t pass', () => {
    const one = [word(450, 375)]
    // Under the first, for it goes up to the page's edge, and over the second, which goes down to the other.
    const two = [word(345, 0, 60, 430), word(695, 370, 60, 470)]
    for (const words of [one, two]) {
      assert.ok(crossed({ ...wayFrom(from, to, r, [], PAGE), less: 0.4 }, r, words, PAGE) > 0, 'straight is over them')
      assert.equal(crossed(wayFrom(from, to, r, words, PAGE), r, words, PAGE), 0)
    }
  })

  it('stays on the page', () => {
    const high = { x: 200, y: 30 }
    const way = wayFrom(high, { x: 900, y: 30 }, r, [word(450, 10)], PAGE)
    assert.ok(way.bow.y > 0, 'under it, for over it there is no room')
  })

  it('goes out on its way where there is no way round, and is whole at both its ends', () => {
    const wall = Array.from({ length: 21 }, (_, i) => word(500, i * 40, 60, 40))
    const { less } = wayFrom(from, to, r, wall, PAGE)
    assert.equal(sizeAt(0.5, less), 0)
    assert.deepEqual([sizeAt(0, less), sizeAt(1, less)], [1, 1])
  })
})

describe('a person’s projects on the canvas', () => {
  const projects = Array.from({ length: 5 }, (_, i) => ({
    id: `p${String(i)}`,
    title: `Project ${String(i)}`,
    // One of them isn't read yet.
    islands: i === 3 ? [] : PROJECT.map((l) => ({ ...l, id: l.goal ? `${l.id}${String(i)}` : l.id })),
  }))
  const chart = shelfOf(projects)
  const grounds = chart.lands.filter((l) => l.form === 'ground')

  it('has a ground for each, in the list’s order, even before its goals are read', () => {
    assert.deepEqual(
      grounds.map((l) => l.of),
      projects.map((p) => p.id),
    )
    assert.ok(grounds.every((a, i) => grounds.slice(i + 1).every((b) => !meet(a.box, b.box))))
  })

  it('has each project’s goals on its own ground, clear of its name and in line with it', () => {
    for (const land of chart.lands.filter((l) => l.form !== 'ground')) {
      const ground = grounds.find((l) => l.of === land.of)
      assert.ok(ground)
      assert.ok(land.box.left >= ground.box.left && land.box.right <= ground.box.right)
      assert.ok(land.box.top >= ground.box.top && land.box.bottom <= ground.name.y)
    }
    for (const { of, name } of grounds.filter((l) => l.of !== 'p3')) {
      const own = chart.lands.filter((l) => l.of === of && l.form !== 'ground')
      assert.equal(Math.round(Math.min(...own.map((l) => l.box.left))), name.x)
    }
  })

  it('tells apart what belongs to no goal in each', () => {
    const ids = chart.lands.map((l) => l.island.id)
    assert.equal(new Set(ids).size, ids.length)
  })

  it('makes a goal smaller without changing what is on it', () => {
    const [land] = arranged('map', PROJECT, asked()).lands
    assert.ok(land)
    const small = smaller(land, 0.5, { x: 100, y: 200 })
    assert.equal(small.box.right - small.box.left, (land.box.right - land.box.left) * 0.5)
    assert.deepEqual(
      small.spots.map((s) => s.piece.key),
      land.spots.map((s) => s.piece.key),
    )
    assert.ok(small.spots.every((s) => meet(boxOfSpot(s), small.box)))
  })
})

// ── What the project says changed ────────────────────────────────────────────────────────────────────────────────────

const digest = (over: Partial<Since>): Since =>
  ({ noted: [], open: [], made: [], decided: [], names: { l: 'Lucía' }, toSequence: '9', ...over }) as unknown as Since

describe('the project’s own word of what changed', () => {
  const decided = island('x', [task('x1', 'moving', { decisionId: 'd1' })], [report('r9', null)])

  it('is said of the piece it is about, and in words where it is about none', () => {
    const made = [
      { artifactId: 'r9', versionNumber: 1 },
      { artifactId: 'gone', artifactVersionId: 'v', versionNumber: 1, title: 'Gone' },
    ]
    const noted = [
      { entryId: 'n1', text: 'A note', authoredBy: 'member', actorId: 'l' },
      { entryId: 'n2', text: 'Another', authoredBy: 'sophia', actorId: 's' },
    ]
    const told = toldOn(
      digest({
        made,
        decided: [{ decisionId: 'd1' }, { decisionId: 'd2', statement: 'We wait' }],
        noted,
      } as unknown as Partial<Since>),
      [decided],
    )
    assert.deepEqual(
      [...told.changed],
      [
        ['report:r9', 'New report'],
        ['task:x1', 'Decided'],
      ],
    )
    assert.deepEqual(
      told.lines.map(({ text, by }) => [text, by]),
      [
        ['Gone', null],
        ['We wait', null],
        ['A note', 'Lucía'],
        ['Another', 'Sophia'],
      ],
    )
    assert.equal(told.sequence, '9')
  })

  it('says a later version is one', () => {
    const told = toldOn(digest({ made: [{ artifactId: 'r9', versionNumber: 3 }] } as unknown as Partial<Since>), [
      decided,
    ])
    assert.equal(told.changed.get('report:r9'), 'New version')
  })
})

// ── On the way ───────────────────────────────────────────────────────────────────────────────────────────────────────

describe('a piece on its way to another order', () => {
  const axes = { x: 0, y: 1, z: 2 }
  const sent = sendTo(still([0, 0, 10]), [600, 200, 10], 0, axes, true)

  const at = (t: number) => valueAt(sent, sent.began + sent.ms * t)
  const way = Array.from({ length: 101 }, (_, i) => at(i / 100))

  it('goes up and over, and lands where it should', () => {
    const highest = Math.max(...way.map(([, , z = 0]) => z))
    assert.ok(highest > 100 && highest < 180, String(highest))
    assert.deepEqual(at(1), [600, 200, 10])
    assert.ok(Math.abs((at(0.98)[0] ?? 0) - 600) < 0.5, 'it doesn’t jump into place')
    assert.ok(
      way.every(([, , z = 0]) => z > 9.9),
      'and never goes through the floor',
    )
  })

  it('answers at once: a tenth of the way in a tenth of a second, most of it in little more than half', () => {
    const after = (ms: number) => (valueAt(sent, sent.began + ms)[0] ?? 0) / 600
    assert.ok(after(100) > 0.1 && after(560) > 0.88, `${String(after(100))} ${String(after(560))}`)
    assert.ok(sent.began <= 120)
  })

  it('stays on the table where it only changes how it looks', () => {
    const [stays] = [sendTo(still([0, 0, 10]), [0, 0, 24], 0, axes, true)]
    assert.deepEqual([stays.loose, stays.began], [undefined, 0])
  })

  it('and turned back half way leaves from where it is', () => {
    const half = sent.began + sent.ms / 2
    const back = sendTo(sent, [0, 0, 10], half, axes, true)
    assert.deepEqual(valueAt(back, half), valueAt(sent, half))
  })

  it('and with the speed it had: sent elsewhere in the air it turns, and never stops first', () => {
    const now = sent.began + 180
    const turned = sendTo(sent, [600, 700, 10], now, axes, true)
    assert.equal(turned.began, now, 'it doesn’t wait its turn again')
    assert.ok(goes(sent, now - 1) > 0.5)
    assert.ok(Math.abs(goes(turned, now) - goes(sent, now - 1)) < 0.05)
  })

  it('leans into where it goes, up in the air only', () => {
    const [x, y] = leanOf(sent, sent.began + 160, axes)
    assert.ok(x > 0.05 && x <= 0.26 && y > 0, `${String(x)} ${String(y)}`)
    assert.deepEqual(leanOf(sent, sent.began + sent.ms, axes), [0, 0])
    assert.deepEqual(leanOf(still([0, 0, 0]), 10, axes), [0, 0])
  })
})

describe('a section with nothing of its own', () => {
  // A look that is no number stays with the room: every section after it would be blank too.
  it('is looked at from somewhere, on a desk and on a phone', () => {
    for (const [view, narrow] of [
      [DESK, false],
      [HAND, true],
    ] as const)
      for (const order of ['map', 'goals', 'work', 'knowledge', 'updates'] as const) {
        const chart = arranged(order, [island('a', [], [], true)], asked({ narrow }))
        const { x, y, k } = aimAt({ land: null, spot: null, with: [], found: null }, chart, {
          ...view,
          ...(chart.look && { pose: chart.look.pose }),
        })
        assert.ok([x, y, k].every(Number.isFinite) && k > 0, `${order} ${String(x)} ${String(y)} ${String(k)}`)
      }
  })
})

describe('a project with one goal', () => {
  const one = [
    island('a', [task('a1', 'done'), task('a2', 'moving'), task('a3', 'yours'), task('a4', 'planned')]),
  ] as const
  const drawnOn = (order: Order, islands: readonly Island[], n: number, narrow = false) => {
    const chart = arranged(order, islands, asked({ narrow }))
    const view = { ...(narrow ? HAND : DESK), ...(chart.look && { pose: chart.look.pose }) }
    const c = aimAt({ land: null, spot: null, with: [], found: null }, chart, view)
    const spots = chart.lands.slice(0, n).flatMap((l) => l.spots.map(boxOfSpot))
    return onStageAll(c, view, spots)
  }

  it('stands under the section’s name on a phone, whole and in the middle', () => {
    for (const order of ['map', 'goals'] as const) {
      const all = drawnOn(order, one, 1, true)
      assert.ok(Math.abs(all.left + all.right - HAND.w) < 4, `${order}: ${String(all.left)} to ${String(all.right)}`)
      assert.ok(all.left >= HAND.clear.left - 1 && all.top >= HAND.clear.top - 1, `${order}: from ${String(all.top)}`)
    }
  })

  it('has its name whole on a phone, however little there is of it to stand in the middle', () => {
    const few = [island('a', [task('a1', 'yours')], [report('r', null)])]
    for (const clear of [false, true]) {
      const chart = arranged('goals', few, asked({ narrow: true, clear, room: true }))
      const view = { ...HAND, ...(chart.look && { pose: chart.look.pose }) }
      const c = aimAt({ land: null, spot: null, with: [], found: null }, chart, view)
      const { x = 0, y = 0, w = 0 } = chart.lands[0]?.name ?? {}
      const at = onStageAll(c, view, [{ left: x, right: x + w, top: y, bottom: y + 1 }])
      assert.ok(at.left >= -1 && at.right <= HAND.w + 1, `${String(clear)}: ${String(at.left)} to ${String(at.right)}`)
    }
  })

  it('is seen from nearer than one with many, and in the middle of the window', () => {
    const many = ['a', 'b', 'c', 'd', 'e'].map((id) => island(id, [task(`${id}1`, 'done'), task(`${id}2`, 'moving')]))
    for (const order of ['map', 'goals'] as const) {
      const all = drawnOn(order, one, 1)
      assert.ok(Math.abs(all.left + all.right - DESK.w) < 4, `${order}: ${String(all.left)} to ${String(all.right)}`)
      const few = drawnOn(order, many, 1)
      assert.ok(all.right - all.left > (few.right - few.left) * 1.3, order)
    }
  })
})

describe('a project with a few goals, seen from nearer', () => {
  const goals = ['a', 'b', 'c'].map((id) =>
    island(id, [task(`${id}1`, 'done'), task(`${id}2`, 'moving'), task(`${id}3`, 'yours')], [report(`${id}r`, null)]),
  )

  it('has every word clear of every piece', () => {
    const { view, said } = WINDOWS[0] ?? { view: DESK, said: 0 }
    const drawn = [1, 2, 3].flatMap((n) =>
      (['map', 'goals'] as const).map((order) => onScreen(arranged(order, goals.slice(0, n), asked()), view, said)),
    )
    for (const { names, pieces } of drawn) {
      const over = names.flatMap((a, i) => [...pieces, ...names.slice(i + 1)].filter((b) => meet(a, b)))
      assert.deepEqual(over, [], `with ${String(names.length)}`)
      assert.ok(names.every((name) => name.bottom <= view.h))
    }
  })

  it('doesn’t step back to find what is all in sight', () => {
    const chart = arranged('map', goals.slice(0, 1), asked())
    const view = { ...DESK, ...(chart.look && { pose: chart.look.pose }) }
    const rest = { land: null, spot: null, with: [] }
    const found = chart.lands.map((l) => l.box)
    assert.equal(aimAt({ ...rest, found }, chart, view).k, aimAt({ ...rest, found: null }, chart, view).k)
  })
})

/** So many that wait on the person, under way, planned and done. */
const mix = ([yours, moving, planned, finished]: readonly [number, number, number, number]) =>
  island(
    'a',
    (
      [
        ['yours', yours],
        ['moving', moving],
        ['planned', planned],
        ['done', finished],
      ] as const
    ).flatMap(([standing, n]) => Array.from({ length: n }, (_, i) => task(`${standing}${String(i)}`, standing))),
  )

describe('Tasks, few or many', () => {
  /** What is said beside each piece at the most (map.css): two lines and who has it, or three of what is asked. */
  const drawn = (counts: readonly [number, number, number, number]) => {
    const chart = arranged('work', [mix(counts)], asked())
    const view: View = { ...DESK, ...(chart.look && { pose: chart.look.pose }) }
    const c = aimAt({ land: null, spot: null, with: [], found: null }, chart, view)
    const spots = chart.lands.flatMap((l) => l.spots.filter((s) => !s.piled))
    const words = spots.map((s) => {
      const { x, y } = onStage(c, view, { x: s.x + s.w / 2, y: s.y })
      const asks = s.piece.kind === 'task' && s.piece.standing === 'yours'
      const half = (asks ? 3 * Math.min(25, Math.max(18, c.k * 18.5)) * 1.26 + 22 : 2 * 18.2 + 18) / 2
      return { left: x, top: y - half, right: x + (s.named ?? 0) * c.k, bottom: y + half }
    })
    const names = chart.lands.map(({ name }) => {
      const { x, y } = onStage(c, view, name)
      return { left: x, top: y, right: x + 110, bottom: y + 23 }
    })
    const pieces = chart.lands.flatMap((l) => l.spots.map((s) => onStageAll(c, view, [boxOfSpot(s)])))
    return { chart, c, view, words, names, pieces }
  }
  const MIXES = [
    [1, 0, 0, 0],
    [1, 2, 3, 1],
    [1, 0, 0, 3],
    [2, 1, 1, 0],
    [4, 3, 6, 9],
    [0, 3, 3, 3],
    [1, 8, 16, 30],
    [7, 12, 18, 40],
  ] as const

  it('keeps what is said clear of every other word', () => {
    for (const counts of MIXES) {
      const { words, names } = drawn(counts)
      const all = [...words, ...names]
      const over = all.flatMap((a, i) => all.slice(i + 1).filter((b) => meet(a, b)))
      assert.deepEqual(over, [], counts.join(' '))
    }
  })

  it('fills the window when there is little of it, what waits on the person in front', () => {
    for (const counts of MIXES.slice(0, 6)) {
      const { chart, c, words, view } = drawn(counts)
      assert.ok(c.k > 0.9, `${counts.join(' ')}: ${String(c.k)}`)
      assert.ok(
        words.every((w) => w.left > 0 && w.right < view.w),
        counts.join(' '),
      )
      const [yours, ...rest] = chart.lands
      if (counts[0] > 0 && rest.length > 0)
        assert.ok(
          rest.every((l) => l.box.bottom < (yours?.box.top ?? 0)),
          counts.join(' '),
        )
    }
  })

  it('has the person’s own in front, or beside the rest, whatever is open', () => {
    const inFront = (counts: (typeof MIXES)[number], open: string | null) => {
      const [yours, ...rest] = arranged('work', [mix(counts)], asked({ open })).lands
      return rest.every((l) => l.box.bottom < (yours?.box.top ?? 0))
    }
    for (const counts of MIXES.filter(([yours, , , finished]) => yours > 0 && finished > 0))
      for (const open of ['group:complete', 'group:active', 'group:yours'])
        assert.equal(inFront(counts, open), inFront(counts, null), `${counts.join(' ')}, ${open}`)
  })
})

const spotsIn = ({ lands }: Chart) => lands.flatMap((l) => l.spots)
const landOf = (key: string, { lands }: Chart) => lands.find((l) => l.spots.some((s) => s.piece.key === key))
const boxOn = ({ x, y, w, h }: Spot): Box => ({ left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 })

interface Opened {
  order: Order
  key: string
  shut: Chart
  open: Chart
  narrow: boolean
}
/** The section, or one of its goals or stacks, with every piece that can be read there open in turn. */
const openedIn = (order: Order, islands: readonly Island[], at: Asked): Opened[] => {
  const { open: inside, narrow } = at
  const shut = arranged(order, islands, at)
  return shut.lands
    .filter((l) => (inside === null ? l.reads : l.island.id === inside))
    .flatMap((l) => l.spots)
    .map(({ piece: { key, kind } }) => {
      const page = { key, h: 380, w: narrow ? 349 : kind === 'task' ? 440 : 340 }
      return { order, key, shut, narrow, open: arranged(order, islands, { ...at, page }) }
    })
}

describe('A piece open as its own page', () => {
  const changed = new Map([
    ['task:b1', 'Waits on you'],
    [spotsIn(arranged('knowledge', PROJECT, asked()))[0]?.piece.key ?? '', 'New'],
  ])
  const MIXES = [
    [1, 2, 3, 1],
    [0, 4, 2, 0],
    [3, 3, 9, 14],
    [1, 0, 0, 0],
  ] as const
  /** Each section of a whole project, and Tasks with few and with many. */
  const GIVEN: readonly { order: Order; islands: readonly Island[] }[] = [
    ...ORDERS.map((order) => ({ order, islands: PROJECT })),
    ...MIXES.map((counts) => ({ order: 'work' as const, islands: [mix(counts)] })),
  ]
  const ALL = GIVEN.flatMap(({ order, islands }) =>
    [false, true].flatMap((narrow) => {
      const at = asked({ narrow, changed })
      const ways = arranged(order, islands, at).lands.flatMap((l) => (l.enters ? [l.island.id] : []))
      return [null, ...ways].flatMap((open) => openedIn(order, islands, { ...at, open }))
    }),
  )
  const each = (check: (as: Opened) => void) => {
    // So a change that leaves nothing to look at isn't taken for a pass.
    assert.ok(ALL.length > 100 && new Set(ALL.map((o) => o.order)).size === ORDERS.length, String(ALL.length))
    ALL.forEach(check)
  }

  it('loses nothing, and covers no other piece, nor the name of one or of a group', () => {
    each(({ order, key, shut, open }) => {
      assert.deepEqual(keysOn(open).toSorted(), keysOn(shut).toSorted())
      const page = spotsIn(open).find((s) => s.piece.key === key)
      assert.ok(page?.page, key)
      const box = boxOn(page)
      for (const s of spotsIn(open)) {
        if (s === page) continue
        const own = boxOn(s)
        const right = s.under ? own.left + Math.max(s.w, s.named ?? 0) : own.right + (s.named ?? 0)
        assert.ok(!meet(box, { ...own, right }), `${order}: ${key} is over ${s.piece.key}`)
      }
      for (const {
        name,
        island: { title },
      } of open.lands)
        assert.ok(
          !meet(box, { left: name.x, top: name.y, right: name.x + 120, bottom: name.y + 20 }),
          `${order}: ${key} is over the name of ${title}`,
        )
    })
  })

  it('grows from the corner it stood on, with its group’s name where it was', () => {
    each(({ key, shut, open, narrow }) => {
      const [was, is] = [shut, open].map((c) => spotsIn(c).find((s) => s.piece.key === key))
      assert.ok(was && is)
      const corner = (s: Spot) => [boxOn(s).left, narrow ? boxOn(s).top : boxOn(s).bottom].map(Math.round)
      assert.deepEqual(corner(is), corner(was))
      assert.deepEqual(landOf(key, open)?.name, landOf(key, shut)?.name)
    })
  })

  it('is looked at whole, as large as it is written, in the middle of what is free', () => {
    const view: View = { w: 1440, h: 850, clear: { left: 0, top: 116, right: 0, bottom: 74 }, pose: FACING }
    each(({ order, key, open, narrow }) => {
      if (narrow) return
      const land = landOf(key, open) ?? null
      const spot = land?.spots.find((s) => s.piece.key === key) ?? null
      const c = aimAt({ land, spot, with: [], found: null }, open, view)
      assert.ok(spot && c.k > 0.9, `${order}: ${key} ${String(c.k)}`)
      const at = onStageAll(c, view, [boxOn(spot)])
      assert.ok(at.top >= 115 && at.bottom <= 777 && Math.abs(at.left + at.right - 1440) < 2, `${order}: ${key}`)
    })
  })
})

/** Every row of a group, from under its name down, and whether each is within the list. */
const inOrder = ({ name, spots, island: { title } }: Land, wide: number) => {
  let last = name.y + 18
  for (const s of spots) {
    assert.ok(s.x - s.w / 2 >= -0.01 && s.x + s.w / 2 <= wide + 0.01, `${s.piece.key} is in the list`)
    if (!s.line) continue
    assert.ok(s.y - s.line.tall / 2 >= last - 0.01, `${s.piece.key} of ${title} is under what is before it`)
    last = s.y + s.line.tall / 2
  }
}

const at = (chart: Chart, key: string) => chart.lands.flatMap((l) => l.spots).find((s) => s.piece.key === key)

describe('any section as a list', () => {
  const WIDTHS = [360, 390, 768, 1024, 1440, 1920]
  const changed = new Map([
    ['task:b1', 'New: waits on you'],
    ['report:r2', 'New report'],
  ])
  const list = (order: Order, w: number, over: Partial<Asked> = {}) =>
    arranged(order, PROJECT, asked({ rows: rowsIn(w), changed: order === 'updates' ? changed : new Map(), ...over }))
  const tasks = PROJECT.flatMap((i) => i.tasks.map((p) => p.key))
  const reports = PROJECT.flatMap((i) => i.results.map((p) => p.key))
  const HAS: Readonly<Record<Order, readonly string[]>> = {
    map: [...tasks, ...reports],
    goals: [...tasks, ...reports.filter((k) => k !== 'report:r5')],
    work: tasks,
    knowledge: reports,
    updates: [...changed.keys()],
  }

  it('has all the section is about, once: nothing is in a stack, or left for another place', () => {
    for (const w of WIDTHS)
      for (const order of ORDERS) {
        const chart = list(order, w)
        assert.deepEqual(keysOn(chart), HAS[order].toSorted(), `${order} at ${String(w)}`)
        assert.ok(chart.lands.every((l) => l.beyond === 0))
      }
  })

  it('is one row under another, each in the list and clear of every name', () => {
    for (const w of WIDTHS)
      for (const order of ORDERS) {
        const { lands, box } = list(order, w)
        const ends = [0, ...lands.map((l) => l.box.bottom)]
        assert.ok(
          lands.every((l, n) => l.box.top >= (ends[n] ?? 0) - 0.01),
          `${order} at ${String(w)}`,
        )
        assert.equal(box.bottom, ends.at(-1))
        for (const land of lands) inOrder(land, rowsIn(w).wide)
      }
  })

  it('says of each where it is from, who has it and how it stands, and what it asks', () => {
    const some = [
      island('a', [
        task('a1', 'moving', { doer: 'Noor', state: 'Under way' }),
        task('a2', 'planned', { state: 'Not started' }),
        task('a3', 'yours', { asks: 'Which one?', state: 'Waiting' }),
      ]),
    ]
    const chart = arranged('work', some, asked({ rows: rowsIn(1440) }))
    const line = (key: string) => chart.lands.flatMap((l) => l.spots).find((s) => s.piece.key === key)?.line
    assert.deepEqual(
      [line('task:a1')?.from, line('task:a1')?.who, line('task:a1')?.state, line('task:a1')?.asks],
      ['Goal a', 'Noor', 'Under way', null],
    )
    assert.equal(line('task:a2')?.who, 'Unassigned')
    assert.equal(line('task:a3')?.asks, 'Which one?')
  })

  it('leaves the field’s own column free where there is room for both', () => {
    for (const w of [1240, 1440, 1920]) {
      const { left, wide } = rowsIn(w)
      assert.ok(left + wide <= w - 428, String(w))
    }
  })

  it('opens a goal into its rows, and the goals under it make room', () => {
    const [closed, open] = [list('goals', 1440), list('goals', 1440, { open: 'a' })]
    assert.ok(landNamed(closed, 'Goal a').spots.every((s) => s.piled))
    assert.ok(landNamed(open, 'Goal a').spots.every((s) => s.line))
    assert.ok(landNamed(open, 'Goal b').box.top >= landNamed(open, 'Goal a').box.bottom)
    assert.ok(landNamed(open, 'Goal b').box.top > landNamed(closed, 'Goal b').box.top)
  })

  it('leaves what can be done to a goal its own place: beside its name, or under it on a phone, over the first row', () => {
    for (const w of WIDTHS) {
      const land = landNamed(list('goals', w, { open: 'a' }), 'Goal a')
      const { acts, name, spots } = land
      assert.ok(acts && spots[0]?.line)
      const first = spots[0].y - spots[0].line.tall / 2
      assert.ok(acts.x >= 0 && acts.x + 230 <= rowsIn(w).wide, `${String(w)}: all of it is in the list`)
      assert.ok(acts.x > 0 || acts.y >= name.y + 40, `${String(w)}: clear of the name`)
      assert.ok(first - acts.y >= 44, `${String(w)}: clear of the first row`)
    }
  })

  it('opens a row where it is: what is before it stays, and what is after it goes down', () => {
    const [closed, open] = [list('work', 1440), list('work', 1440, { page: { key: 'task:a2', w: 560, h: 300 } })]
    assert.equal(at(open, 'task:b1')?.y, at(closed, 'task:b1')?.y)
    assert.ok((at(open, 'task:a3')?.y ?? 0) >= (at(closed, 'task:a3')?.y ?? 0) + 200)
    assert.equal(at(open, 'task:a2')?.page, true)
    assert.equal(clashes(open).length, 0)
  })

  it('keeps what the words find, and all of a goal they find', () => {
    assert.deepEqual(keysOn(list('work', 1440, { keeps: new Set(['task:b1']) })), ['task:b1'])
    assert.deepEqual(keysOn(list('map', 1440, { keeps: new Set(['d']) })), ['task:d1', 'task:d2'])
  })

  it('has all of the project in Updates while nothing is new, as the model does', () => {
    assert.deepEqual(keysOn(list('updates', 1440, { changed: new Map() })), HAS.map.toSorted())
  })
})

// ── Office and Clear ─────────────────────────────────────────────────────────────────────────────────────────────────

describe('a section in the office and clear', () => {
  const office = (order: Order, over: Partial<Asked> = {}) => arranged(order, PROJECT, asked({ room: true, ...over }))
  const clear = (order: Order, over: Partial<Asked> = {}) => office(order, { clear: true, ...over })
  // The map is the room from over it (order-above.test.ts).
  const OTHERS = ORDERS.filter((o) => o !== 'map')

  it('has the same pieces in both, in the same place of the room', () => {
    for (const order of OTHERS) {
      assert.deepEqual(new Set(keysOn(clear(order))), new Set(keysOn(office(order))), order)
      assert.equal(clear(order).lies?.on, office(order).lies?.on, order)
      assert.ok(office(order).lies, order)
    }
  })

  it('stays as it is where it is looked at straight on already', () => {
    for (const order of ['work', 'knowledge', 'updates'] as const) assert.deepEqual(clear(order), office(order), order)
  })

  it('is seen from straight over the table where it lies on that', () => {
    for (const order of ['goals'] as const) {
      assert.equal(clear(order).look?.pose.up, Math.PI / 2, order)
      assert.deepEqual(clashes(clear(order)), [], order)
    }
  })

  it('lies on the table in the hand and as a list, wherever it is on a desk', () => {
    for (const order of ORDERS)
      for (const over of [{ narrow: true }, { rows: rowsIn(1200) }]) {
        const [one, other] = [office(order, over), clear(order, over)]
        assert.deepEqual(one, other, order)
        assert.equal(one.lies?.on, 'table', order)
        assert.ok((one.look?.pose.up ?? 0) > 1.5, order)
      }
  })

  it('has the last that came in where nothing is new, and says which it is', () => {
    for (const chart of [office('updates'), clear('updates', { narrow: true })]) {
      const [land] = chart.lands
      assert.equal(land?.last, true)
      assert.deepEqual(keysOn(chart), ['report:r1', 'report:r2', 'report:r3', 'report:r5'])
    }
    const [land] = office('updates', { changed: new Map([['task:a1', 'Done']]) }).lands
    assert.equal(land?.last, undefined)
  })
})

describe('names that go from a row into a column', () => {
  const AXES = { x: 0, y: 1, z: 2 }
  const went = (i: number) => {
    const was = still([i * 100, 0, 0])
    return lagging(was, sendTo(was, [0, i * 90, 0], 0, AXES, false), AXES.x, 0)
  }
  it('are never on one another on the way: they part one way before they meet the other', () => {
    const all = [0, 1, 2, 3, 4].map(went)
    for (let now = 0; now <= 1600; now += 20)
      for (const [i, a] of all.entries())
        for (const b of all.slice(i + 1)) {
          const [[ax = 0, ay = 0], [bx = 0, by = 0]] = [valueAt(a, now), valueAt(b, now)]
          assert.ok(Math.abs(ax - bx) > 60 || Math.abs(ay - by) > 30, `${String(now)} ms`)
        }
  })

  it('are where they go at the end, and one on its way already isn’t held up', () => {
    const one = went(3)
    assert.deepEqual(valueAt(one, one.began + one.ms), [0, 270, 0])
    const again = sendTo(one, [50, 50, 0], one.began + 200, AXES, false)
    assert.equal(lagging(one, again, AXES.x, one.began + 200), again)
  })
})
