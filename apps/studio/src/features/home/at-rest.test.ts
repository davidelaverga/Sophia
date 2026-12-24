import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ProjectSummary } from '@sophia/contracts'
import type { Day } from '../map/day.ts'
import { calmOf, continues, meetsNext, tellsFor } from './at-rest.ts'
import { columnsOf, standing, type Has, type Piece } from './moment.ts'

const project = { projectId: 'p1', title: 'Spring launch' } as ProjectSummary
const day = (more: Partial<Day> = {}): Day => ({ meets: [], today: false, within: [], mine: [], ...more })
const task = { id: 't1', of: 'p1', title: 'Try it on five customers', moving: true }
const meets = {
  id: 's1',
  projectId: 'p1',
  at: { clock: '20:30', day: 'Today', from: '' },
  title: 'Launch check',
  project: 'Spring launch',
  on: false,
}

const stands = (shape: 'wide' | 'half' | 'narrow', has: Record<Piece, Has>) =>
  standing(columnsOf(shape, false), has).map((column) => column.join(' '))

describe('what Home says first with nothing waiting', () => {
  it('is how to begin, what they had begun, what they meet about, and only then nothing', () => {
    assert.equal(calmOf(day(), []).kind, 'first')
    assert.deepEqual(calmOf(day({ mine: [task], meets: [meets] }), [project]), {
      kind: 'task',
      task,
      project: 'Spring launch',
    })
    assert.equal(calmOf(day({ meets: [meets], today: true }), [project]).kind, 'meets')
    assert.equal(calmOf(day(), [project]).kind, 'rest')
    // Its room is where one begins with a project that has nothing in it.
    assert.equal(calmOf(day(), [project], project).kind, 'fresh')
    assert.equal(tellsFor(project), 'Tell Sophia what “Spring launch” is for')
  })

  it('says what of it is theirs to do, and when', () => {
    assert.equal(continues(task), 'Continue “Try it on five customers”')
    assert.equal(continues({ ...task, moving: false }), 'Start “Try it on five customers”')
    assert.equal(meetsNext(meets, true), '“Launch check” is today at 20:30')
    assert.equal(
      meetsNext({ ...meets, at: { ...meets.at, day: 'Tomorrow' } }, false),
      '“Launch check” is tomorrow at 20:30',
    )
    assert.equal(
      meetsNext({ ...meets, at: { ...meets.at, day: 'Friday' } }, false),
      '“Launch check” is on Friday at 20:30',
    )
  })
})

describe('what of the board stands while it is read', () => {
  const all: Record<Piece, Has> = {
    you: 'here',
    waits: 'here',
    space: 'here',
    today: 'here',
    notes: 'here',
    live: 'here',
    projects: 'here',
  }
  const none: Record<Piece, Has> = { ...all, waits: 'coming', space: 'coming', today: 'coming', notes: 'coming' }

  it('is all of it once it is known, but what has nothing to say', () => {
    assert.deepEqual(standing(columnsOf('wide', false), all), columnsOf('wide', false))
    assert.deepEqual(stands('wide', { ...all, live: 'none' })[3], 'projects')
  })

  it('has a piece wait for the one over it, so nothing that stands is moved', () => {
    assert.deepEqual(stands('wide', { ...all, today: 'coming' })[2], '')
    assert.deepEqual(stands('wide', none), ['you', 'waits', '', 'live projects'])
  })

  it('has the first piece where it will be from the beginning, whatever comes later', () => {
    assert.deepEqual(stands('narrow', none), ['you waits'])
    assert.deepEqual(stands('narrow', all), ['you waits live today projects space notes'])
    assert.deepEqual(stands('half', none), ['waits', 'you live'])
    for (const shape of ['wide', 'half', 'narrow'] as const)
      for (const calm of [true, false]) {
        const column = columnsOf(shape, calm).find((c) => c.includes('waits')) ?? []
        assert.ok(column.slice(0, column.indexOf('waits')).every((piece) => piece === 'you'))
      }
  })
})
