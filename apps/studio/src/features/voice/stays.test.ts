import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { MissionEntry } from '@sophia/contracts'
import { heardNext, notedFrom, notesOf, passedFrom, staysLabel, staysLine, UNHEARD } from './stays.ts'

const entry = (over: Partial<MissionEntry>): MissionEntry => ({
  id: 'n1',
  kind: 'observation',
  epistemic: 'reported',
  state: 'current',
  text: 'Ship the checklist on Monday',
  textKind: 'sophia_paraphrase',
  authoredBy: 'sophia',
  actorId: 'me',
  origin: 'voice',
  exchangeId: 'x1',
  inputEpoch: 1,
  relatedEntryId: null,
  supersedesEntryId: null,
  supersededById: null,
  goalId: null,
  decisionId: null,
  sourceId: 's1',
  sha256: null,
  ledgerRevision: 1,
  observedAt: '2026-12-24T10:00:00.000Z',
  recordedAt: '2026-12-24T10:00:00.000Z',
  changedAt: null,
  ...over,
})

describe('what stays of what one says to Sophia', () => {
  it('has notes on only where the project lets her and they said she may', () => {
    assert.equal(notesOf({ capture: 'automatic', consent: 'accepted' }), 'on')
    assert.equal(notesOf({ capture: 'automatic', consent: 'declined' }), 'off')
    assert.equal(notesOf({ capture: 'automatic', consent: 'unset' }), 'unasked')
    assert.equal(notesOf({ capture: 'off', consent: 'accepted' }), 'never')
  })

  it('never says notes are on for whoever hasn’t said she may', () => {
    for (const notes of ['off', 'unasked', 'never'] as const) assert.equal(staysLabel(notes, 0), 'Notes off')
    assert.equal(staysLabel('on', 0), 'Notes on')
    assert.equal(staysLabel('on', 1), '1 note')
    // Taken before they turned them off, it is still there to be forgotten.
    assert.equal(staysLabel('off', 2), '2 notes')
  })

  it('keeps the conversations she heard them in, until another call', () => {
    const one = heardNext(UNHEARD, 100, 'x1')
    assert.deepEqual(one, { since: 100, exchanges: ['x1'] })
    assert.equal(heardNext(one, 100, 'x1'), one)
    assert.equal(heardNext(one, 100, null), one)
    // Out of the call it is the one that is over.
    assert.equal(heardNext(one, null, null), one)
    assert.deepEqual(heardNext(one, 100, 'x2').exchanges, ['x1', 'x2'])
    assert.deepEqual(heardNext(one, 200, null), { since: 200, exchanges: [] })
  })

  it('counts only what she wrote from this person’s own words, there and still standing', () => {
    const heard = { since: 100, exchanges: ['x1'] }
    const all = [
      entry({ id: 'mine' }),
      entry({ id: 'theirs', actorId: 'marco' }),
      entry({ id: 'before', exchangeId: 'x0' }),
      entry({ id: 'own', authoredBy: 'member', exchangeId: null, origin: 'studio' }),
      entry({ id: 'gone', state: 'withdrawn', text: null }),
      entry({ id: 'last', recordedAt: '2026-12-24T10:05:00.000Z' }),
    ]
    assert.deepEqual(
      notedFrom(all, 'me', heard).map((n) => n.id),
      ['last', 'mine'],
    )
  })

  it('says whom she heard before when she was passed to this person, and only then', () => {
    const marco = { who: 'marco', name: 'Marco', mine: false, open: true }
    const mine = { who: 'me', name: 'Mara', mine: true, open: true }
    assert.equal(passedFrom(marco, mine), 'Marco')
    // They let her hear them themselves: nobody had her.
    assert.equal(passedFrom({ who: null, name: '', mine: false, open: false }, mine), null)
    // She isn't in the conversation, or it is somebody else she hears.
    assert.equal(passedFrom(marco, { ...mine, open: false }), null)
    assert.equal(passedFrom(marco, { ...marco, who: 'ana', name: 'Ana' }), null)
    assert.equal(passedFrom(mine, mine), null)
  })

  it('says on the board how many she took, and after the call that she took none', () => {
    const heard = { since: 100, exchanges: ['x1'] }
    assert.equal(staysLine(1, heard, true), 'Sophia took 1 note from what you said')
    assert.equal(staysLine(2, heard, false), 'Sophia took 2 notes from what you said')
    assert.equal(staysLine(0, heard, true), null)
    assert.equal(staysLine(0, heard, false), 'Sophia took no notes from what you said')
    // She never heard them: there is nothing to say of it.
    assert.equal(staysLine(0, UNHEARD, false), null)
  })
})
