import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Identity } from '../../app/dev-identity.ts'

const providerLabel = import.meta.env.VITE_SC1_SLIDE_PROVIDER === 'live' ? 'live provider' : 'simulated provider'

export function localSlideRequest(words: string | null) {
  return (
    import.meta.env.DEV &&
    import.meta.env.VITE_SC1_LOCAL_SLIDES === '1' &&
    !!words &&
    /^Sophia, .*\bslides?\b/i.test(words)
  )
}
type Scope = { projectId: string; conversationId: string; messageId: string; identity: Identity }
type Receipt = { state: 'available' | 'ready' | 'held'; version: number; parent: string; sha: string }
function header(value: object): value is Pick<Receipt, 'state' | 'version'> {
  return (
    'state' in value &&
    (value.state === 'available' || value.state === 'ready' || value.state === 'held') &&
    'version' in value &&
    (value.version === 1 || value.version === 2)
  )
}
function receipt(value: unknown): value is Receipt {
  if (!value || typeof value !== 'object') return false
  return (
    header(value) &&
    'parent' in value &&
    typeof value.parent === 'string' &&
    /^(?:[0-9a-f]{64})?$/.test(value.parent) &&
    'sha' in value &&
    typeof value.sha === 'string' &&
    (value.state === 'ready' ? /^[0-9a-f]{64}$/.test(value.sha) : value.sha === '')
  )
}
async function request(scope: Scope, method: 'GET' | 'POST', suffix = '', parent = '') {
  const { identity, projectId, conversationId, messageId } = scope
  const r = await fetch(`/__local_slides/${projectId}/${conversationId}/${messageId}${suffix}`, {
    method,
    cache: 'no-store',
    redirect: 'error',
    headers: { Authorization: `Bearer ${identity.token}`, 'X-Local-Slides': 'v1' },
    ...(method === 'POST' ? { body: JSON.stringify({ parent }) } : {}),
  })
  if (!r.ok) throw Error('Local slide request unavailable')
  return r
}
async function load(scope: Scope) {
  const value: unknown = await (await request(scope, 'GET')).json()
  if (!receipt(value)) throw Error('Invalid local slide receipt')
  return value
}
async function download(scope: Scope, r: Receipt) {
  const bytes = await (await request(scope, 'GET', '/' + r.sha)).arrayBuffer()
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  if (Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('') !== r.sha)
    throw Error('Changed download')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }),
  )
  link.download = `Sophia-draft-v${String(r.version)}.pptx`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

function keyFor(scope: Scope) {
  return ['local-slide', scope.identity.name, scope.projectId, scope.conversationId, scope.messageId]
}
type Start = {
  projectId: string
  conversationId: string
  identity: Identity
  save: (saved: (id: string) => void) => Promise<boolean>
}
export function LocalSlideAction(props: Start) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const run = async () => {
    if (busy) return
    setBusy(true)
    let id = ''
    try {
      const saved = await props.save((message) => {
        id = message
      })
      if (!saved || !id) return
      const scope = { ...props, messageId: id }
      const seen = await load(scope)
      if (seen.state === 'available') await request(scope, 'POST', '', seen.parent)
    } catch {
      // No blind resubmission. The saved row re-reads the exact operation below.
    } finally {
      if (id) await client.invalidateQueries({ queryKey: keyFor({ ...props, messageId: id }) })
      setBusy(false)
    }
  }
  return (
    <div className="conv-compose-tools">
      <button type="button" className="text-button" disabled={busy} onClick={() => void run()}>
        {busy ? 'Preparing slides…' : 'Save and ask slide specialist'}
      </button>
      <span>Project message · {providerLabel}</span>
    </div>
  )
}

/** The local rehearsal projects an existing private job directly under the saved request. */
export function LocalSlideReturn(scope: Scope) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const result = useQuery({
    queryKey: keyFor(scope),
    queryFn: () => load(scope),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  })
  const state = result.data
  const act = async () => {
    if (!state || busy) return
    setBusy(true)
    setFailed(false)
    try {
      if (state.state === 'ready') await download(scope, state)
      else if (state.state === 'available') await request(scope, 'POST', '', state.parent)
    } catch {
      setFailed(true)
    } finally {
      await result.refetch()
      setBusy(false)
    }
  }
  if (result.isError || state?.state === 'held' || failed)
    return (
      <p role="status">
        Slides need a check.{' '}
        <button
          className="text-button"
          type="button"
          onClick={() => {
            setFailed(false)
            void result.refetch()
          }}
        >
          Check status
        </button>
      </p>
    )
  if (!state) return null
  const label =
    state.state === 'ready'
      ? `Download PowerPoint · v${String(state.version)}`
      : state.version === 1
        ? 'Create slides with Sophia'
        : 'Revise slides with Sophia'
  return (
    <div className="conv-compose-tools">
      <span>
        {state.state === 'ready' ? 'Slide specialist · for local review' : 'Slide specialist'} · {providerLabel}
      </span>
      <button type="button" className="text-button" disabled={busy || result.isFetching} onClick={() => void act()}>
        {busy ? 'Working…' : label}
      </button>
    </div>
  )
}
