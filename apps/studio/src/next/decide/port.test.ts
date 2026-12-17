import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { replayed } from './adapters/replayed.ts'
import {
  ContextError,
  DEADLINE_MS,
  FALLBACK_ADAPTER,
  guarded,
  type DecidePort,
  type Decision,
  type Question,
  type Timers,
} from './port.ts'

// Offered in the rules order, as callers offer them: the rules adapter answers the first.
const choices = ['approval-wanted:3', 'decision:2', 'reply:1']
const q: Question = { type: 'choice', id: 'q', prompt: 'Which first?', choices }
const RULES_PICK = { type: 'choice', choice: 'approval-wanted:3' }

/** A clock and timers that only move when the test says so: nothing here really waits. */
function fakeClock() {
  let time = 0
  let next = 0
  const pending = new Map<number, { at: number; fn: () => void }>()
  const timers: Timers = {
    set(fn, ms) {
      next += 1
      pending.set(next, { at: time + ms, fn })
      return next
    },
    clear(handle) {
      pending.delete(handle)
    },
  }
  return {
    timers,
    now: () => time,
    pending: () => pending.size,
    advance(ms: number) {
      time += ms
      for (const [key, t] of pending) {
        if (t.at <= time) {
          pending.delete(key)
          t.fn()
        }
      }
    },
  }
}

const decision = (answer: unknown, confidence: number | null = null): Decision => ({
  answers: { q: answer as Decision['answers'][string] },
  confidence: { q: confidence },
  adapter: 'fake',
  elapsedMs: 1,
  inputTokens: null,
})
/** Lets every queued promise callback run (the guard calls its adapter on a later turn). */
const tick = () => new Promise<void>((resolve) => setImmediate(resolve))
const answering = (d: Decision): DecidePort => ({ decide: () => Promise.resolve(d) })
const run = (port: DecidePort, questions: readonly Question[] = [q], context = {}) =>
  port.decide({ questions, context, signal: new AbortController().signal })

function setup(adapter: DecidePort, options: Parameters<typeof guarded>[1] = {}) {
  const clock = fakeClock()
  return { clock, port: guarded(adapter, { ...clock, name: 'fake', ...options }) }
}

describe('guarded: the deadline', () => {
  it('is 400 ms', () => {
    assert.equal(DEADLINE_MS, 400)
  })
  it('cuts an adapter that never answers at the deadline and lets the rules order stand', async () => {
    let aborted = false
    const never: DecidePort = {
      decide: (input) => {
        input.signal.addEventListener('abort', () => {
          aborted = true
        })
        return new Promise(() => undefined)
      },
    }
    const { clock, port } = setup(never)
    const pending = run(port)
    await tick()
    clock.advance(399)
    await tick()
    assert.equal(port.log().length, 0) // not cut one millisecond early
    assert.equal(aborted, false)
    clock.advance(1)
    const d = await pending
    assert.deepEqual(d.answers['q'], RULES_PICK)
    assert.equal(d.elapsedMs, 400)
    assert.equal(aborted, true)
    assert.deepEqual(
      port.log().map((e) => [e.fellBack, e.reason, e.elapsedMs]),
      [[true, 'timeout', 400]],
    )
  })
  it('discards an answer that comes after the cut', async () => {
    const late: { send: (d: Decision) => void } = { send: () => undefined }
    let called = false
    const slow: DecidePort = {
      decide: () =>
        new Promise((resolve) => {
          called = true
          late.send = resolve
        }),
    }
    const { clock, port } = setup(slow)
    let sent = false
    const pending = run(port)
    await tick() // the adapter is called on a later turn; without this there is nobody to send to
    clock.advance(400)
    late.send = ((send) => (d: Decision) => {
      sent = true
      send(d)
    })(late.send)
    late.send(decision({ type: 'choice', choice: 'reply:1' }))
    await tick()
    assert.equal(called, true)
    assert.equal(sent, true)
    assert.deepEqual((await pending).answers['q'], RULES_PICK)
    assert.deepEqual(
      port.log().map((e) => [e.fellBack, e.reason]),
      [[true, 'timeout']],
    )
  })
  it('honours a deadline set for tests and clears its timer after an answer in time', async () => {
    const { clock, port } = setup(answering(decision({ type: 'choice', choice: 'reply:1' })), { deadlineMs: 50 })
    const d = await run(port)
    assert.deepEqual(d.answers['q'], { type: 'choice', choice: 'reply:1' })
    assert.equal(clock.pending(), 0)
    assert.deepEqual(
      port.log().map((e) => [e.adapter, e.fellBack, e.reason]),
      [['fake', false, null]],
    )
  })
})

describe('guarded: fallback to the rules order, logged', () => {
  it('falls back when the adapter throws', async () => {
    const { port } = setup({ decide: () => Promise.reject(new Error('boom')) })
    assert.deepEqual((await run(port)).answers['q'], RULES_PICK)
    assert.deepEqual(
      port.log().map((e) => [e.fellBack, e.reason]),
      [[true, 'error']],
    )
  })
  it('falls back when the adapter throws synchronously', async () => {
    const { port } = setup({
      decide: () => {
        throw new Error('sync')
      },
    })
    assert.deepEqual((await run(port)).answers['q'], RULES_PICK)
    assert.equal(port.log()[0]?.reason, 'error')
  })
  it('falls back on a choice that was not offered', async () => {
    const { port } = setup(answering(decision({ type: 'choice', choice: 'invented:9' })))
    assert.deepEqual((await run(port)).answers['q'], RULES_PICK)
    assert.deepEqual(
      port.log().map((e) => [e.fellBack, e.reason]),
      [[true, 'out-of-choice']],
    )
  })
  it('falls back on an answer of the wrong type or none at all', async () => {
    const wrong = setup(answering(decision({ type: 'score', score: 1 })))
    assert.deepEqual((await run(wrong.port)).answers['q'], RULES_PICK)
    assert.equal(wrong.port.log()[0]?.reason, 'invalid-answer')
    const none = setup(answering({ ...decision(null), answers: {} }))
    await run(none.port)
    assert.equal(none.port.log()[0]?.reason, 'invalid-answer')
  })
  it('falls back on a predicate probability outside 0..1, and on NaN', async () => {
    const pq: Question = { type: 'predicate', id: 'q', statement: 'Is it so?' }
    for (const probability of [1.01, -0.1, Number.NaN]) {
      // The rules have no opinion on a predicate, so the question goes unanswered; the call still resolves and is logged.
      const { port } = setup(answering(decision({ type: 'predicate', probability })))
      const d = await run(port, [pq])
      assert.deepEqual(d.answers, {})
      assert.equal(d.adapter, FALLBACK_ADAPTER)
      assert.deepEqual(
        port.log().map((e) => [e.fellBack, e.reason, e.answers]),
        [[true, 'out-of-range', {}]],
      )
    }
    const fallback = replayed({ q: { type: 'predicate', probability: 0.5 } })
    const edge = setup(answering(decision({ type: 'predicate', probability: 1 })), { fallback })
    assert.equal((await run(edge.port, [pq])).answers['q']?.type, 'predicate')
    assert.equal(edge.port.log()[0]?.fellBack, false)
    const bad = setup(answering(decision({ type: 'predicate', probability: 1.01 })), { fallback })
    assert.deepEqual((await run(bad.port, [pq])).answers['q'], { type: 'predicate', probability: 0.5 })
    assert.equal(bad.port.log()[0]?.reason, 'out-of-range')
  })
  it('falls back on a score outside min..max and keeps the ends', async () => {
    const sq: Question = { type: 'score', id: 'q', prompt: 'How much?', min: 1, max: 5 }
    const fallback = replayed({ q: { type: 'score', score: 3 } })
    const results: unknown[] = []
    for (const score of [0.9, 5.1, 1, 5]) {
      const { port } = setup(answering(decision({ type: 'score', score })), { fallback })
      results.push([(await run(port, [sq])).answers['q'], port.log()[0]?.fellBack])
    }
    assert.deepEqual(results, [
      [{ type: 'score', score: 3 }, true],
      [{ type: 'score', score: 3 }, true],
      [{ type: 'score', score: 1 }, false],
      [{ type: 'score', score: 5 }, false],
    ])
  })
  it('falls back when stated confidence is under the threshold, and not when none is stated', async () => {
    const answer = { type: 'choice', choice: 'reply:1' }
    const low = setup(answering(decision(answer, 0.4)), { minConfidence: 0.5 })
    assert.deepEqual((await run(low.port)).answers['q'], RULES_PICK)
    assert.equal(low.port.log()[0]?.reason, 'low-confidence')
    const enough = setup(answering(decision(answer, 0.5)), { minConfidence: 0.5 })
    assert.deepEqual((await run(enough.port)).answers['q'], answer)
    const silent = setup(answering(decision(answer, null)), { minConfidence: 0.5 })
    assert.deepEqual((await run(silent.port)).answers['q'], answer)
  })
  it('falls back on a stated confidence that is not a number from 0 to 1', async () => {
    const answer = { type: 'choice', choice: 'reply:1' }
    for (const bad of ['0.1', 1.5, -0.1, Number.NaN]) {
      const { port } = setup(answering(decision(answer, bad as number)))
      const d = await run(port)
      assert.deepEqual(d.answers['q'], RULES_PICK)
      assert.equal(d.confidence['q'], null)
      assert.equal(port.log()[0]?.reason, 'invalid-answer')
    }
  })
  it('names the adapter from the options when its decision does not, and drops a malformed token count', async () => {
    const bare = { answers: { q: { type: 'choice', choice: 'reply:1' } }, confidence: { q: null }, inputTokens: 'many' }
    const { port } = setup(answering(bare as unknown as Decision), { name: 'unnamed-model' })
    const d = await run(port)
    assert.equal(d.adapter, 'unnamed-model')
    assert.equal(d.inputTokens, null)
    assert.equal(port.log()[0]?.adapter, 'unnamed-model')
  })
  it('falls back when the caller has already aborted, without calling the adapter', async () => {
    let called = false
    const { port } = setup({
      decide: () => {
        called = true
        return Promise.resolve(decision({ type: 'choice', choice: 'reply:1' }))
      },
    })
    const controller = new AbortController()
    controller.abort()
    await port.decide({ questions: [q], context: {}, signal: controller.signal })
    assert.equal(called, false)
    assert.equal(port.log()[0]?.reason, 'aborted')
  })
  it('falls back when the adapter resolves something that is not a decision', async () => {
    for (const junk of [null, {}, { answers: null }, { answers: {} }, 'text']) {
      const { port } = setup({ decide: () => Promise.resolve(junk as unknown as Decision) })
      assert.deepEqual((await run(port)).answers['q'], RULES_PICK)
      assert.deepEqual(
        port.log().map((e) => [e.fellBack, e.reason]),
        [[true, 'invalid-answer']],
      )
    }
  })
  it('logs a timeout on a predicate the rules cannot answer, and resolves with no answer', async () => {
    const pq: Question = { type: 'predicate', id: 'follow-up', statement: 'Offer a follow-up?' }
    const { clock, port } = setup({ decide: () => new Promise(() => undefined) })
    const pending = run(port, [pq])
    await tick()
    clock.advance(400)
    assert.deepEqual((await pending).answers, {})
    assert.deepEqual(
      port.log().map((e) => [e.fellBack, e.reason]),
      [[true, 'timeout']],
    )
  })
  it('keeps the fallback answers it can get when one question has none', async () => {
    const pq: Question = { type: 'predicate', id: 'p', statement: 'Is it so?' }
    const { port } = setup({ decide: () => Promise.reject(new Error('boom')) })
    const d = await run(port, [q, pq])
    assert.deepEqual(d.answers, { q: RULES_PICK })
    assert.deepEqual(d.confidence, { q: null, p: null })
  })
  it('does not pass on a fallback answer that was not offered, or a fallback that throws', async () => {
    const invented = setup(answering(decision({ type: 'choice', choice: 'invented:9' })), {
      fallback: answering(decision({ type: 'choice', choice: 'also-invented:1' })),
    })
    assert.deepEqual((await run(invented.port)).answers, {})
    const none: Question = { type: 'choice', id: 'q', prompt: 'Which first?', choices: [] }
    const empty = setup({ decide: () => Promise.reject(new Error('boom')) })
    assert.deepEqual((await run(empty.port, [none])).answers, {})
    assert.equal(empty.port.log()[0]?.reason, 'error')
  })
  it('does not wait for a fallback that stalls: its question goes unanswered at the deadline, and the call is logged', async () => {
    const stalled: DecidePort = { decide: () => new Promise(() => undefined) }
    const { clock, port } = setup({ decide: () => Promise.reject(new Error('boom')) }, { fallback: stalled })
    const pending = run(port)
    await tick()
    clock.advance(399)
    await tick()
    assert.equal(port.log().length, 0)
    clock.advance(1)
    assert.deepEqual((await pending).answers, {})
    assert.equal(clock.pending(), 0)
    assert.deepEqual(
      port.log().map((e) => [e.fellBack, e.reason, e.answers]),
      [[true, 'error', {}]],
    )
  })
  it('gives the fallback only the time left, so the whole call keeps one deadline', async () => {
    let calls = 0
    const stallsLate: DecidePort = {
      decide: () => {
        calls += 1
        return new Promise(() => undefined)
      },
    }
    const { clock, port } = setup(
      { decide: () => new Promise((_, reject) => clock.timers.set(() => reject(new Error('late boom')), 300)) },
      { fallback: stallsLate },
    )
    const pending = run(port)
    await tick()
    clock.advance(300) // the adapter fails at 300 ms
    await tick()
    assert.equal(calls, 1)
    clock.advance(99)
    await tick()
    assert.equal(port.log().length, 0)
    clock.advance(1) // 400 ms in all: the fallback is cut here, not at 700
    assert.deepEqual((await pending).answers, {})
    assert.deepEqual(
      port.log().map((e) => [e.fellBack, e.reason, e.elapsedMs]),
      [[true, 'error', 400]],
    )
  })
  it('does not wait for a stalled fallback after the caller aborts', async () => {
    const stalled: DecidePort = { decide: () => new Promise(() => undefined) }
    const { clock, port } = setup({ decide: () => new Promise(() => undefined) }, { fallback: stalled })
    const controller = new AbortController()
    const pending = port.decide({ questions: [q], context: {}, signal: controller.signal })
    await tick()
    clock.advance(100)
    controller.abort()
    await tick()
    clock.advance(0) // a zero-time cut fires on the next clock step, as a real 0 ms timer would
    assert.deepEqual((await pending).answers, {})
    assert.equal(clock.pending(), 0)
  })
  it('settles at once as aborted when the caller aborts mid-flight, even if the adapter answers later', async () => {
    const late: { send: (d: Decision) => void } = { send: () => undefined }
    let innerAborted = false
    const slow: DecidePort = {
      decide: (input) =>
        new Promise((resolve) => {
          input.signal.addEventListener('abort', () => {
            innerAborted = true
          })
          late.send = resolve
        }),
    }
    const { clock, port } = setup(slow)
    const controller = new AbortController()
    const pending = port.decide({ questions: [q], context: {}, signal: controller.signal })
    await tick()
    clock.advance(100)
    controller.abort()
    late.send(decision({ type: 'choice', choice: 'reply:1' }))
    const d = await pending // no further clock advance: it did not wait for the deadline
    assert.deepEqual(d.answers['q'], RULES_PICK)
    assert.equal(innerAborted, true)
    assert.equal(clock.pending(), 0)
    assert.deepEqual(
      port.log().map((e) => [e.fellBack, e.reason, e.elapsedMs]),
      [[true, 'aborted', 100]],
    )
  })
  it('works with a replayed adapter and falls back where its recording has a gap', async () => {
    const tape = replayed({ other: { type: 'choice', choice: 'x' } })
    const { port } = setup(tape)
    assert.deepEqual((await run(port)).answers['q'], RULES_PICK)
    assert.equal(port.log()[0]?.reason, 'error')
  })
})

describe('guarded: the log', () => {
  it('records adapter, question ids and types, answers, elapsed time and the fallback, never the context', async () => {
    const { clock, port } = setup(answering(decision({ type: 'choice', choice: 'reply:1' })))
    await run(port, [q], { project: 'Finch', count: 3 })
    clock.advance(10)
    const text = JSON.stringify(port.log())
    assert.deepEqual(port.log(), [
      {
        adapter: 'fake',
        questions: [{ id: 'q', type: 'choice' }],
        answers: { q: { type: 'choice', choice: 'reply:1' } },
        elapsedMs: 0,
        fellBack: false,
        reason: null,
      },
    ])
    assert.equal(text.includes('Finch'), false)
    assert.equal(text.includes('Which first?'), false)
  })
  it('hands out a copy, so a caller cannot rewrite the session', async () => {
    const { port } = setup(answering(decision({ type: 'choice', choice: 'reply:1' })))
    await run(port)
    assert.notEqual(port.log(), port.log())
    assert.deepEqual(port.log(), port.log())
  })
  it('cannot be rewritten through the answers it returned, or by the adapter changing its own decision later', async () => {
    const given = decision({ type: 'choice', choice: 'reply:1' })
    const { port } = setup(answering(given))
    const d = await run(port)
    assert.throws(() => {
      ;(d.answers['q'] as { choice: string }).choice = 'x'
    }, TypeError)
    ;(given.answers['q'] as { choice: string }).choice = 'y'
    assert.deepEqual(port.log()[0]?.answers['q'], { type: 'choice', choice: 'reply:1' })
    assert.throws(() => {
      ;(port.log()[0] as { fellBack: boolean }).fellBack = true
    }, TypeError)
  })
})

describe('guarded: the context', () => {
  it('rejects a string value over 40 characters before the adapter is called', async () => {
    let called = false
    const { port } = setup({
      decide: () => {
        called = true
        return Promise.resolve(decision({ type: 'choice', choice: 'reply:1' }))
      },
    })
    await assert.rejects(run(port, [q], { note: 'x'.repeat(41) }), (err: unknown) => {
      assert.ok(err instanceof ContextError)
      assert.equal(err.code, 'context-value-too-long')
      assert.equal(err.key, 'note')
      assert.equal(err.message.includes('xxxx'), false)
      return true
    })
    assert.equal(called, false)
    assert.equal(port.log().length, 0)
  })
  it('rejects a value that is not a primitive, and a key over 40 characters', async () => {
    const { port } = setup(answering(decision({ type: 'choice', choice: 'reply:1' })))
    const nested = { note: ['a long message could hide in here'] } as unknown as Record<string, string>
    await assert.rejects(run(port, [q], nested), { code: 'context-value-not-primitive', key: 'note' })
    const longKey = 'Hi Sam, the contract terms are attached for review'
    await assert.rejects(run(port, [q], { [longKey]: 1 }), (err: unknown) => {
      assert.ok(err instanceof ContextError)
      assert.equal(err.code, 'context-key-too-long')
      assert.equal(err.key, '*')
      assert.equal(err.message.includes('Hi Sam'), false) // never the text of the key
      return true
    })
    assert.equal(port.log().length, 0)
  })
  it('rejects more than 16 entries, so a message cannot be split across many short ones', async () => {
    const { port } = setup(answering(decision({ type: 'choice', choice: 'reply:1' })))
    const split = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`m${String(i)}`, 'part of a sentence']))
    await assert.rejects(run(port, [q], split), { code: 'context-too-many-entries' })
    const sixteen = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`s${String(i)}`, i]))
    await run(port, [q], sixteen)
    assert.equal(port.log().length, 1)
  })
  it('accepts 40 characters, numbers, booleans and null', async () => {
    const { port } = setup(answering(decision({ type: 'choice', choice: 'reply:1' })))
    await run(port, [q], { label: 'x'.repeat(40), n: 1e9, flag: true, none: null })
    assert.equal(port.log()[0]?.fellBack, false)
  })
})
