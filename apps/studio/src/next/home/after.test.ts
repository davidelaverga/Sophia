import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ProjectSummary } from '@sophia/contracts'
import { keepMet, leftBy, leftWords, groupsOf, meetsKept, metLast, readMet, readWords, type Met } from './after.ts'

const NOW = Date.parse('2026-12-23T12:00:00Z')
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString()
const session = (id: string, from: number) => ({
  id,
  title: 'First meeting',
  startsAt: at(from),
  endsAt: at(from + 45),
  timeZone: 'UTC',
})
const project = (projectId: string, more: Partial<ProjectSummary> = {}): ProjectSummary => ({
  projectId,
  title: projectId,
  role: 'admin',
  members: 2,
  room: null,
  nextSession: null,
  releases: [],
  ...more,
})
const met = (id: string, from: number, projectId = 'p1'): Met => {
  const { timeZone: _, ...one } = session(id, from)
  return { ...one, projectId }
}

describe('what this device keeps of when one meets', () => {
  it('is the next of each project, and the last one once it is over', () => {
    const next = project('p1', { nextSession: session('s2', 60) })
    assert.deepEqual(meetsKept([met('s1', -90)], [next], NOW), [met('s2', 60)])
    assert.deepEqual(meetsKept([met('s1', -90)], [project('p1')], NOW), [met('s1', -90)])
  })

  it('lets go of one that was called off, and of one that is long over', () => {
    assert.deepEqual(meetsKept([met('s1', 60)], [project('p1')], NOW), [])
    assert.deepEqual(meetsKept([met('s1', -4 * 24 * 60)], [project('p1')], NOW), [])
  })

  it('is each account’s, and nothing where it can’t be read', () => {
    const all = new Map<string, string>()
    const store = {
      getItem: (key: string) => all.get(key) ?? null,
      setItem: (key: string, value: string) => void all.set(key, value),
    }
    keepMet('a', [met('s1', -90)], store)
    assert.deepEqual(readMet('a', store), [met('s1', -90)])
    assert.deepEqual(readMet('b', store), [])
    all.set('sophia.home.met.v1.a', '[{"id":"s1"}]')
    assert.deepEqual(readMet('a', store), [])
  })
})

const entry = (minutes: number, state = 'current') => ({
  state,
  recordedAt: at(minutes),
  text: `At ${String(minutes)}`,
})
const brief = (entries: object[]) => ({ entries, decided: [] }) as unknown as NonNullable<Parameters<typeof leftBy>[1]>

describe('the meeting one goes on from', () => {
  it('is the last that is over, where they may call the next and none is called', () => {
    const all = [met('s1', -200), met('s2', -90, 'p2')]
    assert.equal(metLast(all, [project('p1'), project('p2')], NOW)?.met.id, 's2')
    assert.equal(metLast(all, [project('p1'), project('p2', { role: 'viewer' })], NOW)?.met.id, 's1')
    assert.equal(metLast([met('s1', -10)], [project('p1')], NOW), null)
    const called = project('p1', { nextSession: session('s3', 600) })
    assert.equal(metLast([met('s1', -200)], [called], NOW), null)
  })

  it('is told only where the records have something of that time', () => {
    const one = met('s1', -90)
    assert.equal(leftBy(one, undefined, undefined), null)
    assert.equal(leftBy(one, brief([entry(-600), entry(-80, 'withdrawn')]), undefined), null)
    assert.deepEqual(leftBy(one, brief([entry(-80), entry(-30)]), undefined), {
      notes: ['At -80', 'At -30'],
      decisions: [],
      messages: 0,
    })
  })

  it('says what is in the brief, and what was only written where it is', () => {
    const left = { notes: ['a', 'b', 'c'], decisions: [{ text: 'One page', by: 'Tomás' }], messages: 5 }
    assert.equal(leftWords('First meeting', left), '“First meeting” is over: 3 notes and 1 decision are saved.')
    assert.equal(readWords(left), 'Read the notes and the decision')
    assert.equal(readWords({ ...left, notes: ['a'], decisions: [] }), 'Read the note')
    assert.equal(
      leftWords('First meeting', { notes: [], decisions: [], messages: 1 }),
      '“First meeting” is over: 1 message is in the chat.',
    )
  })

  it('is read there, what was decided first, and what there is no room for in the brief', () => {
    const decisions = [{ text: 'One page', by: 'Tomás' }]
    assert.deepEqual(groupsOf({ notes: ['a', 'b'], decisions, messages: 0 }), {
      groups: [
        { says: 'Decided by Tomás', lines: ['One page'] },
        { says: 'Notes', lines: ['a', 'b'] },
      ],
      more: 0,
    })
    const notes = ['a', 'b', 'c', 'd', 'e', 'f']
    const { groups, more } = groupsOf({ notes, decisions, messages: 0 })
    assert.deepEqual([groups.flatMap((g) => g.lines).length, more], [6, 1])
  })
})
