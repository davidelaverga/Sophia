// A candidate as Home's board has it (board-view.ts): what is asked, where, until when; and its receipt.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { askedOf, PRIVATE, receiptOf, waitsOf } from './board-view.ts'
import type { Candidate } from './candidates.ts'

const candidate = (more: Partial<Candidate> = {}): Candidate => ({
  id: 'decision:1',
  kind: 'decision',
  ref: { projectId: 'p1', recordId: '1', view: 'work' },
  scope: { kind: 'project', title: 'Onboarding pilot', sharedWith: 3 },
  sentence: [{ text: 'Marco asks: ' }, { text: '“Send it, or wait?”', strong: true }],
  weight: 'action',
  state: { tone: 'stop', words: 'Expires in 20 min' },
  evidence: [],
  actions: [],
  signals: { expiresAt: '2026-12-23T10:20:00Z', waitingSince: null, blocksOthers: false, mine: true },
  source: 'simulated',
  ...more,
})

describe('what waits, on Home’s board', () => {
  it('says what is asked, and not who asks', () => {
    assert.equal(askedOf(candidate()), 'Send it, or wait?')
    assert.equal(askedOf({ sentence: [{ text: 'Ana Ruiz is in the lobby ' }] }), 'Ana Ruiz is in the lobby')
  })

  it('has where it is, whose project, and until when', () => {
    const { where, about, until, state, hers, isNew } = waitsOf(candidate(), true)
    assert.deepEqual([where, about, until], ['Onboarding pilot', 'p1', '2026-12-23T10:20:00Z'])
    assert.deepEqual(state, { tone: 'stop', words: 'Expires in 20 min' })
    assert.deepEqual([hers, isNew], [false, true])
  })

  it('says of what only the person sees that only they do, and that a reply is Sophia’s', () => {
    const own = candidate({
      kind: 'reply',
      scope: { kind: 'private' },
      ref: { projectId: null, recordId: '1', view: 'studio' },
      state: null,
    })
    const { where, about, hers, state } = waitsOf(own, false)
    assert.deepEqual([where, about, hers, state], [PRIVATE, null, true, null])
  })

  it('keeps what was done as its receipt, with no full stop', () => {
    assert.deepEqual(receiptOf(candidate(), 'Send it.'), {
      id: 'decision:1',
      words: 'Send it, or wait?',
      done: 'Send it',
    })
  })
})
