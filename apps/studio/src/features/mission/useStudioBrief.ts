import { CancelledError, skipToken, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ApiError } from '../../api/client.ts'
import { getMission } from '../../api/mission.ts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { missionKey } from './mission-view.ts'

interface Access {
  generation: number
  refusal: number
  denied: boolean
}

const INITIAL_ACCESS: Access = { generation: 0, refusal: 0, denied: false }
const accessKey = (projectId: string, principal: string) => ['studio-brief-access', projectId, principal] as const
const briefKey = (projectId: string, principal: string) => [...missionKey(projectId), 'studio', principal] as const

/** Studio's two Brief readers share a permission boundary for this account and project. */
export function useStudioBrief(projectId: string, identity: Identity, cursor: string | undefined) {
  const client = useQueryClient()
  const principal = accountOf(identity)
  const key = accessKey(projectId, principal)
  const { data: access = INITIAL_ACCESS } = useQuery<Access>({
    queryKey: key,
    queryFn: skipToken,
    initialData: INITIAL_ACCESS,
    gcTime: Infinity,
  })
  const scope = [...briefKey(projectId, principal), access.generation] as const
  const mission = useQuery({
    queryKey: [...scope, cursor],
    queryFn: () => readBrief(client, projectId, identity.token, key, scope),
    placeholderData: (data, previous) =>
      scope.every((part, index) => previous?.queryKey[index] === part) ? data : undefined,
  })
  return { mission, access }
}

async function readBrief(
  client: QueryClient,
  projectId: string,
  token: string,
  key: ReturnType<typeof accessKey>,
  scope: readonly [...ReturnType<typeof briefKey>, number],
) {
  const generation = scope[4]
  const accessNow = () => client.getQueryData<Access>(key) ?? INITIAL_ACCESS
  const refusalAtStart = accessNow().refusal
  let data: Awaited<ReturnType<typeof getMission>>
  try {
    data = await getMission(token, projectId)
  } catch (error: unknown) {
    const current = accessNow()
    if (definitiveDenial(error) && (current.denied || current.generation === generation)) {
      // Repeated refusals invalidate pending recoveries without starting another read.
      const refusal = current.refusal + 1
      if (current.denied) {
        client.setQueryData<Access>(key, { ...current, refusal })
      } else {
        // Retire every cursor in the generation that had access.
        client.setQueryData<Access>(key, { generation: generation + 1, refusal, denied: true })
        client.removeQueries({ queryKey: scope })
      }
    }
    throw error
  }
  if (data.projectId !== projectId) throw new Error('Brief did not match the project')
  const current = accessNow()
  if (current.generation !== generation || current.refusal !== refusalAtStart) throw new CancelledError()
  if (current.denied) client.setQueryData<Access>(key, { ...current, denied: false })
  return data
}

const definitiveDenial = (error: unknown) => error instanceof ApiError && [401, 403].includes(error.status)
