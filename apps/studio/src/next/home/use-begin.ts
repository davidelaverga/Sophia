// Where someone is in beginning with Sophia (begin.ts), as this page has it: moved on as each thing is made, and the projects are
// read again so what was made is on the board.
import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { ProjectSummary } from '@sophia/contracts'
import { beginOf, keep, readKept, type Begin, type Kept } from './begin.ts'

export interface Beginning {
  /** What there is to do now; null, there is nothing left to begin with. */
  begin: Begin | null
  /** They began on this page: what comes says what it is for. */
  begun: boolean
  onCreated: (project: Pick<Kept, 'projectId' | 'title'>) => void
  onStep: (step: Kept['step'] | null) => void
}

export function useBegin(
  account: string,
  viewer: string,
  projects: readonly ProjectSummary[],
  listed: boolean,
): Beginning {
  const client = useQueryClient()
  const [kept, setKept] = useState<Kept | null>(() => readKept(account))
  const begin = listed ? beginOf(projects, kept) : null
  const [begun, setBegun] = useState(false)
  if (begin && !begun) setBegun(true)
  const to = useCallback(
    (next: Kept | null) => {
      keep(account, next)
      setKept(next)
      void client.invalidateQueries({ queryKey: ['projects', viewer] })
      void client.invalidateQueries({ queryKey: ['snapshot'] })
    },
    [account, viewer, client],
  )
  return {
    begin,
    begun,
    onCreated: (project) => to({ ...project, step: 'people' }),
    onStep: (step) => to(step && kept ? { ...kept, step } : null),
  }
}
