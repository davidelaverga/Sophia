// How much of a project waits on this person, as its board of Tasks has it (features/map): the one count the bar, the tab's title
// and the board itself say. It is told by whatever draws the project, which has all of it read; until then nothing is known of it.
import { useCallback, useSyncExternalStore } from 'react'
import { goesWithAccount } from './own-things.ts'

const counts = new Map<string, number>()
const heard = new Set<() => void>()

export function tellForYou(projectId: string, count: number | null): void {
  if ((counts.get(projectId) ?? null) === count) return
  if (count === null) counts.delete(projectId)
  else counts.set(projectId, count)
  for (const one of heard) one()
}

const subscribe = (one: () => void) => {
  heard.add(one)
  return () => heard.delete(one)
}
export const useForYou = (projectId: string): number | null =>
  useSyncExternalStore(
    subscribe,
    useCallback(() => counts.get(projectId) ?? null, [projectId]),
  )

goesWithAccount(() => counts.clear())
