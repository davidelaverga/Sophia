// The one room (docs/plans/project-map.md): a look on its way from one section to the next, what of the model each section is
// about, and what on the model a part of a section's page is.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fit, onStage, viewBetween, viewMoved, type View } from '../camera.ts'
import { chartOf, DEEP, LONG, LONGER, type Chart, type Setting } from '../map-layout.ts'
import type { Island, ReportPiece, TaskPiece } from '../map-model.ts'
import { POSES } from './poses.ts'
import { pointedBy, standsIn, type On } from './sections.ts'

const task = (id: string): TaskPiece => ({
  kind: 'task',
  key: `task:${id}`,
  id,
  title: `Task ${id}`,
  standing: 'planned',
  note: 'Not started',
  doer: null,
  by: null,
  asks: null,
  decisionId: null,
  waits: null,
  said: null,
  state: '',
})
const report = (id: string): ReportPiece => ({
  kind: 'report',
  key: `report:${id}`,
  id,
  title: `Report ${id}`,
  standing: 'done',
  note: 'Dec 1',
  artifactId: id,
  versionId: `v-${id}`,
  versionNumber: 1,
  createdAt: null,
  sourceId: `text-${id}`,
  cited: 0,
  taskId: null,
})
const island = (id: string): Island => ({
  id,
  goal: { id } as never,
  title: `Goal ${id}`,
  outcome: null,
  done: 0,
  total: 2,
  tasks: [task(`${id}-0`), task(`${id}-1`)],
  results: [report(`${id}-r`)],
})
const ISLANDS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(island)
const chart = chartOf(ISLANDS, LONG)

const HOME: View = { w: 1440, h: 900, clear: { left: 24, top: 560, right: 24, bottom: 90 }, pose: POSES.home }
const GOALS: View = { w: 1440, h: 842, clear: { left: 648, top: 135, right: 26, bottom: 60 }, pose: POSES.goals }

describe('a look on its way to the next section', () => {
  it('begins as the last one was and ends as this one is', () => {
    const [from, to] = [viewBetween(HOME, GOALS, 0), viewBetween(HOME, GOALS, 1)]
    assert.deepEqual(from.clear, HOME.clear)
    assert.deepEqual(from.pose, HOME.pose)
    assert.equal(to, GOALS)
  })

  it('turns the eye and moves the free part of the window together', () => {
    const half = viewBetween(HOME, GOALS, 0.5)
    assert.equal(half.clear.top, (HOME.clear.top + GOALS.clear.top) / 2)
    assert.equal(half.pose?.turn, (POSES.home.turn + POSES.goals.turn) / 2)
  })

  it('lets go of a section’s eye on the way to the map, which has its own', () => {
    const map: View = { w: 1440, h: 900, clear: { left: 0, top: 48, right: 0, bottom: 0 } }
    const near = viewBetween(HOME, map, 0.9)
    assert.ok((near.pose?.held ?? 1) < 0.11)
    assert.equal(viewBetween(HOME, map, 1).pose, undefined)
  })

  it('draws the same thing in the window as the stage says in its own corner', () => {
    const corner = { x: 0, y: 48 }
    const c = fit(
      chart.lands.map((l) => l.box),
      GOALS,
      { most: 0.46 },
    )
    const at = { x: chart.lands[2]?.box.left ?? 0, y: chart.lands[2]?.box.top ?? 0 }
    const own = onStage(c, GOALS, at, 0)
    const all = onStage(c, viewMoved(GOALS, corner, { w: 1440, h: 900 }), at, 0)
    assert.ok(Math.abs(all.x - own.x - corner.x) < 0.01, `${String(all.x)} ${String(own.x)}`)
    assert.ok(Math.abs(all.y - own.y - corner.y) < 0.01, `${String(all.y)} ${String(own.y)}`)
  })
})

/** How many times as wide as it is deep a chart is. */
const shapeOf = ({ box }: Chart) => (box.right - box.left) / (box.bottom - box.top)

const keys = (c: Chart) => c.lands.flatMap((l) => [l.island.id, ...l.spots.map((s) => s.piece.key)])
const kinds = (of: ReadonlySet<string>) => new Set([...of].map((k) => k.split(':')[0]))

describe('the model set out for the room a section has', () => {
  it('is widest under Home’s cards and deepest where it has the height of the window', () => {
    const [longer, long, deep] = [LONGER, LONG, DEEP].map((s) => shapeOf(chartOf(ISLANDS, s)))
    assert.ok((longer ?? 0) > (long ?? 0) && (long ?? 0) > (deep ?? 0), `${longer} ${long} ${deep}`)
  })

  it('holds the same goals and pieces however it is set out', () => {
    assert.deepEqual(keys(chartOf(ISLANDS, LONGER)), keys(chartOf(ISLANDS, DEEP)))
  })
  it('leaves out what is outside any goal where the section is about the goals', () => {
    const loose: Island = { ...island('loose'), goal: null, tasks: [] }
    const lands = (setting: Setting) => chartOf([...ISLANDS, loose], setting).lands.map((l) => l.island.goal !== null)
    assert.ok(lands(DEEP).includes(false), 'the project has reports outside its goals')
    assert.deepEqual(new Set(lands({ ...DEEP, goals: true })), new Set([true]))
  })
})

describe('what of the model a section is about', () => {
  it('leaves only the work in Tasks, only the reports in Knowledge, and everything elsewhere', () => {
    assert.deepEqual(kinds(standsIn('work', chart)), new Set(['report']))
    assert.deepEqual(kinds(standsIn('knowledge', chart)), new Set(['task']))
    assert.equal(standsIn('goals', chart).size, 0)
  })
})

interface Given {
  /** What each selector finds, going out from it. */
  out?: Record<string, On>
  /** And within it. */
  within?: Record<string, On>
  has?: Record<string, string>
  says?: string
}
/** An element as far as it is read. */
const on = ({ out = {}, within = {}, has = {}, says = '' }: Given): On => ({
  closest: (s) => out[s] ?? null,
  querySelector: (s) => within[s] ?? null,
  getAttribute: (n) => has[n] ?? null,
  textContent: says,
})

describe('what on the model a part of the page is', () => {
  it('is a task’s piece from its tile, and its goal with it', () => {
    const tile = on({ out: { '[data-task]': on({ has: { 'data-task': 'c-1' } }) } })
    const under = pointedBy(tile, chart)
    assert.equal(under?.spot?.piece.key, 'task:c-1')
    assert.equal(under?.land.island.id, 'c')
  })

  it('is a report’s sheets from its card, by its version', () => {
    const named = on({ has: { 'data-report-card-for': 'p:v-b-r' } })
    const card = on({ out: { '.report-card': on({ within: { '[data-report-card-for]': named } }) } })
    assert.equal(pointedBy(card, chart)?.spot?.piece.key, 'report:b-r')
  })

  it('is a goal from its row, and from what waits on the person in it', () => {
    const row = on({ out: { '.goal': on({ within: { '.goal-title': on({ says: 'Goal d ' }) } }) } })
    const asks = on({
      out: { '.goal-asks li': on({ within: { '.goal-ask-meta': on({ says: 'Your decision · Goal e' }) } }) },
    })
    assert.equal(pointedBy(row, chart)?.land.island.id, 'd')
    assert.equal(pointedBy(row, chart)?.spot, null)
    assert.equal(pointedBy(asks, chart)?.land.island.id, 'e')
  })

  it('is nothing for what is about none of it, and for what isn’t on the model', () => {
    assert.equal(pointedBy(on({}), chart), null)
    assert.equal(pointedBy(on({ out: { '[data-task]': on({ has: { 'data-task': 'gone' } }) } }), chart), null)
  })
})
