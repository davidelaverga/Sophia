// What the room knows (knows.ts): in the order it matters, with what is being talked of before all of it, and nothing made up.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Island, ReportPiece, TaskPiece } from '../map-model.ts'
import { headOf, knownIn, newSince } from './knows.ts'

const task = (id: string, standing: TaskPiece['standing'], over: Partial<TaskPiece> = {}): TaskPiece => ({
  kind: 'task',
  key: `task:${id}`,
  id,
  title: `Task ${id}`,
  standing,
  note: '',
  doer: 'Lucía',
  by: null,
  asks: null,
  decisionId: null,
  waits: null,
  said: null,
  state: 'Waiting',
  ...over,
})
const report = (id: string, versionNumber = 1): ReportPiece => ({
  kind: 'report',
  key: `report:${id}`,
  id,
  title: `Report ${id}`,
  standing: 'done',
  note: '',
  artifactId: id,
  versionId: id,
  versionNumber,
  createdAt: null,
  sourceId: id,
  cited: 0,
  taskId: null,
})
const work = (tasks: TaskPiece[], results: ReportPiece[] = []): Island[] => [
  { id: 'g', goal: null, title: 'Goal', outcome: null, done: 0, total: tasks.length, tasks, results },
]
const QUIET = { doing: [], fresh: new Map<string, string>(), said: [], decided: [] }

const ALL = work(
  [
    task('moves', 'moving'),
    task('later', 'planned', { title: 'Order the panels' }),
    task('waits', 'waiting'),
    task('mine', 'yours', { asks: 'Send it, or wait?', decisionId: 'd1' }),
  ],
  [report('r1')],
)

describe('what the room knows', () => {
  it('has what waits on one first, then what is held up, what is new and what is under way', () => {
    const known = knownIn(ALL, { ...QUIET, fresh: new Map([['report:r1', 'New report']]) })
    assert.deepEqual(
      known.map((k) => [k.key, k.why, k.says]),
      [
        ['task:mine', 'yours', 'Waits on you'],
        ['task:waits', 'held', 'Waiting, Lucía'],
        ['report:r1', 'new', 'New report'],
        ['task:moves', 'moving', 'Lucía'],
      ],
    )
    assert.equal(known[0]?.text, 'Send it, or wait?')
  })

  it('has each proposed plan by what it is for, for they all ask the same', () => {
    const asks = 'Start this source review?'
    const two = ['a', 'b'].map((id) => task(id, 'yours', { asks, decisionId: id, proposed: true }))
    const one = task('c', 'yours', { asks: 'Send it, or wait?', decisionId: 'c' })
    assert.deepEqual(
      knownIn(work([...two, one]), QUIET).map((k) => k.text),
      ['Task a', 'Task b', 'Send it, or wait?'],
    )
  })
  it('brings what is talked of before all of it, though nothing else would say it', () => {
    const known = knownIn(ALL, { ...QUIET, said: ['Who will order those panels?', 'Is it waiting?'] })
    assert.deepEqual([known[0]?.key, known[0]?.about], ['task:later', true])
    assert.ok(knownIn(ALL, { ...QUIET, said: ['Shall we go on?'] }).every((k) => !k.about))
  })

  it('says something is done only when it was seen to be under way', () => {
    const doing = [{ key: 'task:x', title: 'x', who: null, standing: 'done' as const }]
    const known = knownIn(work([task('x', 'done'), task('y', 'done')]), { ...QUIET, doing })
    assert.deepEqual(
      known.map((k) => [k.key, k.why]),
      [['task:x', 'done']],
    )
  })

  it('says before it what matters most, and nothing when there is nothing', () => {
    assert.equal(headOf(knownIn(ALL, QUIET)), 'One thing waits on you')
    assert.equal(headOf(knownIn(work([task('a', 'waiting'), task('b', 'waiting')]), QUIET)), '2 things are held up')
    assert.equal(headOf([]), null)
  })
})

describe('what is new since one was here', () => {
  it('is what stands otherwise, and nothing where that isn’t known', () => {
    const islands = work([task('a', 'done'), task('b', 'done'), task('c', 'moving')], [report('r1', 2), report('r2')])
    assert.equal(newSince(null, islands).size, 0)
    const stood = { 'task:a': 'moving', 'task:b': 'done', 'task:c': 'planned', 'report:r1': 'v1' }
    assert.deepEqual(
      [...newSince(stood, islands)],
      [
        ['task:a', 'Done'],
        ['report:r1', 'New version'],
        ['report:r2', 'New report'],
      ],
    )
  })
})
