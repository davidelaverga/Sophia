// Each project's brief, for Home (docs/plans/what-sophia-knows.md): what is proposed for it and waits for a yes, what was decided and
// what was noted. It is read where the project's own Brief reads it, once the rest of Home has been asked for.
import { useQueries } from '@tanstack/react-query'
import type { MissionContext } from '@sophia/contracts'
import { getMission } from '../../api/mission.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { missionKey } from '../mission/mission-view.ts'

const FRESH = 60_000

export interface Brief {
  is: MissionContext | undefined
  /** It was read, or couldn't be. */
  read: boolean
}

export const useBriefs = (projects: readonly { projectId: string }[], { token }: Identity): readonly Brief[] =>
  useQueries({
    queries: projects.map(({ projectId }) => ({
      queryKey: missionKey(projectId),
      queryFn: () => getMission(token, projectId),
      staleTime: FRESH,
      retry: 1,
    })),
    combine: (all) => all.map(({ data, failureCount }) => ({ is: data, read: data !== undefined || failureCount > 0 })),
  })
