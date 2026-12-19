// The measures of acceptance 07 §3, computed from a run: accuracy, wrong-action rate, fallback rate, latency and cost,
// per adapter and per use, over all cases and over the held-out third. Pure: the same run gives the same numbers.
import { DEADLINE_MS } from '../../../apps/studio/src/next/decide/port.ts'
import { USES } from './cases.ts'
import type { Use } from './cases.ts'
import type { AdapterRun, Call } from './run.ts'

export interface Measures {
  cases: number
  decisions: number
  accuracy: number | null
  /** Null where no wrong action is defined, or no case was run. */
  wrongActionRate: number | null
  fallbackRate: number | null
  /** Milliseconds; null for an adapter that is not timed. */
  latencyP50: number | null
  latencyP95: number | null
  costPerThousandUsd: number | null
}

export interface AdapterReport {
  adapter: string
  stoppedAtCeiling: boolean
  spentUsd: number
  errors: readonly string[]
  all: Record<Use | 'total', Measures>
  heldOut: Record<Use | 'total', Measures>
}

const share = (hits: number, of: number): number | null => (of === 0 ? null : hits / of)

/** Nearest-rank percentile of a list; null when it is empty. */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = values.toSorted((a, b) => a - b)
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length))
  return sorted[rank - 1] ?? null
}

function measure(run: AdapterRun, use: Use | 'total', heldOutOnly: boolean): Measures {
  const outcomes = run.outcomes.filter((o) => (use === 'total' || o.use === use) && (!heldOutOnly || o.heldOut))
  const ids = new Set(outcomes.map((o) => o.caseId))
  const calls = run.calls.filter((c: Call) => ids.has(c.caseId))
  const judged = outcomes.filter((o) => o.wrongAction !== null)
  const times = calls.flatMap((c) => (c.elapsedMs === null ? [] : [c.elapsedMs]))
  const cost = calls.reduce((sum, c) => sum + c.costUsd, 0)
  return {
    cases: outcomes.length,
    decisions: calls.length,
    accuracy: share(outcomes.filter((o) => o.correct).length, outcomes.length),
    wrongActionRate: share(judged.filter((o) => o.wrongAction === true).length, judged.length),
    fallbackRate: share(calls.filter((c) => c.fellBack).length, calls.length),
    latencyP50: percentile(times, 50),
    latencyP95: percentile(times, 95),
    costPerThousandUsd: calls.length === 0 ? null : (cost / calls.length) * 1000,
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
    stoppedAtCeiling: run.stoppedAtCeiling,
    spentUsd: run.spentUsd,
    errors: run.errors,
    all: table(run, false),
    heldOut: table(run, true),
  }
}

export type Verdict = 'clears' | 'does not clear' | 'not measured'

/**
 * The bar of 07 §3 on the held-out cases of one use: wrong-action rate no higher than the rules', accuracy at least
 * five points above the rules', and 95th-percentile latency under the deadline.
 */
export function bar(model: Measures, rules: Measures): Verdict {
  if (model.accuracy === null || rules.accuracy === null || model.latencyP95 === null) return 'not measured'
  const safe = (model.wrongActionRate ?? 0) <= (rules.wrongActionRate ?? 0)
  // Five points, with room for the rounding of a sum of fractions.
  const better = model.accuracy - rules.accuracy >= 0.05 - 1e-9
  return safe && better && model.latencyP95 < DEADLINE_MS ? 'clears' : 'does not clear'
}
