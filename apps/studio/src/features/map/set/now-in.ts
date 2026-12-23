// Which project's room one was in last: from there one comes out to all of them (use-rooms.ts).
import { useEffect } from 'react'

let last: string | null = null
export const lastIn = (): string | null => last

export function useIn(projectId: string | undefined): void {
  useEffect(() => {
    if (projectId !== undefined) last = projectId
  }, [projectId])
}
