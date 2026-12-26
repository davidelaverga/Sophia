import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aboutIt, topicsOf } from '../../app/about.ts'
import type { Meets } from '../map/day.ts'
import type { Waits } from './given.ts'
import { broughtBy, columnsOf, meetsAs, ranked, type Piece } from './moment.ts'

const NOW = new Date('2026-12-23T10:00:00Z')
const inMinutes = (n: number) => new Date(NOW.getTime() + n * 60_000).toISOString()
const meets = (minutes: number): Meets => ({
  id: 's1',
  projectId: 'p1',
  at: { clock: '10:08', day: 'Today', from: inMinutes(minutes) },
  title: 'Launch check',
  project: 'Spring launch',
  on: minutes <= 0,
})
const waits = (id: string, more: Partial<Waits> = {}): Waits => ({
  id,
  hers: false,
  words: id,
  where: 'Onboarding pilot',
  about: 'p2',
  state: null,
  until: null,
  isNew: false,
  ...more,
})
const ids = (all: readonly Waits[]) => all.map((w) => w.id)

void test('a meeting is got ready for only once it is about to begin, and while it lasts', () => {
  assert.equal(meetsAs(undefined, NOW), null)
  assert.equal(meetsAs(meets(11), NOW), null)
  assert.equal(meetsAs(meets(10), NOW)?.state?.words, 'In 10 min')
  assert.equal(meetsAs(meets(-3), NOW)?.state?.words, 'Now')
})

void test('it comes first, but after what is over before it begins', () => {
  const all = [waits('late', { until: inMinutes(20) }), waits('soon', { until: inMinutes(5) }), waits('any')]
  assert.deepEqual(ids(ranked(all, meetsAs(meets(8), NOW))), ['soon', 'meets:s1', 'late', 'any'])
})

void test('with no meeting the order is as it came', () => {
  const all = [waits('a'), waits('b')]
  assert.equal(ranked(all, null), all)
})

void test('what is written is about its own words, and not about those every sentence has', () => {
  assert.deepEqual(topicsOf('What should we do about the invoices?'), ['invoices'])
  assert.deepEqual(topicsOf('is it on'), [])
})

void test('a word is found begun, with an accent or in the plural', () => {
  assert.equal(aboutIt(['invoices'], 'Read the invoice they sent'), 1)
  assert.equal(aboutIt(['laun'], 'Spring launch'), 1)
  assert.equal(aboutIt(['ines'], 'Inés is in the lobby'), 1)
  assert.equal(aboutIt(['rings'], 'Spring launch'), 0)
})

void test('what has most of what was written is brought, and nothing where nothing has any', () => {
  const all = [waits('The date', { where: 'Spring launch' }), waits('The launch checklist', { where: 'Spring launch' })]
  assert.equal(broughtBy(topicsOf('spring launch checklist'), all)?.id, 'The launch checklist')
  assert.equal(broughtBy(topicsOf('spring'), all)?.id, 'The date')
  assert.equal(broughtBy(topicsOf('office'), all), undefined)
  assert.equal(broughtBy([], all), undefined)
})

void test('every piece has one place in every shape', () => {
  const every: Piece[] = ['live', 'notes', 'projects', 'space', 'today', 'waits', 'you']
  for (const shape of ['wide', 'half', 'narrow'] as const)
    for (const calm of [false, true]) assert.deepEqual(columnsOf(shape, calm).flat().toSorted(), every)
})

void test('what Sophia speaks of comes before what waits, where that is, and is nowhere else', () => {
  for (const shape of ['wide', 'half'] as const) {
    const columns = columnsOf(shape, false, 'today')
    const first = columns.find((column) => column.includes('waits')) ?? []
    assert.equal(first[first.indexOf('waits') - 1], 'today')
    assert.deepEqual(columns.flat().toSorted(), columnsOf(shape, false).flat().toSorted())
  }
  // In one column it is over all of it.
  assert.equal(columnsOf('narrow', false, 'notes')[0]?.[0], 'notes')
})

void test('one of the things that wait being spoken of moves no piece', () => {
  assert.deepEqual(columnsOf('wide', false, 'waits'), columnsOf('wide', false))
  assert.deepEqual(columnsOf('wide', false, null), columnsOf('wide', false))
})
