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

const CORNERS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [0.5, 0.5],
] as const

describe('where it is written', () => {
  const place = placeIn({ x: 0, y: 50, w: 1440, h: 850 })
  it('is the board, as one at their seat has it', () => {
    const { x, y, w, h } = boardOn(place)
    const corner = onSet(place, { x: -BOARD.w / 2, y: BOARD.y, z: BOARD.z })
    assert.ok(Math.abs(corner.x - x) < 0.5)
    assert.ok(w > 400 && h > 150 && y > -h)
  })

  it('is on it from any side, corner by corner', () => {
    const { x, y, w, h } = boardOn(place)
    const eyes = [SEATED.wide, { ...SEATED.wide, turn: 0.5 }, { ...SEATED.wide, x: -1.4, y: 0.4, turn: 0.3 }]
    for (const eye of eyes) {
      const m = (
        boardFor(place, eye)
          .slice(9)
          .match(/-?[\d.]+(e-?\d+)?/g) ?? []
      ).map(Number)
      // As the page takes a matrix: one column after another.
      const row = (r: number, [u, v]: readonly [number, number]) =>
        (m[r] ?? 0) * u + (m[4 + r] ?? 0) * v + (m[12 + r] ?? 0)
      for (const [across, down] of CORNERS) {
        const at = [across * w, down * h] as const
        const seen = { x: x + row(0, at) / row(3, at), y: y + row(1, at) / row(3, at) }
        const on = { x: (across - 0.5) * BOARD.w, y: BOARD.y, z: BOARD.z + (0.5 - down) * BOARD.h }
        const is = onSet(place, on, eye)
        assert.ok(Math.hypot(seen.x - is.x, seen.y - is.y) < 0.5, `${String(across)}, ${String(down)}`)
      }
    }
  })
})
