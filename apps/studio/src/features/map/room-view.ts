// Whether this person has the room round what they look at, or has it open and clear (docs/plans/studio-room.md): the same
// pieces either way, in every section, and kept on this device for the next time.
import { useEffect, useState, useSyncExternalStore } from 'react'

const KEY = 'sophia.room.clear.v1'
const told = new Set<() => void>()

function stored(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}
let clear: boolean | undefined
export const isClear = (): boolean => (clear ??= stored())

/** When it was last asked for, so the room is seen to open and not only to go. */
let turned = Number.NEGATIVE_INFINITY
const JUST = 1200
export const justTurned = (): boolean => performance.now() - turned < JUST

export function turnRoom(): void {
  clear = !isClear()
  turned = performance.now()
  try {
    if (clear) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // As it is for as long as the page lives.
  }
  for (const tell of told) tell()
}

const listen = (tell: () => void) => {
  told.add(tell)
  return () => told.delete(tell)
}
/** For as long as the room takes to open, or to be there again: what is written waits for it. */
const TAKES = 1050
export function useTurning(): boolean {
  const is = useClear()
  const [was, setWas] = useState(is)
  useEffect(() => {
    if (was === is) return undefined
    const timer = setTimeout(() => setWas(is), TAKES)
    return () => clearTimeout(timer)
  }, [was, is])
  return was !== is
}
export const useClear = (): boolean => useSyncExternalStore(listen, isClear)
