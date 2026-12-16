// The decide port (pilot contract 04 §5): one small, vendor-neutral interface that answers ordering questions, and
// `guarded`, which enforces what the contract promises whatever sits behind it: a hard deadline, a fallback to the
// rules order, a session log without personal content, and a context that cannot carry message text.
// It does not choose the fallback's answers itself (the fallback is a port too) and never grants an action.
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
/** The longest context string: a label or an id, never a sentence. */
export const MAX_CONTEXT_STRING = 40

/** A context value that could be message text. Thrown before any adapter is called. */
export class ContextError extends Error {
  readonly code = 'context-value-too-long'
  readonly key: string
  constructor(key: string, length: number) {
    super(`context value "${key}" has ${String(length)} characters; the limit is ${String(MAX_CONTEXT_STRING)}`)
    this.name = 'ContextError'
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
      open.set(next, setTimeout(fn, ms))
      return next
    },
    clear(handle) {
      clearTimeout(open.get(handle))
      open.delete(handle)
    },
  }
}

export function checkContext(context: DecideInput['context']): void {
  for (const [key, value] of Object.entries(context)) {
    if (typeof value === 'string' && value.length > MAX_CONTEXT_STRING) throw new ContextError(key, value.length)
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
    if (typeof confidence === 'number' && !(confidence >= minConfidence)) return 'low-confidence'
  }
  return null
}

type Outcome = { ok: true; decision: Decision } | { ok: false; reason: FallbackReason }

function race(adapter: DecidePort, input: DecideInput, ms: number, timers: Timers, controller: AbortController) {
  return new Promise<Outcome>((resolve) => {
    const handle = timers.set(() => {
      controller.abort()
      resolve({ ok: false, reason: 'timeout' })
    }, ms)
    const settle = (outcome: Outcome) => {
      timers.clear(handle)
      resolve(outcome)
    }
    // A late answer reaches `resolve` after the timeout won and is ignored: a promise settles once.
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

function keepAsked(questions: readonly Question[], decision: Decision): Decision {
  const answers: Record<string, Answer> = {}
  const confidence: Record<string, number | null> = {}
  for (const q of questions) {
    const answer = decision.answers[q.id]
    if (answer) answers[q.id] = answer
    confidence[q.id] = decision.confidence[q.id] ?? null
  }
  return { ...decision, answers, confidence }
}

/** Wraps any port so that the contract's guarantees hold. The late answer of a cut adapter is discarded. */
export function guarded(adapter: DecidePort, options: GuardOptions = {}): GuardedPort {
  const deadline = options.deadlineMs ?? DEADLINE_MS
  const minConfidence = options.minConfidence ?? 0
  const fallback = options.fallback ?? rulesAdapter
  const now = options.now ?? (() => performance.now())
  const timers = options.timers ?? systemTimers()
  const entries: LogEntry[] = []

  return {
    log: () => [...entries],
    async decide(input) {
      checkContext(input.context)
      const started = now()
      const controller = new AbortController()
      const relay = () => {
        controller.abort()
      }
      input.signal.addEventListener('abort', relay, { once: true })
      const outcome = input.signal.aborted
        ? ({ ok: false, reason: 'aborted' } satisfies Outcome)
        : await race(adapter, input, deadline, timers, controller)
      input.signal.removeEventListener('abort', relay)
      const elapsedMs = now() - started
      const reason = outcome.ok ? rejection(input.questions, outcome.decision, minConfidence) : outcome.reason
      const questions = input.questions.map((q) => ({ id: q.id, type: q.type }))
      if (outcome.ok && reason === null) {
        const decision = { ...keepAsked(input.questions, outcome.decision), elapsedMs }
        entries.push({
          adapter: decision.adapter,
          questions,
          answers: decision.answers,
          elapsedMs,
          fellBack: false,
          reason,
        })
        return decision
      }
      const rules = await fallback.decide({ ...input, signal: new AbortController().signal })
      const decision = { ...keepAsked(input.questions, rules), elapsedMs }
      const name = options.name ?? 'adapter'
      entries.push({ adapter: name, questions, answers: decision.answers, elapsedMs, fellBack: true, reason })
      return decision
    },
  }
}
