import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { IDLE, isSending, pillIsBusy, pillIsDisabled, pressReducer } from './press-state.ts'
import type { PressEvent, PressState } from './press-state.ts'

const run = (events: PressEvent[], from: PressState = IDLE) => events.reduce(pressReducer, from)
const press = (action: 'markSeen' | 'openRecord' = 'markSeen', by: string | null = 'a'): PressEvent => ({
  type: 'press',
  action,
  by,
})

describe('the press state machine', () => {
  it('goes idle, sending, done', () => {
    assert.deepEqual(run([press()]), { phase: 'sending', action: 'markSeen', by: 'a' })
    assert.deepEqual(run([press(), { type: 'succeeded', words: 'Marked as seen.' }]), {
      phase: 'done',
      action: 'markSeen',
      words: 'Marked as seen.',
    })
  })

  it('goes idle, sending, refused, with the refusal in words', () => {
    assert.deepEqual(run([press(), { type: 'refused', words: 'Not allowed.' }]), {
      phase: 'refused',
      action: 'markSeen',
      words: 'Not allowed.',
    })
  })

  it('takes the same press again after a refusal, and after a result (retry)', () => {
    const refused = run([press(), { type: 'refused', words: 'No.' }])
    assert.equal(pressReducer(refused, press()).phase, 'sending')
    const done = run([press(), { type: 'succeeded', words: 'Yes.' }])
    assert.equal(pressReducer(done, press('openRecord', 'b')).phase, 'sending')
  })

  it('does not send twice: a press while sending changes nothing', () => {
    const sending = run([press()])
    assert.equal(pressReducer(sending, press('openRecord', 'b')), sending)
  })

  it('has no answer without a press: an answer at rest or after an answer is dropped', () => {
    assert.equal(pressReducer(IDLE, { type: 'succeeded', words: 'x' }), IDLE)
    const done = run([press(), { type: 'succeeded', words: 'x' }])
    assert.equal(pressReducer(done, { type: 'refused', words: 'late' }), done)
  })

  it('keeps nothing of the earlier result when a retry starts', () => {
    const retry = run([press(), { type: 'refused', words: 'No.' }, press()])
    assert.deepEqual(retry, { phase: 'sending', action: 'markSeen', by: 'a' })
  })

  it('shows only the pressed pill busy, and every pill disabled, while sending', () => {
    const sending = run([press('markSeen', 'a')])
    assert.equal(isSending(sending), true)
    assert.equal(pillIsBusy(sending, 'a'), true)
    assert.equal(pillIsBusy(sending, 'b'), false)
    assert.equal(pillIsDisabled(sending), true)
    for (const state of [IDLE, run([press(), { type: 'refused', words: 'No.' }])]) {
      assert.equal(pillIsBusy(state, 'a'), false)
      assert.equal(pillIsDisabled(state), false)
    }
  })
})
