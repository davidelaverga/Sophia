// The map's pure parts (docs/plans/project-map.md): what is an island and what stands on it, places that never move,
// what is built of it and what is asked of it, where the camera goes, what the field finds, and what stands around a report while it is made.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ArtifactVersion, Goal, NativeTask, ReportSource, Snapshot } from '@sophia/contracts'
import { ApiError } from '../../api/client.ts'
import type { ResearchStep } from '../../api/research-steps.ts'
import type { GoalView } from '../work/planning/board-view.ts'
import { aimAt, inShot, roomOf, viewOf } from './aim.ts'
import {
  arranged,
  citedSources,
  joined,
  lightAt,
  MOST,
  openedPages,
  ownRead,
  spanOf,
  workingWords,
  type Page,
} from './around.ts'
import {
  fit,
  landInSight,
  lieOf,
  nextThatWay,
  onStage,
  carry,
  onMap,
  pathOf,
  planeOf,
  READABLE,
  tiltOf,
  timeOf,
  WHOLE,
  zoomAt,
  type Camera,
  type View,
} from './camera.ts'
import { asks, find, telling } from './find.ts'
import { cells, chartOf, PLOT, spotAt, type Box, type Chart, type Point } from './map-layout.ts'
import { mapOf } from './order-map.ts'
import { islandNote, islandsOf, LOOSE, yoursOn, type Island, type ReportPiece, type TaskPiece } from './map-model.ts'
import { overOf, underPages } from './scene/asked.ts'
import { colourOf } from './scene/palette.ts'
import { AT, KINDS, solidsOf, STUFFS, topOf, type Now, type Palette, type Solid } from './scene/solids.ts'
import { headFor, moving, settle, still, valueAt } from './scene/tween.ts'
import { failureOf, newest, type AskState } from './use-ask.ts'
import { choicesOf, rowOf } from './use-seek.ts'
import { hashOf, whereIn } from './use-where.ts'

/** The farthest the camera steps back on its way. */
const lowest = (from: Camera, to: Camera) =>
  Math.min(...Array.from({ length: 21 }, (_, i) => pathOf(from, to).at(i / 20).k))

// ── What is given ────────────────────────────────────────────────────────────────────────────────────────────────────

const NOW = Date.parse('2026-12-21T10:00:00.000Z')
const goal = (id: string, title: string): Goal => ({
  id,
  projectId: 'p',
  title,
  revision: 1,
  authorityEpoch: 1,
  stateRevision: 1,
  status: 'running',
  outcome: `${title}, done`,
  criteria: [{ id: 'c', description: 'd', required: true, verification: 'review' }],
})
const report = (id: string, taskId: string | null, day = '01'): ArtifactVersion => ({
  id: `v-${id}`,
  artifactId: id,
  projectId: 'p',
  parentId: null,
  sourceId: `text-${id}`,
  sourceHash: 'x',
  state: 'stable',
  previewId: null,
  format: 'markdown',
  exportEditability: 'source_editable',
  title: `Report ${id}`,
  versionNumber: 1,
  createdAt: `2026-12-${day}T10:00:00.000Z`,
  renditions: [],
  limitations: [],
  ...(taskId && { trigger: { kind: 'research', taskId } }),
})
const work = (id: string, goalId: string, artifactId: string | null, state: NativeTask['state']): NativeTask => ({
  id,
  kind: 'research',
  goalId,
  attemptId: 'a',
  commandId: 'c',
  actorId: 'me',
  createdAt: '2026-12-01T09:00:00.000Z',
  contextSourceId: 's',
  inputSourceIds: [],
  reason: null,
  state,
  phase: state === 'succeeded' ? 'result_ready' : 'running',
  resultSourceId: null,
  ...(artifactId && { artifactId }),
})
const snapshot = (over: Partial<Snapshot>): Snapshot =>
  ({ projectId: 'p', title: 'P', cursor: '1', goals: [], work: [], artifacts: [], ...over }) as Snapshot

const piece = (id: string, over: Partial<TaskPiece> = {}): TaskPiece => ({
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
  ...over,
})
const sheet = (id: string, title = `Report ${id}`): ReportPiece => ({
  kind: 'report',
  key: `report:${id}`,
  id,
  title,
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
const island = (id: string, tasks: number, results: number, title = `Goal ${id}`): Island => ({
  id,
  goal: goal(id, title),
  title,
  outcome: null,
  done: 0,
  total: tasks,
  tasks: Array.from({ length: tasks }, (_, i) => piece(`${id}-${String(i)}`)),
  results: Array.from({ length: results }, (_, i) => sheet(`${id}-${String(i)}`)),
})

const boardWith = (state: 'proposed' | 'accepted', decider: string): GoalView =>
  ({
    goal_id: 'g1',
    current_plan: { items: [{ id: 'w1', purpose: 'Choose the vendor' }] },
    proposed_plans: [],
    next_checkpoint: null,
    items: [
      {
        work_id: 'w1',
        lifecycle: 'waiting',
        assignment: { executor: { display_name: 'Sophia' } },
        waiting_on: [],
        activity: null,
      },
    ],
    decisions: [
      {
        decision_id: 'd1',
        work_id: 'w1',
        question: 'Which one?',
        decider_id: decider,
        state,
        expires_at: '2026-12-22T10:00:00.000Z',
      },
    ],
  }) as unknown as GoalView

// ── The islands ──────────────────────────────────────────────────────────────────────────────────────────────────────

describe('what is on the map', () => {
  it('puts a report on the goal whose work made it, and one nobody’s work made outside', () => {
    const islands = islandsOf(
      snapshot({
        goals: [goal('g1', 'One'), goal('g2', 'Two')],
        work: [work('t1', 'g2', 'r1', 'succeeded')],
        artifacts: [report('r1', 't1'), report('r2', null)],
      }),
      [],
      'me',
      NOW,
    )
    assert.deepEqual(
      islands.map((i) => [i.id, i.results.map((r) => r.key)]),
      [
        ['g1', []],
        ['g2', ['report:r1']],
        [LOOSE, ['report:r2']],
      ],
    )
  })

  it('keeps the place of a report being made, under the key the report will have', () => {
    const running = snapshot({ goals: [goal('g1', 'One')], work: [work('t1', 'g1', 'r1', 'running')] })
    const out = snapshot({
      goals: [goal('g1', 'One')],
      work: [work('t1', 'g1', 'r1', 'succeeded')],
      artifacts: [report('r1', 't1')],
    })
    const keys = (s: Snapshot) => islandsOf(s, [], 'me', NOW)[0]?.results.map((r) => `${r.kind} ${r.key}`)
    assert.deepEqual(keys(running), ['making report:r1'])
    assert.deepEqual(keys(out), ['report report:r1'])
  })

  it('shows research no goal has, instead of losing it', () => {
    const islands = islandsOf(snapshot({ work: [work('t1', 'gone', null, 'running')] }), [], 'me', NOW)
    assert.deepEqual(
      islands.map((i) => [i.id, i.results.map((r) => r.key)]),
      [[LOOSE, ['making:t1']]],
    )
  })

  it('says a task waits on this person only when its decision is theirs and still open', () => {
    const standing = (g: GoalView, viewer: string | null, now = NOW) =>
      islandsOf(snapshot({ goals: [goal('g1', 'One')] }), [g], viewer, now)[0]?.tasks[0]?.standing
    assert.equal(standing(boardWith('proposed', 'me'), 'me'), 'yours')
    assert.equal(standing(boardWith('proposed', 'someone'), 'me'), 'waiting')
    assert.equal(standing(boardWith('proposed', 'me'), null), 'waiting')
    assert.equal(standing(boardWith('accepted', 'me'), 'me'), 'waiting')
    assert.equal(standing(boardWith('proposed', 'me'), 'me', NOW + 3 * 86_400_000), 'waiting')
  })

  it('counts what it has and says nothing of what it has none of', () => {
    assert.equal(islandNote(island('a', 3, 1)), '0 of 3 done · 1 report')
    assert.equal(islandNote(island('a', 0, 2)), '2 reports')
    assert.equal(islandNote(island('a', 0, 0)), '')
    const mine = { ...island('a', 0, 0), tasks: [piece('x', { standing: 'yours' }), piece('y')] }
    assert.deepEqual(
      yoursOn([mine]).map((y) => y.piece.id),
      ['x'],
    )
  })
})

// ── Places ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const places = (c: Chart) => new Map(c.lands.flatMap((l) => l.spots.map((s) => [s.piece.key, `${s.x},${s.y}`])))
const boxOf = (s: { x: number; y: number; w: number; h: number }): Box => ({
  left: s.x - s.w / 2,
  top: s.y - s.h / 2,
  right: s.x + s.w / 2,
  bottom: s.y + s.h / 2,
})
const touch = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

describe('where things stand', () => {
  it('has a plan that is only proposed: it is asked of whoever decides on it, waits for the others, and isn’t counted', () => {
    const { current_plan: plan, ...rest } = boardWith('proposed', 'ana')
    const board = { ...rest, current_plan: null, proposed_plans: [plan], items: [] } as unknown as GoalView
    const at = (viewer: string, now = NOW, view = board) =>
      islandsOf(snapshot({ goals: [goal('g1', 'One')] }), [view], viewer, now)[0]
    const [asked, waits] = [at('ana'), at('ben')]
    assert.deepEqual(
      asked?.tasks.map((t) => [t.id, t.standing, t.asks, t.decisionId]),
      [['w1', 'yours', 'Which one?', 'd1']],
    )
    assert.deepEqual(
      waits?.tasks.map((t) => [t.standing, t.note, t.asks]),
      [['waiting', 'Waits for an answer', null]],
    )
    assert.deepEqual([asked?.done, asked?.total, islandNote(asked ?? island('x', 0, 0))], [0, 0, ''])
    // Too late to answer, it asks nothing of anyone.
    assert.equal(at('ana', Date.parse('2026-12-23T10:00:00.000Z'))?.tasks[0]?.standing, 'waiting')
    // Agreed to, it is the same one, once.
    const agreed = { ...board, current_plan: plan }
    assert.deepEqual(
      at('ben', NOW, agreed)?.tasks.map((t) => [t.id, t.proposed]),
      [['w1', undefined]],
    )
    assert.equal(at('ben', NOW, agreed)?.total, 1)
  })

  it('keeps every piece clear of the others and of the goal’s name, on a full plot', () => {
    const [land] = chartOf([island('a', 16, 12)]).lands
    assert.ok(land)
    const name = { left: land.name.x, top: land.name.y, right: land.name.x + 420, bottom: land.name.y + 140 }
    const boxes = [name, ...land.spots.map(boxOf)]
    assert.equal(boxes.length, 29)
    for (const b of boxes)
      assert.ok(
        b.left > land.box.left && b.right < land.box.right && b.top > land.box.top && b.bottom < land.box.bottom,
      )
    const touching = boxes.flatMap((a, i) =>
      boxes.slice(i + 1).flatMap((b, j) => (touch(a, b) ? [[i, i + 1 + j]] : [])),
    )
    assert.deepEqual(touching, [])
  })

  it('moves nothing when a piece joins where there is room, on its plot or on the others', () => {
    const before = places(chartOf([island('a', 2, 1), island('b', 4, 3), island('c', 1, 0)]))
    const after = places(chartOf([island('a', 3, 2), island('b', 4, 3), island('c', 2, 0)]))
    for (const [key, at] of before) assert.equal(after.get(key), at, key)
    assert.equal(after.size, before.size + 3)
  })

  it('moves only what is under it, and straight down, when a plot needs another row', () => {
    const [before, after] = [3, 4].map((n) => chartOf([island('a', n, 1), island('b', 1, 0), island('c', 1, 0)]).lands)
    assert.deepEqual(
      before?.map((l, i) => [(after?.[i]?.x ?? 0) - l.x, Math.sign((after?.[i]?.box.top ?? 0) - l.box.top)]),
      [
        [0, 0],
        [0, 1],
        [0, 0],
      ],
    )
  })

  it('leaves a street between any two plots, however many there are', () => {
    const { lands } = chartOf(Array.from({ length: 24 }, (_, i) => island(String(i), (i * 5) % 13, (i * 3) % 8)))
    assert.equal(lands.length, 24)
    const met = lands.flatMap((a, i) => lands.slice(i + 1).filter((b) => touch(a.box, b.box)))
    assert.deepEqual(met, [])
  })

  it('says how many pieces found no place', () => {
    const [land] = chartOf([island('a', 20, 13)]).lands
    assert.equal(land?.spots.length, 28)
    assert.equal(land.beyond, 5)
  })

  it('keeps each goal in the cell it took as others join, and the whole near the window’s shape', () => {
    for (let n = 1; n < 30; n += 1) assert.deepEqual(cells(n + 1).slice(0, n), cells(n))
    assert.equal(new Set(cells(30).map((c) => `${c.col},${c.row}`)).size, 30)
    const { box } = chartOf(Array.from({ length: 30 }, (_, i) => island(String(i), 4, 3)))
    const shape = (box.right - box.left) / (box.bottom - box.top)
    assert.ok(shape > 0.8 && shape < 2.6, String(shape))
  })
})

// ── What is built ────────────────────────────────────────────────────────────────────────────────────────────────────

const NOTHING: Now = {
  land: null,
  chosen: null,
  pointed: null,
  found: null,
  read: new Set(),
  making: null,
  low: new Set(),
}
/** The room's own colours, which no solid takes. */
const AIR: Palette['room']['day'] = { high: [0, 0, 0], low: [0, 0, 0], floor: [0, 0, 0], sunlit: [0, 0, 0] }
/** Each colour told apart by its first number, the top and its side alike. */
const PALETTE: Palette = {
  stuffs: Object.fromEntries(
    STUFFS.map((s, i) => [s, { top: [i, 0, 0], side: [i, 1, 0] }]),
  ) as unknown as Palette['stuffs'],
  sophia: [0.4, 0.3, 0.8],
  you: [0.9, 0.6, 0.3],
  shade: [0, 0, 0],
  room: { day: AIR, night: AIR, dark: AIR },
}
const built = (chart: Chart, now: Partial<Now> = {}) =>
  new Map(solidsOf(chart, { ...NOTHING, ...now }, PALETTE).map((s) => [s.id, s]))
const read = (s: Solid | undefined, what: keyof typeof AT) => s?.to[AT[what]] ?? Number.NaN
const withTasks = (...tasks: TaskPiece[]) => ({ ...island('a', 0, 0), tasks, total: tasks.length })

describe('what is built', () => {
  it('steps back from what is of another goal than the piece under the pointer, and from nothing else', () => {
    const chart = chartOf([withTasks(piece('one'), piece('same'), piece('other'))])
    const on = built(chart, { pointed: 'task:one', kin: new Set(['task:one', 'task:same']) })
    const dims = ['one', 'same', 'other'].map((id) => read(on.get(`task:${id}`), 'dim'))
    assert.deepEqual(dims.slice(0, 2), [0, 0])
    assert.ok((dims[2] ?? 0) > 0)
  })

  it('raises work as it gets done: only drawn before it starts, half its height under way, whole when done', () => {
    const chart = chartOf([
      withTasks(piece('no'), piece('now', { standing: 'moving' }), piece('yes', { standing: 'done' })),
    ])
    const on = built(chart)
    const [no, now, yes] = ['no', 'now', 'yes'].map((id) => on.get(`task:${id}`))
    assert.deepEqual([no?.outline, now?.outline, yes?.outline], [true, false, false])
    assert.equal(read(no, 'tall'), 0)
    assert.ok(read(now, 'tall') > 0 && read(now, 'tall') < read(yes, 'tall'))
  })

  it('lights in the warm colour only what waits on this person', () => {
    const chart = chartOf([
      withTasks(
        piece('mine', { standing: 'yours' }),
        piece('now', { standing: 'moving' }),
        piece('yes', { standing: 'done' }),
      ),
    ])
    const on = built(chart)
    assert.deepEqual(
      [...on.values()].filter((s) => s.warm).map((s) => s.id),
      ['task:mine'],
    )
    assert.equal(read(on.get('task:mine'), 'seam'), PALETTE.you[0])
    assert.ok(read(on.get('task:now'), 'glow') > 0 && read(on.get('task:yes'), 'glow') === 0)
  })

  it('builds what the records hold and nothing under it, each casting its own shadow from the floor', () => {
    const on = built(chartOf([withTasks(piece('no'), piece('yes', { standing: 'done' }))]))
    assert.deepEqual([...on.keys()], ['task:no', 'task:yes'])
    assert.deepEqual(
      [...on.values()].map((s) => read(s, 'z')),
      [0, 0],
    )
    assert.equal(on.get('task:yes')?.casts, read(on.get('task:yes'), 'tall'))
    assert.equal(on.get('task:no')?.casts, undefined)
  })

  it('makes a report as thick as what it rests on, up to a stack that still stands', () => {
    const cited = (n: number) => {
      const on = built(chartOf([{ ...island('a', 0, 0), results: [{ ...sheet('1'), cited: n }] }]))
      return read(on.get('report:1'), 'tall')
    }
    assert.ok(cited(0) > 0 && cited(4) > cited(1))
    assert.equal(cited(40), cited(10))
  })

  it('grows a report in the making by each page she opens, and keeps its solid once it is out', () => {
    const base = { goals: [goal('g1', 'One')] }
    const during = snapshot({ ...base, work: [work('t1', 'g1', 'r1', 'running')] })
    const after = snapshot({ ...base, work: [work('t1', 'g1', 'r1', 'succeeded')], artifacts: [report('r1', 't1')] })
    const at = (s: Snapshot) => chartOf(islandsOf(s, [], 'me', NOW))
    const tall = (opened: number) =>
      read(built(at(during), { making: { key: 'report:r1', opened } }).get('made:t1'), 'tall')
    assert.ok(tall(3) > tall(0))
    assert.ok(built(at(after)).get('made:t1'), 'the same solid, so it settles instead of being swapped')
  })

  it('raises what is asked for and lets the rest step back; what is read or chosen never does', () => {
    const chart = chartOf([island('a', 3, 1), island('b', 1, 1)])
    const found = built(chart, { found: new Set(['task:a-1']) })
    assert.ok(read(found.get('task:a-1'), 'z') > read(found.get('task:a-0'), 'z'))
    assert.deepEqual([read(found.get('task:a-1'), 'dim'), read(found.get('task:a-0'), 'dim') > 0], [0, true])
    const inside = built(chart, { land: 'a', chosen: 'task:a-0', read: new Set(['report:b-0']) })
    assert.equal(read(inside.get('task:a-0'), 'dim'), 0)
    assert.equal(read(inside.get('report:b-0'), 'dim'), 0)
    assert.ok(read(inside.get('task:b-0'), 'dim') > 0)
  })

  it('is blank but for what was found: no colour, no light, no work done, and what the picked row names highest', () => {
    const chart = chartOf([
      { ...withTasks(piece('mine', { standing: 'yours' }), piece('now', { standing: 'moving' })), done: 1 },
    ])
    const other = chartOf([island('b', 3, 1)])
    const now = { found: new Set(['task:mine']) }
    const on = built(chart, now)
    const [mine, rest] = [on.get('task:mine'), on.get('task:now')]
    const plain = built(other, now)
    assert.deepEqual([read(mine, 'glow'), read(rest, 'glow')], [1, 0])
    assert.notEqual(read(rest, 'top'), read(built(chart).get('task:now'), 'top'), 'its colour is what it said')
    assert.equal(read(rest, 'top'), read(plain.get('task:b-0'), 'top'), 'and blank, all are the same')
    assert.ok(read(rest, 'tall') < read(built(chart).get('task:now'), 'tall'))
    assert.ok(read(built(chart, { ...now, pointed: 'task:mine' }).get('task:mine'), 'z') > read(mine, 'z'))
  })

  it('lays a piece’s words on its top, however high that is', () => {
    const [land] = chartOf([withTasks(piece('yes', { standing: 'done' }))]).lands
    const spot = land?.spots[0]
    assert.ok(land && spot)
    for (const now of [NOTHING, { ...NOTHING, chosen: 'task:yes' }, { ...NOTHING, low: new Set(['task:yes']) }]) {
      const solid: Solid | undefined = solidsOf(chartOf([withTasks(spot.piece as TaskPiece)]), now, PALETTE).find(
        (s) => s.id === 'task:yes',
      )
      assert.equal(topOf(spot, now), read(solid, 'z') + read(solid, 'tall'))
    }
    assert.equal(topOf(spot, { ...NOTHING, low: new Set(['task:yes']) }), 0, 'what makes room is into the floor')
  })

  it('draws where a first goal will stand while there is none, and builds nothing', () => {
    const empty = chartOf([])
    const plot = solidsOf(empty, NOTHING, PALETTE)
    assert.deepEqual(empty.box, PLOT.box)
    assert.equal(plot.length, PLOT.places.length + 1)
    assert.ok(plot.every((s) => s.outline && s.kind === KINDS.block && read(s, 'tall') === 0))
  })
})

describe('what moves on it', () => {
  it('goes from wherever it had got to, and is still once there', () => {
    const first = headFor(still([0]), [10], 1000, 400)
    const half = valueAt(first, 1200)[0] ?? 0
    assert.ok(half > 0 && half < 10)
    const second = headFor(first, [-10], 1200, 400)
    assert.equal(valueAt(second, 1200)[0], half, 'no jump where it turns back')
    assert.deepEqual(valueAt(second, 1600), [-10])
    assert.deepEqual([moving(second, 1599), moving(second, 1600)], [true, false])
  })

  it('is not begun again by being asked for the same', () => {
    const g = headFor(still([0]), [10], 1000, 400)
    assert.equal(headFor(g, [10], 1300, 400), g)
  })

  it('settles as the page does: quick to leave, slow to arrive', () => {
    assert.deepEqual([settle(0), settle(1), settle(2)], [0, 1, 1])
    assert.ok(settle(0.25) > 0.5 && settle(0.5) > settle(0.25) && settle(0.9) < 1)
  })
})

describe('Sophia on the model', () => {
  const chart = chartOf([island('a', 0, 2), island('b', 0, 1)])
  const spots = new Map(chart.lands.flatMap((l) => l.spots.map((s) => [s.piece.key, s] as const)))
  const on = spots.get('report:a-0') ?? null
  const far = spots.get('report:b-0')
  const page = { id: 'p1', x: 220, y: -40, w: 180, row: 0 } as unknown as Parameters<typeof overOf>[0]['pages'][number]
  const at = (over: Partial<Parameters<typeof overOf>[0]>) =>
    overOf({ sheet: on, pages: [page], own: new Set(), light: null, gathering: false, ...over }, spots, NOTHING)

  it('joins the sheet to each record of the project it rests on, and to nothing that isn’t on the map', () => {
    const { arcs } = at({ own: new Set(['report:b-0', 'report:gone', 'report:a-0']) })
    assert.deepEqual(
      arcs.map((a) => a.id),
      ['report:b-0>'],
    )
    assert.ok(far && on && far.y !== on.y)
    assert.deepEqual([arcs[0]?.from.y, arcs[0]?.to.y], [far.y - far.h / 2 + 5, on.y - on.h / 2 + 5])
  })

  it('draws the thread of the one she is reading, and from near none of those that are named beside the sheet', () => {
    const own = new Set(['report:b-0', 'report:a-1'])
    const drawn = (over: Parameters<typeof at>[0]) => {
      const { arcs, named } = at({ own, ...over })
      return [arcs.filter((a) => a.drawn).map((a) => a.id), named]
    }
    const both = ['report:b-0>', 'report:a-1>']
    assert.deepEqual(drawn({ light: { on: 'piece', key: 'report:b-0' } }), [['report:b-0>'], false])
    assert.deepEqual(drawn({ light: { on: 'page', id: 'p1' } }), [both, true])
    assert.deepEqual(drawn({ gathering: true }), [both, false], 'they all go to the report as it comes out')
    assert.deepEqual(drawn({}), [both, true])
  })

  it('takes her light to what she reads: over the record, or beside the page', () => {
    const record = at({ light: { on: 'piece', key: 'report:b-0' } }).light
    assert.ok(record && far && record.y === far.y - far.h / 2 && record.dx === 0)
    const beside = (x: number) => at({ pages: [{ ...page, x }], light: { on: 'page', id: 'p1' } }).light
    assert.equal(beside(220)?.x, on?.x)
    assert.ok((beside(220)?.dx ?? 0) > 220 && (beside(-220)?.dx ?? 0) < -220, 'at its far corner, off its thread')
  })

  it('clears what the pages are over, whole, and nothing else: not a record she is reading', () => {
    const [land] = chartOf([island('a', 4, 3)]).lands
    const last = land?.spots.at(-1)
    assert.ok(land && last)
    const under = (rows: readonly number[], own: readonly string[] = []) =>
      underPages(
        last,
        rows.map((row) => ({ row })),
        land.spots,
        new Set(own),
      )
    assert.deepEqual(under([0]), ['report:a-0', 'report:a-1'])
    assert.deepEqual(under([0], ['report:a-1']), ['report:a-0'])
    const [long] = chartOf([island('a', 16, 1)]).lands
    const only = long?.spots.at(-1)
    assert.ok(long && only)
    assert.equal(
      underPages(only, null, long.spots, new Set()).length,
      long.spots.length - 1,
      'or all else, given the floor',
    )
    const cleared = (row: number) => underPages(only, [{ row }], long.spots, new Set()).length
    assert.ok(cleared(2) > cleared(0), 'as far down as its columns go')
  })

  it('has no light, and nothing flowing, once she is done', () => {
    assert.deepEqual([at({}).light, at({}).busy], [null, false])
    assert.equal(at({ light: { on: 'sheet' } }).busy, true)
  })
})

describe('the model’s colours', () => {
  it('takes them as the sheet writes them, and nothing it could get wrong', () => {
    assert.deepEqual(colourOf(' #ff0000 '), [1, 0, 0])
    assert.deepEqual(colourOf('#0f0'), [0, 1, 0])
    assert.equal(colourOf(''), null)
    assert.equal(colourOf('rgb(1 2 3)'), null)
    assert.equal(colourOf('#12345'), null)
  })
})

describe('a report that was being made', () => {
  it('is found by the address it had before it was out', () => {
    const chart = chartOf(
      islandsOf(
        snapshot({
          goals: [goal('g1', 'One')],
          work: [work('t1', 'g1', 'r1', 'succeeded')],
          artifacts: [report('r1', 't1')],
        }),
        [],
        'me',
        NOW,
      ),
    )
    assert.equal(spotAt(chart, 'making:t1')?.piece.key, 'report:r1')
    assert.equal(spotAt(chart, 'report:r1')?.piece.key, 'report:r1')
    assert.equal(spotAt(chart, 'making:t2'), null)
  })

  it('knows the research begun since a question went from the ones already under way, and takes the last begun', () => {
    const at = (id: string, minute: string) => ({
      ...work(id, 'g1', null, 'running' as const),
      createdAt: `2026-12-01T09:${minute}:00.000Z`,
    })
    const under = [at('t1', '50'), at('t3', '20'), at('t2', '10')]
    const chart = chartOf(islandsOf(snapshot({ goals: [goal('g1', 'One')], work: under }), [], 'me', NOW))
    const spots = chart.lands.flatMap((l) => l.spots)
    assert.equal(newest(new Set(['t1']), spots)?.task.id, 't3')
    assert.equal(newest(new Set(['t1', 't2', 't3']), spots), undefined)
  })
})

// ── The camera ───────────────────────────────────────────────────────────────────────────────────────────────────────

const VIEW: View = { w: 1440, h: 800, clear: { left: 28, top: 116, right: 28, bottom: 104 } }
/** Whether a point on the stage is in the part of it nothing covers. */
const free = (p: { x: number; y: number }, { w, h, clear }: View) =>
  p.x >= clear.left - 1 && p.x <= w - clear.right + 1 && p.y >= clear.top - 1 && p.y <= h - clear.bottom + 1
const cornersOf = (b: Box) => [b.left, b.right].flatMap((x) => [b.top, b.bottom].map((y) => ({ x, y })))

describe('the camera', () => {
  it('sees the model from its corner while it is whole, and faces it once it can be read', () => {
    assert.deepEqual([tiltOf(0.1, VIEW), tiltOf(WHOLE, VIEW), tiltOf(READABLE, VIEW), tiltOf(1.7, VIEW)], [1, 1, 0, 0])
    const up = planeOf({ k: 1 }, VIEW)
    assert.ok(up.a === 1 && up.d > 0.97, 'nearly from over it')
    assert.ok(Math.abs(up.b) + Math.abs(up.c) < 1e-9, 'its words are level')
    const [high, low] = [planeOf({ k: WHOLE }, VIEW), planeOf({ k: READABLE }, VIEW)]
    assert.ok(high.b < 0 && high.c > 0 && high.d < 1, 'its rows rise to the right, away from the reader')
    assert.ok(high.lift > low.lift && low.lift > 0, 'an edge still shows up close')
    assert.equal(tiltOf(0.1, { ...VIEW, flat: true }), 0)
  })

  it('draws what is nearer larger, and knows what of the map any point of the stage is over', () => {
    for (const c of [
      { x: 300, y: -80, k: 0.35 },
      { x: 300, y: -80, k: 0.6, lean: { x: 0.7, y: -1 } },
      { x: 300, y: -80, k: 1.2 },
    ]) {
      const wide = (y: number) => onStage(c, VIEW, { x: 400, y }).x - onStage(c, VIEW, { x: 200, y }).x
      assert.ok(wide(200) > wide(-400), String(c.k))
      for (const z of [0, 72]) {
        const p = { x: 520, y: 130 }
        const back = onMap(c, VIEW, onStage(c, VIEW, p, z), z)
        assert.ok(Math.hypot(back.x - p.x, back.y - p.y) < 1e-6, `${String(c.k)} at ${String(z)}`)
      }
    }
    const plan = { ...VIEW, flat: true }
    const c = { x: 0, y: 0, k: 0.5 }
    const steps = [0, 100, 200].map((y) => onStage(c, plan, { x: 0, y }).y)
    assert.ok(Math.abs((steps[2] ?? 0) - 2 * (steps[1] ?? 0) + (steps[0] ?? 0)) < 1e-9, 'the plan has no lens')
  })

  it('leans with the pointer without losing the place looked at', () => {
    for (const k of [0.3, 0.6, 1]) {
      const seen = [-1, 0, 1].map((x) => onStage({ x: 40, y: 90, k, lean: { x, y: x } }, VIEW, { x: 40, y: 90 }))
      assert.ok(seen.every((p) => Math.hypot(p.x - (seen[1]?.x ?? 0), p.y - (seen[1]?.y ?? 0)) < 1e-9))
      const near = [-1, 1].map((x) => onStage({ x: 40, y: 90, k, lean: { x, y: 0 } }, VIEW, { x: 40, y: 700 }).x)
      assert.ok(Math.abs((near[0] ?? 0) - (near[1] ?? 0)) > 2, 'what is nearer moves')
    }
  })

  it('shows a whole box in the part nothing covers, at every angle', () => {
    const narrow: View = { ...VIEW, w: 420 }
    for (const view of [VIEW, narrow])
      for (const size of [400, 900, 1300, 1900, 4400]) {
        const box: Box = { left: -size / 2, top: -size / 4, right: size / 2, bottom: size / 4 }
        const c = fit([box], view)
        const inside = cornersOf(box).every((p) => free(onStage(c, view, p), view))
        assert.ok(inside, `${String(size)} in ${String(view.w)}`)
      }
  })

  it('zooms around the pointer: what is under it stays there', () => {
    // Going in turns the ground as well as bringing it nearer, so a point of it is followed through both.
    const c: Camera = { x: 300, y: -80, k: 0.4 }
    const point = { x: 520, y: 130 }
    const at = onStage(c, VIEW, point)
    for (const by of [0.8, 1.2, 1.5, 2.5]) {
      const p = onStage(zoomAt(c, VIEW, at, by, 0.1), VIEW, point)
      assert.ok(Math.hypot(p.x - at.x, p.y - at.y) < 1e-6, String(by))
    }
    assert.equal(zoomAt(c, VIEW, at, 0.01, 0.2).k, 0.2)
  })

  it('stays in the hand: what was taken is under it where it is let go, whatever the angle', () => {
    for (const k of [0.2, 0.55, 1.1]) {
      const c = { x: 10, y: 20, k }
      const [from, to] = [
        { x: 700, y: 300 },
        { x: 480, y: 420 },
      ]
      const taken = onMap(c, VIEW, from)
      const after = onStage(carry(c, VIEW, from, to), VIEW, taken)
      assert.ok(Math.hypot(after.x - to.x, after.y - to.y) < 1e-6, String(k))
    }
  })

  it('flies from one look to another and ends exactly there', () => {
    const from = { x: 0, y: 0, k: 0.3 }
    const to = { x: 900, y: 200, k: 1 }
    const way = pathOf(from, to)
    assert.deepEqual(way.at(1), to)
    const start = way.at(0)
    assert.ok(Math.hypot(start.x - from.x, start.y - from.y) < 1e-6 && Math.abs(start.k - from.k) < 1e-9)
    const steps = [0, 0.1, 0.3, 0.6, 0.9].map((t) => way.at(t))
    assert.ok(steps.every((s, i) => i === 0 || s.x > (steps[i - 1]?.x ?? 0)))
    assert.ok(Math.abs(way.at(0.999).k - to.k) < 0.02, 'no jump at the end')
  })

  it('lays what is written somewhere as the ground lies there, through the lens and on the plan', () => {
    const c: Camera = { x: 300, y: 500, k: 0.45, lean: { x: 0.4, y: -0.3 } }
    for (const view of [VIEW, { ...VIEW, flat: true }])
      for (const [x, y] of [
        [0, 0],
        [900, 1500],
        [300, 500],
      ] as const) {
        const { at, lies } = lieOf(c, view)(x, y, 46)
        const by = (dx: number, dy: number) => onStage(c, view, { x: x + dx, y: y + dy }, 46)
        assert.deepEqual(at, by(0, 0))
        const [right, down] = [by(0.01, 0), by(0, 0.01)]
        const slope = [right.x - at.x, right.y - at.y, down.x - at.x, down.y - at.y].map((n) => n / 0.01)
        for (const [i, n] of slope.entries())
          assert.ok(Math.abs(n - (lies[i] ?? 0)) < 1e-3, `${String(i)}: ${String(n)}`)
      }
  })

  it('rises to see both on its way between two far places, and not at all where it only leans in', () => {
    assert.ok(lowest({ x: 0, y: 0, k: 1 }, { x: 2200, y: 900, k: 1 }) < 0.75)
    assert.ok(lowest({ x: 0, y: 0, k: 1 }, { x: 120, y: 0, k: 1 }) > 0.97)
    assert.equal(lowest({ x: 50, y: 0, k: 0.4 }, { x: 50, y: 0, k: 1 }), 0.4)
    const [near, far] = [120, 2200].map((x) => timeOf(pathOf({ x: 0, y: 0, k: 1 }, { x, y: 0, k: 1 })))
    assert.ok((near ?? 0) < (far ?? 0) && (far ?? 0) <= 1700)
  })

  it('takes a move by hand for being on a goal only from where it can be read', () => {
    const chart = chartOf([island('a', 3, 1), island('b', 3, 1)])
    const [a, b] = chart.lands
    assert.ok(a && b)
    assert.equal(landInSight({ x: b.x, y: b.y, k: READABLE - 0.01 }, chart), null)
    assert.equal(landInSight({ x: b.x, y: b.y, k: 0.8 }, chart)?.island.id, 'b')
    assert.equal(landInSight({ x: a.x, y: a.box.top - 9000, k: 0.8 }, chart), null)
  })

  it('goes to the nearest piece in the arrow’s direction, or nowhere', () => {
    const all = [
      { id: 'up', x: 10, y: -90 },
      { id: 'far', x: 300, y: 0 },
      { id: 'near', x: 120, y: 20 },
    ]
    assert.equal(nextThatWay({ x: 0, y: 0 }, all, 'right')?.id, 'near')
    assert.equal(nextThatWay({ x: 0, y: 0 }, all, 'up')?.id, 'up')
    assert.equal(nextThatWay({ x: 0, y: 0 }, all, 'left'), null)
  })
})

const SMALL_DESK = { w: 1024, h: 560 }
const NARROWED = { panel: false, rows: 5 }
const underRows = (rows: number) => viewOf({ w: 390, h: 700 }, { panel: false, rows }).clear.top

describe('what the camera shows by itself', () => {
  const chart = chartOf(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => island(id, 4, 3)))
  const spots = chart.lands.flatMap((l) => l.spots)
  const at = (key: string) => spots.find((s) => s.piece.key === key)
  const from = at('report:a-0')
  const far = at('report:h-1')
  const near = at('report:a-1')
  assert.ok(from && far && near)
  const view = viewOf({ w: 1440, h: 800 }, { panel: true, rows: null })

  it('keeps clear of the panel, beside it on a desk and under it on a phone', () => {
    const c = aimAt({ land: null, spot: from, with: [], found: null }, chart, view)
    assert.ok(free(onStage(c, view, from), view))
    const phone = viewOf({ w: 390, h: 700 }, { panel: true, rows: null })
    const p = aimAt({ land: null, spot: from, with: [], found: null }, chart, phone)
    assert.ok(onStage(p, phone, from).y < 700 * 0.45)
  })

  it('goes as far as it must to follow her, and stays near for a finished report', () => {
    const must = aimAt({ land: null, spot: from, with: [far], must: true, found: null }, chart, view)
    const finished = aimAt({ land: null, spot: from, with: [far], found: null }, chart, view)
    const alone = aimAt({ land: null, spot: from, with: [], found: null }, chart, view)
    assert.ok(must.k < READABLE)
    assert.ok(tiltOf(must.k, view) > 0.8, 'from the corner, never half turned')
    for (const s of [from, far]) assert.ok(free(onStage(must, view, s), view))
    assert.deepEqual(finished, alone)
    assert.ok(aimAt({ land: null, spot: from, with: [near], found: null }, chart, view).k >= READABLE)
  })

  it('never stops half turned on its way to follow her', () => {
    for (const other of spots) {
      const c = aimAt({ land: null, spot: from, with: [other], must: true, found: null }, chart, view)
      assert.ok(c.k >= READABLE || tiltOf(c.k, view) > 0.8, `${other.piece.key} ${String(c.k)}`)
    }
  })

  it('shows all of a wide map on a desk, and on a phone only what leaves its names apart', () => {
    const whole = { land: null, spot: null, with: [], found: null }
    const all40 = Array.from({ length: 40 }, (_, i) => island(String(i), 4, 3))
    const wide = chartOf(all40)
    const desk = viewOf({ w: 1440, h: 800 }, { panel: false, rows: null })
    const all = aimAt(whole, wide, desk)
    for (const l of wide.lands) assert.ok(free(onStage(all, desk, l), desk), l.island.id)
    const phone = viewOf({ w: 390, h: 700 }, { panel: false, rows: null })
    const inHand = mapOf(all40, { open: null, narrow: true })
    const { pose, least } = inHand.look ?? {}
    const held: View = { ...phone, ...(pose && { pose }) }
    const small = aimAt(whole, inHand, held)
    assert.ok(least !== undefined && small.k >= least)
    const first = onStage(small, held, inHand.lands[0]?.name ?? { x: 0, y: 0 })
    assert.ok(first.x > 0 && first.y > phone.clear.top, 'it opens where the names begin')
  })

  it('keeps a goal in sight whole beside a piece of it, so going to the next one moves nothing', () => {
    const [land] = chart.lands
    assert.ok(land)
    const wide = viewOf({ w: 1600, h: 900 }, { panel: true, rows: null })
    const looks = land.spots.map((spot) => aimAt({ land, spot, with: [], found: null }, chart, wide))
    const [first] = looks
    assert.ok(first && first.k >= READABLE)
    const tasks = looks.slice(0, land.island.tasks.length)
    for (const c of tasks) assert.deepEqual(c, first)
    for (const p of cornersOf(land.box)) assert.ok(free(onStage(first, wide, p), wide))
  })

  it('shows what was found from the corner, beside the rows of it on a desk and below them on a phone', () => {
    const [land] = chart.lands
    assert.ok(land)
    const open = viewOf({ w: 1440, h: 800 }, { panel: false, rows: 5 })
    assert.deepEqual(open, view, 'the words take the panel’s place, not another one')
    const c = aimAt({ land: null, spot: null, with: [], found: [land.box] }, chart, open)
    assert.ok(tiltOf(c.k, open) > 0.8)
    assert.ok(free(onStage(c, open, land), open))
    const all = chart.lands.map((l) => l.box)
    const over = aimAt({ land: null, spot: null, with: [], found: all }, chart, viewOf(SMALL_DESK, NARROWED))
    assert.equal(over.k, 0.3, 'never so far that it can’t be made out')
    assert.ok(underRows(3) > underRows(1))
    assert.equal(underRows(40), underRows(20), 'and rows without end leave the model its room')
  })

  it('keeps in the shot the record she is reading now, and all of them only as the report comes out', () => {
    const own = new Set(['report:x', 'report:y'])
    assert.deepEqual(inShot({ phase: 'reading', light: { on: 'piece', key: 'report:y' }, own }).keys, ['report:y'])
    assert.deepEqual(inShot({ phase: 'reading', light: { on: 'page', id: '1' }, own }).keys, [])
    assert.deepEqual(inShot({ phase: 'gathering', light: null, own }), { keys: [...own], must: true })
    assert.deepEqual(
      inShot({ phase: 'over', light: null, own }),
      { keys: [], must: false },
      'then each is named beside it',
    )
  })
})

// ── The field ────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the field', () => {
  const islands = [
    { ...island('a', 0, 0, 'Cut setup tickets'), results: [sheet('1', 'Week-three survey: what admins asked')] },
    { ...island('b', 0, 0, 'Price it'), tasks: [piece('2', { title: 'Send the survey', doer: 'Lucía' })] },
  ]
  const found = (q: string) => find(q, islands).map((f) => f.key)

  it('finds goals, tasks and reports by their words, the closest first', () => {
    assert.deepEqual(found('survey admins'), ['report:1', 'task:2'])
    assert.deepEqual(found('tickets'), ['a'])
    assert.deepEqual(found('lucía'), ['task:2'])
    assert.deepEqual(found('zebra'), [])
    assert.deepEqual(found('survey zebra giraffe'), [], 'one word of three is not what was looked for')
  })

  it('finds the work nobody has by the word its row says', () => {
    const nobodys = [{ ...island('c', 0, 0, 'Plan'), tasks: [piece('3', { title: 'Book a room' })] }]
    assert.deepEqual(
      find('unassigned', nobodys).map((f) => f.key),
      ['task:3'],
    )
    assert.deepEqual(found('unassigned'), [])
  })

  it('finds nothing by the little words alone', () => {
    assert.deepEqual(telling('what is it for'), [])
    assert.deepEqual(found('what is it for'), [])
  })

  it('offers to ask Sophia after what it found, and before it when the words ask', () => {
    const kinds = (q: string, canAsk = true) => choicesOf(q, find(q, islands), canAsk).map((c) => c.kind)
    assert.deepEqual(kinds('survey'), ['found', 'found', 'ask'])
    assert.deepEqual(kinds('who sent the survey'), ['ask', 'found', 'found'])
    assert.deepEqual(kinds('zebra'), ['ask'])
    assert.deepEqual(kinds('survey', false), ['found', 'found'], 'and doesn’t to who can’t')
    assert.deepEqual(kinds('ze'), [], 'two letters ask nothing')
  })

  it('picks the row of the piece under the pointer, and goes back to where the arrows left it', () => {
    const rows = choicesOf('survey', find('survey', islands), true)
    const second = rows[1]?.kind === 'found' ? rows[1].found.key : ''
    assert.equal(rowOf(rows, second, 0), 1)
    assert.equal(rowOf(rows, 'task:not-found', 2), 2)
    assert.equal(rowOf(rows, null, 2), 2)
    assert.equal(rowOf(rows, null, 9), 2, 'fewer rows never leave it on none')
    assert.equal(rowOf([], null, 1), 0)
  })

  it('says why a question didn’t go only while it is the one in the field, and never while it goes', () => {
    const args = { question: 'Why did two teams leave?' }
    const error = new ApiError(429, 'limited', 'Three are under way.', 'never')
    const refused: AskState = { status: 'rejected', args, error }
    assert.equal(failureOf(refused, ' Why did two teams leave? '), 'Nothing was asked. Three are under way.')
    assert.match(failureOf({ status: 'unknown', args }, args.question) ?? '', /isn’t known/)
    assert.equal(failureOf(refused, 'Why did two'), null)
    const going = { status: 'sending', args } as AskState
    assert.equal(failureOf(going, args.question), null)
  })

  it('knows a question by how it begins or ends', () => {
    assert.ok(asks('Why did two teams leave'))
    assert.ok(asks('two teams left?') && asks('compare the two vendors'))
    assert.ok(!asks('survey') && !asks('why') && !asks('week three survey'))
  })
})

// ── Around a report ──────────────────────────────────────────────────────────────────────────────────────────────────

const step = (id: string, over: Partial<ResearchStep> = {}): ResearchStep => ({
  id,
  kind: 'read',
  state: 'done',
  query: null,
  url: `https://example.org/${id}`,
  sourceId: `s-${id}`,
  title: `Page ${id}`,
  coverage: 'complete',
  results: null,
  originHttpStatus: 200,
  startedAt: '2026-12-21T10:00:00.000Z',
  ...over,
})
const OWN = new Map([['text-1', 'report:1']])
const RECORDS = { key: OWN, goal: new Map([['text-1', 'Run the pilot']]) }
const sourceOf = (sourceId: string) => ({ sourceId, kind: 'input', title: 'Notes', url: null }) as ReportSource
const page = (nth: number): Page => ({
  id: String(nth),
  state: 'done',
  title: 'A page',
  note: null,
  href: null,
  cited: true,
  record: null,
  nth,
})
const roomAt = (w: number, h: number) => roomOf(viewOf({ w, h }, { panel: true, rows: null }))
const [DESK, NARROW, PHONE] = [roomAt(1440, 840), roomAt(984, 800), roomAt(375, 700)]

/** Whether two labels, in one column, would be one over the other. */
const over = (a: Point, b: Point) => a.x === b.x && Math.abs(a.y - b.y) < 46

describe('what stands around a report', () => {
  const steps = [
    step('1', { url: null, sourceId: 'text-1', title: 'Survey' }),
    step('2'),
    step('3', { kind: 'search', url: null, sourceId: null, query: 'why teams leave' }),
    step('4', { state: 'under_way', sourceId: null, title: null }),
  ]

  it('gives what she opens its place as it comes, a record of the project by its goal and its place on the map', () => {
    const now = openedPages(steps, 'running', null, RECORDS)
    assert.deepEqual(
      now.map((p) => [p.id, p.record]),
      [
        ['1', 'report:1'],
        ['2', null],
        ['4', null],
      ],
    )
    assert.equal(now[0]?.note, 'Run the pilot')
    const later = openedPages([...steps, step('5')], 'running', null, RECORDS)
    const at = (pages: readonly Page[]) => arranged(pages, DESK, true).map((p) => [p.x, p.y])
    assert.deepEqual(at(later).slice(0, 3), at(now))
    assert.deepEqual([...ownRead(steps, OWN)], ['report:1'])
  })

  it('knows which pages the report cites once it is out', () => {
    const ended = openedPages(steps.slice(0, 2), 'ended', new Set(['s-2']), RECORDS)
    assert.deepEqual(
      ended.map((p) => p.cited),
      [false, true],
    )
  })

  it('never draws more pages than it has places for', () => {
    const many = Array.from({ length: 30 }, (_, i) => step(String(i)))
    const drawn = openedPages(many, 'running', null, RECORDS)
    assert.equal(drawn.length, MOST)
    assert.equal(new Set(arranged(drawn, DESK, true).map((p) => `${p.x},${p.y}`)).size, MOST)
  })

  it('puts her light on what she reads, or on the sheet while she reads nothing', () => {
    assert.deepEqual(lightAt(steps, OWN), { on: 'page', id: '4' })
    assert.deepEqual(lightAt([step('1', { state: 'under_way', sourceId: 'text-1' })], OWN), {
      on: 'piece',
      key: 'report:1',
    })
    assert.deepEqual(lightAt(steps.slice(0, 3), OWN), { on: 'sheet' })
  })

  it('says what she is at', () => {
    assert.equal(workingWords(steps, false), 'Reading example.org')
    assert.equal(
      workingWords([step('3', { kind: 'search', state: 'under_way', query: 'why' })], false),
      'Searching “why”',
    )
    assert.equal(workingWords([], true), 'Thinking about the question')
    // Where what she opens isn't told, nobody says that she only thinks.
    assert.equal(workingWords([], true, false), 'Researching')
    assert.equal(workingWords([step('2')], true), 'Working through what she read')
  })

  it('names a source with no address as the project’s own, by the goal it is in, and says where on the map that is', () => {
    const [known, other] = citedSources([sourceOf('text-1'), sourceOf('x')], RECORDS)
    assert.deepEqual([known?.note, known?.record], ['Run the pilot', 'report:1'])
    assert.deepEqual([other?.note, other?.record], ['From the project', null])
    assert.equal(other?.cited, true, 'a finished report draws only what it cites')
  })

  it('stands them in columns beside the sheet, inside what is free of the stage and none over another', () => {
    const labels = Array.from({ length: 10 }, (_, i) => page(i))
    const cases = [DESK, NARROW, PHONE].flatMap((room) =>
      [true, false].flatMap((keeping) => labels.map((_, i) => ({ room, keeping, n: i + 1 }))),
    )
    for (const { room, keeping, n } of cases) {
      const at = arranged(labels.slice(0, n), room, keeping)
      const { left, right } = spanOf(room)
      assert.ok(left + right <= room.w, `${String(room.w)}: ${String(left + right)}`)
      assert.ok(at.length > 0)
      assert.ok(at.every((p) => p.x + p.w / 2 <= right && p.x - p.w / 2 >= -left))
      assert.ok(at.every((p) => Math.abs(p.y) + 23 <= room.h / 2 + 24, 'none is off the stage'))
      assert.ok(at.every((p, i) => !at.slice(i + 1).some((other) => over(p, other))))
    }
  })

  it('reads a finished report’s sources down one column and then the other, each in the middle of its sheet', () => {
    const at = arranged([page(0), page(1), page(2), page(3), page(4)], DESK, false)
    assert.deepEqual(
      at.map((p) => [Math.sign(p.x), p.row]),
      [
        [-1, -0.5],
        [-1, 0.5],
        [1, -1],
        [1, 0],
        [1, 1],
      ],
    )
    assert.deepEqual(
      arranged([page(0)], PHONE, false).map((p) => Math.sign(p.x)),
      [1],
    )
  })

  it('names the project’s own records after her pages once the report is out, where there is room', () => {
    const kept = [page(1), page(2)]
    assert.deepEqual(
      joined(kept, [page(0), page(1)]).map((p) => p.nth),
      [1, 2, 0, 3],
    )
    const full = Array.from({ length: MOST }, (_, i) => page(i))
    assert.equal(joined(full, [page(0)]).length, MOST)
  })
})

describe('the place in the address', () => {
  it('goes there and back', () => {
    for (const w of [{ at: 'all' }, { at: 'island', id: 'goal-1' }, { at: 'piece', key: 'task:a b/c' }] as const) {
      assert.deepEqual(whereIn(hashOf(w)), w)
    }
  })
})
