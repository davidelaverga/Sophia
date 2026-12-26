import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Row } from '../conversation-view.ts'
import { hasMore, nowOf, waited } from './now.ts'

const turn = (key: string, author: 'person' | 'sophia', text = key, createdAt = '2026-12-25T20:00:00.000Z'): Row => ({
  kind: 'turn',
  key,
  // Only what is read of it here.
  turn: { id: key, createdAt } as Extract<Row, { kind: 'turn' }>['turn'],
  author,
  text,
  at: '20:00',
  first: true,
})
const day: Row = { kind: 'day', key: 'day', label: 'Today', note: null }
const failed: Row = { kind: 'failed', key: 'failed', turnId: 'b' }
const typing: Row = { kind: 'typing', key: 'typing', first: true }
const keys = (rows: readonly Row[]) => rows.map((r) => r.key)

describe('what is now', () => {
  it('is what was said last and what it answers, with what goes with it', () => {
    const rows = [day, turn('a', 'person'), turn('A', 'sophia'), turn('b', 'person'), turn('B', 'sophia')]
    assert.deepEqual(keys(nowOf(rows)), ['b', 'B'])
    assert.deepEqual(keys(nowOf([...rows, turn('C', 'sophia')])), ['C'])
    assert.deepEqual(keys(nowOf([...rows, turn('c', 'person'), typing])), ['c', 'typing'])
    assert.deepEqual(keys(nowOf([...rows.slice(0, 4), failed])), ['b', 'failed'])
    assert.equal(hasMore(rows, nowOf(rows)), true)
  })

  it('is only what she says to whoever comes back', () => {
    const rows = [day, turn('a', 'person'), turn('A', 'sophia'), { ...day, key: 'day2' }, turn('W', 'sophia')]
    assert.deepEqual(keys(nowOf(rows)), ['W'])
  })

  it('is all of a talk that has just begun', () => {
    const rows: Row[] = [
      { kind: 'intro', key: 'intro', text: 'Hi' },
      { kind: 'starters', key: 'starters', ways: [] },
    ]
    assert.deepEqual(nowOf(rows), rows)
    assert.equal(hasMore(rows, nowOf(rows)), false)
    assert.deepEqual(nowOf([]), [])
  })
})

describe('how long it has been', () => {
  it('counts a wait only once it is one, and only while something true is known of it', () => {
    assert.deepEqual([1, 12.7, 130, 4000, -5].map(waited), ['', '12 s', '2 min', '', ''])
  })
})
