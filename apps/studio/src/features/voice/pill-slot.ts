// Where a call shows out of its own project (CallPill.tsx) has a place for what goes on in it (map/call/CallNow.tsx): the project kept out of
// sight, which has the call, puts it there, as a section's foot has it (map/foot.ts). Outside React.
import { useSyncExternalStore } from 'react'

export interface Slot {
  el: HTMLElement
  /** Back to its room. */
  open: () => void
}

let slot: Slot | null = null
const told = new Set<() => void>()

export function haveSlot(next: Slot | null): void {
  slot = next
  for (const tell of told) tell()
}

const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}

export const useSlot = (): Slot | null => useSyncExternalStore(listen, () => slot)
