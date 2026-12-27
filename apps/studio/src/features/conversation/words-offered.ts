// Words for the room that something else on the page offers (map/make/, a question from the map): they are put in its field, for the person to read, change and
// send or not. They are never put over what is there already, and nothing is sent by itself.
import { useEffect, useSyncExternalStore } from 'react'
import { goesWithAccount } from '../../app/own-things.ts'
import { SOPHIA_WITHOUT_EXCHANGE, type RoomDraft } from './room-draft.ts'

/** For everyone in it, or for Sophia. */
export type To = 'room' | 'sophia'
interface Offered {
  words: string
  to: To
}
let offered: Offered | null = null
const told = new Set<() => void>()
const say = (next: Offered | null) => {
  offered = next
  for (const tell of told) tell()
}
const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
export const offerToRoom = (words: string, to: To = 'room'): void => say({ words, to })

export function useWordsOffered(draft: RoomDraft, onDraft: (draft: RoomDraft, expected?: RoomDraft) => void): void {
  const is = useSyncExternalStore(
    listen,
    () => offered,
    () => null,
  )
  useEffect(() => {
    if (is === null) return
    say(null)
    const target = is.to === 'sophia' ? SOPHIA_WITHOUT_EXCHANGE : ({ recipient: 'room', replyTo: null } as const)
    if (draft.text.trim() === '') onDraft({ text: is.words, target }, draft)
  }, [is, draft, onDraft])
}

goesWithAccount(() => {
  offered = null
})
