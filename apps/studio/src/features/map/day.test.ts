// A person's day (day.ts): only what the records say, and today before any other day.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ProjectSummary } from '@sophia/contracts'
import { dayOf, greeting, peopleWords } from './day.ts'
import type { Island } from './map-model.ts'

const NOW = new Date(2026, 11, 23, 11, 0)
const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString()
const project = (id: string, more: Partial<ProjectSummary> = {}): ProjectSummary => ({
  projectId: id,
  title: `Project ${id}`,
  role: 'editor',
  members: 2,
  room: null,
  nextSession: null,
  releases: [],
  ...more,
})
const session = (id: string, day: number, hour: number) => ({
  id,
  title: `Meeting ${id}`,
  startsAt: at(day, hour),
  endsAt: at(day, hour + 1),
  timeZone: 'UTC',
})
const task = (key: string, standing: string, id: string | null, kind = 'person') => ({
  key,
  title: key,
  standing,
  by: id === null ? null : { kind, id, name: 'x' },
})

describe('a person’s day', () => {
  it('has today’s meetings in their order, and says which is on', () => {
    const day = dayOf(
      [
        project('a', { nextSession: session('late', 23, 16) }),
        project('b', { nextSession: session('on', 23, 10) }),
        project('c', { nextSession: session('far', 26, 9) }),
      ],
      [],
      'me',
      new Date(NOW.getTime() - 30 * 60_000),
    )
    assert.ok(day.today)
    assert.deepEqual(
      day.meets.map((m) => [m.id, m.at, m.on]),
      [
        ['on', '10:00', true],
        ['late', '16:00', false],
      ],
    )
  })

  it('with none left today, has the next there is, and says what day that is', () => {
    const day = dayOf([project('a', { nextSession: session('next', 24, 9) })], [], 'me', NOW)
    assert.deepEqual([day.today, day.meets[0]?.at], [false, 'Tomorrow'])
    assert.deepEqual(dayOf([project('a')], [], 'me', NOW).meets, [])
  })

  it('has this person’s own tasks and nobody else’s, what is under way first', () => {
    const tasks = [
      task('later', 'planned', 'me'),
      task('hers', 'moving', 'lucia'),
      task('sophia', 'moving', null, 'sophia'),
      task('mine', 'moving', 'me'),
      task('over', 'done', 'me'),
    ]
    const islands = [{ tasks }] as unknown as Island[]
    assert.deepEqual(
      dayOf([], islands, 'me', NOW).mine.map((t) => t.key),
      ['mine', 'later'],
    )
    assert.deepEqual(dayOf([], islands, null, NOW).mine, [])
  })

  it('says who is in a room now, and of an empty one nothing', () => {
    const rooms = [
      project('a', { room: { people: ['Inés Vega', 'Marco'], sophia: true } }),
      project('b', { room: { people: [], sophia: true } }),
    ]
    assert.deepEqual(dayOf(rooms, [], 'me', NOW).within, [
      { projectId: 'a', project: 'Project a', people: ['Inés', 'Marco'] },
    ])
  })

  it('greets by the hour and by their first name', () => {
    assert.equal(greeting(NOW, 'Luis Pérez'), 'Good morning, Luis')
    assert.equal(greeting(new Date(2026, 11, 23, 15), 'Luis'), 'Good afternoon, Luis')
    assert.equal(greeting(new Date(2026, 11, 23, 21), 'Luis'), 'Good evening, Luis')
  })

  it('names two, and counts the rest', () => {
    assert.equal(peopleWords(['Inés']), 'Inés')
    assert.equal(peopleWords(['Inés', 'Marco']), 'Inés and Marco')
    assert.equal(peopleWords(['Inés', 'Marco', 'Noor', 'Rafa']), 'Inés, Marco and 2 more')
  })
})
