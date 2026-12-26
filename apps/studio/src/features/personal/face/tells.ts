// Being told of her answer beyond the page (docs/plans/personal-face-to-face.md, «What can happen»): only once one asks to be, on this browser,
// and only that she answered, never what: a notification is read by whoever is near. It is asked for where a wait is long, for there one sees
// what it is for.
import { useSyncExternalStore } from 'react'
import { canNotify } from '../../../app/notify.ts'
import type { Tells } from './told.ts'

const KEY = 'sophia.personal.tells'
const heard = new Set<() => void>()
const said = () => {
  for (const hear of heard) hear()
}
const kept = (): boolean => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}
function keep(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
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
