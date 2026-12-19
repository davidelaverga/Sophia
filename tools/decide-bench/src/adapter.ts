// What the harness needs from anything it benchmarks: the decide port's question and answer shapes, plus the token
// usage a provider reports, so cost is counted from what was billed and not guessed. An adapter that calls a paid
// service says so here; the harness, not the adapter, decides whether it may run (budget.ts).
import type { Decision, DecideInput, DecidePort } from '../../../apps/studio/src/next/decide/port.ts'
import { rulesAdapter } from '../../../apps/studio/src/next/decide/adapters/rules-adapter.ts'

export interface Usage {
  inputTokens: number
  outputTokens: number
}

/** List price in US dollars per million tokens, with where and when it was read. */
export interface Price {
  inputPerMTok: number
  outputPerMTok: number
  asOf: string
  source: string
}

export interface PaidTerms {
  /** The environment variable the key is read from, at run time only. */
  keyEnv: string
  /** Null when no list price has been confirmed: the harness then refuses to run it. */
  price: Price | null
  /** The most one call can use; the harness holds this much back before each call. */
  worstCase: Usage
}

export interface BenchAdapter {
  readonly name: string
  /** Null for an adapter that costs nothing to call. */
  readonly paid: PaidTerms | null
  /** False for an adapter that answers in process: its latency is not measured, so a run stays repeatable. */
  readonly timed: boolean
  ask(input: DecideInput): Promise<{ decision: Decision; usage: Usage | null }>
}

/** What the Studio does today after an approval: it offers the handoff. The rules have no other opinion. */
export const DEFAULT_OFFER_PROBABILITY = 1

/**
 * The rules as the pilot applies them: the rules adapter for a choice, and the caller's own default for a predicate
 * (04 §5: a question the rules cannot answer keeps the caller's default). This is the baseline and the fallback.
 */
export const baseline: DecidePort = {
  async decide(input) {
    const choices = input.questions.filter((q) => q.type === 'choice')
    const decided = await rulesAdapter.decide({ ...input, questions: choices })
    const answers = { ...decided.answers }
    const confidence = { ...decided.confidence }
    for (const q of input.questions) {
      if (q.type === 'predicate') {
        answers[q.id] = { type: 'predicate', probability: DEFAULT_OFFER_PROBABILITY }
        confidence[q.id] = null
      }
    }
    return { ...decided, answers, confidence }
  },
}

export const rules: BenchAdapter = {
  name: 'rules',
  paid: null,
  timed: false,
  ask: async (input) => ({ decision: await baseline.decide(input), usage: null }),
}

/** US dollars for a usage at a price. */
export const costOf = (usage: Usage, price: Price): number =>
  (usage.inputTokens * price.inputPerMTok + usage.outputTokens * price.outputPerMTok) / 1_000_000
