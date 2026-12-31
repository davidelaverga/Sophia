import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  canSend,
  FIELD_NAME,
  IDLE,
  keyAction,
  lengthOfWords,
  MOST,
  offersPersonal,
  offersTryAgain,
  outShown,
  overBy,
  showsOut,
  SCOPE_LINE,
  statusWords,
  type Phase,
} from './composer-view.ts'

describe('the composer’s words', () => {
  it('names the field and says who sees what is written', () => {
    assert.equal(FIELD_NAME, 'Message Sophia')
    assert.equal(SCOPE_LINE, 'Only you and Sophia see this')
  })

  it('says something for every phase but rest, and a failure keeps the text in words', () => {
    assert.equal(statusWords(IDLE), null)
    assert.equal(statusWords({ kind: 'sending' }), 'Sending…')
    assert.match(statusWords({ kind: 'sent' }) ?? '', /^Sent\./)
    assert.match(statusWords({ kind: 'failed', why: 'unsent' }) ?? '', /still here/)
    assert.match(statusWords({ kind: 'failed', why: 'unconfirmed' }) ?? '', /may have been sent/)
    assert.match(statusWords({ kind: 'failed', why: 'unconfirmed' }) ?? '', /same key/)
    assert.match(statusWords({ kind: 'failed', why: 'erased' }) ?? '', /erased/)
    assert.match(statusWords({ kind: 'waiting' }) ?? '', /Another tab/)
  })

  it('offers Try again after a failure that can be tried again, and Personal after a send', () => {
    assert.equal(offersTryAgain({ kind: 'failed', why: 'unsent' }), true)
    assert.equal(offersTryAgain({ kind: 'failed', why: 'unconfirmed' }), true)
    assert.equal(offersTryAgain({ kind: 'failed', why: 'erased' }), false)
    assert.equal(offersTryAgain(IDLE), false)
    assert.equal(offersPersonal({ kind: 'sent' }), true)
    assert.equal(offersPersonal(IDLE), false)
  })

  it('keeps the words that went out in sight while they go and once received, and not when they came back', () => {
    assert.equal(showsOut({ kind: 'sending' }), true)
    assert.equal(showsOut({ kind: 'sent' }), true)
    assert.equal(showsOut(IDLE), false, 'typing again lets them go')
    assert.equal(showsOut({ kind: 'waiting' }), false)
    for (const why of ['unsent', 'unconfirmed', 'erased'] as const) {
      assert.equal(showsOut({ kind: 'failed', why }), false, `${why}: the words are back in the field, not shown twice`)
    }
  })
})

const ready = (text: string, phase: Phase = IDLE, epoch: number | null = 3) =>
  canSend({ epoch: epoch ?? undefined, text, phase })

describe('the words that went out', () => {
  const out = { text: 'What is still open?', epoch: 3 }

  it('are shown while they go and once received, in the epoch they were written in', () => {
    assert.equal(outShown(out, { kind: 'sending' }, 3), 'What is still open?')
    assert.equal(outShown(out, { kind: 'sent' }, 3), 'What is still open?')
    assert.equal(outShown(null, { kind: 'sent' }, 3), null)
    assert.equal(outShown(out, IDLE, 3), null)
  })

  it('are not shown once the personal space was erased: a later epoch hides them, sent or still going', () => {
    assert.equal(outShown(out, { kind: 'sent' }, 4), null)
    assert.equal(outShown(out, { kind: 'sending' }, 4), null)
  })
})

describe('when Send can go', () => {
  it('needs words, not only spaces', () => {
    assert.equal(ready('Hello'), true)
    assert.equal(ready(''), false)
    assert.equal(ready('  \n '), false)
  })

  it('waits for the epoch and for a message on its way', () => {
    assert.equal(ready('Hello', IDLE, null), false)
    assert.equal(ready('Hello', { kind: 'sending' }), false)
    assert.equal(ready('Hello', { kind: 'failed', why: 'unsent' }), true)
    assert.equal(ready('Hello', { kind: 'sent' }), true)
  })

  it('does not go past the most one message holds, counting characters and not the spaces around them', () => {
    assert.equal(ready('a'.repeat(MOST)), true)
    assert.equal(ready(`  ${'a'.repeat(MOST)}  `), true)
    assert.equal(ready('a'.repeat(MOST + 1)), false)
    assert.equal(overBy('a'.repeat(MOST + 5)), 5)
    assert.equal(overBy('short'), 0)
    assert.equal(lengthOfWords('😀😀'), 2)
  })
})

describe('the field’s keys', () => {
  it('Enter sends, Shift+Enter is a new line, other keys are the field’s own', () => {
    assert.equal(keyAction('Enter', false, false), 'send')
    assert.equal(keyAction('Enter', true, false), 'newline')
    assert.equal(keyAction('a', false, false), 'none')
  })

  it('leaves Enter to the input method while composing', () => {
    assert.equal(keyAction('Enter', false, true), 'none')
  })
})
