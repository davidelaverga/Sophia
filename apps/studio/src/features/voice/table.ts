// How this person sees the call (docs/plans/call-thread.md): at the table of the room, where whoever is in it stays in their place whatever
// they send; or as faces, as large as there is room for. The table is there only where the room is drawn, which tells it here
// (map/set/now.ts). Which of the two is this person's own, kept on this device, and never another by itself. Outside React.
import { useSyncExternalStore } from 'react'

const KEY = 'sophia.call.faces.v1'

const stored = (): boolean => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}
let faces: boolean | undefined
let table = false
const told = new Set<() => void>()
const tellAll = () => {
  for (const tell of told) tell()
}

export function haveTable(is: boolean): void {
  if (is === table) return
  table = is
  tellAll()
}

/** Told just before it is another: where everyone is then is where they go from (map/call/faces-way.ts). */
const before = new Set<() => void>()
export function beforeFaces(tell: () => void): () => void {
  before.add(tell)
  return () => {
    before.delete(tell)
  }
}

/** When it was last another. */
let turned = Number.NEGATIVE_INFINITY
const JUST = 1200
export const justFaces = (): boolean => performance.now() - turned < JUST

export const seesFaces = (): boolean => (faces ??= stored())
export function seeFaces(is: boolean): void {
  if (is === seesFaces()) return
  for (const tell of before) tell()
  turned = performance.now()
  faces = is
  try {
    if (is) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // As it is for as long as the page lives.
  }
  tellAll()
}

const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
export const useTable = (): boolean => useSyncExternalStore(listen, () => table)
export const useFaces = (): boolean => useSyncExternalStore(listen, seesFaces)
