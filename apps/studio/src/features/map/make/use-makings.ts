// Reads what Sophia makes for the project, and sends what a person does with it (api/makings.ts). Read often only while something
// goes on, or someone is at it. A press has its own key: sent again after no reply it is the same press, and nothing is made twice.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError } from '../../../api/client.ts'
import {
  askChange,
  getMakings,
  approveMaking,
  startMaking,
  stopMaking,
  writeLine,
  type MakingScope,
} from '../../../api/makings.ts'
import type { Identity } from '../../../app/dev-identity.ts'
import { MAKINGS } from '../../../app/makings.ts'
import { snapshotKey } from '../../studio/useProjectFeed.ts'
import { isUnderWay, type Making } from './making.ts'

const PACE = { goes: 1000, rests: 5000 }
/** For so long after it is ready somebody comes to look at it. */
const FRESH = 30_000
const isFresh = ({ standing, ended }: Making) => standing === 'ready' && ended !== null && Date.now() - ended < FRESH
const NOTHING: readonly Making[] = []

type Sends =
  | { does: 'start' | 'stop'; id: string }
  | { does: 'approve'; id: string; version: number; criteria: readonly string[] }
  | { does: 'ask'; id: string; place: string; text: string; kind: 'change' | 'comment' }
  | { does: 'write'; id: string; line: string | null; text: string | null }

const PLAIN = { start: startMaking, stop: stopMaking }
function sent(scope: MakingScope, key: string, what: Sends): Promise<void> {
  if (what.does === 'ask')
    return askChange(scope, what.id, key, { place: what.place, text: what.text, kind: what.kind })
  if (what.does === 'approve')
    return approveMaking(scope, what.id, key, { version: what.version, criteria: what.criteria })
  if (what.does === 'write') return writeLine(scope, what.id, key, { line: what.line, text: what.text })
  return PLAIN[what.does](scope, what.id, key)
}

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
    : 'No reply yet. Try again: it is never made twice'

export function useMakings({ projectId, identity }: { projectId: string; identity: Identity }): Makings {
  const client = useQueryClient()
  const queryKey = ['makings', projectId, identity.name]
  const scope = { token: identity.token, projectId }
  const { data = NOTHING } = useQuery({
    queryKey,
    queryFn: ({ signal }) => getMakings(scope, signal),
    // With all of the projects there is no board to make anything on.
    enabled: MAKINGS && projectId !== '',
    retry: false,
    refetchInterval: ({ state }) => (state.data?.some((m) => isUnderWay(m) || isFresh(m)) ? PACE.goes : PACE.rests),
  })
  const { mutate, isPending, error } = useMutation({
    mutationFn: ({ what, key }: { what: Sends; key: string }) => sent(scope, key, what),
    // The same press, once more: the key goes with it.
    retry: (times, why) => times < 1 && !(why instanceof ApiError && why.status > 0 && why.status < 500),
    onSettled: async (_done, _why, { what }) => {
      // Approved, it is one of the project's own reports: they are read again before it is said to be there.
      if (what.does === 'approve') await client.invalidateQueries({ queryKey: snapshotKey(projectId, identity.name) })
      return client.invalidateQueries({ queryKey })
    },
  })
  return {
    all: data,
    send: (what) => mutate({ what, key: crypto.randomUUID() }),
    sending: isPending,
    trouble: error ? whyOf(error) : null,
  }
}
