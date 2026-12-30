// What the harness needs from anything it benchmarks: the decide port's question and answer shapes, plus the token
// usage a provider reports, so cost is counted from what was billed and not guessed. An adapter that calls a paid
// service says so here; the harness, not the adapter, decides whether it may run (budget.ts).
import type { Decision, DecideInput, DecidePort } from '../../../apps/studio/src/next/decide/port.ts'
import { rulesAdapter } from '../../../apps/studio/src/next/decide/adapters/rules-adapter.ts'
import type { Use } from './cases.ts'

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
  /** The most one call is expected to use; the harness holds this much back before each call. */
  worstCase: Usage
  /** True when the request itself limits the output, so `worstCase` is a bound and not only a budget. */
  outputCapped: boolean
}

export interface BenchAdapter {
  readonly name: string
  /** Null for an adapter that costs nothing to call. */
  readonly paid: PaidTerms | null
  /** False for an adapter that answers in process: its latency is not measured, so a run stays repeatable. */
  readonly timed: boolean
  /** The uses it is played on; all three when left out. */
  readonly covers?: readonly Use[]
  /** `usage` is null when the reply did not report it in a form the adapter knows: the harness then charges the worst case. */
  ask(input: DecideInput): Promise<{ decision: Decision; usage: Usage | null }>
}

/** The constant the harness answers a predicate with when nothing else can. Not a claim about what any product does. */
export const DEFAULT_OFFER_PROBABILITY = 1
/** What each use's row means for the `rules` adapter: only the order has a rule (04 §4). */
export const CONSTANT_BASELINE: Record<Use, string | null> = {
  order: null,
  weight: 'always sentence',
  followup: 'always offer',
}

/**
 * The fallback, and the `rules` adapter. For the order it is the pilot's rules. For the other two questions NO RULE
 * EXISTS today: the weight takes the first choice offered (`sentence`) and the follow-up a constant (`offer`). Those two
 * are constants to fall back on, reported as constants, never as a measurement of rules.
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

export const HAND_RULE = 'plain hand rule'

/** PROPOSED, for the owner to confirm or replace: a media card when there is a preview and the version is the first or changes three elements or more. */
export const handWeight = (c: DecideInput['context']): 'sentence' | 'media' =>
  c.hasPreview === true &&
  (c.firstVersion === true || (typeof c.changedElements === 'number' && c.changedElements >= 3))
    ? 'media'
    : 'sentence'

/** PROPOSED, for the owner to confirm or replace: offer when the version is the newest, no comment is open and no Build is running. */
export const handOffer = (c: DecideInput['context']): boolean =>
  c.latest === true && c.openPins === 0 && c.buildRunning === false

/**
 * A plain hand rule for the two questions that have none: the few obvious flags a person would write down first. It is
 * the baseline a model is compared with there, so that "beats the baseline" means more than beating a constant.
 */
export const handRule: BenchAdapter = {
  name: HAND_RULE,
  paid: null,
  timed: false,
  covers: ['weight', 'followup'],
  async ask(input) {
    const decided = await baseline.decide(input)
    const answers = { ...decided.answers }
    for (const q of input.questions) {
      if (input.context.use === 'weight' && q.type === 'choice')
        answers[q.id] = { type: 'choice', choice: handWeight(input.context) }
      if (input.context.use === 'followup' && q.type === 'predicate')
        answers[q.id] = { type: 'predicate', probability: handOffer(input.context) ? 1 : 0 }
    }
    return { decision: { ...decided, answers, adapter: HAND_RULE }, usage: null }
  },
}

/** US dollars for a usage at a price. */
export const costOf = (usage: Usage, price: Price): number =>
  (usage.inputTokens * price.inputPerMTok + usage.outputTokens * price.outputPerMTok) / 1_000_000
