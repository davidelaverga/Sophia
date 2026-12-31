// All of a person's projects together (docs/plans/navigation.md): every piece with the name of its project, where each is to be gone to, and what is new.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ProjectTask, Since } from '../../api/vision.ts'
import { piecesOf, type Island, type ReportPiece, type TaskPiece } from './map-model.ts'
import { newInAll, ofAll, placeOf, stoodNow, waitsIn, type OneOf } from './of-all.ts'
import { foundIn } from '../search/found.ts'

const task = (id: string, standing: TaskPiece['standing'] = 'moving'): TaskPiece => ({
  kind: 'task',
  key: `task:${id}`,
  id,
  title: `Task ${id}`,
  standing,
  note: '',
  state: '',
  doer: null,
  by: null,
  asks: null,
  decisionId: null,
  waits: null,
  said: null,
})
const report = (id: string): ReportPiece => ({
  kind: 'report',
  key: `report:${id}`,
  id,
  artifactId: `of-${id}`,
  versionId: id,
  versionNumber: 1,
  title: `Report ${id}`,
  standing: 'done',
  note: 'Dec 2',
  createdAt: '2026-12-02T10:00:00.000Z',
  sourceId: id,
  cited: 0,
  taskId: null,
})
const island = (id: string, tasks: TaskPiece[], results: ReportPiece[] = []): Island => ({
  id,
  goal: null,
  title: `Goal ${id}`,
  outcome: null,
  done: 0,
  total: tasks.length,
  tasks,
  results,
})
const ME = 'me'
const given = (taskId: string, owner: string): ProjectTask =>
  ({
    taskId,
    text: `Given ${taskId}`,
    owner,
    ownerName: 'Lucía',
    by: owner,
    byName: 'Lucía',
    doneAt: null,
  }) as ProjectTask

const PILOT: OneOf = {
  id: 'p1',
  title: 'Pilot',
  islands: [island('a', [task('1', 'yours'), task('2', 'done')]), island('b', [task('3')], [report('9')])],
  tasks: [given('7', ME), given('8', 'other')],
}
const LAUNCH: OneOf = { id: 'p2', title: 'Launch', islands: [island('c', [], [report('5')])], tasks: [] }
const EMPTY: OneOf = { id: 'p3', title: 'Empty', islands: [], tasks: [] }
const ALL = [PILOT, LAUNCH, EMPTY]

describe('all of them together', () => {
  const all = ofAll(ALL, ME)
  it('has every piece once, each with the name of its project; one with nothing isn’t there', () => {
    assert.deepEqual(
      all.map((i) => i.title),
      ['Pilot', 'Launch'],
    )
    assert.deepEqual(
      all.flatMap(piecesOf).map((p) => [p.key, p.of]),
      [
        ['task:1', 'Pilot'],
        ['task:2', 'Pilot'],
        ['task:3', 'Pilot'],
        ['todo:7', 'Pilot'],
        ['todo:8', 'Pilot'],
        ['report:9', 'Pilot'],
        ['report:5', 'Launch'],
      ],
    )
  })
  it('counts what waits on this person in all of them, what others gave them too', () => assert.equal(waitsIn(all), 2))
  it('knows where in its own project each is', () => {
    assert.deepEqual(placeOf(ALL, 'report:5'), { projectId: 'p2', view: 'knowledge', key: 'report:5' })
    assert.deepEqual(placeOf(ALL, 'task:3'), { projectId: 'p1', view: 'work', key: 'task:3' })
    assert.deepEqual(placeOf(ALL, 'todo:8'), { projectId: 'p1', view: 'work', key: 'todo:8' })
    assert.equal(placeOf(ALL, 'report:nobody'), null)
  })
})

describe('what is new in all of them', () => {
  const since = {
    made: [{ artifactId: 'of-5', artifactVersionId: '5', versionNumber: 2, title: 'Report 5' }],
    decided: [{ decisionId: 'd1', statement: 'We go in January' }],
    noted: [],
    open: [],
    names: {},
    toSequence: '4',
  } as unknown as Since
  it('says it of each piece, and in words, with the project it is from', () => {
    const { changed, lines } = newInAll([
      { project: PILOT, since: undefined, stood: null },
      { project: LAUNCH, since, stood: null },
    ])
    assert.deepEqual([...changed], [['report:5', 'New version']])
    assert.deepEqual(lines, [{ key: 'd1', text: 'We go in January', by: 'Launch' }])
  })
  it('has what this device saw change where no record is kept, and nothing of one that was never open here', () => {
    const before = {
      ...PILOT,
      islands: [island('a', [task('1', 'moving'), task('2', 'done')]), island('b', [task('3')])],
    }
    const { changed } = newInAll([
      { project: PILOT, since: undefined, stood: stoodNow(before) },
      { project: LAUNCH, since: undefined, stood: null },
    ])
    assert.deepEqual([...changed.keys()].toSorted(), ['report:9', 'task:1'])
    assert.equal(newInAll([{ project: PILOT, since: undefined, stood: stoodNow(PILOT) }]).changed.size, 0)
  })
})

describe('what the search finds in them', () => {
  const nowhere = { all: () => undefined, open: () => undefined }
  const ids = (on: string | null) => foundIn(ALL, { on, ...nowhere }).map((c) => c.id)
  it('offers each thing once, wherever one is', () => {
    for (const on of [null, 'p1']) assert.equal(new Set(ids(on)).size, ids(on).length)
  })
  it('in a project it has the way to the others, and leaves its own sections to its page', () => {
    assert.ok(ids('p1').includes('project:p2'))
    assert.ok(!ids('p1').some((id) => id === 'project:p1' || id.startsWith('in:p1:')))
    // Out of all of them the page offers each by its name.
    assert.ok(!ids(null).some((id) => id.startsWith('project:')))
  })
  it('goes to a report on the shelves of its project, and to a task on its board', () => {
    const went: unknown[] = []
    const found = foundIn(ALL, {
      on: null,
      all: (all) => went.push(all),
      open: (at) => went.push([at.projectId, at.view, at.hash]),
    })
    for (const id of ['all:work', 'report:5', 'todo:7', 'in:p2:goals']) found.find((c) => c.id === id)?.run?.()
    assert.deepEqual(went, [
      'work',
      ['p2', 'knowledge', '#on-report%3A5'],
      ['p1', 'work', '#todo-7'],
      ['p2', 'goals', ''],
    ])
  })
  it('with no project there is nothing to find', () => assert.deepEqual(foundIn([], { on: null, ...nowhere }), []))
})
