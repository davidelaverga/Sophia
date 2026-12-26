// A talk with Sophia that goes on where the person goes: it is seen on Home as it is in their own space (home/talk/HomeTalk.tsx). She hears
// nobody who can't see that she does: where the talk isn't shown soon after it was carried there, it ends.
import { useSyncExternalStore } from 'react'
import { directorNow } from './director.ts'
import { now } from './store.ts'

/** From where on it is this talk: what was said before that is in their own space. */
export interface Since {
  /** The last turn that was served then, and how many lines there were beside those. */
  turn: number
  lines: number
}
const SHOWN = 3000
let since: Since | null = null
let seen = false
let waits: ReturnType<typeof setTimeout> | undefined
const heard = new Set<() => void>()
function tells(is: Since | null): void {
  since = is
  for (const hear of heard) hear()
}
const listen = (hear: () => void) => {
  heard.add(hear)
  return () => {
    heard.delete(hear)
  }
}
export const useElsewhere = (): Since | null => useSyncExternalStore(listen, () => since)

const LINES = 2
/** One goes on with it on Home: with what was said last there. */
export function carriesHome(): void {
  seen = false
  tells({ turn: Infinity, lines: Math.max(0, now().live.length - LINES) })
  clearTimeout(waits)
  waits = setTimeout(() => {
    if (!seen && now().talks) directorNow()?.ends()
  }, SHOWN)
}
/** She is spoken to from Home. */
export function comesHome(turn: number): void {
  if (since !== null) return
  // Of what was said before only what she still asks is seen.
  const { live, choices } = now()
  tells({ turn, lines: live.length - (choices.length > 0 ? 1 : 0) })
}
/** It is there to be seen. */
export const isShown = (): void => {
  seen = true
}
export const leavesHome = (): void => tells(null)
