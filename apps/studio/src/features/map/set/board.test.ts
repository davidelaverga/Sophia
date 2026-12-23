// What is on the board while people talk (board.ts), and where it is written (place.ts).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { DiscussionEntry } from '@sophia/contracts'
import type { Island, TaskPiece } from '../map-model.ts'
import { askedSince, doingIn, movingIn, onBoard } from './board.ts'
import { BOARD, boardFor, boardOn, onSet, placeIn, SEATED } from './place.ts'

const SINCE = Date.parse('2026-12-23T10:00:00Z')
const wrote = (id: string, text: string, over: Partial<DiscussionEntry> = {}): DiscussionEntry => ({
  id,
  actorId: 'marco',
  intent: 'discuss',
  origin: 'composer',
  text,
  sourceId: id,
  sha256: '',
  createdAt: new Date(SINCE + Number(id) * 1000).toISOString(),
  ...over,
})
const asked = (entries: DiscussionEntry[]) => askedSince(entries, SINCE, (e) => e.actorId)

describe('what was asked', () => {
  it('is what asks, or is for Sophia, and nothing else that was written', () => {
    const is = asked([
      wrote('2', 'Which region goes first?'),
      wrote('1', 'The checklist is down to six steps'),
      wrote('3', 'Compare the two regions', { intent: 'ask_sophia' }),
    ])
    assert.deepEqual(
      is.map(({ id, toSophia }) => [id, toSophia]),
      [
        ['2', false],
        ['3', true],
      ],
    )
  })

  it('is of this call, not of the one before', () => {
    const before = new Date(SINCE - 3_600_000).toISOString()
    assert.deepEqual(asked([wrote('1', 'And last week?', { createdAt: before })]), [])
  })
})

const task = (id: string, standing: TaskPiece['standing']): TaskPiece => ({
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
  state: '',
})
const work = (...tasks: TaskPiece[]): Island[] => [
  { id: 'g', goal: null, title: 'Goal', outcome: null, done: 0, total: tasks.length, tasks, results: [] },
]

describe('what is being done', () => {
  it('says something is done only when it was seen under way in this call', () => {
    const seen = new Set(movingIn(work(task('a', 'moving'), task('b', 'done'), task('c', 'planned'))))
    const now = doingIn(work(task('a', 'done'), task('b', 'done'), task('c', 'moving')), seen)
    assert.deepEqual(
      now.map((d) => [d.key, d.standing]),
      [
        ['task:a', 'done'],
        ['task:c', 'moving'],
      ],
    )
  })

  it('has what there is room for, and of what was asked the last', () => {
    const questions = asked(Array.from({ length: 5 }, (_, i) => wrote(String(i), 'And now?')))
    const doing = doingIn(work(...Array.from({ length: 9 }, (_, i) => task(String(i), 'moving'))), new Set())
    const both = onBoard(questions, doing, 120)
    assert.deepEqual(
      both.asked.map((a) => a.id),
      ['2', '3', '4'],
    )
    assert.equal(both.doing.length, 3)
    assert.equal(onBoard([], doing, 120).doing.length, 6)
    // A long one takes the lines of two, and the last is always there.
    const long = asked([wrote('1', 'And now?'), wrote('2', `${'Which of all the regions '.repeat(3)}goes first?`)])
    assert.deepEqual(
      onBoard(long, doing, 60).asked.map((a) => a.id),
      ['2'],
    )
    assert.equal(onBoard(long, doing, 10).asked.length, 1)
  })
})

describe('where it is written', () => {
  const place = placeIn({ x: 0, y: 50, w: 1440, h: 850 })
  it('is the board, as one at their seat has it', () => {
    const { x, y, w, h } = boardOn(place)
    const corner = onSet(place, { x: -BOARD.w / 2, y: BOARD.y, z: BOARD.z })
    assert.ok(Math.abs(corner.x - x) < 0.5)
    assert.ok(w > 400 && h > 150 && y > -h)
  })

  it('goes with it for another eye, and nowhere for their own', () => {
    const [a = 0, b = 1, c = 1, d = 0, e = 1, f = 1] = (boardFor(place, SEATED.wide).match(/-?[\d.]+/g) ?? []).map(
      Number,
    )
    for (const [is, to] of [
      [a, 1],
      [b, 0],
      [c, 0],
      [d, 1],
      [e, 0],
      [f, 0],
    ] as const)
      assert.ok(Math.abs(is - to) < 0.01)
    const near = { ...SEATED.wide, y: SEATED.wide.y + 1 }
    const [k = 0] = (boardFor(place, near).match(/-?[\d.]+/g) ?? []).map(Number)
    assert.ok(k > 1, 'nearer, it is larger')
  })
})
