import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Question } from '../port.ts'
import { UnknownQuestionError, replayed } from './replayed.ts'
import { UnsupportedQuestionError, bestChoice, rulesAdapter } from './rules-adapter.ts'

const signal = new AbortController().signal
const choice = (id: string, choices: string[]): Question => ({ type: 'choice', id, prompt: 'Which first?', choices })

describe('the rules adapter', () => {
  it('answers candidate ids with the first offered, since callers offer them in the rules order', async () => {
    // A hard reply first and the sooner of two decisions before the other: only the caller's rules order knows that.
    const d = await rulesAdapter.decide({
      questions: [choice('q', ['reply:hard', 'decision:soon', 'decision:plain', 'approval-wanted:3'])],
      context: {},
      signal,
    })
    assert.deepEqual(d.answers['q'], { type: 'choice', choice: 'reply:hard' })
    assert.equal(d.adapter, 'rules')
    assert.equal(d.confidence['q'], null)
  })
  it('answers bare kinds by the default kind order, first offered on a tie, the same every time', async () => {
    assert.equal(bestChoice(['reply', 'decision', 'approval-wanted']), 'approval-wanted')
    assert.equal(bestChoice(['mention', 'guest:y', 'guest:z']), 'guest:y')
    const input = { questions: [choice('q', ['mention', 'guest', 'reply'])], context: {}, signal }
    assert.deepEqual((await rulesAdapter.decide(input)).answers, (await rulesAdapter.decide(input)).answers)
    assert.deepEqual((await rulesAdapter.decide(input)).answers['q'], { type: 'choice', choice: 'guest' })
  })
  it('ranks an unknown bare kind last and has no best of nothing', () => {
    assert.equal(bestChoice(['mystery', 'room-live']), 'room-live')
    assert.equal(bestChoice([]), null)
  })
  it('refuses a question that is not a choice', async () => {
    await assert.rejects(
      rulesAdapter.decide({ questions: [{ type: 'predicate', id: 'p', statement: 's' }], context: {}, signal }),
      UnsupportedQuestionError,
    )
  })
})

describe('the replayed adapter', () => {
  it('returns the recorded answers for the questions asked', async () => {
    const port = replayed({ a: { type: 'choice', choice: 'x' }, b: { type: 'score', score: 3 } }, { adapter: 'tape' })
    const d = await port.decide({ questions: [choice('a', ['x', 'y'])], context: {}, signal })
    assert.deepEqual(d.answers, { a: { type: 'choice', choice: 'x' } })
    assert.equal(d.adapter, 'tape')
  })
  it('throws for a question id it never recorded, including inherited names', async () => {
    const port = replayed({ a: { type: 'choice', choice: 'x' } })
    await assert.rejects(port.decide({ questions: [choice('zzz', ['x'])], context: {}, signal }), UnknownQuestionError)
    await assert.rejects(
      port.decide({ questions: [choice('toString', ['x'])], context: {}, signal }),
      UnknownQuestionError,
    )
  })
})
