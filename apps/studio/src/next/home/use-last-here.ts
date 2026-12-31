// The visit before this one (last-here.ts), and this one kept for the next: as Home is left, or the page is.
import { useEffect, useState } from 'react'
import { hereNow, lastHere } from './last-here.ts'

export function useLastHere(account: string): number | null {
  const [last] = useState(() => lastHere(account, Date.now()))
  useEffect(() => {
    const here = () => hereNow(account, Date.now())
    here()
    document.addEventListener('visibilitychange', here)
    return () => {
      here()
      document.removeEventListener('visibilitychange', here)
    }
  }, [account])
  return last
}
