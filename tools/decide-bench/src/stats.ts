// The measures of acceptance 07 §3, computed from a run: accuracy, wrong-action rate (both sides, for the follow-up),
// fallback rate and its reasons, latency, cost and stated confidence, per adapter and per use, over all cases and over
// the held-out third. Every rate carries its count, so an interval can be shown beside it. Pure: the same run gives the
// same numbers.
import { DEADLINE_MS } from '../../../apps/studio/src/next/decide/port.ts'
import type { FallbackReason } from '../../../apps/studio/src/next/decide/port.ts'
import { USES } from './cases.ts'
import type { Use } from './cases.ts'
import type { AdapterRun, StopReason } from './run.ts'

/** A share with what it is a share of. `rate` is null when `of` is 0. */
export interface Rate {
  hits: number
  of: number
  rate: number | null
}

export interface Measures {
  cases: number
  /** Requests made: one per case. */
  decisions: number
  accuracy: Rate
  /** Order: the labelled-first item is not visible. Follow-up: an offer the label does not want. `of` 0 for the weight. */
  wrongAction: Rate
  /** Follow-up only: an offer the label wants, withheld. */
  withheld: Rate
  fallback: Rate
  fallbackReasons: Partial<Record<FallbackReason, number>>
  /** Milliseconds per case; null for an adapter that is not timed. */
  latencyP50: number | null
  latencyP95: number | null
  /** From the usage the provider reported, per thousand cases. */
  costPerThousandUsd: number | null
  /** Mean stated confidence over the questions of cases answered right, and of cases answered wrong. */
  confidenceRight: number | null
  confidenceWrong: number | null
}

export interface AdapterReport {
  adapter: string
  stopped: StopReason | null
  outputCapped: boolean
  reservedUsd: number
  billedUsd: number
  errors: readonly string[]
  all: Record<Use | 'total', Measures>
  heldOut: Record<Use | 'total', Measures>
}

const rate = (hits: number, of: number): Rate => ({ hits, of, rate: of === 0 ? null : hits / of })
const mean = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length

/** The 95% Wilson interval of a share, as two fractions; null when there is nothing to take a share of. */
export function interval(r: Rate): [number, number] | null {
  if (r.of === 0) return null
  const z = 1.96
  const p = r.hits / r.of
  const denominator = 1 + (z * z) / r.of
  const centre = p + (z * z) / (2 * r.of)
  const spread = z * Math.sqrt((p * (1 - p)) / r.of + (z * z) / (4 * r.of * r.of))
  return [Math.max(0, (centre - spread) / denominator), Math.min(1, (centre + spread) / denominator)]
}

/** Nearest-rank percentile of a list; null when it is empty. */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = values.toSorted((a, b) => a - b)
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length))
  return sorted[rank - 1] ?? null
}

function measure(run: AdapterRun, use: Use | 'total', heldOutOnly: boolean): Measures {
  const outcomes = run.outcomes.filter((o) => (use === 'total' || o.use === use) && (!heldOutOnly || o.heldOut))
  const right = new Map(outcomes.map((o) => [o.caseId, o.correct]))
  const calls = run.calls.filter((c) => right.has(c.caseId))
  const judged = outcomes.filter((o) => o.wrongAction !== null)
  const offers = outcomes.filter((o) => o.withheld !== null)
  const times = calls.flatMap((c) => (c.elapsedMs === null ? [] : [c.elapsedMs]))
  const reasons: Partial<Record<FallbackReason, number>> = {}
  for (const c of calls) if (c.reason !== null) reasons[c.reason] = (reasons[c.reason] ?? 0) + 1
  const stated = (wanted: boolean) =>
    calls.filter((c) => right.get(c.caseId) === wanted).flatMap((c) => c.confidence.filter((v) => v !== null))
  return {
    cases: outcomes.length,
    decisions: calls.length,
    accuracy: rate(outcomes.filter((o) => o.correct).length, outcomes.length),
    wrongAction: rate(judged.filter((o) => o.wrongAction === true).length, judged.length),
    withheld: rate(offers.filter((o) => o.withheld === true).length, offers.length),
    fallback: rate(calls.filter((c) => c.fellBack).length, calls.length),
    fallbackReasons: reasons,
    latencyP50: percentile(times, 50),
    latencyP95: percentile(times, 95),
    costPerThousandUsd:
      outcomes.length === 0 ? null : (calls.reduce((sum, c) => sum + c.billedUsd, 0) / outcomes.length) * 1000,
    confidenceRight: mean(stated(true)),
    confidenceWrong: mean(stated(false)),
  }
}

function table(run: AdapterRun, heldOutOnly: boolean): Record<Use | 'total', Measures> {
  const [order, weight, followup] = USES.map((use) => measure(run, use, heldOutOnly))
  const total = measure(run, 'total', heldOutOnly)
  return { order: order ?? total, weight: weight ?? total, followup: followup ?? total, total }
}

export function report(run: AdapterRun): AdapterReport {
  return {
    adapter: run.adapter,
    stopped: run.stopped,
    outputCapped: run.outputCapped,
    reservedUsd: run.reservedUsd,
    billedUsd: run.billedUsd,
    errors: run.errors,
    all: table(run, false),
    heldOut: table(run, true),
  }
}

export type Verdict = 'clears' | 'does not clear' | 'not measured' | 'too few cases'

/** Under this many cases on either side the bar is not read: one case would move a rate by more than the bar's five points. */
export const MIN_CASES_FOR_BAR = 30

const noHigher = (model: Rate, base: Rate): boolean => (model.rate ?? 0) <= (base.rate ?? 0)

/**
 * The bar of 07 §3 on one use: wrong-action rate no higher than the baseline's ON BOTH SIDES (an unwanted offer and a
 * withheld one, so that neither "always" nor "never" can pass), accuracy at least five points above the baseline's, and
 * 95th-percentile latency under the deadline. The baseline is the rules for the order and the plain hand rule for the
 * two questions that have no rule.
 */
export function bar(model: Measures, base: Measures): Verdict {
  if (model.accuracy.rate === null || base.accuracy.rate === null || model.latencyP95 === null) return 'not measured'
  if (model.cases < MIN_CASES_FOR_BAR || base.cases < MIN_CASES_FOR_BAR) return 'too few cases'
  const safe = noHigher(model.wrongAction, base.wrongAction) && noHigher(model.withheld, base.withheld)
  // Five points, with room for the rounding of a sum of fractions.
  const better = model.accuracy.rate - base.accuracy.rate >= 0.05 - 1e-9
  return safe && better && model.latencyP95 < DEADLINE_MS ? 'clears' : 'does not clear'
}
