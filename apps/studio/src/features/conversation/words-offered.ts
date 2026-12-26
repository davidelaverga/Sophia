// Words for the room that something else on the page offers (map/make/): they are put in its field, for the person to read, change and
// send or not. They are never put over what is there already, and nothing is sent by itself.
import { useEffect, useSyncExternalStore } from 'react'
import type { RoomDraft } from './room-draft.ts'

let offered: string | null = null
const told = new Set<() => void>()
const say = (next: string | null) => {
  offered = next
  for (const tell of told) tell()
}
const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
export const offerToRoom = (words: string): void => say(words)

export function useWordsOffered(draft: RoomDraft, onDraft: (draft: RoomDraft, expected?: RoomDraft) => void): void {
  const words = useSyncExternalStore(
    listen,
    () => offered,
    () => null,
  )
  useEffect(() => {
    if (words === null) return
    say(null)
    if (draft.text.trim() === '') onDraft({ text: words, target: { recipient: 'room', replyTo: null } }, draft)
  }, [words, draft, onDraft])
}
