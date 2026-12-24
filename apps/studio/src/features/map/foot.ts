// The foot of a section (docs/plans/one-place-two-ways.md) has the room in its middle, where the Studio has its dock: the shell, which has the
// call, puts its small dock there while there is such a foot, and in the bar where there is none. Outside React.
import { useSyncExternalStore } from 'react'

export interface Foot {
  el: HTMLElement
  /** Who is in the room, by name, before one joins them. */
  who: readonly string[]
}

let foot: Foot | null = null
const told = new Set<() => void>()

export function haveFoot(next: Foot | null): void {
  foot = next
  for (const tell of told) tell()
}

const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}

export const useFoot = (): Foot | null =>
  useSyncExternalStore(
    listen,
    () => foot,
    () => null,
  )
