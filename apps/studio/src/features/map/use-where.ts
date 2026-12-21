// Where on the map a person is, kept in the address after the `#`, so a place on it can be shared and Back steps out: all
// of it, one goal, or one piece. A press adds an entry; a move by hand only corrects the one there is.
import { useCallback, useState } from 'react'
import { useOnBackForward } from '../../app/useOnBackForward.ts'
import { GOAL, linkedId, linkHash } from '../resources/link.ts'

export type Where = { at: 'all' } | { at: 'island'; id: string } | { at: 'piece'; key: string }

const PIECE = '#on-'
export const ALL: Where = { at: 'all' }

export function whereIn(hash: string): Where {
  const key = linkedId(hash, PIECE)
  if (key) return { at: 'piece', key }
  const id = linkedId(hash, GOAL)
  return id ? { at: 'island', id } : ALL
}

export const hashOf = (w: Where): string =>
  w.at === 'piece' ? linkHash(w.key, PIECE) : w.at === 'island' ? linkHash(w.id, GOAL) : ''

/** The same place, however it was reached. */
export const placeKey = (w: Where): string => hashOf(w) || 'all'

export function useWhere() {
  const [where, setWhere] = useState<Where>(() => whereIn(window.location.hash))
  useOnBackForward(() => setWhere(whereIn(window.location.hash)))
  const go = useCallback((to: Where, how: 'press' | 'hand' = 'press') => {
    const hash = hashOf(to)
    if (hash === window.location.hash) return setWhere(to)
    const url = `${window.location.pathname}${window.location.search}${hash}`
    if (how === 'press') window.history.pushState(null, '', url)
    else window.history.replaceState(window.history.state, '', url)
    return setWhere(to)
  }, [])
  return { where, go }
}
