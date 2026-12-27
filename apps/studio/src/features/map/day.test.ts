// A person's day (day.ts): only what the records say, and today before any other day.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ProjectSummary } from '@sophia/contracts'
import { dayOf, greeting, inWords, peopleWords, soonWords } from './day.ts'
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

const today = (h: number, m: number) => ({ from: new Date(2026, 11, 23, h, m).toISOString() })

describe('a person’s day', () => {
  it('has today’s meetings in their order, and says which is on', () => {
    const day = dayOf(
      {
        projects: [
          project('a', { nextSession: session('late', 23, 16) }),
          project('b', { nextSession: session('on', 23, 10) }),
          project('c', { nextSession: session('far', 26, 9) }),
        ],
        islands: [],
      },
      'me',
      new Date(NOW.getTime() - 30 * 60_000),
    )
    assert.ok(day.today)
    assert.deepEqual(
      day.meets.map((m) => [m.id, m.at.clock, m.on]),
      [
        ['on', '10:00', true],
        ['late', '16:00', false],
      ],
    )
  })

  it('has all of a project’s today once it is read, each once, and none the list says is gone', () => {
    const [next, later, far] = [session('next', 23, 12), session('later', 23, 17), session('far', 26, 9)]
    const ids = (more: Partial<ProjectSummary>, sessions?: (typeof next)[]) =>
      dayOf({ projects: [project('a', more)], islands: [], sessions: [sessions] }, 'me', NOW).meets.map((m) => m.id)
    assert.deepEqual(ids({ nextSession: next }), ['next'], 'not read yet: the one the list has')
    assert.deepEqual(ids({ nextSession: next }, [next, later, far]), ['next', 'later'])
    // The list is newer: what came before its next one was called off, and with none there is none.
    assert.deepEqual(ids({ nextSession: later }, [next, later]), ['later'])
    assert.deepEqual(ids({ nextSession: null }, [next, later]), [])
  })

  it('with none left today, has the next there is, and says what day that is', () => {
    const day = dayOf({ projects: [project('a', { nextSession: session('next', 24, 9) })], islands: [] }, 'me', NOW)
    assert.deepEqual([day.today, day.meets[0]?.at.day], [false, 'Tomorrow'])
    assert.deepEqual(dayOf({ projects: [project('a')], islands: [] }, 'me', NOW).meets, [])
  })

  it('has this person’s own tasks and nobody else’s, what is under way first', () => {
    const tasks = [
      task('task:later', 'planned', 'me'),
      task('hers', 'moving', 'lucia'),
      task('sophia', 'moving', null, 'sophia'),
      task('mine', 'moving', 'me'),
      task('over', 'done', 'me'),
    ]
    const islands = [{ goal: { projectId: 'a' }, tasks }] as unknown as Island[]
    assert.deepEqual(
      dayOf({ projects: [], islands }, 'me', NOW).mine.map((t) => [t.id, t.of]),
      [
        ['mine', 'a'],
        ['later', 'a'],
      ],
    )
    assert.deepEqual(dayOf({ projects: [], islands }, null, NOW).mine, [])
  })

  it('has what people gave this person, between what is under way and what isn’t, and who it came from', () => {
    const given = (taskId: string, owner: string | null, more: object = {}) => ({
      taskId,
      text: taskId,
      owner,
      ownerName: null,
      from: null,
      by: 'lucia',
      byName: 'Lucía Ortega',
      at: at(22, 9),
      doneBy: null,
      doneAt: null,
      ...more,
    })
    const plan = [task('task:later', 'planned', 'me'), task('task:now', 'moving', 'me')]
    const islands = [{ goal: { projectId: 'a' }, tasks: plan }] as unknown as Island[]
    const tasks = [
      [given('old', 'me'), given('new', 'me', { at: at(23, 9) }), given('hers', 'lucia'), given('nobody', null)],
      [given('own', 'me', { by: 'me', byName: 'Me', at: at(21, 9) }), given('done', 'me', { doneAt: at(23, 9) })],
    ]
    assert.deepEqual(
      dayOf({ projects: [project('a'), project('b')], islands, tasks }, 'me', NOW).mine.map((t) => [
        t.id,
        t.of,
        t.given?.by ?? null,
      ]),
      [
        ['now', 'a', null],
        ['new', 'a', 'Lucía'],
        ['old', 'a', 'Lucía'],
        ['own', 'b', null],
        ['later', 'a', null],
      ],
    )
    assert.deepEqual(dayOf({ projects: [project('a')], islands: [], tasks }, null, NOW).mine, [])
  })

  it('says who is in a room now, and of an empty one nothing', () => {
    const rooms = [
      project('a', { room: { people: ['Inés Vega', 'Marco'], sophia: true } }),
      project('b', { room: { people: [], sophia: true } }),
    ]
    assert.deepEqual(dayOf({ projects: rooms, islands: [] }, 'me', NOW).within, [
      { projectId: 'a', project: 'Project a', people: ['Inés', 'Marco'] },
    ])
  })

  it('greets by the hour', () => {
    assert.equal(greeting(NOW), 'Good morning')
    assert.equal(greeting(new Date(2026, 11, 23, 15)), 'Good afternoon')
    assert.equal(greeting(new Date(2026, 11, 23, 21)), 'Good evening')
  })

  it('says how long there is until one meets', () => {
    assert.equal(inWords(today(11, 25), NOW), 'In 25 min')
    assert.equal(inWords(today(14, 10), NOW), 'In 3 h')
    assert.equal(soonWords(today(16, 0).from, NOW), 'Today, 16:00')
    assert.equal(soonWords(today(10, 45).from, NOW), 'Meeting now')
    assert.equal(soonWords(new Date(2026, 11, 24, 9).toISOString(), NOW), 'Tomorrow')
  })

  it('names two, and counts the rest', () => {
    assert.equal(peopleWords(['Inés']), 'Inés')
    assert.equal(peopleWords(['Inés', 'Marco']), 'Inés and Marco')
    assert.equal(peopleWords(['Inés', 'Marco', 'Noor', 'Rafa']), 'Inés, Marco and 2 more')
  })
})
