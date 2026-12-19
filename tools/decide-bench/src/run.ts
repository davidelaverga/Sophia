// The harness: plays every case against every adapter and records, per call, what the contract says a call records
// (04 §5): adapter, question id and type, answer, elapsed time and whether the rules had to answer instead. It never
// records a context, a prompt or a key. A paid adapter runs only once `admit` has passed, and stops for good at the
// spend ceiling: its remaining cases are left out and the result says so.
import { DEADLINE_MS, checkContext, rejection } from '../../../apps/studio/src/next/decide/port.ts'
import type { Answer, Decision, FallbackReason, Question } from '../../../apps/studio/src/next/decide/port.ts'
import { baseline } from './adapter.ts'
import type { BenchAdapter, Usage } from './adapter.ts'
import { Meter, admit, validCeiling } from './budget.ts'
import type { Case } from './cases.ts'
import { playCase } from './play.ts'
import type { CaseOutcome, Context } from './play.ts'
import { Secrets, safeMessage } from './secrets.ts'

/** A call is given up after this long; the product's own deadline (400 ms) is applied to the measured time. */
export const CALL_TIMEOUT_MS = 20_000

export interface Call {
  adapter: string
  caseId: string
  question: { id: string; type: Question['type'] }
  answer: Answer
  /** Null for an adapter that is not timed. */
  elapsedMs: number | null
  fellBack: boolean
  reason: FallbackReason | null
  costUsd: number
}

export interface AdapterRun {
  adapter: string
  timed: boolean
  outcomes: CaseOutcome[]
  calls: Call[]
  stoppedAtCeiling: boolean
  /** Everything this adapter was charged, including calls of a case cut short at the ceiling. */
  spentUsd: number
  /** Distinct failures, keys withheld, at most ten. */
  errors: string[]
}

export interface RunOptions {
  ceilingUsd?: number | null
  secrets?: Secrets
  hasKey?: (env: string) => boolean
  now?: () => number
}

class CeilingReached extends Error {}

interface Session {
  adapter: BenchAdapter
  meter: Meter | null
  secrets: Secrets
  now: () => number
  run: AdapterRun
}

async function answerOf(s: Session, question: Question, context: Context) {
  const input = { questions: [question], context, signal: AbortSignal.timeout(CALL_TIMEOUT_MS) }
  const started = s.now()
  try {
    const asked = await s.adapter.ask(input)
    return { ...asked, elapsed: s.now() - started, failed: false }
  } catch (error) {
    const message = safeMessage(error, s.secrets)
    if (s.run.errors.length < 10 && !s.run.errors.includes(message)) s.run.errors.push(message)
    return { decision: null, usage: null, elapsed: s.now() - started, failed: true }
  }
}

function whyNot(question: Question, decision: Decision | null, elapsed: number, timed: boolean): FallbackReason | null {
  if (decision === null) return 'error'
  try {
    const why = rejection([question], decision, 0)
    if (why) return why
  } catch {
    return 'invalid-answer'
  }
  return timed && elapsed > DEADLINE_MS ? 'timeout' : null
}

/** The cost of a call: what was billed, or the most it could have cost when the outcome is unknown. */
function charge(s: Session, usage: Usage | null): number {
  const paid = s.adapter.paid
  if (paid === null || paid.price === null || s.meter === null) return 0
  return s.meter.charge(usage ?? paid.worstCase, paid.price)
}

/** Whether the next call fits under the ceiling. An adapter that costs nothing always does. */
function affordable(s: Session): boolean {
  const paid = s.adapter.paid
  if (paid === null || paid.price === null || s.meter === null) return true
  return s.meter.affords(paid.worstCase, paid.price)
}

async function askOnce(s: Session, c: Case, question: Question, context: Context): Promise<Answer> {
  checkContext(context)
  if (!affordable(s)) throw new CeilingReached()
  const asked = await answerOf(s, question, context)
  const costUsd = charge(s, asked.usage)
  s.run.spentUsd += costUsd
  const reason = whyNot(question, asked.decision, asked.elapsed, s.adapter.timed)
  const own = reason === null ? asked.decision?.answers[question.id] : undefined
  const answer =
    own ??
    (await baseline.decide({ questions: [question], context, signal: new AbortController().signal })).answers[
      question.id
    ]
  if (answer === undefined) throw new Error(`no answer for ${question.id}`)
  s.run.calls.push({
    adapter: s.adapter.name,
    caseId: c.id,
    question: { id: question.id, type: question.type },
    answer,
    elapsedMs: s.adapter.timed ? asked.elapsed : null,
    fellBack: reason !== null,
    reason,
    costUsd,
  })
  return answer
}

async function runAdapter(adapter: BenchAdapter, cases: readonly Case[], meter: Meter | null, options: RunOptions) {
  const run: AdapterRun = {
    adapter: adapter.name,
    timed: adapter.timed,
    outcomes: [],
    calls: [],
    stoppedAtCeiling: false,
    spentUsd: 0,
    errors: [],
  }
  const session: Session = {
    adapter,
    meter,
    secrets: options.secrets ?? new Secrets(),
    now: options.now ?? (() => performance.now()),
    run,
  }
  for (const c of cases) {
    const before = run.calls.length
    try {
      // One case at a time: a paid run must be able to stop between calls.
      run.outcomes.push(await playCase(c, (question, context) => askOnce(session, c, question, context)))
    } catch (error) {
      if (!(error instanceof CeilingReached)) throw error
      // The case that hit the ceiling is left out whole, with the calls it had made.
      run.calls.length = before
      run.stoppedAtCeiling = true
      break
    }
  }
  return run
}

/**
 * Runs the cases against each adapter, in the order given. Throws `PaidRunRefused` before any call when a paid adapter
 * has no ceiling, no confirmed price or no key.
 */
export async function runBench(
  adapters: readonly BenchAdapter[],
  cases: readonly Case[],
  options: RunOptions = {},
): Promise<AdapterRun[]> {
  const ceiling = options.ceilingUsd ?? null
  admit(adapters, ceiling, options.hasKey ?? (() => false))
  const meter = validCeiling(ceiling) ? new Meter(ceiling) : null
  const runs: AdapterRun[] = []
  for (const adapter of adapters) runs.push(await runAdapter(adapter, cases, meter, options))
  return runs
}
