// Whether the next join turns the camera on: asked for beside Join on the pilot (docs/plans/room-says.md), off until then, and off
// again once it was used. Whatever joins reads it, a press or a key alike, so what is seen there is what happens. It was asked for in
// one room, and is for no other: joining another project turns no camera on.
import { useSyncExternalStore } from 'react'
import { goesWithAccount } from '../../app/own-things.ts'

/** The project one is in, by the page's own address; an invitation's page has the one it is for, and no other. */
const here = (): string =>
  typeof location === 'undefined' ? '' : (/\/p\/([^/?#]+)/u.exec(location.pathname)?.[1] ?? '')

/** The room it was asked for in; null while none has it. */
let on: string | null = null
const heard = new Set<() => void>()

export const cameraNext = (): boolean => on !== null && on === here()
export function setCameraNext(next: boolean): void {
  const is = next ? here() : null
  if (is === on) return
  on = is
  for (const one of heard) one()
}
const subscribe = (one: () => void) => {
  heard.add(one)
  return () => heard.delete(one)
}
export const useCameraNext = (): boolean => useSyncExternalStore(subscribe, cameraNext, cameraNext)

goesWithAccount(() => {
  on = null
})
