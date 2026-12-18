// What the cooperation candidate says (VP-08). Every figure and every word of Sophia's here comes from a recording, and
// the page says «Simulated» wherever that is so. Pure.
import { clock, costCents, dollars, type Session, type Terms } from './session.ts'

export const COOP_PILL = 'Work live with Sophia'
export const COOP_WHAT =
  'Sophia sees the version on screen and your pins, and talks with you while she edits in the background. Nothing on your screen changes unless you choose it.'
export const COOP_SIMULATED =
  'Simulated: these figures and the session are a recording. No voice model runs, your microphone is not used, and nothing is charged.'
export const COOP_NOT_SERVED = 'Working live with Sophia is not served here yet.'
export const COOP_UNREAD = 'Whether Sophia can work live here could not be read. Nothing was started.'
export const MIC_NOTE = 'Microphone: simulated. This browser’s microphone is not asked for.'
export const PROPOSAL_NOTE = 'Sophia proposes this pin. It is not pinned until you confirm.'
export const COOP_GONE =
  'The session ended: working live with Sophia stopped being served here. Your pins and versions are kept.'
export const EDIT_UNAVAILABLE =
  'Sophia could not make a version here: none is served for this session. Nothing changed, and your comments are kept.'
export const EDIT_FAILED =
  'Whether the version Sophia was making is there could not be read. Nothing on your screen changed; the versions above show it if it is.'
export const EDIT_STOPPED =
  'Sophia stopped editing when the session ended. No version was made, and your comments are kept.'
export const EDIT_MISSING = 'The version Sophia made is no longer here.'
export const IN_CALL = 'You are in a call. This room’s people and captions are on Converse.'
export const HELD_WORDS = {
  elsewhere: (label: string) => `Go back to ${label} to pin it.`,
  'no-element': () => 'This render’s element map does not have that element now, so it cannot be pinned.',
} as const

const minutes = (ms: number): string => {
  const m = ms / 60_000
  return Number.isInteger(m) ? `${String(m)} minutes` : `${String(Math.round(ms / 1000))} seconds`
}
const seconds = (ms: number): string => `${String(Math.round(ms / 1000))} s`

/** The terms as the rows shown before anything starts. */
export const termRows = (t: Terms): readonly (readonly [string, string])[] => [
  ['Cost', `${dollars(t.centsPerMinute)} a minute while live`],
  ['Who pays', t.payer],
  ['Session', `Up to ${minutes(t.budgetMs)}, then it ends`],
  ['Quiet', `Pauses after ${seconds(t.silenceMs)} of quiet`],
  ['This month', `${String(t.capMinutesLeft)} minutes left under the project’s cap`],
]

/** «1:05 of 20:00 · $0.10 so far» */
export const clockLine = (s: Session, t: Terms): string =>
  `${clock(s.liveMs)} of ${clock(t.budgetMs)} · ${dollars(costCents(s.liveMs, t))} so far`

export function pausedLine(s: Session, t: Terms): string {
  return s.why === 'silence' ? `Paused after ${seconds(t.silenceMs)} of quiet` : 'Paused'
}

export function endedLine(s: Session, t: Terms): string {
  const kept = 'Your pins and versions are kept.'
  return s.why === 'budget'
    ? `The session reached its ${minutes(t.budgetMs)} and ended. ${kept}`
    : `The session ended at ${clock(s.liveMs)}. ${kept}`
}

export type Edit =
  | { kind: 'none' }
  | { kind: 'editing' }
  | { kind: 'ready'; versionId: string }
  | { kind: 'unavailable' }
  | { kind: 'failed' }
  /** The session ended while she was editing: nothing was made. */
  | { kind: 'stopped' }

interface Now {
  /** The version on screen, «B2». */
  label: string
  /** The name the next version would have, «B3». */
  next: string
  /** The name of the version she made, once it is there. */
  made: string | null
  edit: Edit
  /** A new version is being asked for by the person's own press. */
  asking: boolean
  /** The comments it is made from. */
  count: number
  live: boolean
}

const from = (count: number): string =>
  count === 0 ? '' : ` from ${count === 1 ? '1 comment' : `${String(count)} comments`}`

/** Her one line on the Build stage: what she is doing for this design, in plain words. */
export function sophiaLine({ label, next, made, edit, asking, count, live }: Now): string {
  if (edit.kind === 'ready' && made) return `${made} is ready · ${label} on screen`
  if (edit.kind === 'editing' || asking) return `Sophia is making ${next}${from(count)}`
  return live ? `Sophia is with you · ${label} on screen` : `Sophia is here · ${label} on screen`
}
