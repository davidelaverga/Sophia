import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { guestWaited, needNote, needsLabel, needsOrder, untilWords, type Need } from './needs-you.ts'

const NOW = new Date('2026-10-11T10:00:00Z')
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString()
const need = (id: string, over: Partial<Need> = {}): Need => ({
  id,
  kind: 'review',
  title: `About ${id}`,
  project: 'Launch plan',
  expiresAt: null,
  detail: null,
  ...over,
})

describe('what needs you on Home', () => {
  it('orders the expiring first, soonest first, then the rest as given', () => {
    const needs = [
      need('r'),
      need('p', { expiresAt: at(90) }),
      need('g', { detail: 'Waiting 2 min' }),
      need('d', { expiresAt: at(20) }),
    ]
    assert.deepEqual(
      needsOrder(needs).map((n) => n.id),
      ['d', 'p', 'r', 'g'],
    )
  })

  it('says where and when: minutes within the hour (soon), hours in the day, days; expired, late', () => {
    assert.deepEqual(needNote(need('d', { expiresAt: at(20) }), NOW), {
      text: 'Launch plan · expires in 20 min',
      tone: 'soon',
    })
    assert.deepEqual(needNote(need('p', { expiresAt: at(130) }), NOW), {
      text: 'Launch plan · expires in 2 h',
      tone: 'quiet',
    })
    assert.equal(untilWords(NOW.getTime() + 3 * 24 * 3_600_000, NOW.getTime()), 'in 3 days')
    assert.equal(untilWords(NOW.getTime() + 30 * 3_600_000, NOW.getTime()), 'in 30 h') // hours to 47: never «1 days»
    assert.equal(untilWords(NOW.getTime() + 50 * 3_600_000, NOW.getTime()), 'in 2 days')
    // Under a minute, «in a moment», as time-words' inTime says it; a minute and on, minutes (Codex on #237).
    assert.equal(untilWords(NOW.getTime() + 30_000, NOW.getTime()), 'in a moment')
    assert.equal(untilWords(NOW.getTime() + 59_999, NOW.getTime()), 'in a moment')
    assert.equal(untilWords(NOW.getTime() + 60_000, NOW.getTime()), 'in 1 min')
    assert.deepEqual(needNote(need('x', { expiresAt: at(-1) }), NOW), { text: 'Launch plan · expired', tone: 'late' })
  })

  it('keeps a detail where nothing expires; Sophia’s own reply names no project', () => {
    assert.deepEqual(needNote(need('g', { detail: 'Waiting 2 min' }), NOW), {
      text: 'Launch plan · Waiting 2 min',
      tone: 'quiet',
    })
    assert.deepEqual(needNote(need('s', { kind: 'reply', project: null, detail: 'Yesterday' }), NOW), {
      text: 'Yesterday',
      tone: 'quiet',
    })
  })

  it('counts them', () => {
    assert.deepEqual([0, 1, 3].map(needsLabel), [
      'Nothing needs you right now',
      '1 thing needs you',
      '3 things need you',
    ])
  })
})

describe('a guest’s wait on Home, as the room’s door says it (guest-wait-one-word.md)', () => {
  const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString()

  it('says «Just now» under a minute, then how long, never the service’s clamped «1 min»', () => {
    assert.equal(guestWaited(ago(20_000), NOW.getTime()), 'Just now')
    assert.equal(guestWaited(ago(59_999), NOW.getTime()), 'Just now')
    assert.equal(guestWaited(ago(60_000), NOW.getTime()), 'Waiting 1 min')
    assert.equal(guestWaited(ago(12 * 60_000 + 5_000), NOW.getTime()), 'Waiting 12 min')
    assert.equal(guestWaited('not a time', NOW.getTime()), null)
  })

  it('takes the knock over the service’s words for a guest only', () => {
    const guest = need('g', { kind: 'guest', detail: 'Waiting 1 min', since: ago(20_000) })
    assert.deepEqual(needNote(guest, NOW), { text: 'Launch plan · Just now', tone: 'quiet' })
    const asked = need('p', { kind: 'permission', detail: 'Asked 10 min ago', since: ago(20_000) })
    assert.equal(needNote(asked, NOW).text, 'Launch plan · Asked 10 min ago')
    // A knock time that isn't one leaves the service's words.
    const odd = need('h', { kind: 'guest', detail: 'Waiting 3 min', since: 'soon' })
    assert.equal(needNote(odd, NOW).text, 'Launch plan · Waiting 3 min')
  })
})
