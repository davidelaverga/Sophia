// Whether the Studio stands in its set now, and where that is on the stage: who sits there reads it (figure/Gathered.tsx),
// and use-set.ts says it. Null while it is on its way, and wherever the room can't be drawn: people are then as they were.
import { useSyncExternalStore } from 'react'
import { haveTable } from '../../voice/table.ts'
import type { SetPlace } from './place.ts'

let now: SetPlace | null = null
const told = new Set<() => void>()

const same = (a: SetPlace | null, b: SetPlace | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.which === b.which &&
    (['left', 'top', 'w', 'h'] as const).every((k) => Math.abs(a[k] - b[k]) < 0.5) &&
    (['x', 'y', 'w', 'h'] as const).every((k) => Math.abs(a.stage[k] - b.stage[k]) < 0.5))

export function setSet(next: SetPlace | null): void {
  if (same(now, next)) return
  now = next
  haveTable(next !== null)
  for (const tell of told) tell()
}

const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}

export const useSetPlace = (): SetPlace | null =>
  useSyncExternalStore(
    listen,
    () => now,
    () => null,
  )
