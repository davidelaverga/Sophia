import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Row } from '../conversation-view.ts'
import { told, type Happens, type Told } from './told.ts'

const NOW = Date.parse('2026-12-25T20:01:00.000Z')
const ago = (seconds: number) => NOW - seconds * 1000
const asked = (seconds: number): Row => ({
  kind: 'turn',
  key: 'b',
  turn: { id: 'b', createdAt: new Date(ago(seconds)).toISOString() } as Extract<Row, { kind: 'turn' }>['turn'],
  author: 'person',
  text: 'b',
  at: '20:00',
  first: true,
})
const typing: Row = { kind: 'typing', key: 'typing', first: true }
const WELL: Happens = {
  now: [asked(400)],
  online: true,
  listening: false,
  read: { state: 'ready', since: 0 },
  can: true,
  sending: null,
  unsent: null,
  unreached: false,
  tells: 'can',
  away: null,
  at: NOW,
}
const says = (is: Partial<Happens>) => told({ ...WELL, ...is })
const seen = (is: Told | null) => is && [is.is, is.words, is.ways.join()]

describe('what is said by her name', () => {
  it('is that she is here only while all is well', () => {
    assert.deepEqual(seen(says({})), ['rest', 'is here', ''])
    const wrong: Partial<Happens>[] = [
      { online: false },
      { read: { state: 'failed', since: 0 } },
      { read: { state: 'loading', since: ago(1) } },
      { sending: ago(1) },
      { unsent: { why: 'refused', same: true } },
      { now: [asked(3), typing] },
      { now: [asked(3), typing], unreached: true },
      { can: false },
    ]
    for (const is of wrong) assert.notEqual(says(is)?.words, 'is here', JSON.stringify(is))
  })

  it('has a way out of every wait that is long, and of everything that went wrong', () => {
    const stuck: Partial<Happens>[] = [
      { read: { state: 'failed', since: 0 } },
      { read: { state: 'loading', since: ago(9) } },
      { sending: ago(11) },
      { unsent: { why: 'refused', same: true } },
      { unsent: { why: 'unconfirmed', same: true } },
      { unsent: { why: 'unconfirmed', same: false } },
      { unsent: { why: 'ended', same: true } },
      { now: [asked(3), typing], unreached: true },
      { now: [asked(21), typing] },
      { can: false },
    ]
    for (const is of stuck) {
      const { why = '', ways = [] } = says(is) ?? {}
      assert.ok(why.length > 0 && ways.length > 0, JSON.stringify(is))
    }
  })

  it('says a wait is long only once it is, and since when', () => {
    assert.deepEqual([says({ sending: ago(9) })?.why, says({ sending: ago(9) })?.since], ['', ago(9)])
    assert.match(says({ sending: ago(10) })?.why ?? '', /You won’t lose your words/)
    assert.equal(says({ now: [asked(19), typing] })?.why, '')
    assert.deepEqual(seen(says({ now: [asked(20), typing] })), ['think', 'is thinking', 'tell'])
    assert.deepEqual(seen(says({ now: [asked(20), typing], tells: 'does' })), ['think', 'is thinking', 'untell'])
    assert.deepEqual(seen(says({ now: [asked(20), typing], tells: 'blocked' })), ['think', 'is thinking', ''])
  })

  it('promises it won’t be there twice only for the very same words', () => {
    assert.match(says({ unsent: { why: 'unconfirmed', same: true } })?.why ?? '', /only get it once/)
    assert.match(says({ unsent: { why: 'unconfirmed', same: false } })?.why ?? '', /she may get both/)
  })

  it('is one thing at a time: offline before the rest, and a new try before how the last one ended', () => {
    const unsent = { why: 'refused', same: true } as const
    assert.equal(says({ online: false, unsent, unreached: true })?.words, 'can’t be reached while you’re offline')
    assert.equal(says({ sending: ago(1), unsent })?.words, 'is getting your message')
    // Offline, what got to her is said to have, and what is only written isn't.
    assert.match(says({ online: false, now: [asked(3), typing] })?.why ?? '', /Her answer will be here/)
    assert.equal(says({ online: false })?.why, '')
  })

  it('leaves it to what is under her name where that says it, and says when she answered to whoever was away', () => {
    assert.equal(says({ now: [asked(3), { kind: 'failed', key: 'failed', turnId: 'b' }] }), null)
    assert.equal(says({ away: 'at 14:32' })?.words, 'answered at 14:32, while you were away')
  })
})
