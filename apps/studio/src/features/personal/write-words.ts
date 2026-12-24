// What a refused or lost personal write says, in words a person can act on. Database wording never reaches the page.
import { ApiError } from '../../api/client.ts'

const MOVED_ON = new Set(['stale_revision', 'invalid_state', 'not_found', 'request_erased'])

/**
 * A refusal saying the space moved on since it was read: another tab or a second press got there first, what the write
 * acts on is gone, or the person erased the space since (request_erased: that write is gone for good).
 */
export const movedOn = (err: unknown): boolean => err instanceof ApiError && MOVED_ON.has(err.code)

/** Refused because the space was erased since this page read it: what was read is from before the erasure. */
export const refusedAsErased = (err: unknown): boolean => err instanceof ApiError && err.code === 'request_erased'

/** The Personal API's definitive refusal to keep a message when no companion can answer. */
export const refusedAsUnavailable = (err: unknown): boolean =>
  err instanceof ApiError &&
  err.status === 503 &&
  err.code === 'unavailable' &&
  err.message === 'Sophia can’t answer here yet. Nothing was kept.'

export type ReplyRetryNotice = 'refused' | 'missing' | 'unsupported'

export const replyAvailabilityWords = {
  checking: 'Checking reply availability…',
  available: 'New replies are available.',
  unavailable: 'New replies are still unavailable here.',
  unverified: 'New reply availability couldn’t be confirmed.',
  unsupported: 'This server can’t check reply availability.',
  failed: 'Couldn’t check reply availability. Try again.',
} as const

export type ReplyAvailabilityFeedback = keyof typeof replyAvailabilityWords
export type ReplyAvailabilityResult = Exclude<ReplyAvailabilityFeedback, 'checking'>

/** Only a definitive Personal refusal changes the row's action. A missing route is safe on an older API. */
export function replyRetryNotice(err: unknown, recover: boolean): ReplyRetryNotice | null {
  if (!recover) return refusedAsUnavailable(err) ? 'refused' : null
  if (!(err instanceof ApiError)) return null
  if (err.status === 404) return 'unsupported'
  return err.code === 'not_found' && err.message === 'No saved answer was found for this turn.' ? 'missing' : null
}

/** The space is read again after this failure: it moved on, or no answer came back and it may have changed. */
export const readsAgain = (err: unknown): boolean =>
  movedOn(err) || (err instanceof ApiError && err.code === 'outcome_unknown')

/** Why a note wasn't forgotten, or that nobody can say yet: each true as it is read (forget-write.ts). */
const NOT_FORGOTTEN = {
  unknown: 'No answer came back, so it may or may not be forgotten. Once you’re connected, your notes show how it is.',
  'still-here': 'That didn’t go through, and the note is still here: nothing was forgotten. Try again.',
  changed: 'What goes with it changed, so nothing was forgotten. Press Forget to see it again.',
  'already-gone': 'That note was already gone.',
} as const

export class ForgetRefused extends Error {
  constructor(why: keyof typeof NOT_FORGOTTEN) {
    super(NOT_FORGOTTEN[why])
  }
}

export function personalFailure(err: unknown): string {
  if (err instanceof ForgetRefused) return err.message
  if (!(err instanceof ApiError)) return 'That didn’t go through. Try again.'
  if (err.code === 'request_erased') return 'Your personal space was erased. This is how it is now.'
  if (movedOn(err)) return 'That changed a moment ago. This is how it is now.'
  switch (err.code) {
    case 'notes_full':
      return 'Your notes are full: 2000 is the most a space keeps. Forget one to keep another.'
    case 'carried_full':
      return 'You’ve carried 2000 notes, the most one person can. Take one back to carry another.'
    case 'outcome_unknown':
      return 'No answer came back. This is how it is now.'
    case 'unavailable':
      return err.message
    case 'forbidden':
      return 'That isn’t yours to change here.'
    default:
      return 'That didn’t go through. Try again.'
  }
}

/** How a message that didn't go stands: erased with the space, maybe sent (no answer came back), or not sent. */
export type Unsent = 'erased' | 'unconfirmed' | 'unsent'

export function unsent(err: unknown): Unsent {
  if (err instanceof ApiError && err.code === 'request_erased') return 'erased'
  if (err instanceof ApiError && err.code === 'outcome_unknown') return 'unconfirmed'
  return 'unsent'
}
