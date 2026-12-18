// What a live session shows of itself on the stage (VP-08 candidate; SIMULATED, from the recording): of the talk, only
// the last turn; of what Sophia does in the background, only her latest step. Each new one takes the place of the one
// before, and the whole of either is one press away, as a card beside the design. Pure.
import { SIMULATED } from '../words.ts'
import { saidIn } from './mode.ts'
import type { Does } from './script.ts'
import { clock, type Session } from './session.ts'
import { EDIT_FAILED, EDIT_MISSING, EDIT_STOPPED, EDIT_UNAVAILABLE, type Edit } from './words.ts'

export interface Turn {
  /** Its number in the session's talk, from 1: it stays the turn's own once older turns are no longer kept. */
  readonly id: number
  readonly who: 'sophia' | 'you'
  readonly words: string
  /** The session's live time when it was said. */
  readonly atMs: number
  /** The person typed it on this page: it is theirs, not the recording's. */
  readonly typed?: true
}

export interface Step {
  readonly words: string
  /** What kind of thing she is doing: it picks the step's sign. */
  readonly kind: Does
  readonly atMs: number
}

export const WHO = { sophia: 'Sophia', you: 'You' } as const
/** The most a list keeps: a session is bounded, and so is what a page holds of it. */
export const KEPT_MOST = 200

const kept = <T>(list: readonly T[], item: T): T[] => [...list, item].slice(-KEPT_MOST)

/**
 * The talk with one more turn. The same words said twice in a row by the same voice are one turn, in the recording:
 * what the person types twice they said twice.
 */
export function withTurn(turns: readonly Turn[], turn: Omit<Turn, 'id'>): readonly Turn[] {
  const last = turns.at(-1)
  const again = last && !turn.typed && last.who === turn.who && last.words === turn.words
  return again ? turns : kept(turns, { ...turn, id: (last?.id ?? 0) + 1 })
}

/** Whose a turn is, in words: what the person says in the recording is the recording's, and says so. */
export const whoOf = (turn: Turn): string =>
  turn.who === 'you' && !turn.typed ? `${WHO.you} · ${SIMULATED.toLowerCase()}` : WHO[turn.who]

export const withStep = (steps: readonly Step[], step: Step): readonly Step[] => kept(steps, step)

/** When she has said the last word of the line she is on: 0 where the last turn is not hers. */
export function freeAt(turns: readonly Turn[]): number {
  const last = turns.at(-1)
  return last?.who === 'sophia' ? last.atMs + saidIn(last.words) : 0
}

/** The one turn the stage shows. */
export const lastTurn = (turns: readonly Turn[]): Turn | null => turns.at(-1) ?? null

/** «0:12»: when in the session something was said. */
export const stamp = (atMs: number): string => clock(atMs)

interface Names {
  /** The version on screen, «B2». */
  label: string
  /** The version she is making, «B3». */
  next: string
  /** Its name once it is there. */
  made: string | null
}

/** What an edit that came to nothing says, by how it ended. */
const ENDED = { unavailable: EDIT_UNAVAILABLE, failed: EDIT_FAILED, stopped: EDIT_STOPPED } as const

/** What a sign can stand for: a kind of step, or how the edit ended. */
export type NowKind = Does | 'ready' | 'stopped' | 'unavailable'

/** Her state as the small element shows it: the words, and which sign goes in front of them. */
export interface Now {
  readonly words: string
  readonly kind: NowKind
}

/** The sign of an edit that came to nothing: a version that could not be made or read is unavailable. */
const ENDED_KIND = { unavailable: 'unavailable', failed: 'unavailable', stopped: 'stopped' } as const

/**
 * What the small element shows, and all it shows: her latest step while she edits, then what the edit came to. Null
 * where there is no edit to speak of, and then there is no element.
 */
export function progressNow(edit: Edit, steps: readonly Step[], names: Names): Now | null {
  if (edit.kind === 'none') return null
  if (edit.kind === 'editing') {
    const last = steps.at(-1)
    return last ? { words: last.words, kind: last.kind } : { words: `Starting ${names.next}`, kind: 'editing' }
  }
  if (edit.kind === 'ready') {
    return names.made
      ? { words: `${names.made} is ready`, kind: 'ready' }
      : { words: EDIT_MISSING, kind: 'unavailable' }
  }
  return { words: ENDED[edit.kind], kind: ENDED_KIND[edit.kind] }
}

/** The element's words alone. */
export const progressLine = (edit: Edit, steps: readonly Step[], names: Names): string | null =>
  progressNow(edit, steps, names)?.words ?? null

/** What the edit came to, as the last row of the full activity: null while she is still at it. */
export function outcome(edit: Edit, names: Names): string | null {
  if (edit.kind === 'none' || edit.kind === 'editing') return null
  if (edit.kind === 'ready') {
    return names.made ? `${names.made} is ready. ${names.label} is still the one on screen.` : EDIT_MISSING
  }
  return ENDED[edit.kind]
}

export interface Row {
  readonly words: string
  readonly kind: NowKind
  /** A step she has finished, the one she is on, or how the edit ended. No row carries a time: their order says it. */
  readonly state: 'done' | 'now' | 'end'
}

/** The full activity, oldest first: every step she took, the one she is on marked, then what it came to. */
export function activity(edit: Edit, steps: readonly Step[], names: Names): readonly Row[] {
  const now = progressNow(edit, steps, names)
  if (now === null) return []
  const editing = edit.kind === 'editing'
  const rows: Row[] = steps.map((s, at) => ({
    words: s.words,
    kind: s.kind,
    state: editing && at === steps.length - 1 ? 'now' : 'done',
  }))
  // Before her first step she is starting, and that is the row she is on.
  if (editing) return rows.length > 0 ? rows : [{ ...now, state: 'now' }]
  return [...rows, { words: outcome(edit, names) ?? now.words, kind: now.kind, state: 'end' }]
}

/** What her light shows of her: the engine's own modes. */
export type Voice = 'rest' | 'listen' | 'think' | 'speak' | 'work'
/** How long after a line of hers the light still speaks, and after one of the person's it thinks. */
const SPEAKS_MS = 4000
const THINKS_MS = 2500

/** Her light from what she is doing: at work while she edits, speaking just after her line, thinking just after the
 * person's, listening between, and at rest while no session runs. */
export function voiceOf(session: Session, editing: boolean, last: Turn | null): Voice {
  if (session.phase !== 'live') return 'rest'
  if (editing) return 'work'
  if (last?.who === 'sophia' && session.quietMs < SPEAKS_MS) return 'speak'
  return last?.who === 'you' && session.quietMs < THINKS_MS ? 'think' : 'listen'
}
