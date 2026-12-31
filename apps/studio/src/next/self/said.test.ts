import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Row } from '../../features/personal/conversation-view.ts'
import { entriesOf, makesWay } from './said.ts'
import type { Live } from './store.ts'

const at = (minute: number) => `2026-12-25T20:${String(minute).padStart(2, '0')}:00.000Z`
const turn = (key: string, author: 'person' | 'sophia', minute: number): Row => ({
  kind: 'turn',
  key,
  author,
  text: key,
  at: '',
  first: true,
  turn: {
    id: key,
    seq: minute,
    author,
    text: key,
    createdAt: at(minute),
    replyTo: null,
    reply: null,
    suggestion: null,
  },
})
const aloud = (key: string, who: Live['who'], minute: number): Live => ({
  key,
  who,
  words: [key],
  shown: 1,
  line: null,
  doubt: null,
  put: null,
  at: new Date(at(minute)),
})
const seen = (rows: readonly Row[], live: readonly Live[]) =>
  entriesOf(rows, live).map(({ key, now }) => (now ? `[${key}]` : key))

describe('what was said, in the order it was', () => {
  it('has what is served and what was said aloud by their time, and now is the last of it and what that answers', () => {
    const rows = [turn('a', 'person', 1), turn('A', 'sophia', 2)]
    assert.deepEqual(seen(rows, []), ['[a]', '[A]'])
    assert.deepEqual(seen(rows, [aloud('b', 'you', 3)]), ['a', 'A', '[b]'])
    assert.deepEqual(seen(rows, [aloud('b', 'you', 3), aloud('B', 'sophia', 4)]), ['a', 'A', '[b]', '[B]'])
    assert.deepEqual(seen(rows, [aloud('b', 'you', 3), aloud('B', 'sophia', 4), aloud('C', 'sophia', 5)]).at(-1), '[C]')
    assert.deepEqual(seen([...rows, turn('c', 'person', 6)], [aloud('b', 'you', 3)]), ['a', 'A', 'b', '[c]'])
  })

  it('has a day by its first, a failure by what it was asked by, and no row for what she is at', () => {
    const day: Row = { kind: 'day', key: 'day', label: 'Today', note: null }
    const failed: Row = { kind: 'failed', key: 'failed', turnId: 'b' }
    const typing: Row = { kind: 'typing', key: 'typing', first: true }
    assert.deepEqual(seen([day, turn('b', 'person', 1), failed], []), ['day', '[b]', '[failed]'])
    assert.deepEqual(seen([day, turn('b', 'person', 1), typing], []), ['day', '[b]'])
  })
})

describe('beside what is opened to be looked at', () => {
  const gears = { ...aloud('gears', 'sophia', 3), with: 'gears-page' }
  const all = (live: readonly Live[]) => entriesOf([turn('a', 'person', 1)], live)
  const looked = { open: 'tides', last: 'gears' }
  it('what was said of something else makes way', () => {
    assert.equal(makesWay(all([gears]), looked, false), true)
    assert.equal(makesWay(all([]), { open: 'tides', last: 'a' }, false), true)
  })
  it('what was said with it stays', () => {
    assert.equal(makesWay(all([gears]), { ...looked, open: 'gears-page' }, false), false)
  })
  it('what is said after that is seen, and so is what is still being said', () => {
    assert.equal(makesWay(all([gears, aloud('more', 'sophia', 4)]), looked, false), false)
    assert.equal(makesWay(all([{ ...gears, words: ['one', 'two'] }]), looked, false), false)
  })
  it('nothing makes way while a talk or an answer goes on, or where nothing is looked at', () => {
    assert.equal(makesWay(all([gears]), looked, true), false)
    assert.equal(makesWay(all([gears]), null, false), false)
  })
})
