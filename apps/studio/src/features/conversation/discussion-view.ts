// Who the chat's message bar writes to (docs/plans/room-discussion.md): the room, always; Sophia too, while the person
// can talk to her now. A message being written keeps the target it was begun for: it never goes somewhere else
// because the call dropped or someone else took the floor. And what its line says of the room's message offline,
// beside the room's own note. Pure, so the rules and their words are unit-tested.
import { OFFLINE_WAITS, offlineWords } from '../personal/online.ts'
import { lostOffline, OFFLINE_JOIN } from '../voice/call-end.ts'

export type Target = 'room' | 'sophia'

export type RoomDraftTarget =
  | { recipient: 'room'; replyTo: string | null }
  | ({ recipient: 'sophia' } & ({ exchangeId: string; inputEpoch: number } | { exchangeId: null; inputEpoch: null }))

export interface RoomDraft {
  text: string
  target: RoomDraftTarget | null
}

export const SOPHIA_WITHOUT_EXCHANGE: RoomDraftTarget = { recipient: 'sophia', exchangeId: null, inputEpoch: null }

export const EMPTY_ROOM_DRAFT: RoomDraft = { text: '', target: null }

export function sameRoomTarget(left: RoomDraftTarget | null, right: RoomDraftTarget | null): boolean {
  if (left?.recipient === 'room') return right?.recipient === 'room' && left.replyTo === right.replyTo
  if (left?.recipient === 'sophia')
    return right?.recipient === 'sophia' && left.exchangeId === right.exchangeId && left.inputEpoch === right.inputEpoch
  return right === null
}

/** The targets the bar offers: the room always, Sophia while her conversation is open and the person holds the floor. */
export const targetsOf = (sophiaReady: boolean): readonly Target[] => (sophiaReady ? ['sophia', 'room'] : ['room'])

/** Where an empty bar starts: Sophia when she is ready (talking to her is what the bar did before), else the room. */
export const defaultTarget = (sophiaReady: boolean): Target => (sophiaReady ? 'sophia' : 'room')

export interface BarTarget {
  target: Target
  /** The other target the switch offers; null when there is none. */
  other: Target | null
  /** The message was begun for Sophia, who can't take it now: nothing is sent until the person moves it to the room. */
  held: boolean
}

/**
 * The bar's target: the one the message was begun for (`chosen`, fixed once something is written, or by the switch),
 * else where an empty bar starts. A message begun for Sophia stays hers while she can't take it: held, not moved.
 */
export function barTarget(chosen: Target | null, sophiaReady: boolean): BarTarget {
  const target = chosen ?? defaultTarget(sophiaReady)
  const held = target === 'sophia' && !sophiaReady
  const other = held ? 'room' : (targetsOf(sophiaReady).find((t) => t !== target) ?? null)
  return { target, other, held }
}

export const TARGET_WORDS: Record<Target, { label: string; placeholder: string }> = {
  room: { label: 'To the room', placeholder: 'Message the room…' },
  sophia: { label: 'To Sophia', placeholder: 'Message Sophia…' },
}

/**
 * What the bar's line says of the room's message while offline (costuras seam #8): what waits (offlineWords) in place
 * of what it said (`words`). The room's note in the chat's foot above it may say offline already. Under the lost
 * call's line (#467's, or the one whose try back in waits for the network, call-rejoin.md), the bar adds no line of its
 * own, and of a held message says only that it isn't confirmed (#467). Under
 * the Join from rest's line, a held message and words written keep their own lines (Luis 2026-10-19 chose the held
 * message's words), and only an empty bar's «Your words wait here», which would say offline again with nothing of
 * its own, steps aside.
 */
export function offlineBarWords(
  field: { going: boolean; held: string | null; written: boolean },
  words: string | null,
  roomNote: string | null,
): string | null {
  if (lostOffline(roomNote)) return field.held === null ? null : words
  const waits = offlineWords(field)
  if (roomNote === OFFLINE_JOIN && waits === OFFLINE_WAITS) return null
  return waits ?? words
}
