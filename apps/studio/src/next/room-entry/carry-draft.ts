// What happens to the words typed on Home when the person enters a room (02 section 5.2): they go with them into the
// room's own composer, and the move sends nothing. They are handed over as the Room keeps a draft it has not been told
// a recipient for (`target: null`), so the Room itself asks where they go before Send can do anything: words typed
// "private to you" never reach a room without that second press. The words leave Home only once the tab holds them
// for the room.
import { DRAFT_MOST, keepTabDrafts, readTabDrafts } from '../../app/held-in-tab.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import type { RoomDraft } from '../../features/conversation/room-draft.ts'
import { keptOnDevice, onItsWayNow, readKept } from '../../features/personal/draft.ts'

/** Why the words stay on Home: none typed; a private send is still on its way (if it fails its words come back to Home's
 * field, joined to what was typed since, so those must still be there); the room holds words of its own; a call is live; or the tab cannot keep them. */
export type Stays = 'nothing' | 'sending' | 'room-has-words' | 'in-call' | 'too-long' | 'not-kept'

export type Carry = { kind: 'carry'; draft: RoomDraft } | { kind: 'stay'; why: Stays }

export interface Moment {
  /** What Home's composer holds. */
  typed: string
  /** The room's composer already holds unsent words: they are never written over. */
  roomHolds: boolean
  /** A call is live: its project stays mounted and would not read what the tab is handed, so nothing moves. */
  inCall: boolean
  /** A private send from Home has not been answered yet. */
  sending: boolean
}

/** Whether the words go with the person, and as what. Pure. */
export function carryPlan({ typed, roomHolds, inCall, sending }: Moment): Carry {
  if (typed.trim() === '') return { kind: 'stay', why: 'nothing' }
  if (sending) return { kind: 'stay', why: 'sending' }
  if (inCall) return { kind: 'stay', why: 'in-call' }
  if (roomHolds) return { kind: 'stay', why: 'room-has-words' }
  if (typed.length > DRAFT_MOST) return { kind: 'stay', why: 'too-long' }
  return { kind: 'carry', draft: { text: typed, target: null } }
}

/** The words a kept room draft holds, in either shape the tab has kept one (bare words, or words with a recipient). */
export function wordsOf(kept: unknown): string {
  const text = kept && typeof kept === 'object' && 'text' in kept ? kept.text : kept
  return typeof text === 'string' ? text : ''
}

/**
 * The address with the room's chat open in it (`?panel=chat`, which the Studio reads as it opens): the carried words are
 * in the chat's composer, so the person arrives looking at them. Pure.
 */
export function chatOpenIn(path: string, search: string, hash: string, panel: 'chat' | 'brief' = 'chat'): string {
  const params = new URLSearchParams(search)
  params.set('panel', panel)
  return `${path}?${params.toString()}${hash}`
}

/** Names the chat in the address just opened, in place: no new entry, so Back still leaves the room in one step. */
export function showChat(): void {
  const { pathname, search, hash } = window.location
  window.history.replaceState(window.history.state, '', chatOpenIn(pathname, search, hash))
}

/** And its brief, in the same way: for what is read there before it is decided (home/Asked.tsx). */
export function showBrief(): void {
  const { pathname, search, hash } = window.location
  window.history.replaceState(window.history.state, '', chatOpenIn(pathname, search, hash, 'brief'))
}

/** Shown under the entrance while Home's composer holds words. */
export const CARRY_NOTE = 'Your words come with you. Entering sends nothing.'

export interface Entering {
  /** Whose words (`accountOf`). */
  account: string
  /** The personal space's epoch, or undefined before it is known: nothing is typed then. */
  epoch: number | undefined
  projectId: string
  inCall: boolean
}

const roomAt = (account: string, projectId: string): HeldAt => ({ account, part: 'room', project: projectId })

/**
 * What entering now would do with Home's words, changing nothing: read from what the device and the tab hold, so the
 * entrance only promises a carry that will happen (words the device could not keep are not promised).
 */
export function wouldCarry({ account, epoch, projectId, inCall }: Entering): Carry {
  if (epoch === undefined) return { kind: 'stay', why: 'nothing' }
  const kept = readKept(account, epoch)
  return carryPlan({
    typed: kept.draft?.text ?? '',
    roomHolds: wordsOf(readTabDrafts(roomAt(account, projectId))).trim() !== '',
    inCall,
    sending: onItsWayNow(kept, Date.now()),
  })
}

/**
 * Moves Home's unsent words to the room being entered, if they may go (carryPlan). Home lets go of them only after the
 * tab reads them back for the room, so they are never in neither place.
 */
export function carryDraft(entering: Entering): Carry {
  const { account, epoch, projectId } = entering
  const plan = wouldCarry(entering)
  if (plan.kind === 'stay' || epoch === undefined) return plan
  const kept = readKept(account, epoch)
  const room = roomAt(account, projectId)
  keepTabDrafts(room, plan.draft)
  if (wordsOf(readTabDrafts(room)) !== plan.draft.text) return { kind: 'stay', why: 'not-kept' }
  keptOnDevice(account, { ...kept, draft: null }, epoch)
  return plan
}
