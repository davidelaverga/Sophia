// What the cooperation candidate says (VP-08). It names no price: what live mode costs a customer is for the page the
// note links to, once there is one. Every word of Sophia's here comes from a recording, and
// the page says «Simulated» wherever that is so. Pure.
import { clock, type Session, type Terms } from './session.ts'

export const COOP_PILL = 'Work live with Sophia'
export const COOP_WHAT =
  'Sophia sees the version on screen and your pins, and talks with you while she edits in the background. Nothing on your screen changes unless you choose it.'
export const COOP_SIMULATED =
  'Simulated: this session is a recording. No voice model runs, your microphone is not used, and no credit is used.'
/** The one thing said about cost before a session starts. */
export const COOP_CREDIT = 'Live mode uses credit faster.'
export const COOP_MORE = 'More about live mode'
/** Where the note's link goes: the page with the prices, which does not exist yet. Until it does, the note says so. */
export const COOP_MORE_HREF: string | null = null
export const COOP_MORE_COMING = 'A page with the details is coming.'
export const COOP_NOT_SERVED = 'Working live with Sophia is not served here yet.'
export const COOP_UNREAD = 'Whether Sophia can work live here could not be read. Nothing was started.'
export const MIC_NOTE = 'Microphone: simulated. This browser’s microphone is not asked for.'
/** The live element's own words: its state, the microphone in three words, and her turn before she has one. */
export const LIVE_STATE = 'Live with Sophia'
export const MIC_SHORT = 'Microphone not used'
export const LISTENING = 'Sophia is listening.'
export const TALK_SHOW = 'Show the conversation'
export const TALK_HIDE = 'Hide the conversation'
export const TALK_OPEN = 'The conversation is open.'
/** Under a turn too long for the stage: where the rest of it is, and the press that opens it. */
export const TURN_REST = 'The rest is in the conversation'
/** Under the whole conversation: which lines are the recording's and which are the person's own. */
export const TALK_NOTE =
  'Lines marked simulated are the recording’s. What you type is yours: it stays on this page and is sent nowhere.'
/** The two modes of a live session: how to leave each, and what the text box says of itself. */
export const TYPE_INSTEAD = 'Type instead'
export const TO_VOICE = 'Activate voice mode'
export const VOICE_TIP = 'Click to activate voice mode'
export const MESSAGE = 'Message Sophia'
export const TYPED_NOTE = 'Simulated: your message stays on this page'
export const SEND = 'Send'
/** What the recording says to a typed message once it has no recorded answer left. */
export const REPLY_NONE = 'This recording has no more answers. In a real session I would reply to what you type.'
/** What the small element is called as a button: her state, and that a press shows all of it. */
export const activityName = (line: string): string => `Sophia’s activity: ${line.replace(/\.$/, '')}. Show all`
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
