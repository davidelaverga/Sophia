// The tasks people gave this person that were finished since the page opened, here or on the board they are on: Home has them in
// their place as done, for as long as the person is on it (docs/plans/where-it-takes-me.md).
import { useSyncExternalStore } from 'react'
import { goesWithAccount } from '../../app/own-things.ts'
import type { Mine } from '../map/day.ts'

/**
 * How it stands: it can be taken back, for nobody was told yet; it is being told; everyone sees it. Or it isn't known whether
 * it was saved, or it wasn't.
 */
export type Stands = 'undoes' | 'told' | 'done' | 'unsure' | 'refused'

export interface Finished {
  task: Mine
  /** Where it stood in the list, so it stays there. */
  at: number
  stands: Stands
}

/** It is marked as done, for as long as nothing says otherwise. */
export const isMarked = ({ stands }: Pick<Finished, 'stands'>): boolean => stands !== 'unsure' && stands !== 'refused'

let all: readonly Finished[] = []
const heard = new Set<() => void>()
const now = (next: readonly Finished[]) => {
  all = next
  for (const one of heard) one()
}

export const isFinished = (is: Finished): void => now([...all.filter((f) => f.task.id !== is.task.id), is])
export const notFinished = (id: string): void => now(all.filter((f) => f.task.id !== id))
/** What became of one that is there; where nobody is on their Home any more, there is none. */
export const nowStands = (id: string, stands: Stands): void =>
  now(all.map((f) => (f.task.id === id ? { ...f, stands } : f)))
let here = 0
/** Their Home is on the page, until what this gives is called: what was done by then has been seen. */
export function onHome(): () => void {
  here += 1
  return () => {
    here -= 1
    // It may only be drawn again, in the same place.
    setTimeout(() => here === 0 && now([]), 0)
  }
}

const listen = (one: () => void) => {
  heard.add(one)
  return () => heard.delete(one)
}
export const useFinished = (): readonly Finished[] =>
  useSyncExternalStore(
    listen,
    () => all,
    () => all,
  )

export interface Shown {
  task: Mine
  /** What was made of it here, if anything. */
  is: Finished | null
}
/** What there is to do, with what was finished where it stood; one that wasn't saved is there only while it is still theirs. Pure. */
export function withFinished(mine: readonly Mine[], finished: readonly Finished[]): Shown[] {
  const done = new Map(finished.map((f) => [f.task.id, f]))
  const shown = mine.map((task): Shown => ({ task, is: done.get(task.id) ?? null }))
  const has = new Set(mine.map((t) => t.id))
  const gone = finished.filter((f) => !has.has(f.task.id) && f.stands !== 'refused')
  for (const f of gone.toSorted((a, b) => a.at - b.at))
    shown.splice(Math.min(f.at, shown.length), 0, { task: f.task, is: f })
  return shown
}

goesWithAccount(() => {
  all = []
})
