// The map's pure parts (docs/plans/project-map.md): what is an island and what stands on it, places that never move,
// closed coasts, where the camera goes, what the field finds, and what stands around a report while it is made.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ArtifactVersion, Goal, NativeTask, ReportSource, Snapshot } from '@sophia/contracts'
import type { ResearchStep } from '../../api/research-steps.ts'
import type { GoalView } from '../work/planning/board-view.ts'
import { aimAt, inShot, viewOf } from './aim.ts'
import { citedSources, lightAt, MOST, openedPages, ownRead, workingWords } from './around.ts'
import { fit, landInSight, nextThatWay, onTheWay, origin, READABLE, zoomAt } from './camera.ts'
import { asks, find, telling } from './find.ts'
import { chartOf, HEART, spotAt, type Box, type Chart } from './map-layout.ts'
import { islandNote, islandsOf, LOOSE, yoursOn, type Island, type ReportPiece, type TaskPiece } from './map-model.ts'
import { HEIGHTS, reliefOf, seedOf } from './relief.ts'
import { hashOf, whereIn } from './use-where.ts'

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
  asks: null,
  decisionId: null,
  waits: null,
  said: null,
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
  it('keeps every piece clear of the others and of the goal’s name, on a full island', () => {
    const [land] = chartOf([island('a', 16, 12)]).lands
    assert.ok(land)
    const boxes = [boxOf({ ...HEART, x: land.x, y: land.y }), ...land.spots.map(boxOf)]
    assert.equal(boxes.length, 29)
    const touching = boxes.flatMap((a, i) =>
      boxes.slice(i + 1).flatMap((b, j) => (touch(a, b) ? [[i, i + 1 + j]] : [])),
    )
    assert.deepEqual(touching, [])
  })

  it('moves nothing when a piece joins, on its island or on the others', () => {
    const before = places(chartOf([island('a', 3, 1), island('b', 4, 3), island('c', 1, 0)]))
    const after = places(chartOf([island('a', 4, 2), island('b', 4, 3), island('c', 2, 0)]))
    for (const [key, at] of before) assert.equal(after.get(key), at, key)
    assert.equal(after.size, before.size + 3)
  })

  it('leaves water between any two islands, however many there are', () => {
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
})

// ── The ground ───────────────────────────────────────────────────────────────────────────────────────────────────────

const box: Box = { left: -300, top: -200, right: 300, bottom: 200 }
const rise = { x: 0, y: 0, rx: 220, ry: 140, up: 1 }
const area = (path: string) => {
  const points = [...path.matchAll(/Q(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const)
  return Math.abs(
    points.reduce((n, [x, y], i) => {
      const [nx, ny] = points[(i + 1) % points.length] ?? [0, 0]
      return n + x * ny - nx * y
    }, 0) / 2,
  )
}

describe('the coast', () => {
  it('is closed at every height, and each height stands inside the one under it', () => {
    const relief = reliefOf([rise], box, 3)
    const areas = (Object.keys(HEIGHTS) as (keyof typeof HEIGHTS)[])
      .filter((h) => h !== 'high')
      .map((h) => {
        assert.equal(relief[h].split('M').length, relief[h].split('Z').length, h)
        return area(relief[h])
      })
    assert.ok((areas.at(-1) ?? 0) > 1000)
    assert.deepEqual(
      areas,
      areas.toSorted((a, b) => b - a),
    )
  })

  it('grows when something joins, and is the same for the same pieces', () => {
    const more = [rise, { ...rise, x: 260, y: 60 }]
    assert.ok(area(reliefOf(more, box, 3).shore) > area(reliefOf([rise], box, 3).shore) * 1.2)
    assert.equal(reliefOf(more, box, 3).shore, reliefOf(more, box, 3).shore)
    assert.equal(seedOf('goal-1'), seedOf('goal-1'))
  })

  it('has no ground where nothing has come up', () => {
    assert.equal(reliefOf([{ ...rise, up: 0 }], box, 3).shore, '')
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
})

// ── The camera ───────────────────────────────────────────────────────────────────────────────────────────────────────

const VIEW = { w: 1440, h: 800, clear: { left: 28, top: 116, right: 28, bottom: 104 } }
const seen = (c: { x: number; y: number; k: number }, p: { x: number; y: number }, view = VIEW) => {
  const o = origin(c, view)
  return { x: o.x + p.x * c.k, y: o.y + p.y * c.k }
}

describe('the camera', () => {
  it('shows a whole box in the part nothing covers', () => {
    const wide: Box = { left: -2000, top: -600, right: 2400, bottom: 900 }
    const c = fit(wide, VIEW)
    const a = seen(c, { x: wide.left, y: wide.top })
    const b = seen(c, { x: wide.right, y: wide.bottom })
    assert.ok(a.x >= 27.9 && a.y >= 115.9 && b.x <= VIEW.w - 27.9 && b.y <= VIEW.h - 103.9)
  })

  it('zooms around the pointer: what is under it stays there', () => {
    const c = { x: 300, y: -80, k: 0.5 }
    const at = { x: 1000, y: 250 }
    const under = (cam: typeof c) => {
      const o = origin(cam, VIEW)
      return [(at.x - o.x) / cam.k, (at.y - o.y) / cam.k].map((n) => Math.round(n * 1000))
    }
    assert.deepEqual(under(zoomAt(c, VIEW, at, 1.4, 0.1)), under(c))
    assert.equal(zoomAt(c, VIEW, at, 0.01, 0.2).k, 0.2)
  })

  it('flies from one look to another and ends exactly there', () => {
    const from = { x: 0, y: 0, k: 0.3 }
    const to = { x: 900, y: 200, k: 1 }
    assert.deepEqual(onTheWay(from, to, 1), to)
    const steps = [0, 0.1, 0.3, 0.6, 0.9].map((t) => onTheWay(from, to, t))
    assert.deepEqual(steps[0], from)
    assert.ok(steps.every((s, i) => i === 0 || (s.k > (steps[i - 1]?.k ?? 0) && s.x > (steps[i - 1]?.x ?? 0))))
  })

  it('takes a move by hand for being on an island only from where it can be read', () => {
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

describe('what the camera shows by itself', () => {
  const chart = chartOf(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => island(id, 4, 3)))
  const spots = chart.lands.flatMap((l) => l.spots)
  const at = (key: string) => spots.find((s) => s.piece.key === key)
  const from = at('report:a-0')
  const far = at('report:h-1')
  const near = at('report:a-1')
  assert.ok(from && far && near)
  const view = viewOf({ w: 1440, h: 800 }, true)

  it('keeps clear of the panel, beside it on a desk and under it on a phone', () => {
    const c = aimAt({ land: null, spot: from, with: [], found: null }, chart, view)
    assert.ok(seen(c, from, view).x < 1440 - 428)
    const phone = viewOf({ w: 390, h: 700 }, true)
    const p = aimAt({ land: null, spot: from, with: [], found: null }, chart, phone)
    assert.ok(seen(p, from, phone).y < 700 * 0.45)
  })

  it('goes as far as it must to follow her, and stays near for a finished report', () => {
    const must = aimAt({ land: null, spot: from, with: [far], must: true, found: null }, chart, view)
    const finished = aimAt({ land: null, spot: from, with: [far], found: null }, chart, view)
    const alone = aimAt({ land: null, spot: from, with: [], found: null }, chart, view)
    assert.ok(must.k < READABLE)
    for (const s of [from, far]) {
      const p = seen(must, s, view)
      assert.ok(p.x > 28 && p.x < 1440 - 428 && p.y > 116 && p.y < 800 - 104)
    }
    assert.deepEqual(finished, alone)
    assert.ok(aimAt({ land: null, spot: from, with: [near], found: null }, chart, view).k >= READABLE)
  })

  it('shows all of a wide map on a desk, and on a phone only what leaves its names apart', () => {
    const whole = { land: null, spot: null, with: [], found: null }
    const wide = chartOf(Array.from({ length: 40 }, (_, i) => island(String(i), 4, 3)))
    const desk = viewOf({ w: 1440, h: 800 }, false)
    const all = aimAt(whole, wide, desk)
    for (const l of wide.lands) {
      const p = seen(all, l, desk)
      assert.ok(p.x > 0 && p.x < 1440 && p.y > 0 && p.y < 800, l.island.id)
    }
    assert.equal(aimAt(whole, wide, viewOf({ w: 390, h: 700 }, false)).k, 0.17)
  })

  it('keeps in the shot the record she is reading now, and all of them only as the report comes out', () => {
    const own = new Set(['report:x', 'report:y'])
    assert.deepEqual(inShot({ phase: 'reading', light: { on: 'piece', key: 'report:y' }, own }).keys, ['report:y'])
    assert.deepEqual(inShot({ phase: 'reading', light: { on: 'page', id: '1' }, own }).keys, [])
    assert.deepEqual(inShot({ phase: 'gathering', light: null, own }), { keys: [...own], must: true })
    assert.equal(inShot({ phase: 'over', light: null, own }).must, false)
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

  it('finds nothing by the little words alone', () => {
    assert.deepEqual(telling('what is it for'), [])
    assert.deepEqual(found('what is it for'), [])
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

describe('what stands around a report', () => {
  const steps = [
    step('1', { url: null, sourceId: 'text-1', title: 'Survey' }),
    step('2'),
    step('3', { kind: 'search', url: null, sourceId: null, query: 'why teams leave' }),
    step('4', { state: 'under_way', sourceId: null, title: null }),
  ]

  it('gives each page its place as it comes, and leaves the project’s own records where they stand', () => {
    const now = openedPages(steps, 'running', null, OWN)
    assert.deepEqual(
      now.map((p) => p.id),
      ['2', '4'],
    )
    const later = openedPages([...steps, step('5')], 'running', null, OWN)
    assert.deepEqual(
      later.slice(0, 2).map((p) => [p.x, p.y]),
      now.map((p) => [p.x, p.y]),
    )
    assert.deepEqual([...ownRead(steps, OWN)], ['report:1'])
  })

  it('knows which pages the report cites once it is out', () => {
    const over = openedPages(steps.slice(0, 2), 'ended', new Set(['s-2']), OWN)
    assert.deepEqual(
      over.map((p) => p.cited),
      [true],
    )
  })

  it('never draws more pages than it has places for', () => {
    const many = Array.from({ length: 30 }, (_, i) => step(String(i)))
    const drawn = openedPages(many, 'running', null, OWN)
    assert.equal(drawn.length, MOST)
    assert.equal(new Set(drawn.map((p) => `${p.x},${p.y}`)).size, MOST)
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
    assert.equal(workingWords([step('2')], true), 'Working through what she read')
  })

  it('names a source with no address as the project’s own', () => {
    const source = { sourceId: 'x', kind: 'input', title: 'Notes', url: null } as ReportSource
    const [drawn] = citedSources([source])
    assert.equal(drawn?.note, 'From the project')
    assert.equal(drawn.cited, true, 'a finished report draws only what it cites')
  })
})

describe('the place in the address', () => {
  it('goes there and back', () => {
    for (const w of [{ at: 'all' }, { at: 'island', id: 'goal-1' }, { at: 'piece', key: 'task:a b/c' }] as const) {
      assert.deepEqual(whereIn(hashOf(w)), w)
    }
  })
})
