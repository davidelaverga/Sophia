// What a decision is told (GUARANTEES.md 14, 15) and the one question it is asked: structured values only, within the
// port's limits, and an answer that is late, wild or absent is no answer.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { FIVE, NOW, project } from '../home/test-support.ts'
import { toCandidates } from '../home/to-candidates.ts'
import { askOrder, placeQuestion } from './ask-order.ts'
import { MAX_CONTEXT_ENTRIES, MAX_CONTEXT_STRING, checkContext } from './port.ts'
import type { DecidePort, Decision, Question } from './port.ts'
import { MAX_SIGNALLED, contextFor, partOfDay } from './signals.ts'
import type { Visit } from './signals.ts'

const VISIT: Visit = { device: 'desk', place: 'home', hour: 9, inCall: false, quota: 'unknown' }
const candidates = toCandidates(FIVE, [project()], NOW, 'simulated').candidates
const many = Array.from({ length: 30 }, (_, n) => ({ ...(candidates[n % 5] as (typeof candidates)[0]), id: `x:${n}` }))

const answering = (choose: (q: Extract<Question, { type: 'choice' }>, n: number) => string): DecidePort => ({
  decide: ({ questions }) => {
    const answers: Record<string, { type: 'choice'; choice: string }> = {}
    questions.forEach((q, n) => {
      if (q.type === 'choice') answers[q.id] = { type: 'choice', choice: choose(q, n) }
    })
    const decision: Decision = { answers, confidence: {}, adapter: 'test', elapsedMs: 0, inputTokens: null }
    return Promise.resolve(decision)
  },
})
const ask = (port: DecidePort, movable = candidates, places = 3) =>
  askOrder({ port, movable, places, visit: VISIT, now: NOW, signal: new AbortController().signal })

describe('the signals a decision sees', () => {
  it('tells the visit and each candidate in kinds, minutes and flags', () => {
    const context = contextFor({ ...VISIT, device: 'phone', hour: 20, inCall: true, quota: 'low' }, candidates, NOW)
    assert.equal(context['visit.device'], 'phone')
    assert.equal(context['visit.part'], 'evening')
    assert.equal(context['visit.inCall'], true)
    assert.equal(context['visit.quota'], 'low')
    assert.equal(context['c0.kind'], 'permission')
    assert.equal(context['c0.waitMin'], 5)
    assert.equal(context['c0.role'], 'editor')
    assert.equal(context['c2.expiresMin'], 20)
    assert.equal(context['c3.role'], null)
    assert.equal(context['c0.live'], false)
  })
  it('carries no word of a card, stays inside the port’s limits, and tells of twelve candidates at most', () => {
    const context = contextFor(VISIT, many, NOW)
    assert.doesNotThrow(() => checkContext(context))
    assert.equal(Object.keys(context).length, 5 + MAX_SIGNALLED * 7)
    assert.ok(Object.keys(context).length <= MAX_CONTEXT_ENTRIES)
    const text = JSON.stringify(contextFor(VISIT, candidates, NOW))
    for (const c of candidates)
      for (const part of c.sentence) assert.ok(part.text.trim().length < 8 || !text.includes(part.text.trim()), c.id)
    for (const value of Object.values(context))
      assert.ok(typeof value !== 'string' || value.length <= MAX_CONTEXT_STRING)
  })
  it('names the part of the day', () => {
    assert.deepEqual([4, 5, 11, 12, 17, 18, 22, 23].map(partOfDay), [
      'night',
      'morning',
      'morning',
      'afternoon',
      'afternoon',
      'evening',
      'evening',
      'night',
    ])
  })
})

describe('the one question', () => {
  it('asks one choice per free place among the ids offered, and returns the picks once each', async () => {
    assert.equal(placeQuestion(2, ['a', 'b']).id, 'place-2')
    const last = await ask(answering((q) => q.choices.at(-1) ?? ''))
    assert.deepEqual(last, [candidates.at(-1)?.id])
    const each = await ask(answering((q, n) => q.choices[n] ?? ''))
    assert.deepEqual(
      each,
      candidates.slice(0, 3).map((c) => c.id),
    )
  })
  it('asks nothing when there is one thing to place or no place for it', async () => {
    let asked = 0
    const counting: DecidePort = {
      decide: () => {
        asked += 1
        return Promise.reject(new Error('never'))
      },
    }
    assert.equal(await ask(counting, candidates.slice(0, 1)), null)
    assert.equal(await ask(counting, candidates, 0), null)
    assert.equal(asked, 0)
  })
  it('13: a decider that never answers, throws, or names what was not offered gives no decision', async () => {
    const never: DecidePort = { decide: () => new Promise<Decision>(() => undefined) }
    const started = Date.now()
    assert.equal(await ask(never), null)
    assert.ok(Date.now() - started < 1_000)
    assert.equal(await ask({ decide: () => Promise.reject(new Error('down')) }), null)
    assert.equal(await ask(answering(() => 'not-offered')), null)
    assert.equal(await ask({ decide: () => Promise.resolve(null as unknown as Decision) }), null)
  })
  it('gives no decision once the caller has gone', async () => {
    const stop = new AbortController()
    stop.abort()
    const port = answering((q) => q.choices[0] ?? '')
    assert.equal(
      await askOrder({ port, movable: candidates, places: 2, visit: VISIT, now: NOW, signal: stop.signal }),
      null,
    )
  })
})
