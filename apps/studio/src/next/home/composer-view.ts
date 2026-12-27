// What the Home composer says and when it can send (02 section 5.1 and 07, I-1 to I-3), without React so a node test
// holds it. The composer sends a private message to Sophia: nothing else, to no one else.
import { lengthOf } from '../../features/personal/characters.ts'
import type { Unsent } from '../../features/personal/write-words.ts'

/** The accessible name of the field. */
export const FIELD_NAME = 'Message Sophia'
/** Who sees what is written here, said beside the field and named by it (I-2). */
export const SCOPE_LINE = 'Only you and Sophia see this'
export const PLACEHOLDER = 'Ask Sophia'
/** As the person's own space says it (features/personal/PersonalComposer.tsx). */
export const CANT = 'Sophia can’t answer here yet'
export const asksFor = (can: boolean, talks: boolean): string => (!can ? CANT : talks ? 'Or write' : PLACEHOLDER)
export const SEND_LABEL = 'Send'
export const SENDING = 'Sending…'
export const SENT = 'Sent. Sophia’s answer is in Personal.'
export const OPEN_PERSONAL = 'Open Personal'
export const TRY_AGAIN = 'Try again'
export const NOT_READY = 'Getting ready to send…'
export const NOT_READY_FAILED = 'Couldn’t get ready to send. Nothing was sent.'
export const WAITS = 'Another tab is sending a message. Yours is still here.'
export const SIGNED_OUT_NOTE = 'Sign in again to send.'
/** The most one message holds (the same limit the Personal composer counts to). */
export const MOST = 4000

/** Where one send stands, for the line under the field. */
export type Phase =
  { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'waiting' } | { kind: 'failed'; why: Unsent }

export const IDLE: Phase = { kind: 'idle' }

/** What went wrong, in words a person can act on. The text is always still in the field, and the line says so. */
const FAILED: Record<Unsent, string> = {
  unsent: 'Not sent. Your words are still here.',
  unconfirmed: 'No answer came back, so it may have been sent. Try again sends it once: it carries the same key.',
  erased: 'Your personal space was erased, so this was not sent. Your words are still here.',
}

const PHASE_WORDS: Record<Exclude<Phase['kind'], 'failed'>, string | null> = {
  idle: null,
  sending: SENDING,
  sent: SENT,
  waiting: WAITS,
}

/** The line under the field, `null` when there is nothing to say. */
export function statusWords(phase: Phase): string | null {
  if (phase.kind === 'failed') return FAILED[phase.why]
  return PHASE_WORDS[phase.kind]
}

/** A failed or unknown send offers Try again, which sends the same words under the same key. */
export const offersTryAgain = (phase: Phase): boolean => phase.kind === 'failed' && phase.why !== 'erased'

/** The words that went out stay in sight while they go and once they are received; typing again lets them go. */
export const showsOut = (phase: Phase): boolean => phase.kind === 'sending' || phase.kind === 'sent'

/** The words that went out, and the epoch of the personal space they were written in. */
export interface Out {
  readonly text: string
  readonly epoch: number
}

/**
 * What the row over the field shows: the words that went out, while they go and once received, in the epoch they were
 * written in. A later epoch is an erasure (here or on another device): what was erased is not shown again, whatever
 * the send came to (Codex P2 on #665).
 */
export const outShown = (out: Out | null, phase: Phase, epoch: number): string | null =>
  out !== null && out.epoch === epoch && showsOut(phase) ? out.text : null

/** A sent message offers the way to her answer. */
export const offersPersonal = (phase: Phase): boolean => phase.kind === 'sent'

/** The length the service checks: of the words, not the spaces around them (as the Personal composer counts). */
export const lengthOfWords = (text: string): number => lengthOf(text.trim())

export interface Readiness {
  /** The personal space's epoch, as the projects read gives it; unknown until read. */
  epoch: number | undefined
  text: string
  phase: Phase
}

/** Whether Send can go now: something is written, it fits, the epoch is known, and nothing is on its way. */
export function canSend({ epoch, text, phase }: Readiness): boolean {
  if (epoch === undefined || phase.kind === 'sending') return false
  const length = lengthOfWords(text)
  return length > 0 && length <= MOST
}

/** How far over the most one message holds, or 0. */
export const overBy = (text: string): number => Math.max(0, lengthOfWords(text) - MOST)

export const overWords = (over: number): string =>
  `${over.toLocaleString('en-US')} over the most one message holds (${MOST.toLocaleString('en-US')}). Shorten it to send.`

/** What the field's keys do: Enter sends, Shift+Enter is a new line, Enter while composing text belongs to the input method. */
export function keyAction(key: string, shift: boolean, composing: boolean): 'send' | 'newline' | 'none' {
  if (key !== 'Enter' || composing) return 'none'
  return shift ? 'newline' : 'send'
}
