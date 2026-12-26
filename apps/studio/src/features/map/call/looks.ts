// How this person looks at what is shared in the call (shown.ts): one choice, whether it is pressed on the board, on the picture itself or at the
// foot of the page. Outside React.
import { useSyncExternalStore } from 'react'
import type { Looks } from './shown.ts'

let looks: Looks = 'near'
const told = new Set<() => void>()

export const looksNow = (): Looks => looks
export function lookAt(next: Looks): void {
  if (next === looks) return
  looks = next
  for (const tell of told) tell()
}

const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
export const useLooks = (): Looks => useSyncExternalStore(listen, looksNow)
