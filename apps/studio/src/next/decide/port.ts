// The decide port (pilot contract 04 §5): one small, vendor-neutral interface that answers ordering questions, and
// `guarded`, which enforces what the contract promises whatever sits behind it: a hard deadline, a fallback to the
// rules order, a session log without personal content, and a context that cannot carry message text.
// It does not choose the fallback's answers itself (the fallback is a port too) and never grants an action.
// `decide` rejects only for a context it refuses to pass on. Whatever else goes wrong, it resolves and logs: a question
// that neither the adapter nor the fallback can answer validly is simply absent from `answers`, and the caller keeps
// its own rules default for it.
import { rulesAdapter } from './adapters/rules-adapter.ts'

export type Question =
  | { type: 'predicate'; id: string; statement: string } // how likely is this true
  | { type: 'choice'; id: string; prompt: string; choices: readonly string[] } // the best listed option
  | { type: 'score'; id: string; prompt: string; min: number; max: number } // a position on a range

export type Answer =
  { type: 'predicate'; probability: number } | { type: 'choice'; choice: string } | { type: 'score'; score: number }

export interface Decision {
  answers: Readonly<Record<string, Answer>>
  /** 0 to 1 when the adapter can state it; null otherwise. Never treated as calibrated. */
  confidence: Readonly<Record<string, number | null>>
  adapter: string
  elapsedMs: number
  inputTokens: number | null
}

export interface DecidePort {
  decide(input: {
    questions: readonly Question[]
    /** Only structured signals and fixed labels. No message text, no names beyond first names already on screen. */
    context: Readonly<Record<string, string | number | boolean | null>>
    signal: AbortSignal
  }): Promise<Decision>
}

export type DecideInput = Parameters<DecidePort['decide']>[0]

export const DEADLINE_MS = 400
/** The `adapter` of a decision whose answers came from the fallback. */
export const FALLBACK_ADAPTER = 'fallback'
/** The longest context string: a label or an id, never a sentence. */
export const MAX_CONTEXT_STRING = 40
/**
 * The most context entries. Raised from 16 to 96 on 19 December 2026, deliberately, when the owner chose "model first,
 * inside guarantees": a decision now sees the visit (device, part of day, place, call, quota) and up to twelve
 * candidates with seven structured signals each (signals.ts). Each value is still a number, a flag or a label of at
 * most 40 characters, so the room for a message split across keys is 96 short labels and no sentence.
 */
export const MAX_CONTEXT_ENTRIES = 96

/** A context value that could be message text. Thrown before any adapter is called. */
export type ContextErrorCode =
  'context-value-too-long' | 'context-key-too-long' | 'context-value-not-primitive' | 'context-too-many-entries'

/** A context entry that could carry message text. Thrown before any adapter is called; never holds the value. */
export class ContextError extends Error {
  readonly code: ContextErrorCode
  readonly key: string
  constructor(code: ContextErrorCode, key: string, detail: string) {
    super(`context entry "${key}" ${detail}`)
    this.name = 'ContextError'
    this.code = code
    this.key = key
  }
}

export type FallbackReason =
  'timeout' | 'error' | 'invalid-answer' | 'out-of-choice' | 'out-of-range' | 'low-confidence' | 'aborted'

/** One call, as logged: ids and types of the questions and the answers, never the context or the prompt text. */
export interface LogEntry {
  adapter: string
  questions: readonly { id: string; type: Question['type'] }[]
  answers: Readonly<Record<string, Answer>>
  elapsedMs: number
  fellBack: boolean
  reason: FallbackReason | null
}

export interface Timers {
  set(fn: () => void, ms: number): number
  clear(handle: number): void
}

export interface GuardOptions {
  /** Defaults to 400 ms. */
  deadlineMs?: number
  /** Names the adapter in the log when its decision does not. */
  name?: string
  /** Stated confidence under this falls back (the benchmark sets it). Default: none. */
  minConfidence?: number
  /** Answers the questions when the adapter cannot. Default: the rules adapter. */
  fallback?: DecidePort
  now?: () => number
  timers?: Timers
}

export interface GuardedPort extends DecidePort {
  /** The session's calls so far, oldest first. */
  log(): readonly LogEntry[]
}

function systemTimers(): Timers {
  const open = new Map<number, ReturnType<typeof setTimeout>>()
  let next = 0
  return {
    set(fn, ms) {
      next += 1
      const handle = next
      open.set(
        handle,
        setTimeout(() => {
          open.delete(handle)
          fn()
        }, ms),
      )
      return handle
    },
    clear(handle) {
      clearTimeout(open.get(handle))
      open.delete(handle)
    },
  }
}

export function checkContext(context: DecideInput['context']): void {
  const limit = String(MAX_CONTEXT_STRING)
  const count = Object.keys(context).length
  if (count > MAX_CONTEXT_ENTRIES)
    throw new ContextError(
      'context-too-many-entries',
      '*',
      `has ${String(count)} entries; the limit is ${String(MAX_CONTEXT_ENTRIES)}`,
    )
  // The types allow only primitives; the check is for values that arrive from JSON and bypass them.
  for (const [key, value] of Object.entries(context) as [string, unknown][]) {
    if (key.length > MAX_CONTEXT_STRING) {
      // The key itself is not shown: an over-long key is where message text would hide.
      throw new ContextError(
        'context-key-too-long',
        '*',
        `has a key of ${String(key.length)} characters; the limit is ${limit}`,
      )
    }
    if (typeof value === 'string') {
      if (value.length > MAX_CONTEXT_STRING)
        throw new ContextError(
          'context-value-too-long',
          key,
          `has ${String(value.length)} characters; the limit is ${limit}`,
        )
    } else if (value !== null && typeof value !== 'number' && typeof value !== 'boolean') {
      throw new ContextError('context-value-not-primitive', key, 'is not a string, number, boolean or null')
    }
  }
}

const inUnit = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1

function checkRange(question: Question, answer: Answer): FallbackReason | null {
  if (question.type === 'predicate' && answer.type === 'predicate')
    return inUnit(answer.probability) ? null : 'out-of-range'
  if (question.type === 'score' && answer.type === 'score') {
    const ok = Number.isFinite(answer.score) && answer.score >= question.min && answer.score <= question.max
    return ok ? null : 'out-of-range'
  }
  return null
}

function checkAnswer(question: Question, answer: Answer | undefined): FallbackReason | null {
  if (answer?.type !== question.type) return 'invalid-answer'
  if (question.type === 'choice' && answer.type === 'choice') {
    return question.choices.includes(answer.choice) ? null : 'out-of-choice'
  }
  return checkRange(question, answer)
}

/** Why a decision cannot stand, or null when every asked question has a valid, confident-enough answer. */
export function rejection(
  questions: readonly Question[],
  decision: Decision,
  minConfidence: number,
): FallbackReason | null {
  for (const q of questions) {
    const why = checkAnswer(q, decision.answers[q.id])
    if (why) return why
    const confidence = decision.confidence[q.id]
    if (confidence !== undefined && confidence !== null && !(typeof confidence === 'number' && inUnit(confidence)))
      return 'invalid-answer' // the contract's confidence is 0 to 1 or null
    if (typeof confidence === 'number' && !(confidence >= minConfidence)) return 'low-confidence'
  }
  return null
}

type Outcome = { ok: true; decision: Decision } | { ok: false; reason: FallbackReason }

function race(adapter: DecidePort, input: DecideInput, ms: number, timers: Timers, controller: AbortController) {
  return new Promise<Outcome>((resolve) => {
    const settle = (outcome: Outcome) => {
      timers.clear(handle)
      input.signal.removeEventListener('abort', onAbort)
      resolve(outcome)
    }
    // The caller gave up: stop the adapter and settle now, whatever the adapter does with its signal.
    const onAbort = () => {
      controller.abort()
      settle({ ok: false, reason: 'aborted' })
    }
    const handle = timers.set(() => {
      controller.abort()
      settle({ ok: false, reason: 'timeout' })
    }, ms)
    input.signal.addEventListener('abort', onAbort, { once: true })
    // An answer that comes after the timeout or the abort won is ignored: a promise settles once.
    Promise.resolve()
      .then(() => adapter.decide({ ...input, signal: controller.signal }))
      .then(
        (decision) => {
          settle({ ok: true, decision })
        },
        () => {
          settle({ ok: false, reason: 'error' })
        },
      )
  })
}

/** The reason a decision cannot stand. A decision too malformed to read (null, no `answers`) is an invalid answer. */
function verdict(questions: readonly Question[], decision: Decision, minConfidence: number): FallbackReason | null {
  try {
    return rejection(questions, decision, minConfidence)
  } catch {
    return 'invalid-answer'
  }
}

/** A fresh copy of a valid answer, holding only the fields its type defines: never an object the adapter kept. */
function copyAnswer(a: Answer): Answer {
  if (a.type === 'predicate') return { type: 'predicate', probability: a.probability }
  if (a.type === 'choice') return { type: 'choice', choice: a.choice }
  return { type: 'score', score: a.score }
}

/** A frozen copy of answers, so neither the caller nor the adapter can rewrite what was logged. */
function frozenAnswers(answers: Readonly<Record<string, Answer>>): Readonly<Record<string, Answer>> {
  return Object.freeze(Object.fromEntries(Object.entries(answers).map(([id, a]) => [id, Object.freeze(copyAnswer(a))])))
}

/** The decision rebuilt from validated fields only: the asked answers and confidences, a name and a token count. */
function keepAsked(questions: readonly Question[], decision: Decision, name: string): Omit<Decision, 'elapsedMs'> {
  const answers: Record<string, Answer> = {}
  const confidence: Record<string, number | null> = {}
  for (const q of questions) {
    const answer = decision.answers[q.id]
    if (answer) answers[q.id] = answer
    confidence[q.id] = decision.confidence[q.id] ?? null
  }
  const adapter = typeof decision.adapter === 'string' && decision.adapter !== '' ? decision.adapter : name
  const tokens = decision.inputTokens
  const inputTokens = typeof tokens === 'number' && Number.isInteger(tokens) && tokens >= 0 ? tokens : null
  return { answers: frozenAnswers(answers), confidence: Object.freeze(confidence), adapter, inputTokens }
}

/**
 * Asks the fallback each question on its own, so one it cannot answer (or answers badly) does not cost the others. The
 * questions are asked together and each is held to what is left of the call's deadline, so a fallback that stalls
 * cannot hold the call past it: its question stays out of `answers`. The caller's abort does not reach the fallback, which is what answers an abort.
 */
async function fallbackAnswers(
  fallback: DecidePort,
  input: DecideInput,
  ms: number,
  timers: Timers,
): Promise<Readonly<Record<string, Answer>>> {
  const asked = await Promise.all(
    input.questions.map(async (q) => {
      const one = { ...input, questions: [q], signal: new AbortController().signal }
      const outcome = await race(fallback, one, ms, timers, new AbortController())
      if (!outcome.ok) return null
      try {
        const answer = outcome.decision.answers[q.id]
        return answer && checkAnswer(q, answer) === null ? ([q.id, answer] as const) : null
      } catch {
        return null // a fallback result too malformed to read
      }
    }),
  )
  return frozenAnswers(Object.fromEntries(asked.filter((entry) => entry !== null)))
}

/** Wraps any port so that the contract's guarantees hold. The late answer of a cut adapter is discarded. */
export function guarded(adapter: DecidePort, options: GuardOptions = {}): GuardedPort {
  const deadline = options.deadlineMs ?? DEADLINE_MS
  const minConfidence = options.minConfidence ?? 0
  const fallback = options.fallback ?? rulesAdapter
  const now = options.now ?? (() => performance.now())
  const timers = options.timers ?? systemTimers()
  const name = options.name ?? 'adapter'
  const entries: LogEntry[] = []

  return {
    // Entries and their answers are frozen when logged, so handing out the array's copy is enough.
    log: () => [...entries],
    async decide(input) {
      checkContext(input.context)
      const started = now()
      const outcome = input.signal.aborted
        ? ({ ok: false, reason: 'aborted' } satisfies Outcome)
        : await race(adapter, input, deadline, timers, new AbortController())
      const reason = outcome.ok ? verdict(input.questions, outcome.decision, minConfidence) : outcome.reason
      const questions = Object.freeze(input.questions.map((q) => Object.freeze({ id: q.id, type: q.type })))
      if (outcome.ok && reason === null) {
        const elapsedMs = now() - started
        const decision = { ...keepAsked(input.questions, outcome.decision, name), elapsedMs }
        entries.push(
          Object.freeze({
            adapter: decision.adapter,
            questions,
            answers: decision.answers,
            elapsedMs,
            fellBack: false,
            reason,
          }),
        )
        return decision
      }
      // One deadline for the whole call: the fallback gets only the time left, and none after the caller's abort. A
      // fallback that answers at once (the rules adapter) still answers, since its answer comes before any timer.
      const left = input.signal.aborted ? 0 : Math.max(0, deadline - (now() - started))
      const answers = await fallbackAnswers(fallback, input, left, timers)
      const elapsedMs = now() - started
      const confidence: Record<string, number | null> = {}
      for (const q of input.questions) confidence[q.id] = null
      entries.push(Object.freeze({ adapter: name, questions, answers, elapsedMs, fellBack: true, reason }))
      return { answers, confidence, adapter: FALLBACK_ADAPTER, elapsedMs, inputTokens: null }
    },
  }
}
