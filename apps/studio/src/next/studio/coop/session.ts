// A cooperation session's clock (VP-08, the candidate for working live with Sophia): it is entered by a press that has
// shown its terms, runs toward a budget, pauses itself after a stretch of quiet, and ends in words. Time is given to it,
// never read by it, so a test steps it. Pure. In this pilot nothing behind it is real: no voice model runs.

/** What a session costs and how it is bounded: shown before it starts. */
export interface Terms {
  readonly centsPerMinute: number
  /** The most one session runs, in milliseconds of live time. */
  readonly budgetMs: number
  /** The quiet after which it pauses itself. */
  readonly silenceMs: number
  /** Minutes left this month under the project's cap. */
  readonly capMinutesLeft: number
  /** Who pays, in words. */
  readonly payer: string
}

export type Phase = 'off' | 'asking' | 'live' | 'paused' | 'ended'
/** Why it is paused or ended. */
/** `gone`: what served the session stopped serving it while it ran. */
export type Why = 'silence' | 'you' | 'budget' | 'gone' | null

export interface Session {
  readonly phase: Phase
  /** Live time so far: paused time is not in it, and is not costed. */
  readonly liveMs: number
  /** Time since anything was last said, while live. */
  readonly quietMs: number
  readonly why: Why
}

export const OFF: Session = { phase: 'off', liveMs: 0, quietMs: 0, why: null }

/** The press that shows the terms: nothing has started. */
export const ask = (s: Session): Session => (s.phase === 'off' || s.phase === 'ended' ? { ...OFF, phase: 'asking' } : s)
/** «Not now»: as if never asked. */
export const notNow = (s: Session): Session => (s.phase === 'asking' ? OFF : s)
/** «Start», only from the terms. */
export const start = (s: Session): Session => (s.phase === 'asking' ? { ...OFF, phase: 'live' } : s)

/**
 * Live time passing. The budget ends it and a stretch of quiet pauses it, each at its own moment however long the step:
 * the clock stops there, and time past it is not counted.
 */
export function tick(s: Session, dtMs: number, terms: Terms): Session {
  if (s.phase !== 'live' || dtMs <= 0) return s
  const toBudget = terms.budgetMs - s.liveMs
  const toQuiet = terms.silenceMs - s.quietMs
  if (dtMs >= toBudget && toBudget <= toQuiet) {
    return { phase: 'ended', liveMs: terms.budgetMs, quietMs: 0, why: 'budget' }
  }
  if (dtMs >= toQuiet) return { phase: 'paused', liveMs: s.liveMs + toQuiet, quietMs: 0, why: 'silence' }
  return { ...s, liveMs: s.liveMs + dtMs, quietMs: s.quietMs + dtMs }
}

/** Something was said: the quiet starts over. */
export const heard = (s: Session): Session => (s.phase === 'live' ? { ...s, quietMs: 0 } : s)
export const pause = (s: Session): Session =>
  s.phase === 'live' ? { ...s, phase: 'paused', quietMs: 0, why: 'you' } : s
export const resume = (s: Session): Session =>
  s.phase === 'paused' ? { ...s, phase: 'live', quietMs: 0, why: null } : s
export const end = (s: Session): Session =>
  s.phase === 'live' || s.phase === 'paused' ? { ...s, phase: 'ended', quietMs: 0, why: 'you' } : s
/** What served the session no longer does: it ends there, and says so. */
export const gone = (s: Session): Session =>
  s.phase === 'live' || s.phase === 'paused' ? { ...s, phase: 'ended', quietMs: 0, why: 'gone' } : s

/** Whether a session is under way, live or paused. */
export const under = (s: Session): boolean => s.phase === 'live' || s.phase === 'paused'

/** The cost so far, in cents, rounded up: a started cent is a cent. */
export const costCents = (liveMs: number, terms: Terms): number => Math.ceil((liveMs / 60_000) * terms.centsPerMinute)

const two = (n: number): string => String(n).padStart(2, '0')
/** «1:05»: minutes and seconds, whole seconds only. */
export const clock = (ms: number): string => {
  const seconds = Math.floor(ms / 1000)
  return `${String(Math.floor(seconds / 60))}:${two(seconds % 60)}`
}
/** «$0.09» */
export const dollars = (cents: number): string => `$${String(Math.floor(cents / 100))}.${two(cents % 100)}`

const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0

/** Terms as read: anything that is not whole terms is no terms, so nothing is started on a guess. */
export function readTerms(value: unknown): Terms | null {
  if (typeof value !== 'object' || value === null) return null
  const get = (key: string): unknown => Reflect.get(value, key)
  const [centsPerMinute, budgetMs, silenceMs, cap, payer] = [
    get('centsPerMinute'),
    get('budgetMs'),
    get('silenceMs'),
    get('capMinutesLeft'),
    get('payer'),
  ]
  if (!positive(centsPerMinute) || !positive(budgetMs) || !positive(silenceMs)) return null
  if (typeof cap !== 'number' || !Number.isFinite(cap) || cap < 0) return null
  if (typeof payer !== 'string' || payer.trim() === '' || payer.length > 80) return null
  return { centsPerMinute, budgetMs, silenceMs, capMinutesLeft: cap, payer }
}
