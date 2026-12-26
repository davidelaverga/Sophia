import { useQuery, useQueryClient, type QueryClient, type QueryKey, type QueryState } from '@tanstack/react-query'
import { createContext, useContext, useId, useState } from 'react'
import { pilotUuid, readCreativeFlowPilot, type CreativeFlowPilotScope } from '../api/creative-flow-pilot.ts'
import { useOnline } from '../features/personal/online.ts'
import { tokenSubject } from './auth-callback.ts'
import { devIdentities, type Identity } from './dev-identity.ts'
import {
  CREATIVE_FLOW_RESEARCH_EXPLORE,
  CREATIVE_FLOW_RESOURCE_SIMULATION,
  LIVE_WORK_ASK,
  SIMULATED_WORK_ASK,
} from './native-resources.ts'

const MANAGED_EXPLORE = import.meta.env.VITE_SOPHIA_MANAGED_EXPLORE === '1'
const LOCAL_FINCH = import.meta.env.VITE_SOPHIA_LOCAL_CREATIVE_FLOW === 'finch-v1'
const CREATOR_PILOT_SURFACES = LIVE_WORK_ASK || MANAGED_EXPLORE || CREATIVE_FLOW_RESEARCH_EXPLORE
const FRESH_FOR = 60_000
type PilotGrant =
  { kind: 'signed'; scope: CreativeFlowPilotScope } | { kind: 'isolated'; profile: 'finch' | 'simulation' | 'dev' }

const loopback = (hostname: string) => ['127.0.0.1', 'localhost', '[::1]'].includes(hostname)

function localUrl(value: string) {
  try {
    const url = new URL(value)
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !url.username &&
      !url.password &&
      loopback(url.hostname)
    )
  } catch {
    return false
  }
}

function localServices() {
  const { VITE_API_URL: api, VITE_SUPABASE_URL: auth } = import.meta.env
  return loopback(globalThis.location.hostname) && (!api || localUrl(api)) && (!auth || localUrl(auth))
}

/** Local Finch and simulations require a local Studio and local services. Dev fixtures use their configured dev token. */
function isolated(identity: Identity, subject: string | null): 'finch' | 'simulation' | 'dev' | null {
  if (!localServices()) return null
  if (!subject && import.meta.env.DEV && devIdentities.some((fixture) => fixture.token === identity.token)) return 'dev'
  if (!import.meta.env.VITE_SUPABASE_URL) return null
  if (LOCAL_FINCH) return 'finch'
  if (CREATIVE_FLOW_RESOURCE_SIMULATION) return 'simulation'
  return null
}

function fresh(read: QueryState<CreativeFlowPilotScope | null> | undefined) {
  return read?.status === 'success' &&
    read.fetchStatus === 'idle' &&
    !read.isInvalidated &&
    Date.now() - read.dataUpdatedAt < FRESH_FOR
    ? read.data
    : null
}

function pilotRead(identity: Identity, projectId: string | null, active: boolean, ordinaryWork?: boolean) {
  const subject = tokenSubject(identity.token)
  const member = active && identity.role !== 'guest'
  const local = member ? isolated(identity, subject) : null
  const allowed =
    member && (CREATOR_PILOT_SURFACES || ordinaryWork) && !local && pilotUuid(subject) && pilotUuid(projectId)
  return { local, scope: allowed ? { subject, projectId } : null }
}

function leaseFor(client: QueryClient, key: QueryKey, current: () => PilotGrant | null) {
  const grant = current()
  if (grant?.kind !== 'signed') return null
  const query = client.getQueryCache().find<CreativeFlowPilotScope | null>({ queryKey: key, exact: true })
  if (!query) return null
  const { dataUpdateCount, dataUpdatedAt } = query.state
  const valid = () =>
    client.getQueryCache().get(query.queryHash) === query &&
    current()?.kind === 'signed' &&
    query.state.dataUpdateCount === dataUpdateCount
  return {
    grant,
    valid,
    watch(onLost: () => void) {
      const check = () => {
        if (!valid()) onLost()
      }
      const unsubscribe = client.getQueryCache().subscribe(({ query: changed }) => {
        if (changed === query) check()
      })
      const expiry = setTimeout(onLost, Math.max(0, dataUpdatedAt + FRESH_FOR - Date.now()))
      window.addEventListener('offline', check)
      return () => {
        unsubscribe()
        clearTimeout(expiry)
        window.removeEventListener('offline', check)
      }
    },
  }
}

interface PrototypeIntent {
  brief?: string | undefined
  feedback?: { version: string; receiptId: string } | undefined
}

// Keep addresses only. The last matching receipt can park them during a recheck, but never authorizes rendering.
function usePrototypeIntent(
  read: { data: CreativeFlowPilotScope | null | undefined; isSuccess: boolean },
  credential: { generation: number; checking: boolean },
  sameCredential: boolean,
) {
  const scope = sameCredential && credential.checking && read.isSuccess ? read.data : null
  const key = scope
    ? JSON.stringify([credential.generation, scope.actorId, scope.projectId, scope.conversationId])
    : null
  const [memory, setMemory] = useState<{ key: string | null; intent: PrototypeIntent }>({ key, intent: {} })
  if (memory.key !== key) setMemory({ key, intent: {} })
  if (!key || memory.key !== key) return undefined
  return {
    ...memory.intent,
    scopeKey: key,
    keep: (change: PrototypeIntent) =>
      setMemory((previous) => (previous.key === key ? { key, intent: { ...previous.intent, ...change } } : previous)),
  }
}

/** One memory-only receipt per active shell, subject, project and credential generation. */
export function useCreativeFlowPilot(
  identity: Identity,
  projectId: string | null,
  active: boolean,
  ordinaryWork?: boolean,
) {
  const client = useQueryClient()
  const instance = useId()
  const online = useOnline()
  const { local, scope } = pilotRead(identity, projectId, active, ordinaryWork)
  const checking = scope !== null && online
  const [credential, setCredential] = useState({ token: identity.token, checking, generation: 0 })
  const sameCredential = credential.token === identity.token && credential.checking === checking
  if (!sameCredential) setCredential({ token: identity.token, checking, generation: credential.generation + 1 })
  const key = ['creative-flow-pilot', instance, scope?.subject, projectId, credential.generation] as const
  const read = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      scope ? readCreativeFlowPilot(identity.token, scope.projectId, scope.subject, signal) : null,
    enabled: checking && sameCredential,
    // The dispatch guard reads the cache directly. Observe its inputs even when the stale flag stays false.
    notifyOnChangeProps: ['data', 'dataUpdatedAt', 'fetchStatus', 'status', 'isStale'],
    staleTime: FRESH_FOR,
    gcTime: 0,
    retry: false,
    refetchInterval: FRESH_FOR,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const current = (): PilotGrant | null => {
    if (local) return { kind: 'isolated', profile: local }
    if (!checking || !sameCredential || !navigator.onLine) return null
    const receipt = fresh(client.getQueryState<CreativeFlowPilotScope | null>(key))
    return receipt ? { kind: 'signed', scope: receipt } : null
  }
  // Subscribe to stale time as well as the result so an expired receipt disappears even if polling was delayed.
  const grant = read.isStale && !local ? null : current()
  const intent = usePrototypeIntent(read, credential, sameCredential)
  return {
    grant,
    current,
    prototypeIntent:
      grant?.kind === 'signed' && intent
        ? { ...intent, mountKey: JSON.stringify([intent.scopeKey, client.getQueryState(key)?.dataUpdateCount]) }
        : undefined,
    capture: () => leaseFor(client, key, current),
    recheck: () => void client.invalidateQueries({ queryKey: key, exact: true }),
  }
}

export const CreativeFlowPilot = createContext<ReturnType<typeof useCreativeFlowPilot> | null>(null)
export const usePilot = () => useContext(CreativeFlowPilot)
export const simulatedWork = (identity: Identity) =>
  SIMULATED_WORK_ASK && identity.role !== 'guest' && isolated(identity, tokenSubject(identity.token)) !== null

export const pilotExplore = (grant: PilotGrant | null | undefined) =>
  grant?.kind === 'signed' || (grant?.kind === 'isolated' && grant.profile !== 'simulation')

export function pilotConversation(
  grant: PilotGrant | null | undefined,
  projectId: string,
  actorId: string,
  id: string,
) {
  return (
    grant?.kind === 'signed' &&
    grant.scope.projectId === projectId &&
    grant.scope.actorId === actorId &&
    grant.scope.conversationId === id
  )
}
