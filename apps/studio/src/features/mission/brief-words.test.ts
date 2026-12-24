import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { MissionNotePolicy } from '@sophia/contracts'
import { PILOT, TODAY, WORDS } from './brief-words.ts'

const says = (capture: 'off' | 'automatic', consent: MissionNotePolicy['consent']) =>
  PILOT.policy({ capture, consent } as MissionNotePolicy).text
const note = { textKind: 'sophia_paraphrase', epistemic: 'reported' } as const

describe('the Brief’s words', () => {
  it('are today’s unless the pilot is on', () => {
    assert.equal(WORDS, TODAY)
    assert.equal(TODAY.noted(note, 'You'), 'as reported · Sophia’s paraphrase · You')
  })

  it('on the pilot say who noted it and from whom, and that a guess is one', () => {
    assert.equal(PILOT.noted(note, 'You'), 'Sophia noted it from what you said')
    assert.equal(
      PILOT.noted({ ...note, epistemic: 'inferred' }, 'Lucía'),
      'Sophia noted it from what Lucía said, as a guess',
    )
    assert.equal(PILOT.noted({ ...note, textKind: 'member_text' }, 'Lucía'), 'Lucía wrote it')
  })

  it('on the pilot say whether she takes notes, and of whom', () => {
    assert.equal(says('off', 'accepted'), 'Sophia doesn’t take notes in this project.')
    assert.equal(says('automatic', 'accepted'), 'Sophia takes notes from what you say here.')
  })
})
