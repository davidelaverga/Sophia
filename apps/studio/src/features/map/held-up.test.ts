// What holds a goal up, in what order goals are read, and what is said of each (held-up.ts).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { askOf, behindOf, headOf, nowOf, ordered, partsOf, standsSaid, underNow } from './held-up.ts'
import type { Island, Standing, TaskPiece } from './map-model.ts'

const STATE: Record<Standing, string> = {
  done: 'Done',
  moving: 'Under way',
  waiting: 'Waiting',
  yours: 'Waiting',
  stopped: 'Failed',
  planned: 'Not started',
}
const task = (id: string, standing: Standing, after: string[] = [], more: Partial<TaskPiece> = {}): TaskPiece => ({
  kind: 'task',
  key: `task:${id}`,
  id,
  title: `Do ${id}`,
  standing,
  state: STATE[standing],
  note: '',
  doer: null,
  by: null,
  asks: standing === 'yours' ? `Which ${id}?` : null,
  decisionId: standing === 'yours' ? `d-${id}` : null,
  waits: null,
  said: null,
  after,
  ...more,
})
const goal = (id: string, tasks: TaskPiece[], status = 'running'): Island => ({
  id,
  goal: { id, status } as Island['goal'],
  title: `Goal ${id}`,
  outcome: null,
  done: tasks.filter((t) => t.standing === 'done').length,
  total: tasks.length,
  tasks,
  results: [],
})
const ids = (all: readonly TaskPiece[]) => all.map((t) => t.id).join(' ')

describe('what waits for a task', () => {
  it('is all that can’t begin before it, through others too, whatever order the plan names them in', () => {
    const all = [task('d', 'planned', ['c']), task('c', 'planned', ['b']), task('b', 'yours'), task('e', 'planned')]
    assert.equal(ids(behindOf('b', all)), 'c d')
    assert.equal(ids(behindOf('e', all)), '')
  })
  it('is not what is done or was called off, nor what waits only through that', () => {
    const all = [
      task('a', 'yours'),
      task('b', 'done', ['a']),
      task('c', 'stopped', ['a'], { state: 'Cancelled' }),
      task('d', 'planned', ['c']),
    ]
    assert.equal(ids(behindOf('a', all)), '')
  })
  it('ends where a plan goes round in a ring, with each of them once', () => {
    const ring = [task('a', 'planned', ['b']), task('b', 'planned', ['a']), task('c', 'planned', ['gone'])]
    assert.equal(ids(ordered(ring)), 'c a b')
    assert.equal(ids(behindOf('a', ring)), 'b')
  })
})

describe('how a goal goes', () => {
  it('is by what this person holds, before anything that moves; of two, the one more waits for', () => {
    const now = nowOf(
      goal('g', [task('m', 'moving'), task('a', 'yours'), task('b', 'yours'), task('c', 'planned', ['b'])]),
    )
    assert.deepEqual([now.pace, now.tip?.id, ids(now.behind)], ['yours', 'b', 'c'])
  })
  it('is held up by what is stuck where that holds others, or nothing else is under way', () => {
    const stuck = task('s', 'waiting')
    assert.equal(nowOf(goal('g', [stuck, task('m', 'moving')])).pace, 'moving')
    assert.equal(nowOf(goal('g', [stuck])).pace, 'held')
    assert.equal(nowOf(goal('g', [stuck, task('m', 'moving'), task('n', 'planned', ['s'])])).pace, 'held')
  })
  it('is held up while the goal is on hold, and reached only once the goal says so', () => {
    assert.equal(nowOf(goal('g', [task('m', 'moving')], 'held')).pace, 'held')
    const all = goal('g', [task('a', 'done')])
    assert.notEqual(nowOf(all).pace, 'reached')
    assert.equal(standsSaid(nowOf(all)), 'Every task is done')
    assert.equal(nowOf(goal('g', [task('a', 'done')], 'completed')).pace, 'reached')
  })
  it('goes from what is done to where it is, what else is begun, and what is left in the order it can be', () => {
    const all = [
      task('z', 'planned', ['y']),
      task('y', 'planned', ['m']),
      task('m', 'moving'),
      task('n', 'moving'),
      task('a', 'done'),
    ]
    const now = nowOf(goal('g', all))
    assert.equal(ids(now.way), 'a n m y z')
    assert.equal(now.tip?.id, 'm')
  })
})

describe('all of the goals', () => {
  const all = [
    goal('over', [task('a', 'done')], 'completed'),
    goal('idle', [task('a', 'planned')]),
    goal('moves', [task('a', 'moving')]),
    goal('stuck', [task('a', 'waiting')]),
    goal('less', [task('l1', 'yours')]),
    goal('more', [task('m1', 'yours'), task('m2', 'planned', ['m1'])]),
    { ...goal('loose', []), goal: null },
  ]
  it('are read from what this person holds, and what is reached or not begun is apart', () => {
    const { now, next, reached } = partsOf(all)
    assert.equal(now.map((n) => n.island.id).join(' '), 'more less stuck moves')
    assert.equal([...next, ...reached].map((n) => n.island.id).join(' '), 'idle over')
  })
  it('are answered in one sentence', () => {
    assert.equal(headOf(partsOf(all)), '2 goals wait for your answer')
    // Two of one goal's are one goal.
    const both = goal('g', [task('a', 'yours'), task('b', 'yours'), task('c', 'planned', ['a', 'b'])])
    assert.equal(headOf(partsOf([both])), '1 goal waits for your answer')
    assert.equal(headOf(partsOf(all.slice(0, 4))), 'Nothing waits for you. 1 goal is held up')
    assert.equal(headOf(partsOf(all.slice(0, 3))), 'Nothing waits for you. 1 goal under way')
    assert.equal(headOf(partsOf(all.slice(0, 2))), 'Nothing has begun yet')
    assert.equal(headOf(partsOf(all.slice(0, 1))), 'Every goal is done')
  })
})

describe('what is said of a goal', () => {
  const says = (...tasks: TaskPiece[]) => standsSaid(nowOf(goal('g', tasks)))
  it('is how it stands, in a few words', () => {
    assert.equal(says(task('a', 'yours')), 'Waits for your answer')
    assert.equal(says(task('a', 'moving', [], { doer: 'Lucía' })), 'Lucía is on it')
    assert.equal(
      says(task('a', 'waiting', [], { state: 'Ready for review' })),
      'It needs a review, and nobody is named for it',
    )
    assert.equal(says(task('a', 'planned')), 'Not started')
    assert.equal(says(task('a', 'done'), task('b', 'planned')), 'Its next task is free')
    assert.equal(says(), 'It has no plan yet')
    assert.equal(standsSaid(nowOf(goal('g', [task('a', 'done')], 'completed'))), 'Done')
  })
  it('is, from near, the question itself, or that a command is asked for and hasn’t run', () => {
    assert.deepEqual(askOf(task('a', 'yours')), { call: 'Which a?', code: null })
    const tool = task('a', 'yours', [], { decisionId: null, doer: 'Marco’s Claude Code', asks: 'Run: ls' })
    assert.deepEqual(askOf(tool), {
      call: 'Marco’s Claude Code asks you to allow a command. It hasn’t run',
      code: 'Run: ls',
    })
    assert.equal(askOf(task('a', 'moving')), null)
  })
  it('is, from near, who has it and what was last heard of it', () => {
    assert.equal(
      underNow(task('a', 'moving', [], { doer: 'Lucía', said: 'Two of five' })),
      'Lucía is on it. Last heard: Two of five',
    )
    assert.equal(underNow(task('a', 'planned', [], { doer: null })), 'Nobody has it yet')
    assert.equal(underNow(task('a', 'planned', [], { doer: 'Rafa' })), 'Rafa has it, not begun')
  })
})
