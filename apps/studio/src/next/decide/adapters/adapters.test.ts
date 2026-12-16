import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Question } from '../port.ts'
import { UnknownQuestionError, replayed } from './replayed.ts'
import { UnsupportedQuestionError, bestChoice, rulesAdapter } from './rules-adapter.ts'

const signal = new AbortController().signal
const choice = (id: string, choices: string[]): Question => ({ type: 'choice', id, prompt: 'Which first?', choices })

describe('the rules adapter', () => {
  it('answers a choice by the default kind order', async () => {
    const d = await rulesAdapter.decide({
      questions: [choice('q', ['reply:1', 'decision:2', 'approval-wanted:3'])],
      context: {},
      signal,
    })
    assert.deepEqual(d.answers['q'], { type: 'choice', choice: 'approval-wanted:3' })
    assert.equal(d.adapter, 'rules')
    assert.equal(d.confidence['q'], null)
  })
  it('takes the first offered on a tie, and the same answer every time', async () => {
    assert.equal(bestChoice(['decision:b', 'decision:a']), 'decision:b')
    const input = { questions: [choice('q', ['mention:x', 'guest:y', 'guest:z'])], context: {}, signal }
    assert.deepEqual((await rulesAdapter.decide(input)).answers, (await rulesAdapter.decide(input)).answers)
    assert.deepEqual((await rulesAdapter.decide(input)).answers['q'], { type: 'choice', choice: 'guest:y' })
  })
  it('ranks an unknown kind last and has no best of nothing', () => {
    assert.equal(bestChoice(['mystery:1', 'room-live:2']), 'room-live:2')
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
