// Whether the person was there when she answered (answered.ts): it is said to whoever comes back to their space.
import { useEffect, useRef, useState } from 'react'
import type { SpaceRead } from '../../../api/personal.ts'
import { browserStore, seenOf, sees, standsOf, whenOf } from './answered.ts'

/** The page is in front of someone, as far as the browser knows. */
export function useShown(): boolean {
  const [shown, setShown] = useState(() => !document.hidden)
  useEffect(() => {
    const look = () => setShown(!document.hidden)
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [])
  return shown
}

interface Looks {
  account: string
  space: SpaceRead | undefined
  /** Their space is on screen, and isn't locked. */
  here: boolean
  /** Something more was said since. */
  goesOn: boolean
}
/** When she answered, to whoever wasn't here; null once one goes on, or was here all along. */
export function useAway({ account, space, here, goesOn }: Looks): string | null {
  const [away, setAway] = useState<string | null>(null)
  const looks = useShown() && here
  const came = useRef(false)
  useEffect(() => {
    if (!looks) {
      came.current = false
      setAway(null)
    }
  }, [looks])
  useEffect(() => {
    if (!looks || !space) return
    const [store, comes] = [browserStore(), !came.current]
    came.current = true
    const stands = standsOf(space, seenOf(store, account, space.epoch))
    if (comes && stands?.is === 'answered') setAway(whenOf(stands.at, new Date()))
    sees(store, account, space)
  }, [looks, space, account])
  useEffect(() => {
    if (goesOn) setAway(null)
  }, [goesOn])
  return away
}
