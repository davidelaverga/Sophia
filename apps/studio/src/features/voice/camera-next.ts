// Whether the next join turns the camera on: asked for beside Join on the pilot (docs/plans/room-says.md), off until then, and off
// again once it was used. Whatever joins reads it, a press or a key alike, so what is seen there is what happens.
import { useSyncExternalStore } from 'react'

let on = false
const heard = new Set<() => void>()

export const cameraNext = (): boolean => on
export function setCameraNext(next: boolean): void {
  if (next === on) return
  on = next
  for (const one of heard) one()
}
const subscribe = (one: () => void) => {
  heard.add(one)
  return () => heard.delete(one)
}
export const useCameraNext = (): boolean => useSyncExternalStore(subscribe, cameraNext, cameraNext)
