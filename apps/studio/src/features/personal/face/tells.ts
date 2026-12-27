// Being told of her answer beyond the page (docs/plans/personal-face-to-face.md, «What can happen»): only once one asks to be, on this browser,
// and only that she answered, never what: a notification is read by whoever is near. It is asked for where a wait is long, for there one sees
// what it is for.
import { useSyncExternalStore } from 'react'
import { canNotify } from '../../../app/notify.ts'
import { ofOwner } from '../../../app/own-things.ts'
import type { Tells } from './told.ts'

const KEY = 'sophia.personal.tells'
/** Each asks for themselves: nobody is told of what is another's on the same browser. */
const mine = () => (ofOwner() ? `${KEY}.${ofOwner().slice(0, -1)}` : KEY)
const heard = new Set<() => void>()
const said = () => {
  for (const hear of heard) hear()
}
const kept = (): boolean => {
  try {
    return localStorage.getItem(mine()) === '1'
  } catch {
    return false
  }
}
function keep(on: boolean): void {
  try {
    if (on) localStorage.setItem(mine(), '1')
    else localStorage.removeItem(mine())
  } catch {
    // Nothing is kept here: it is asked again next time.
  }
}

export function tellsNow(): Tells {
  if (typeof Notification === 'undefined' || Notification.permission === 'denied') return 'blocked'
  return kept() && canNotify() ? 'does' : 'can'
}
/** Asked by a press: the browser asks in turn, once. */
export async function askToBeTold(): Promise<void> {
  try {
    const answer = await Notification.requestPermission()
    keep(answer === 'granted')
  } catch {
    keep(false)
  }
  said()
}
export function stopBeingTold(): void {
  keep(false)
  said()
}
function listen(hear: () => void) {
  heard.add(hear)
  return () => {
    heard.delete(hear)
  }
}
export const useTells = (): Tells => useSyncExternalStore(listen, tellsNow)
