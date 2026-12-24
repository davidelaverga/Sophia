// Where on the map a person is, kept in the address after the `#`, so a place on it can be shared and Back steps out: all
// of it, one goal, or one piece. A press adds an entry; a move by hand only corrects the one there is.
import { useCallback, useEffect, useState } from 'react'
import { useOnBackForward } from '../../app/useOnBackForward.ts'
import { DECISION, GOAL, linkedId, linkHash, TASK, TODO } from '../resources/link.ts'
import { ADDRESS_NAMED } from '../resources/useAddressed.ts'

export type Where = { at: 'all' } | { at: 'island'; id: string } | { at: 'piece'; key: string }

const PIECE = '#on-'
/** A task named by the decision it waits on (map-layout.ts, spotAt). */
const DECIDES = 'decision:'
export const ALL: Where = { at: 'all' }

export function whereIn(hash: string): Where {
  const key = linkedId(hash, PIECE)
  if (key) return { at: 'piece', key }
  // As the lists name them, so a link to a task or to a decision opens it here too.
  const task = linkedId(hash, TASK)
  if (task) return { at: 'piece', key: `task:${task}` }
  const todo = linkedId(hash, TODO)
  if (todo) return { at: 'piece', key: `todo:${todo}` }
  const decision = linkedId(hash, DECISION)
  if (decision) return { at: 'piece', key: `${DECIDES}${decision}` }
  const id = linkedId(hash, GOAL)
  return id ? { at: 'island', id } : ALL
}

export const hashOf = (w: Where): string =>
  w.at === 'piece' ? linkHash(w.key, PIECE) : w.at === 'island' ? linkHash(w.id, GOAL) : ''

/** The same place, however it was reached. */
export const placeKey = (w: Where): string => hashOf(w) || 'all'

/** `order`: which section it is, for each has its own places. */
export function useWhere(order: string) {
  const [at, setAt] = useState(() => ({ order, where: whereIn(window.location.hash) }))
  // Another section begins where its address says, from the first frame of it.
  const here = at.order === order ? at : { order, where: whereIn(window.location.hash) }
  if (here !== at) setAt(here)
  const { where } = here
  const setWhere = useCallback((to: Where) => setAt((was) => ({ ...was, where: to })), [])
  useOnBackForward(() => setWhere(whereIn(window.location.hash)))
  // Something of it was named from elsewhere on the page (project-go.tsx).
  useEffect(() => {
    const named = () => setWhere(whereIn(window.location.hash))
    window.addEventListener(ADDRESS_NAMED, named)
    return () => window.removeEventListener(ADDRESS_NAMED, named)
  }, [setWhere])
  const go = useCallback(
    (to: Where, how: 'press' | 'hand' = 'press') => {
      const hash = hashOf(to)
      if (hash === window.location.hash) return setWhere(to)
      const url = `${window.location.pathname}${window.location.search}${hash}`
      if (how === 'press') window.history.pushState(null, '', url)
      else window.history.replaceState(window.history.state, '', url)
      return setWhere(to)
    },
    [setWhere],
  )
  return { where, go }
}
