// How far a project is, for its ring on Home: what its goals have, and what people gave each other there. Pure.
import type { Island } from '../map/map-model.ts'
import type { Given } from './tasks-of.ts'

export interface HowFar {
  done: number
  total: number
}

/** People's tasks are counted where all of them were read: with only the open ones it would say that nothing is done. */
export function farOf(islands: readonly Pick<Island, 'done' | 'total'>[], given: Given | undefined): HowFar {
  const theirs = given?.whole ? given.tasks : []
  const own = { done: theirs.filter((t) => t.doneAt !== null).length, total: theirs.length }
  return islands.reduce((all, i) => ({ done: all.done + i.done, total: all.total + i.total }), own)
}
