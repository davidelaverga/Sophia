import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Decision, DecideInput } from '../../../apps/studio/src/next/decide/port.ts'
import { HAND_RULE, baseline, handOffer, handRule, handWeight, rules } from '../src/adapter.ts'
import type { BenchAdapter, PaidTerms, Price, Usage } from '../src/adapter.ts'
import { MAX_PRICE_AGE_DAYS, PaidRunRefused, priceAgeDays } from '../src/budget.ts'
import { loadCases } from '../src/cases.ts'
import { toJson, toMarkdown } from '../src/output.ts'
import { MAX_ERRORS_IN_A_ROW, MAX_UNKNOWN_USAGE, runBench } from '../src/run.ts'
import { Secrets } from '../src/secrets.ts'
import { MIN_CASES_FOR_BAR, bar, interval, percentile, report } from '../src/stats.ts'
import type { Measures } from '../src/stats.ts'

const CASES = loadCases(join(import.meta.dirname, '..', 'cases'))
const FOLLOWUP = CASES.filter((c) => c.use === 'followup')
const TODAY = Date.parse('2026-12-20T12:00:00.000Z')
// Invented prices: one dollar a call, so a ceiling counts calls.
const DOLLAR_A_CALL: Price = {
  inputPerMTok: 1000,
  outputPerMTok: 0,
  asOf: '2026-12-19',
  source: 'invented for the test',
}
const ONE_CALL: Usage = { inputTokens: 1000, outputTokens: 0 }
const TERMS: PaidTerms = { keyEnv: 'FAKE_KEY', price: DOLLAR_A_CALL, worstCase: ONE_CALL, outputCapped: true }
const KEY = () => true
const paidRun = (ceilingUsd: number) => ({ ceilingUsd, hasKey: KEY, today: TODAY, secrets: new Secrets() })

type Answerer = (input: DecideInput) => Promise<Decision>

function fake(over: Partial<BenchAdapter> & { answer?: Answerer; usage?: Usage | null } = {}) {
  const seen: DecideInput[] = []
  const adapter: BenchAdapter = {
    name: 'fake',
    timed: true,
    paid: TERMS,
    async ask(input) {
      seen.push(input)
      const decision = await (over.answer ?? ((i) => baseline.decide(i)))(input)
      return { decision, usage: over.usage === undefined ? ONE_CALL : over.usage }
    },
    ...over,
  }
  return { adapter, seen }
}

/** A free adapter that answers every predicate with one probability and leaves choices to the baseline. */
const constant = (name: string, probability: number): BenchAdapter =>
  fake({
    name,
    paid: null,
    answer: async (input) => {
      const decided = await baseline.decide(input)
      const answers = { ...decided.answers }
      for (const q of input.questions) if (q.type === 'predicate') answers[q.id] = { type: 'predicate', probability }
      return { ...decided, answers }
    },
  }).adapter

test('the free baselines are deterministic: two runs give the same table and the same log, byte for byte', async () => {
  const first = await runBench([rules, handRule], CASES)
  const second = await runBench([rules, handRule], CASES)
  assert.equal(toJson(first, CASES), toJson(second, CASES))
  assert.equal(toMarkdown(first, CASES), toMarkdown(second, CASES))
  assert.equal(first[0]?.outcomes.length, CASES.length)
  // One request per case, so a call is a decision.
  assert.equal(first[0]?.calls.length, CASES.length)
  assert.ok(first[0]?.calls.every((c) => c.elapsedMs === null && !c.fellBack && c.reservedUsd === 0))
  // The hand rule is played only where no rule exists.
  assert.equal(first[1]?.outcomes.length, CASES.filter((c) => c.use !== 'order').length)
})

test('the table does not pass a constant off as rules: weight and follow-up rows of the rules adapter say so', async () => {
  const table = toMarkdown(await runBench([rules, handRule], CASES), CASES)
  const rows = table.split('\n').filter((l) => l.startsWith('| '))
  assert.ok(rows.some((l) => l.startsWith('| rules | Order beside the lead')))
  for (const use of ['Weight of a version card', 'Follow-up after approval']) {
    assert.ok(!rows.some((l) => l.startsWith(`| rules | ${use}`)), use)
    assert.ok(rows.some((l) => l.startsWith('| no rule exists today; constant baseline (always') && l.includes(use)))
    assert.ok(
      rows.some((l) => l.startsWith(`| ${HAND_RULE} | ${use}`)),
      use,
    )
  }
  assert.ok(!rows.some((l) => l.startsWith(`| ${HAND_RULE} | Order`)))
  assert.match(table, /still DRAFTS: the output of a script’s rule/)
  assert.match(table, /135 in the tuning set, 65 held out/)
})

test('the plain hand rules are the few flags written down for the owner', () => {
  const w = { use: 'weight', hasPreview: true, changedElements: 1, firstVersion: false, beside: 4, phone: true }
  assert.equal(handWeight(w), 'sentence')
  assert.equal(handWeight({ ...w, firstVersion: true }), 'media')
  assert.equal(handWeight({ ...w, changedElements: 3 }), 'media')
  assert.equal(handWeight({ ...w, changedElements: 9, hasPreview: false }), 'sentence')
  const f = { use: 'followup', latest: true, openPins: 0, buildRunning: false, mine: false, minutesSince: 9999 }
  assert.equal(handOffer(f), true)
  assert.equal(handOffer({ ...f, latest: false }), false)
  assert.equal(handOffer({ ...f, openPins: 1 }), false)
  assert.equal(handOffer({ ...f, buildRunning: true }), false)
})

test('the report gives, per adapter and use, accuracy, both error sides, latency and cost per thousand decisions', async () => {
  let clock = 0
  const { adapter } = fake()
  const some = ['order', 'weight', 'followup'].flatMap((use) => CASES.filter((c) => c.use === use).slice(0, 4))
  const runs = await runBench([rules, adapter], some, { ...paidRun(1000), now: () => (clock += 25) })
  const r = report(runs[1]!)
  assert.equal(r.all.total.cases, 12)
  assert.equal(r.all.total.decisions, 12)
  assert.equal(r.all.total.latencyP50, 25)
  assert.equal(r.all.total.latencyP95, 25)
  assert.equal(r.all.total.costPerThousandUsd, 1000)
  assert.deepEqual(r.all.total.accuracy, report(runs[0]!).all.total.accuracy)
  assert.equal(r.all.order.wrongAction.of, 4)
  assert.equal(r.all.weight.wrongAction.of, 0)
  assert.equal(r.all.followup.withheld.of, 4)
  assert.equal(r.all.order.withheld.of, 0)
  const table = toMarkdown(runs, some)
  for (const word of ['Accuracy', 'Wrong action', 'Withheld', 'Median', '95th', 'Cost per 1,000', '$1000.0000', 'n=4'])
    assert.ok(table.includes(word), word)
})

test('a paid adapter is refused without a ceiling, a fresh price, a key or a key holder, before any call', async () => {
  const { adapter, seen } = fake()
  const refused = async (run: readonly BenchAdapter[], options: Parameters<typeof runBench>[2], code: string) => {
    await assert.rejects(runBench(run, CASES, options), (error: unknown) => {
      assert.ok(error instanceof PaidRunRefused, String(error))
      assert.equal(error.code, code)
      return true
    })
  }
  const base = { hasKey: KEY, today: TODAY, secrets: new Secrets() }
  await refused([rules, adapter], base, 'ceiling-required')
  for (const ceilingUsd of [null, 0, Number.NaN, -1, Number.POSITIVE_INFINITY])
    await refused([rules, adapter], { ...base, ceilingUsd }, 'ceiling-required')
  await refused([adapter], { ceilingUsd: 5, today: TODAY, secrets: new Secrets() }, 'key-required')
  await refused([adapter], { ceilingUsd: 5, hasKey: KEY, today: TODAY }, 'secrets-required')
  const priced = (price: Price | null) => fake({ paid: { ...TERMS, price } }).adapter
  await refused([priced(null)], { ...base, ceilingUsd: 5 }, 'price-required')
  for (const asOf of ['2026-11-03', '2026-11-19', 'yesterday', '2026-12-25', ''])
    await refused([priced({ ...DOLLAR_A_CALL, asOf })], { ...base, ceilingUsd: 5 }, 'price-stale')
  assert.equal(seen.length, 0)
  assert.equal(priceAgeDays('2026-11-20', TODAY), MAX_PRICE_AGE_DAYS)
  const [ok] = await runBench([priced({ ...DOLLAR_A_CALL, asOf: '2026-11-20' })], CASES.slice(0, 1), {
    ...base,
    ceilingUsd: 5,
  })
  assert.equal(ok?.outcomes.length, 1)
})

test('a paid run stops at the ceiling: no call is made that could pass it, and the result says it stopped', async () => {
  const { adapter, seen } = fake()
  const [run] = await runBench([adapter], CASES, paidRun(5))
  assert.ok(run)
  assert.equal(seen.length, 5)
  assert.equal(run.stopped, 'ceiling')
  assert.equal(run.reservedUsd, 5)
  assert.equal(run.outcomes.length, 5)
  const finished = new Set(run.outcomes.map((o) => o.caseId))
  assert.ok(run.calls.every((c) => finished.has(c.caseId)))
  assert.ok(toMarkdown([run], CASES).includes('stopped at the spend ceiling'))
  // A ceiling smaller than one call: nothing is sent at all.
  const small = fake()
  const [none] = await runBench([small.adapter], CASES, paidRun(0.5))
  assert.equal(small.seen.length, 0)
  assert.equal(none?.stopped, 'ceiling')
})

test('one ceiling covers the whole run: a second paid adapter gets only what the first left', async () => {
  const a = fake({ name: 'first' })
  const b = fake({ name: 'second' })
  await runBench([a.adapter, b.adapter], CASES, paidRun(7))
  assert.equal(a.seen.length + b.seen.length, 7)
})

test('a reply that hides its usage is counted at the worst case, never at zero, and the adapter stops after three', async () => {
  const { adapter, seen } = fake({ usage: null })
  const [run] = await runBench([adapter], CASES, paidRun(100))
  assert.equal(seen.length, MAX_UNKNOWN_USAGE)
  assert.equal(run?.stopped, 'usage-unknown')
  assert.equal(run?.reservedUsd, MAX_UNKNOWN_USAGE)
  assert.equal(run?.billedUsd, 0)
  const table = toMarkdown([run], CASES)
  assert.match(table, /did not report usage/)
  assert.match(table, /\$3\.0000 was counted against the ceiling .* comes to \$0\.0000/)
})

test('failed calls are counted against the ceiling but not shown as billed, and five in a row stop the adapter', async () => {
  const { adapter, seen } = fake({ answer: () => Promise.reject(new Error('socket closed')) })
  const [run] = await runBench([adapter], CASES, paidRun(100))
  assert.equal(seen.length, MAX_ERRORS_IN_A_ROW)
  assert.equal(run?.stopped, 'errors')
  assert.equal(run?.reservedUsd, MAX_ERRORS_IN_A_ROW)
  assert.equal(run?.billedUsd, 0)
  assert.deepEqual(run?.errors, ['Error: socket closed'])
  assert.equal(report(run).all.total.costPerThousandUsd, 0)
  assert.deepEqual(report(run).all.total.fallbackReasons, { error: MAX_ERRORS_IN_A_ROW })
  // An error now and then does not stop it: the count is of errors in a row.
  let n = 0
  const flaky = fake({
    answer: (input) => ((n += 1) % 2 === 0 ? Promise.reject(new Error('blip')) : baseline.decide(input)),
  })
  const [kept] = await runBench([flaky.adapter], CASES.slice(0, 12), paidRun(100))
  assert.equal(kept?.stopped, null)
  assert.equal(kept?.outcomes.length, 12)
})

test('usage above the worst case is counted as reported, and an adapter with no output limit says "plus one call"', async () => {
  const big: Usage = { inputTokens: 2500, outputTokens: 0 }
  const { adapter, seen } = fake({ usage: big, paid: { ...TERMS, outputCapped: false } })
  const [run] = await runBench([adapter], CASES, paidRun(5))
  // 2.5 a call: after two calls 5 is counted and a third does not fit.
  assert.equal(seen.length, 2)
  assert.equal(run?.reservedUsd, 5)
  assert.equal(run?.billedUsd, 5)
  assert.match(toMarkdown([run], CASES), /ceiling plus one call/)
})

test('a failed, invalid or late answer falls back to the baseline and is counted with its reason', async () => {
  const some = CASES.filter((c) => c.use !== 'followup').slice(0, 20)
  const expected = report((await runBench([rules], some))[0]!).all.total.accuracy
  const outOfChoice = fake({
    paid: null,
    answer: (input) =>
      Promise.resolve({
        answers: Object.fromEntries(input.questions.map((q) => [q.id, { type: 'choice', choice: 'not-offered' }])),
        confidence: {},
        adapter: 'fake',
        elapsedMs: 0,
        inputTokens: null,
      }),
  })
  const [bad] = await runBench([outOfChoice.adapter], some)
  assert.ok(bad?.calls.every((c) => c.fellBack && c.reason === 'out-of-choice'))
  assert.deepEqual(report(bad!).all.total.accuracy, expected)
  assert.equal(report(bad!).all.total.fallback.rate, 1)
  assert.match(toMarkdown([bad!], some), /fake fell back: out-of-choice 20\./)

  let clock = 0
  const slow = fake({ paid: null })
  const [late] = await runBench([slow.adapter], some, { now: () => (clock += 250) })
  assert.ok(late?.calls.every((c) => !c.fellBack && c.elapsedMs === 250))
  const [later] = await runBench([slow.adapter], some, { now: () => (clock += 500) })
  assert.ok(later?.calls.every((c) => c.fellBack && c.reason === 'timeout'))
  // A run from far away may let an answer take longer; the report says so, and the bar does not move.
  const [far] = await runBench([slow.adapter], some, { now: () => (clock += 500), deadlineMs: 2000 })
  assert.ok(far?.calls.every((c) => !c.fellBack && c.elapsedMs === 500))
  assert.match(toMarkdown([far!], some, 2000), /longer than the product's 400 ms.*bar still holds/)
  assert.doesNotMatch(toMarkdown([far!], some), /longer than the product's/)
})

test('stated confidence is recorded per question and reported for right and wrong cases, never used', async () => {
  const sure = fake({
    paid: null,
    answer: async (input) => {
      const decided = await baseline.decide(input)
      return { ...decided, confidence: Object.fromEntries(input.questions.map((q) => [q.id, 0.25])) }
    },
  })
  const [run] = await runBench([sure.adapter], FOLLOWUP)
  assert.ok(run?.calls.every((c) => c.confidence.length === 1 && c.confidence[0] === 0.25 && !c.fellBack))
  const total = report(run!).all.total
  assert.equal(total.confidenceRight, 0.25)
  assert.equal(total.confidenceWrong, 0.25)
  assert.match(toMarkdown([run!], FOLLOWUP), /stated confidence: mean 0\.25 .* 0\.25 .* never used as a threshold/)
})

const measures = (
  over: Partial<Record<'accuracy' | 'wrong' | 'withheld', number>> & { n?: number; p95?: number | null },
): Measures => {
  const n = over.n ?? 100
  const share = (v: number | undefined) => ({ hits: Math.round((v ?? 0) * n), of: n, rate: v ?? 0 })
  const p95 = over.p95 === undefined ? 100 : over.p95
  return {
    cases: n,
    decisions: n,
    accuracy: share(over.accuracy),
    wrongAction: share(over.wrong),
    withheld: share(over.withheld),
    fallback: share(0),
    fallbackReasons: {},
    latencyP50: p95,
    latencyP95: p95,
    costPerThousandUsd: 0,
    confidenceRight: null,
    confidenceWrong: null,
  }
}

test('the bar is the one in the acceptance note, read on both sides of the follow-up error and only on enough cases', () => {
  const base = measures({ accuracy: 0.6, wrong: 0.1, withheld: 0.1, p95: null })
  assert.equal(bar(measures({ accuracy: 0.65, wrong: 0.1, withheld: 0.1, p95: 399 }), base), 'clears')
  assert.equal(bar(measures({ accuracy: 0.64, wrong: 0.1, withheld: 0.1 }), base), 'does not clear')
  assert.equal(bar(measures({ accuracy: 0.9, wrong: 0.11, withheld: 0 }), base), 'does not clear')
  // The other side: no unwanted offer at all, but wanted ones withheld.
  assert.equal(bar(measures({ accuracy: 0.9, wrong: 0, withheld: 0.11 }), base), 'does not clear')
  assert.equal(bar(measures({ accuracy: 0.9, p95: 400 }), base), 'does not clear')
  assert.equal(bar(measures({ accuracy: 0.9, p95: null }), base), 'not measured')
  const few = MIN_CASES_FOR_BAR - 1
  assert.equal(bar(measures({ accuracy: 0.9, n: few }), base), 'too few cases')
  assert.equal(bar(measures({ accuracy: 0.9 }), measures({ accuracy: 0.6, n: few })), 'too few cases')
})

test('a constant policy cannot clear the follow-up bar: neither "always offer" nor "never offer"', async () => {
  let clock = 0
  const runs = await runBench([handRule, constant('always', 1), constant('never', 0)], FOLLOWUP, {
    now: () => (clock += 10),
  })
  const [hand, always, never] = runs.map((run) => report(run).all.followup)
  assert.ok(hand && always && never && hand.cases >= MIN_CASES_FOR_BAR)
  // Each constant is wrong on exactly one side, and that side alone is enough to fail.
  assert.ok(always.wrongAction.hits > hand.wrongAction.hits && always.withheld.hits === 0)
  assert.ok(never.withheld.hits > hand.withheld.hits && never.wrongAction.hits === 0)
  assert.equal(bar(always, hand), 'does not clear')
  assert.equal(bar(never, hand), 'does not clear')
  // Even granted the accuracy, the one-sided error keeps "never" out.
  assert.equal(bar({ ...never, accuracy: { hits: 50, of: 50, rate: 1 } }, hand), 'does not clear')
  // On the held-out third alone there are too few follow-up cases to read a bar at all, and the table says so.
  const table = toMarkdown(runs, FOLLOWUP)
  assert.match(table, /\| never \| Follow-up after approval \| held out \|.*\| too few cases \|/)
})

test('percentiles are nearest-rank, and a rate carries a 95% interval that widens as cases get fewer', () => {
  assert.equal(percentile([], 50), null)
  assert.equal(percentile([5, 1, 3], 50), 3)
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10)
  assert.equal(interval({ hits: 0, of: 0, rate: null }), null)
  const wide = interval({ hits: 8, of: 16, rate: 0.5 })
  const narrow = interval({ hits: 500, of: 1000, rate: 0.5 })
  assert.ok(wide && narrow)
  assert.ok(wide[1] - wide[0] > 0.4 && narrow[1] - narrow[0] < 0.07)
  const none = interval({ hits: 0, of: 16, rate: 0 })
  assert.ok(none && none[0] === 0 && none[1] > 0.15 && none[1] < 0.25)
})
