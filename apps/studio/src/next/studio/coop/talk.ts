// What a live session shows of itself on the stage (VP-08 candidate; SIMULATED, from the recording): of the talk, only
// the last turn; of what Sophia does in the background, only her latest step. Each new one takes the place of the one
// before, and the whole of either is one press away, as a card beside the design. Pure.
import { clock, type Session } from './session.ts'
import { EDIT_FAILED, EDIT_MISSING, EDIT_STOPPED, EDIT_UNAVAILABLE, type Edit } from './words.ts'

export interface Turn {
  readonly who: 'sophia' | 'you'
  readonly words: string
  /** The session's live time when it was said. */
  readonly atMs: number
  /** The person typed it on this page: it is theirs, not the recording's. */
  readonly typed?: true
}

export interface Step {
  readonly words: string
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
export function withTurn(turns: readonly Turn[], turn: Turn): readonly Turn[] {
  const last = turns.at(-1)
  const again = last && !turn.typed && last.who === turn.who && last.words === turn.words
  return again ? turns : kept(turns, turn)
}

export const withStep = (steps: readonly Step[], step: Step): readonly Step[] => kept(steps, step)

/** The one turn the stage shows. */
export const lastTurn = (turns: readonly Turn[]): Turn | null => turns.at(-1) ?? null

/** «0:12»: when in the session something was said or done. */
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

/**
 * The one line the small element shows: her latest step while she edits, then what the edit came to. Null where there
 * is no edit to speak of, and then there is no element.
 */
export function progressLine(edit: Edit, steps: readonly Step[], names: Names): string | null {
  if (edit.kind === 'none') return null
  if (edit.kind === 'editing') return steps.at(-1)?.words ?? `Starting ${names.next}`
  if (edit.kind === 'ready') return names.made ? `${names.made} is ready` : EDIT_MISSING
  return ENDED[edit.kind]
}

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
  /** «0:12», or nothing for what has no moment of its own (how the edit ended). */
  readonly at: string | null
}

/** The full activity, oldest first: every step she took, then what it came to. */
export function activity(edit: Edit, steps: readonly Step[], names: Names): readonly Row[] {
  const rows: Row[] = steps.map((s) => ({ words: s.words, at: stamp(s.atMs) }))
  const end = outcome(edit, names)
  return end ? [...rows, { words: end, at: null }] : rows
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
