import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Decision, DecideInput } from '../../../apps/studio/src/next/decide/port.ts'
import { baseline, rules } from '../src/adapter.ts'
import type { BenchAdapter, Price, Usage } from '../src/adapter.ts'
import { PaidRunRefused } from '../src/budget.ts'
import { loadCases } from '../src/cases.ts'
import { toJson, toMarkdown } from '../src/output.ts'
import { runBench } from '../src/run.ts'
import { bar, percentile, report } from '../src/stats.ts'

const CASES = loadCases(join(import.meta.dirname, '..', 'cases'))
// Invented prices: one dollar a call, so a ceiling counts calls.
const DOLLAR_A_CALL: Price = { inputPerMTok: 1000, outputPerMTok: 0, asOf: 'test', source: 'invented for the test' }
const ONE_CALL: Usage = { inputTokens: 1000, outputTokens: 0 }
const KEY = () => true

type Answerer = (input: DecideInput) => Promise<Decision>

function fake(over: Partial<BenchAdapter> & { answer?: Answerer; usage?: Usage | null } = {}) {
  const seen: DecideInput[] = []
  const adapter: BenchAdapter = {
    name: 'fake',
    timed: true,
    paid: { keyEnv: 'FAKE_KEY', price: DOLLAR_A_CALL, worstCase: ONE_CALL },
    async ask(input) {
      seen.push(input)
      const decision = await (over.answer ?? ((i) => baseline.decide(i)))(input)
      return { decision, usage: over.usage === undefined ? ONE_CALL : over.usage }
    },
    ...over,
  }
  return { adapter, seen }
}

test('the rules adapter is deterministic: two runs give the same table and the same log, byte for byte', async () => {
  const first = await runBench([rules], CASES)
  const second = await runBench([rules], CASES)
  assert.equal(toJson(first, CASES), toJson(second, CASES))
  assert.equal(toMarkdown(first, CASES), toMarkdown(second, CASES))
  assert.equal(first[0]?.outcomes.length, CASES.length)
  assert.ok(first[0]?.calls.every((c) => c.elapsedMs === null && !c.fellBack && c.costUsd === 0))
})

test('the report gives, per adapter and use, accuracy, wrong-action rate, latency and cost per thousand decisions', async () => {
  let clock = 0
  const { adapter } = fake()
  const some = ['order', 'weight', 'followup'].flatMap((use) => CASES.filter((c) => c.use === use).slice(0, 4))
  const runs = await runBench([rules, adapter], some, {
    ceilingUsd: 1000,
    hasKey: KEY,
    now: () => (clock += 25),
  })
  const r = report(runs[1]!)
  assert.equal(r.all.total.cases, 12)
  assert.equal(r.all.total.latencyP50, 25)
  assert.equal(r.all.total.latencyP95, 25)
  assert.equal(r.all.total.costPerThousandUsd, 1000)
  assert.equal(r.all.total.accuracy, report(runs[0]!).all.total.accuracy)
  assert.ok(r.all.order.wrongActionRate !== null)
  const table = toMarkdown(runs, some)
  for (const word of ['Accuracy', 'Wrong action', 'Median', '95th', 'Cost per 1,000', '$1000.0000'])
    assert.ok(table.includes(word), word)
})

test('a paid adapter is refused without an explicit ceiling, a price or a key, before any call', async () => {
  const { adapter, seen } = fake()
  const refused = async (options: Parameters<typeof runBench>[2], code: string) => {
    await assert.rejects(runBench([rules, adapter], CASES, options), (error: unknown) => {
      assert.ok(error instanceof PaidRunRefused)
      assert.equal(error.code, code)
      return true
    })
  }
  await refused({ hasKey: KEY }, 'ceiling-required')
  await refused({ ceilingUsd: null, hasKey: KEY }, 'ceiling-required')
  await refused({ ceilingUsd: 0, hasKey: KEY }, 'ceiling-required')
  await refused({ ceilingUsd: Number.NaN, hasKey: KEY }, 'ceiling-required')
  await refused({ ceilingUsd: -1, hasKey: KEY }, 'ceiling-required')
  await refused({ ceilingUsd: 5 }, 'key-required')
  assert.equal(seen.length, 0)
  const unpriced = fake({ paid: { keyEnv: 'FAKE_KEY', price: null, worstCase: ONE_CALL } })
  await assert.rejects(runBench([unpriced.adapter], CASES, { ceilingUsd: 5, hasKey: KEY }), PaidRunRefused)
  assert.equal(unpriced.seen.length, 0)
})

test('a paid run stops at the ceiling: no call is made that could pass it, and the result says it stopped', async () => {
  const { adapter, seen } = fake()
  const [run] = await runBench([adapter], CASES, { ceilingUsd: 5, hasKey: KEY })
  assert.ok(run)
  assert.equal(seen.length, 5)
  assert.equal(run.stoppedAtCeiling, true)
  assert.ok(run.spentUsd <= 5)
  assert.ok(run.outcomes.length < CASES.length)
  // A case cut short is left out whole: every logged call belongs to a finished case.
  const finished = new Set(run.outcomes.map((o) => o.caseId))
  assert.ok(run.calls.every((c) => finished.has(c.caseId)))
  assert.ok(toMarkdown([run], CASES).includes('stopped at the spend ceiling'))
})

test('one ceiling covers the whole run: a second paid adapter gets only what the first left', async () => {
  const a = fake({ name: 'first' })
  const b = fake({ name: 'second' })
  await runBench([a.adapter, b.adapter], CASES, { ceilingUsd: 7, hasKey: KEY })
  assert.equal(a.seen.length + b.seen.length, 7)
})

test('a call whose outcome is unknown is charged the most it could have cost', async () => {
  const { adapter, seen } = fake({
    answer: () => Promise.reject(new Error('socket closed')),
  })
  const [run] = await runBench([adapter], CASES, { ceilingUsd: 3, hasKey: KEY })
  assert.equal(seen.length, 3)
  assert.equal(run?.spentUsd, 3)
  assert.deepEqual(run?.errors, ['Error: socket closed'])
})

test('a failed, invalid or late answer falls back to the rules and is counted', async () => {
  const some = CASES.filter((c) => c.use !== 'followup').slice(0, 20)
  const expected = report((await runBench([rules], some))[0]!).all.total.accuracy
  const outOfChoice = fake({
    paid: null,
    answer: (input) => {
      const id = input.questions[0]?.id ?? ''
      return Promise.resolve({
        answers: { [id]: { type: 'choice', choice: 'not-offered' } },
        confidence: {},
        adapter: 'fake',
        elapsedMs: 0,
        inputTokens: null,
      })
    },
  })
  const [bad] = await runBench([outOfChoice.adapter], some)
  assert.ok(bad?.calls.every((c) => c.fellBack && c.reason === 'out-of-choice'))
  assert.equal(report(bad!).all.total.accuracy, expected)
  assert.equal(report(bad!).all.total.fallbackRate, 1)

  let clock = 0
  const slow = fake({ paid: null })
  const [late] = await runBench([slow.adapter], some, { now: () => (clock += 250) })
  assert.ok(late?.calls.every((c) => !c.fellBack && c.elapsedMs === 250))
  const [later] = await runBench([slow.adapter], some, { now: () => (clock += 500) })
  assert.ok(later?.calls.every((c) => c.fellBack && c.reason === 'timeout'))
})

const m = (accuracy: number, wrong: number, p95: number | null) => ({
  cases: 10,
  decisions: 10,
  accuracy,
  wrongActionRate: wrong,
  fallbackRate: 0,
  latencyP50: p95,
  latencyP95: p95,
  costPerThousandUsd: 0,
})

test('percentiles are nearest-rank, and the bar is the one in the acceptance note', () => {
  assert.equal(percentile([], 50), null)
  assert.equal(percentile([5, 1, 3], 50), 3)
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10)
  const base = m(0.6, 0.1, null)
  assert.equal(bar(m(0.65, 0.1, 399), base), 'clears')
  assert.equal(bar(m(0.64, 0.1, 100), base), 'does not clear')
  assert.equal(bar(m(0.9, 0.11, 100), base), 'does not clear')
  assert.equal(bar(m(0.9, 0.0, 400), base), 'does not clear')
  assert.equal(bar(m(0.9, 0.0, null), base), 'not measured')
})
