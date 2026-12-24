import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import type { ProjectSummary, RoomSession } from '@sophia/contracts'
import { beginOf, keep, readKept, slotsFrom, type Kept } from './begin.ts'

const project = (projectId: string, more: Partial<ProjectSummary> = {}): ProjectSummary => ({
  projectId,
  title: projectId,
  role: 'admin',
  members: 1,
  room: null,
  nextSession: null,
  releases: [],
  ...more,
})
const session: RoomSession = { id: 's', title: 'First meeting', startsAt: '', endsAt: '', timeZone: 'UTC' }
const kept = (step: Kept['step']): Kept => ({ projectId: 'p1', title: 'Spring launch', step })

const labels = (now: Date) => slotsFrom(now, 'UTC', 'First meeting').map((s) => s.label)

describe('where someone is in beginning', () => {
  it('is at the beginning with nothing, and nowhere for whoever has something they didn’t begin here', () => {
    assert.deepEqual(beginOf([], null), { step: 'project' })
    assert.equal(beginOf([project('p9')], null), null)
  })

  it('goes on from what they made, also before the list has it', () => {
    assert.deepEqual(beginOf([], kept('people')), kept('people'))
    assert.deepEqual(beginOf([project('p1', { title: 'Renamed' })], kept('people')), {
      ...kept('people'),
      title: 'Renamed',
    })
  })

  it('is over once they are to meet, or what they made is gone', () => {
    assert.equal(beginOf([project('p1', { nextSession: session })], kept('meets')), null)
    assert.equal(beginOf([project('p9')], kept('meets')), null)
  })
})

describe('what this device keeps of it', () => {
  const all = new Map<string, string>()
  const store = {
    getItem: (key: string) => all.get(key) ?? null,
    setItem: (key: string, value: string) => void all.set(key, value),
    removeItem: (key: string) => void all.delete(key),
  }
  beforeEach(() => all.clear())

  it('is each account’s, and nothing once it is over', () => {
    keep('a', kept('people'), store)
    assert.deepEqual(readKept('a', store), kept('people'))
    assert.equal(readKept('b', store), null)
    keep('a', null, store)
    assert.equal(all.size, 0)
  })

  it('is nothing where it can’t be read', () => {
    all.set('sophia.home.begin.v1.a', '{"projectId":"p1","title":"x","step":"elsewhere"}')
    assert.equal(readKept('a', store), null)
    all.set('sophia.home.begin.v1.a', 'no')
    assert.equal(readKept('a', store), null)
  })
})

describe('when to meet first', () => {
  it('is offered as three times people meet at, the soonest first', () => {
    // A Wednesday.
    assert.deepEqual(labels(new Date(2026, 11, 23, 11, 0)), ['Today, 16:00', 'Tomorrow, 10:00', 'Tomorrow, 16:00'])
    assert.deepEqual(labels(new Date(2026, 11, 23, 21, 0)), ['Tomorrow, 10:00', 'Tomorrow, 16:00', 'Friday, 10:00'])
  })

  it('is never in a moment, nor on days of rest', () => {
    assert.equal(labels(new Date(2026, 11, 23, 15, 30))[0], 'Tomorrow, 10:00')
    // A Friday evening.
    assert.deepEqual(labels(new Date(2026, 11, 25, 18, 0))[0], 'Monday, 10:00')
  })

  it('lasts three quarters of an hour, in their own time', () => {
    const [slot] = slotsFrom(new Date(2026, 11, 23, 11, 0), 'Europe/Madrid', 'First meeting')
    assert.equal(Date.parse(slot?.session.endsAt ?? '') - Date.parse(slot?.session.startsAt ?? ''), 45 * 60_000)
    assert.equal(slot?.session.timeZone, 'Europe/Madrid')
  })
})
