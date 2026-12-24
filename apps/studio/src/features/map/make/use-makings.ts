// Reads what Sophia makes for the project, and sends what a person does with it (api/makings.ts). Read often only while something
// goes on, or someone is at it. A press has its own key: sent again after no reply it is the same press, and nothing is made twice.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError } from '../../../api/client.ts'
import { askChange, getMakings, startMaking, stopMaking } from '../../../api/makings.ts'
import type { Identity } from '../../../app/dev-identity.ts'
import { MAKINGS } from '../../../app/makings.ts'
import { isUnderWay, type Making } from './making.ts'

const PACE = { goes: 1000, rests: 5000 }
const NOTHING: readonly Making[] = []

type Sends = { does: 'start' | 'stop'; id: string } | { does: 'ask'; id: string; place: string; text: string }

export interface Makings {
  all: readonly Making[]
  send: (what: Sends) => void
  sending: boolean
  /** Why what was pressed last didn't go; null once something did. */
  trouble: string | null
}

const whyOf = (error: Error): string =>
  error instanceof ApiError && error.status >= 400 && error.status < 500
    ? 'That wasn’t taken. Nothing was changed'
    : 'No reply yet. Press it again: it is never made twice'

export function useMakings({ projectId, identity }: { projectId: string; identity: Identity }): Makings {
  const client = useQueryClient()
  const queryKey = ['makings', projectId, identity.name]
  const scope = { token: identity.token, projectId }
  const { data = NOTHING } = useQuery({
    queryKey,
    queryFn: ({ signal }) => getMakings(scope, signal),
    enabled: MAKINGS,
    retry: false,
    refetchInterval: ({ state }) =>
      state.data?.some((m) => isUnderWay(m) || m.standing === 'ready') ? PACE.goes : PACE.rests,
  })
  const { mutate, isPending, error } = useMutation({
    mutationFn: ({ what, key }: { what: Sends; key: string }) =>
      what.does === 'ask'
        ? askChange(scope, what.id, key, { place: what.place, text: what.text })
        : (what.does === 'start' ? startMaking : stopMaking)(scope, what.id, key),
    // The same press, once more: the key goes with it.
    retry: (times, why) => times < 1 && !(why instanceof ApiError && why.status > 0 && why.status < 500),
    onSettled: () => client.invalidateQueries({ queryKey }),
  })
  return {
    all: data,
    send: (what) => mutate({ what, key: crypto.randomUUID() }),
    sending: isPending,
    trouble: error ? whyOf(error) : null,
  }
}
