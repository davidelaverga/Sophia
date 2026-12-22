// The harness: plays every case against every adapter, one request per case, and records per request what the contract
// says a call records (04 §5): adapter, question ids and types, answers, stated confidence, elapsed time and whether the
// rules had to answer instead. It never records a context, a prompt or a key. A paid adapter runs only once `admit` has
// passed, and stops for good at the spend ceiling, after three replies whose usage it cannot read, or after five failed
// calls in a row: its remaining cases are left out and the result says why.
import { DEADLINE_MS, checkContext, rejection } from '../../../apps/studio/src/next/decide/port.ts'
import type { Answer, Decision, FallbackReason, Question } from '../../../apps/studio/src/next/decide/port.ts'
import { baseline, costOf } from './adapter.ts'
import type { BenchAdapter, Usage } from './adapter.ts'
import { Meter, PaidRunRefused, admit, validCeiling } from './budget.ts'
import type { Case } from './cases.ts'
import { playCase } from './play.ts'
import type { CaseOutcome, Context } from './play.ts'
import { Secrets, safeMessage } from './secrets.ts'

/** A call is given up after this long; the product's own deadline, or the run's, is applied to the measured time. */
export const CALL_TIMEOUT_MS = 20_000
/** A paid adapter stops after this many replies whose usage could not be read: its cost would be a guess. */
export const MAX_UNKNOWN_USAGE = 3
/** A paid adapter stops after this many failed calls in a row: a bad key or a wrong shape will not mend itself. */
export const MAX_ERRORS_IN_A_ROW = 5

export type StopReason = 'ceiling' | 'usage-unknown' | 'errors'

export interface Call {
  adapter: string
  caseId: string
  questions: { id: string; type: Question['type'] }[]
  /** The answers that stood, in the order asked. */
  answers: Answer[]
  /** What the adapter stated per question, 0 to 1 or null; reported, never used as a threshold (07 §3). */
  confidence: (number | null)[]
  /** Null for an adapter that is not timed. */
  elapsedMs: number | null
  fellBack: boolean
  reason: FallbackReason | null
  /** Counted against the ceiling: the reported usage, or the worst case when the usage is unknown. */
  reservedUsd: number
  /** From the usage the provider reported; 0 when it reported none. */
  billedUsd: number
}

export interface AdapterRun {
  adapter: string
  timed: boolean
  /** False when the request does not limit its own output: the ceiling can then be passed by one call. */
  outputCapped: boolean
  outcomes: CaseOutcome[]
  calls: Call[]
  stopped: StopReason | null
  /** Everything counted against the ceiling for this adapter, including calls of a case cut short. */
  reservedUsd: number
  /** Everything the provider reported as used, at the list price. */
  billedUsd: number
  /** Distinct failures, keys withheld, at most ten. */
  errors: string[]
}

export interface RunOptions {
  ceilingUsd?: number | null
  /** Required when any adapter is paid: errors are shown only with its keys withheld. */
  secrets?: Secrets
  hasKey?: (env: string) => boolean
  now?: () => number
  /**
   * How late an answer may be and still stand. Default: the product's 400 ms. A run far from where the product would
   * call from may allow more, to read what a model answers; its latency is still held to 400 ms by the bar.
   */
  deadlineMs?: number
  /** The day prices are checked against, in ms. Defaults to the clock. */
  today?: number
}

class Stopped extends Error {
  readonly why: StopReason
  constructor(why: StopReason) {
    super(why)
    this.why = why
  }
}

interface Session {
  adapter: BenchAdapter
  meter: Meter | null
  secrets: Secrets
  now: () => number
  run: AdapterRun
  unknownUsage: number
  errorsInARow: number
  deadlineMs: number
}

async function answerOf(s: Session, questions: readonly Question[], context: Context) {
  const input = { questions, context, signal: AbortSignal.timeout(CALL_TIMEOUT_MS) }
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

function whyNot(
  questions: readonly Question[],
  decision: Decision | null,
  elapsed: number,
  deadlineMs: number | null,
): FallbackReason | null {
  if (decision === null) return 'error'
  try {
    const why = rejection(questions, decision, 0)
    if (why) return why
  } catch {
    return 'invalid-answer'
  }
  return deadlineMs !== null && elapsed > deadlineMs ? 'timeout' : null
}

/** Counts a call against the ceiling (the worst case when its usage is unknown) and returns reserved and billed. */
function charge(s: Session, usage: Usage | null): { reservedUsd: number; billedUsd: number } {
  const paid = s.adapter.paid
  if (paid === null || paid.price === null || s.meter === null) return { reservedUsd: 0, billedUsd: 0 }
  const reservedUsd = s.meter.reserve(usage ?? paid.worstCase, paid.price)
  return { reservedUsd, billedUsd: usage === null ? 0 : costOf(usage, paid.price) }
}

/** Whether the next call fits under the ceiling. An adapter that costs nothing always does. */
function affordable(s: Session): boolean {
  const paid = s.adapter.paid
  if (paid === null || paid.price === null || s.meter === null) return true
  return s.meter.affords(paid.worstCase, paid.price)
}

/** Stops a paid adapter that keeps failing or keeps hiding its usage. Free adapters are never stopped. */
function watch(s: Session, failed: boolean, usage: Usage | null): void {
  if (s.adapter.paid === null) return
  s.errorsInARow = failed ? s.errorsInARow + 1 : 0
  if (!failed && usage === null) s.unknownUsage += 1
}

function mustStop(s: Session): StopReason | null {
  if (s.adapter.paid === null) return null
  if (s.unknownUsage >= MAX_UNKNOWN_USAGE) return 'usage-unknown'
  if (s.errorsInARow >= MAX_ERRORS_IN_A_ROW) return 'errors'
  return affordable(s) ? null : 'ceiling'
}

async function askOnce(s: Session, c: Case, questions: readonly Question[], context: Context): Promise<Answer[]> {
  checkContext(context)
  const stop = mustStop(s)
  if (stop !== null) throw new Stopped(stop)
  const asked = await answerOf(s, questions, context)
  const cost = charge(s, asked.usage)
  s.run.reservedUsd += cost.reservedUsd
  s.run.billedUsd += cost.billedUsd
  watch(s, asked.failed, asked.usage)
  const reason = whyNot(questions, asked.decision, asked.elapsed, s.adapter.timed ? s.deadlineMs : null)
  const stands =
    reason === null && asked.decision !== null
      ? asked.decision
      : await baseline.decide({ questions, context, signal: new AbortController().signal })
  const answers = questions.map((q) => {
    const answer = stands.answers[q.id]
    if (answer === undefined) throw new Error(`no answer for ${q.id}`)
    return answer
  })
  s.run.calls.push({
    adapter: s.adapter.name,
    caseId: c.id,
    questions: questions.map((q) => ({ id: q.id, type: q.type })),
    answers,
    confidence: questions.map((q) => asked.decision?.confidence[q.id] ?? null),
    elapsedMs: s.adapter.timed ? asked.elapsed : null,
    fellBack: reason !== null,
    reason,
    ...cost,
  })
  return answers
}

async function runAdapter(adapter: BenchAdapter, cases: readonly Case[], meter: Meter | null, options: RunOptions) {
  const run: AdapterRun = {
    adapter: adapter.name,
    timed: adapter.timed,
    outputCapped: adapter.paid?.outputCapped ?? true,
    outcomes: [],
    calls: [],
    stopped: null,
    reservedUsd: 0,
    billedUsd: 0,
    errors: [],
  }
  const session: Session = {
    adapter,
    meter,
    secrets: options.secrets ?? new Secrets(),
    now: options.now ?? (() => performance.now()),
    run,
    unknownUsage: 0,
    errorsInARow: 0,
    deadlineMs: options.deadlineMs ?? DEADLINE_MS,
  }
  for (const c of cases) {
    if (adapter.covers && !adapter.covers.includes(c.use)) continue
    const before = run.calls.length
    try {
      // One case at a time: a paid run must be able to stop between calls.
      run.outcomes.push(await playCase(c, (questions, context) => askOnce(session, c, questions, context)))
    } catch (error) {
      if (!(error instanceof Stopped)) throw error
      // The case that was stopped is left out whole, with the calls it had made.
      run.calls.length = before
      run.stopped = error.why
      break
    }
  }
  return run
}

/**
 * Runs the cases against each adapter, in the order given. Throws `PaidRunRefused` before any call when a paid adapter
 * has no ceiling, no fresh price or no key, or when no `secrets` is given to withhold its key from errors.
 */
export async function runBench(
  adapters: readonly BenchAdapter[],
  cases: readonly Case[],
  options: RunOptions = {},
): Promise<AdapterRun[]> {
  const ceiling = options.ceilingUsd ?? null
  admit(adapters, ceiling, options.hasKey ?? (() => false), options.today ?? Date.now())
  const paid = adapters.find((a) => a.paid !== null)
  if (paid && options.secrets === undefined)
    throw new PaidRunRefused('secrets-required', paid.name, 'the run was given no key holder to withhold keys with')
  const meter = validCeiling(ceiling) ? new Meter(ceiling) : null
  const runs: AdapterRun[] = []
  for (const adapter of adapters) runs.push(await runAdapter(adapter, cases, meter, options))
  return runs
}
