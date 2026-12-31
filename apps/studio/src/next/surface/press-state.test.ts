import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { IDLE, isLeaving, isSending, pillIsBusy, pillIsDisabled, pillRetries, pressReducer } from './press-state.ts'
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
      by: 'a',
      words: 'Marked as seen.',
      leaves: false,
    })
  })

  it('a press that settled its card leaves: the card says so, every pill waits, and nothing else leaves', () => {
    const settled = run([press(), { type: 'succeeded', words: 'Marked as seen.', leaves: true }])
    assert.equal(isLeaving(settled), true)
    for (const state of [
      IDLE,
      run([press()]),
      run([press(), { type: 'succeeded', words: 'Opened.' }]),
      run([press(), { type: 'refused', words: 'No.', again: true }]),
    ]) {
      assert.equal(isLeaving(state), false, state.phase)
    }
  })

  it('offers the press again on the pill that was pressed, only where the refusal says it may be made again', () => {
    const again = run([press('markSeen', 'a'), { type: 'refused', words: 'Could not tell.', again: true }])
    assert.equal(pillRetries(again, 'a'), true)
    assert.equal(pillRetries(again, 'b'), false, 'the other pill keeps its own words')
    const final = run([press('markSeen', 'a'), { type: 'refused', words: 'Not allowed.' }])
    assert.equal(pillRetries(final, 'a'), false, 'a refusal that would be the same again offers nothing')
    assert.equal(pillRetries(run([press('markSeen', 'a')]), 'a'), false)
    assert.equal(pillRetries(IDLE, 'a'), false)
    const host = run([press('markSeen', null), { type: 'refused', words: 'No larger view.', again: true }])
    assert.equal(pillRetries(host, 'a'), false, 'a refusal no pill asked for is on no pill')
  })

  it('goes idle, sending, refused, with the refusal in words', () => {
    assert.deepEqual(run([press(), { type: 'refused', words: 'Not allowed.' }]), {
      phase: 'refused',
      action: 'markSeen',
      by: 'a',
      words: 'Not allowed.',
      again: false,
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
