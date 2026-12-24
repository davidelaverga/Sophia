// Which project's room one was in last: from there one comes out to all of them (use-rooms.ts). When that was is kept for their
// Home, which says what changed in it since (home/last-open.ts).
import { useEffect } from 'react'
import { openNow } from '../../home/last-open.ts'

let last: string | null = null
export const lastIn = (): string | null => last

export function useIn(projectId: string | undefined, account: string): void {
  useEffect(() => {
    if (projectId === undefined) return undefined
    last = projectId
    const here = () => openNow(account, projectId, Date.now())
    here()
    document.addEventListener('visibilitychange', here)
    return () => {
      here()
      document.removeEventListener('visibilitychange', here)
    }
  }, [projectId, account])
}
