// What changed on the map since a person was last there (map-changes.ts), told in order and never invented; and the light
// of their own hour (scene/hour.ts), under which the words stay readable.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { changesOf, changesWords, chartBefore, recall, remember, stoodOf, type Stood } from './map-changes.ts'
import { chartOf, type Chart } from './map-layout.ts'
import type { Island, Piece, ReportPiece, Standing, TaskPiece } from './map-model.ts'
import { hourOf } from './scene/hour.ts'

const task = (id: string, standing: Standing): TaskPiece => ({
  kind: 'task',
  key: `task:${id}`,
  id,
  title: `Task ${id}`,
  standing,
  note: standing === 'yours' ? 'Waits on you' : standing,
  doer: null,
  by: null,
  asks: null,
  decisionId: null,
  waits: null,
  said: null,
  state: '',
})
const report = (id: string, versionNumber = 1, taskId: string | null = null): ReportPiece => ({
  kind: 'report',
  key: `report:${id}`,
  id,
  title: `Report ${id}`,
  standing: 'done',
  note: 'Dec 1',
  artifactId: id,
  versionId: `v-${id}`,
  versionNumber,
  createdAt: null,
  sourceId: `text-${id}`,
  cited: 2,
  taskId,
})
const making = (id: string): Piece => ({
  kind: 'making',
  key: `making:${id}`,
  id,
  title: 'Sophia is researching',
  standing: 'moving',
  note: 'Under way',
  task: { id, kind: 'research', state: 'running', goalId: 'g1' } as never,
})
const goal = (id: string, tasks: TaskPiece[], results: Piece[] = []): Island => ({
  id,
  goal: { id } as never,
  title: `Goal ${id}`,
  outcome: null,
  done: tasks.filter((t) => t.standing === 'done').length,
  total: tasks.length,
  tasks,
  results: results as Island['results'],
})
const mapOf = (...islands: Island[]): Chart => chartOf(islands)
const said = (before: Stood, now: Chart, live = false) => changesOf(before, now, live).map((c) => [c.title, c.says])

describe('what changed since a person was last on the map', () => {
  const then = mapOf(goal('g1', [task('a', 'moving'), task('b', 'planned')], [report('r')]))

  it('says nothing when all of it stands as it did', () => {
    assert.deepEqual(changesOf(stoodOf(then), then), [])
  })

  it('names a task by how it stands now, a report by whether it is new or a new version', () => {
    const now = mapOf(
      goal('g1', [task('a', 'done'), task('b', 'planned'), task('c', 'planned')], [report('r', 2), report('s')]),
    )
    assert.deepEqual(said(stoodOf(then), now), [
      ['Task a', 'done'],
      ['Task c', 'New task'],
      ['Report r', 'New version'],
      ['Report s', 'New report'],
    ])
  })

  it('leaves what waits on the person for last', () => {
    const now = mapOf(goal('g1', [task('a', 'yours'), task('b', 'done')], [report('r')]))
    assert.deepEqual(said(stoodOf(then), now), [
      ['Task b', 'done'],
      ['Task a', 'Waits on you'],
    ])
  })

  it('tells a new goal once, whatever came with it', () => {
    const now = mapOf(
      goal('g1', [task('a', 'moving'), task('b', 'planned')], [report('r')]),
      goal('g2', [task('x', 'done')]),
    )
    assert.deepEqual(said(stoodOf(then), now), [['Goal g2', 'New goal']])
  })

  it('leaves to Sophia’s own light the research going on, and, while they look on, the report it made', () => {
    const asked = mapOf(goal('g1', [task('a', 'moving'), task('b', 'planned')], [report('r'), making('t')]))
    assert.deepEqual(changesOf(stoodOf(then), asked), [])
    const made = mapOf(goal('g1', [task('a', 'moving'), task('b', 'planned')], [report('r'), report('s', 1, 't')]))
    assert.deepEqual(changesOf(stoodOf(asked), made, true), [])
    assert.deepEqual(said(stoodOf(asked), made), [['Report s', 'New report']])
  })

  it('stands as it did until each is told, its count of done work too, and nothing moves from its place', () => {
    const now = mapOf(
      goal('g1', [task('a', 'done'), task('b', 'done'), task('c', 'planned')], [report('r'), report('s')]),
    )
    const all = changesOf(stoodOf(then), now)
    const before = chartBefore(now, all)
    const [land] = before.lands
    assert.deepEqual(stoodOf(before), stoodOf(then))
    assert.deepEqual([land?.island.done, land?.island.total], [0, 2])
    for (const spot of land?.spots ?? []) {
      const later = now.lands[0]?.spots.find((s) => s.piece.key === spot.piece.key)
      assert.deepEqual([spot.x, spot.y], [later?.x, later?.y])
    }
    const half = chartBefore(now, all.slice(1))
    assert.deepEqual([half.lands[0]?.island.done, half.lands[0]?.island.total], [1, 2])
    assert.equal(chartBefore(now, []), now)
  })

  it('has no goal that wasn’t there', () => {
    const now = mapOf(goal('g1', [task('a', 'moving'), task('b', 'planned')], [report('r')]), goal('g2', []))
    assert.deepEqual(
      chartBefore(now, changesOf(stoodOf(then), now)).lands.map((l) => l.island.id),
      ['g1'],
    )
  })

  it('is kept for each account and project, twelve of them, and without storage for as long as the page lives', () => {
    assert.equal(recall('ana', 'p1'), null)
    remember('ana', 'p1', { 'task:a': 'done' })
    assert.deepEqual(recall('ana', 'p1'), { 'task:a': 'done' })
    assert.equal(recall('ben', 'p1'), null)
    for (let i = 2; i <= 13; i += 1) remember('ana', `p${String(i)}`, { 'task:a': 'done' })
    assert.equal(recall('ana', 'p1'), null)
    assert.deepEqual(recall('ana', 'p13'), { 'task:a': 'done' })
  })

  it('counts them in words', () => {
    assert.deepEqual(
      [changesWords(1), changesWords(4)],
      ['A change since you were here', '4 changes since you were here'],
    )
  })
})

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const lightness = ([r, g, b]: readonly number[]) => 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)

describe('the light of the person’s hour', () => {
  const HOURS = Array.from({ length: 97 }, (_, i) => i / 4)
  const words = (...c: number[]) => lightness(c.map((n) => linear(n / 255)))
  /** Clay lying open under the light, as the shaders draw it. */
  const clay = (hour: number) => {
    const { sun, window, sky } = hourOf(hour)
    const stuff = [0.984, 0.98, 1].map((c) => 0.93 * c ** 2.2)
    return lightness(stuff.map((c, i) => Math.min(1, c * ((sky[i] ?? 0) + (window[i] ?? 0) * sun[2]))))
  }

  it('leaves every word on the clay with 4.5 to 1 at any hour', () => {
    // The page's second ink, and what waits on the person, as .land-note writes them (map.css).
    const [second, yours] = [words(87, 81, 104), words(128, 73, 39)]
    for (const h of HOURS)
      for (const ink of [second, yours])
        assert.ok(
          (clay(h) + 0.05) / (ink + 0.05) >= 4.5,
          `${String(h)}: ${((clay(h) + 0.05) / (ink + 0.05)).toFixed(2)}`,
        )
  })

  it('comes over the left shoulder all day, and goes from one hour to the next without a step', () => {
    for (const h of HOURS) {
      const [x, y, z] = hourOf(h).sun
      assert.ok(x < 0 && y < 0 && z > 0.45, String(h))
      assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9)
      const next = hourOf(h + 0.25)
      assert.ok(Math.hypot(next.sun[0] - x, next.sun[1] - y, next.sun[2] - z) < 0.09, String(h))
    }
    assert.deepEqual(hourOf(24), hourOf(0))
  })

  it('gives the lit pieces the evening', () => {
    assert.equal(hourOf(13).lamps, 1)
    assert.ok(hourOf(21).lamps > 1.4 && hourOf(21).evening === 1 && hourOf(12).evening === 0)
  })
})
