// All of a person's projects as the one room needs them (docs/plans/navigation.md): read from where each one's own screens read them, so what is done in
// one is so here.
import { useCallback, useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { getSince } from '../../api/vision.ts'
import { ATTENTION } from '../../app/attention.ts'
import { accountOf, tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { VISION } from '../../app/vision.ts'
import { useTasksIn } from '../home/tasks-of.ts'
import type { UpTo } from '../updates/mark-seen.ts'
import { recall, remember } from './map-changes.ts'
import { newInAll, ofAll, stoodNow, waitsIn, type OneOf } from './of-all.ts'
import type { Told } from './use-digest.ts'
import { useShelved } from './use-shelved.ts'

export type Named = { projectId: string; title: string }
const NONE: readonly Named[] = []

/** Each with its pieces, and all of them together; and whether that is all there is of them. */
export function useAll(projects: readonly Named[] = NONE, identity: Identity) {
  const [shelved, given] = [useShelved(projects, identity), useTasksIn(projects, identity)]
  const viewer = tokenSubject(identity.token)
  const each = useMemo(
    () => shelved.map(({ id, title, islands }, i): OneOf => ({ id, title, islands, tasks: given[i]?.tasks ?? [] })),
    [shelved, given],
  )
  const islands = useMemo(() => ofAll(each, viewer), [each, viewer])
  const parts = [...shelved, ...given]
  const state = !parts.every((p) => p.read) ? 'reading' : parts.some((p) => p.failed) ? 'failed' : 'here'
  return { each, islands, state } as const
}

/** How much of all of it waits on this person: what the bar says beside Tasks. */
export const useWaitsInAll = (identity: Identity, projects: readonly Named[] | undefined): number =>
  waitsIn(useAll(projects, identity).islands)

const listed = <T>(all: readonly { data: T | undefined; failureCount: number }[]) =>
  all.map(({ data, failureCount }) => ({ data, settled: data !== undefined || failureCount > 0 }))

const SERVES = VISION || ATTENTION

export interface NewOnes extends Pick<Told, 'changed' | 'lines' | 'read'> {
  upTo: readonly UpTo[]
}

/** What is new in all of them since this person last looked, as Updates has it in each. */
export function useNewInAll(each: readonly OneOf[], identity: Identity, shows: boolean): NewOnes {
  const read = useQueries({
    queries: each.map(({ id }) => ({
      // Under Updates' own key: a Mark as seen in one of them reads this again too.
      queryKey: ['vision', 'since', id, 'all'],
      queryFn: ({ signal }: { signal: AbortSignal }) => getSince(identity.token, id, signal),
      enabled: shows && SERVES,
      retry: false,
    })),
    combine: listed,
  })
  const account = accountOf(identity)
  return useMemo(() => {
    const all = each.map((project, i) => ({ project, since: read[i]?.data, stood: recall(account, project.id) }))
    const upTo = all.flatMap(({ project, since }) =>
      since ? [{ projectId: project.id, sequence: since.toSequence }] : [],
    )
    return { ...newInAll(all), upTo, read: !SERVES || read.every((r) => r.settled) ? 'here' : 'coming' }
  }, [each, read, account])
}

/** All of what is new was seen: in each project's own record, and on this device. */
export function useSeenAll(each: readonly OneOf[], identity: Identity): () => void {
  const account = accountOf(identity)
  return useCallback(() => {
    for (const one of each) if (one.islands.length > 0) remember(account, one.id, stoodNow(one))
  }, [each, account])
}
