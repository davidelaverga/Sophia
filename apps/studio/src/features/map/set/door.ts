// The way from one's study into the room everybody meets in (desk.ts): the eye goes to the door, and through it is there.
import { useSyncExternalStore } from 'react'

/** So long it takes to be at the door; and to be out of the study, whose page goes a moment later. */
const TAKES = { there: 640, gone: 1600 }

let at = false
const told = new Set<() => void>()
function set(next: boolean) {
  at = next
  for (const tell of told) tell()
}

export const useAtDoor = (): boolean =>
  useSyncExternalStore(
    (tell) => {
      told.add(tell)
      return () => told.delete(tell)
    },
    () => at,
    () => false,
  )

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Goes through it, and then `go`; at once where there is no study to go out of. The first press is the one on its way. */
export function throughDoor(go: () => void): void {
  if (at) return
  if (calm() || !document.querySelector('[data-next][data-room]')) {
    go()
    return
  }
  set(true)
  setTimeout(() => {
    go()
    setTimeout(() => set(false), TAKES.gone)
  }, TAKES.there)
}
