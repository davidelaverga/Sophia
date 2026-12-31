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
  written: false,
  promised: false,
  unreached: false,
  tells: 'can',
  away: false,
  at: NOW,
}
const says = (is: Partial<Happens>) => told({ ...WELL, ...is })
const seen = (is: Told | null) => is && [is.is, is.near, `${is.name} ${is.words}`.trim(), is.ways.join()]

const REFUSED = { unsent: { why: 'refused', same: true }, written: true } as const
const THINKS = { now: [asked(3), typing] }
/** Each moment there is, and what goes with it on the page: where the person's words are. */
const MOMENTS: Readonly<Record<string, readonly [Partial<Happens>, 'none' | 'field' | 'way' | 'hers']>> = {
  'at rest': [{}, 'none'],
  opening: [{ read: { state: 'loading', since: ago(1) } }, 'none'],
  'opening, long': [{ read: { state: 'loading', since: ago(9) } }, 'none'],
  'not opened': [{ read: { state: 'failed', since: 0 } }, 'none'],
  sending: [{ sending: ago(1) }, 'way'],
  'sending, long': [{ sending: ago(11) }, 'way'],
  refused: [REFUSED, 'field'],
  unconfirmed: [{ unsent: { why: 'unconfirmed', same: true }, written: true }, 'field'],
  'unconfirmed, changed': [{ unsent: { why: 'unconfirmed', same: false }, written: true }, 'field'],
  'signed out': [{ unsent: { why: 'ended', same: true }, written: true }, 'field'],
  thinks: [THINKS, 'hers'],
  'thinks, long': [{ now: [asked(21), typing] }, 'hers'],
  'thinks, unreached': [{ ...THINKS, unreached: true }, 'hers'],
  offline: [{ online: false }, 'none'],
  'offline, written': [{ online: false, written: true }, 'field'],
  'offline, promised': [{ online: false, written: true, promised: true }, 'field'],
  'offline, as she thinks': [{ ...THINKS, online: false }, 'hers'],
  'can’t answer': [{ can: false }, 'none'],
}
const all = Object.entries(MOMENTS).map(([name, [is, yours]]) => ({ name, yours, told: says(is) }))
const count = (text: string) => text.split(/\s+/u).filter(Boolean).length

describe('what is said by her name', () => {
  it('is that she is here only while all is well', () => {
    assert.deepEqual(seen(says({})), ['rest', 'here', 'Sophia is here', ''])
    for (const { name, told: is } of all) if (name !== 'at rest') assert.notEqual(is?.words, 'is here', name)
  })

  it('is read at a glance: a sentence of eight words, six more where one would doubt, and one thing to press', () => {
    for (const { name, told: is } of all) {
      assert.ok(is, name)
      assert.ok(count(`${is.name} ${is.words}`) <= 8, name)
      assert.ok(count(is.short) <= 6, name)
      assert.ok(is.ways.length <= 1, name)
    }
  })

  it('has her as well as ever where what is wrong is the person’s, and far only where she can’t be reached', () => {
    const hers = Object.fromEntries(all.map(({ name, told: is }) => [name, `${is?.is ?? ''} ${is?.near ?? ''}`]))
    assert.equal(hers['signed out'], 'yours here')
    assert.equal(hers['refused'], 'stuck here')
    // With no connection she is far; where it is the server that doesn't answer her light comes and goes, as everywhere else.
    assert.match(hers['offline'] ?? '', / far$/u)
    for (const name of ['thinks, unreached', 'not opened']) assert.match(hers[name] ?? '', / weak$/u)
  })

  it('says why, to whoever asks, wherever something didn’t go as it was asked', () => {
    // Offline, or as she thinks, that is all there is to it.
    const plain = /^(?:at rest|opening|sending|thinks|thinks, long|offline.*)$/u
    for (const { name, told: is } of all) assert.equal((is?.why ?? '') === '', plain.test(name), name)
  })

  it('says what comes next where there is nothing to press and something is waited for', () => {
    assert.match(says({ ...THINKS, online: false })?.short ?? '', /comes when you’re back/)
    assert.match(says({ now: [asked(21), typing], tells: 'blocked' })?.short ?? '', /will stay here/)
  })

  it('is told apart with no words read: by her, how near she is, and where one’s own words are', () => {
    // These ask for the same, and only how long it has been, what one chose, or how sure it is, is another.
    const same: Readonly<Record<string, string>> = {
      'opening, long': 'opening',
      'sending, long': 'sending',
      'thinks, long': 'thinks',
      unconfirmed: 'refused',
      'unconfirmed, changed': 'refused',
      'offline, promised': 'offline, written',
    }
    const looks = new Map<string, string>()
    for (const { name, yours, told: is } of all) {
      const look = `${is?.is ?? ''} ${is?.near ?? ''} ${yours}`
      const other = looks.get(look)
      if (same[name]) assert.equal(other, same[name], name)
      else assert.equal(other, undefined, `${name} looks as ${other ?? ''}`)
      if (!other) looks.set(look, name)
    }
  })

  it('has a way out of every wait that is long, and of everything that went wrong', () => {
    // Offline there is nothing to press but for what is written; she goes on by herself.
    const itself = new Set(['at rest', 'opening', 'sending', 'thinks', 'offline', 'offline, as she thinks'])
    // One's words changed, there is the field's own Send, and no other.
    itself.add('unconfirmed, changed')
    for (const { name, told: is } of all) assert.equal(is?.ways.length === 0, itself.has(name), name)
  })

  it('says a wait is long only once it is', () => {
    assert.equal(says({ sending: ago(9) })?.name, 'Sending')
    assert.equal(says({ sending: ago(10) })?.words, 'hasn’t got your message yet')
    assert.equal(says({ now: [asked(19), typing] })?.words, 'is thinking')
    const long = { now: [asked(20), typing] }
    assert.deepEqual(seen(says(long)), ['think', 'here', 'Sophia is still thinking', 'tell'])
    assert.deepEqual(says({ ...long, tells: 'does' })?.ways, ['untell'])
    assert.deepEqual(says({ ...long, tells: 'blocked' })?.ways, [])
  })

  it('promises it won’t be there twice only for the very same words', () => {
    assert.match(says({ unsent: { why: 'unconfirmed', same: true } })?.short ?? '', /only get it once/)
    assert.match(says({ unsent: { why: 'unconfirmed', same: false } })?.short ?? '', /may get both/)
  })

  it('is one thing at a time: offline before the rest, and a new try before how the last one ended', () => {
    assert.equal(says({ ...REFUSED, online: false, unreached: true })?.name, 'You’re offline')
    assert.equal(says({ ...REFUSED, sending: ago(1) })?.name, 'Sending')
    // Offline, what got to her is said to have, and what is only written isn't.
    assert.equal(says({ ...THINKS, online: false })?.words, 'but Sophia has your message')
    assert.equal(says({ online: false })?.words, '')
    // What was promised was of words that are there.
    assert.equal(says({ online: false, promised: true })?.words, '')
  })

  it('leaves it to what is under her name where that says it, and says that she answered to whoever was away', () => {
    assert.equal(says({ now: [asked(3), { kind: 'failed', key: 'failed', turnId: 'b' }] }), null)
    assert.equal(says({ away: true })?.words, 'answered while you were away')
  })
})
