// The tasks people gave this person that were finished since the page opened, here or on the board they are on: Home has them in
// their place as done, for as long as the person is on it (docs/plans/where-it-takes-me.md).
import { useSyncExternalStore } from 'react'
import type { Mine } from '../map/day.ts'

export interface Finished {
  task: Mine
  /** Where it stood in the list, so it stays there. */
  at: number
  /** It can be taken back: nobody was told yet. */
  undoes: boolean
}

let all: readonly Finished[] = []
const heard = new Set<() => void>()
const now = (next: readonly Finished[]) => {
  all = next
  for (const one of heard) one()
}

export const isFinished = (is: Finished): void => now([...all.filter((f) => f.task.id !== is.task.id), is])
export const notFinished = (id: string): void => now(all.filter((f) => f.task.id !== id))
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
  done: Finished | null
}
/** What there is to do, with what was finished where it stood. Pure. */
export function withFinished(mine: readonly Mine[], finished: readonly Finished[]): Shown[] {
  const done = new Map(finished.map((f) => [f.task.id, f]))
  const shown = mine.map((task): Shown => ({ task, done: done.get(task.id) ?? null }))
  const has = new Set(mine.map((t) => t.id))
  for (const f of finished.filter((one) => !has.has(one.task.id)).toSorted((a, b) => a.at - b.at))
    shown.splice(Math.min(f.at, shown.length), 0, { task: f.task, done: f })
  return shown
}
