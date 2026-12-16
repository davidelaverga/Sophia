// Signed live Work access uses its own routes and carries only an opaque selection. No credential data enters Studio.
import type {
  CreativeFlowLiveAsk,
  CreativeFlowLiveResourceView,
  CreativeFlowLiveResourceBinding,
  CreativeFlowResourceBinding,
  CreativeFlowResourceChange,
} from '@sophia/contracts'
import { parseConversationMessageSent, parseCreativeFlowLiveResourceView } from '@sophia/contracts/validate'
import { ApiError, callApi } from './client.ts'

export interface LiveResourceScope {
  subject: string
  projectId: string
  token: string
}

export type LiveSelection = Pick<CreativeFlowLiveAsk, 'resourceId' | 'selectionRevision'> & { projectId: string }

const projectPath = (projectId: string) =>
  `/api/v1/projects/${encodeURIComponent(projectId)}/creative-flow-live-resources` as const

function scopedView(projectId: string) {
  return (value: unknown) => {
    const view = parseCreativeFlowLiveResourceView(value)
    const resources = new Set(view.resources.map(({ resourceId }) => resourceId))
    if (
      view.projectId !== projectId ||
      resources.size !== view.resources.length ||
      (view.connectedResourceId !== null && !resources.has(view.connectedResourceId))
    )
      throw new Error('Live Work resource scope changed')
    return view
  }
}

export function readLiveResources({ projectId, token }: LiveResourceScope, signal?: AbortSignal) {
  return callApi(
    projectPath(projectId),
    { token, method: 'GET', memberRead: true, ...(signal ? { signal } : {}) },
    scopedView(projectId),
  )
}

export function changeLiveResource(
  { projectId, token }: LiveResourceScope,
  body: CreativeFlowResourceChange,
  mayRenew?: () => boolean,
) {
  return callApi(
    projectPath(projectId),
    { token, method: 'PUT', body, ...(mayRenew && { mayRenew }) },
    scopedView(projectId),
  )
}

export function canUseLiveResource(
  resource: CreativeFlowLiveResourceBinding | CreativeFlowResourceBinding,
  now = Date.now(),
) {
  return (
    resource.status === 'eligible' &&
    resource.fundingEvidence === 'verified_no_cash' &&
    resource.capMicros !== null &&
    resource.expiresAt !== null &&
    Date.parse(resource.expiresAt) > now
  )
}

export function eligibleLiveSelection(view: CreativeFlowLiveResourceView, now = Date.now()): LiveSelection | null {
  const resource = view.resources.find(({ resourceId }) => resourceId === view.connectedResourceId)
  if (!resource || !canUseLiveResource(resource, now)) return null
  return { projectId: view.projectId, resourceId: resource.resourceId, selectionRevision: view.selectionRevision }
}

export function sameLiveSelection(a: LiveSelection | null, b: LiveSelection): boolean {
  return a?.projectId === b.projectId && a.resourceId === b.resourceId && a.selectionRevision === b.selectionRevision
}

export class LiveAskRefusal extends ApiError {
  constructor(
    status: number,
    code: string,
    message: string,
    retry: ApiError['retry'] = 'never',
    unstructuredHttp = false,
  ) {
    super(status, code, message, retry, { unstructuredHttp })
  }
}

const changed = () =>
  new LiveAskRefusal(409, 'stale_revision', 'The live OpenAI binding changed. Your draft is still here.')

interface LiveAskIntent {
  text: string
  selection: LiveSelection
  held?: boolean
  signal?: AbortSignal
  mayDispatch?: () => boolean
}

const heldUnavailable = () =>
  new LiveAskRefusal(503, 'projection_unavailable', 'Live Work access couldn’t be confirmed.')

export class LiveAskRecoveryScopeUnavailable extends LiveAskRefusal {
  constructor() {
    super(503, 'projection_unavailable', 'Live Work access couldn’t be confirmed.')
  }
}

function recoveryRefusal(error: ApiError) {
  if (error.status === 401 || error.status === 403) return heldUnavailable()
  // The disabled pilot returns this structured refusal before looking up the original receipt.
  if (error.status === 404 && error.code === 'not_found' && error.retry === 'never' && !error.unstructuredHttp)
    return new LiveAskRecoveryScopeUnavailable()
  return null
}

function checkDispatch({ held, signal, mayDispatch }: LiveAskIntent) {
  if (!signal?.aborted && mayDispatch?.() !== false) return
  // Only the signed endpoint can settle an earlier unanswered write.
  if (held) throw heldUnavailable()
  throw cancelled()
}

async function checkAskIntent(scope: LiveResourceScope, intent: LiveAskIntent) {
  const { selection, held, signal } = intent
  checkDispatch(intent)
  if (selection.projectId !== scope.projectId) {
    if (held) throw heldUnavailable()
    throw changed()
  }
  if (held) return
  const view = await readLiveResources(scope, signal).catch(() => {
    throw new LiveAskRefusal(
      503,
      'projection_unavailable',
      'Live Work access couldn’t be confirmed. Your draft is still here.',
    )
  })
  if (!sameLiveSelection(eligibleLiveSelection(view), selection)) throw changed()
  checkDispatch(intent)
}

const cancelled = () =>
  new LiveAskRefusal(409, 'invalid_state', 'The live Ask was cancelled. Your draft is still here.')

export async function sendLiveAsk(
  scope: LiveResourceScope,
  conversationId: string,
  key: string,
  intent: LiveAskIntent,
) {
  const dispatch = await prepareLiveAsk(scope, conversationId, intent)
  return dispatch(key)
}

/** A fresh selection read must finish before the composer stores a write or creates its key. */
export async function prepareLiveAsk(scope: LiveResourceScope, conversationId: string, intent: LiveAskIntent) {
  await checkAskIntent(scope, intent)
  return (key: string) => dispatchLiveAsk(scope, conversationId, key, intent)
}

async function dispatchLiveAsk(scope: LiveResourceScope, conversationId: string, key: string, intent: LiveAskIntent) {
  checkDispatch(intent)
  const { resourceId, selectionRevision } = intent.selection
  const body: CreativeFlowLiveAsk = { text: intent.text, resourceId, selectionRevision }
  const route = `/api/v1/conversations/${encodeURIComponent(conversationId)}/creative-flow-live-ask` as const
  try {
    return await callApi(
      route,
      {
        token: scope.token,
        key,
        body,
        ...(intent.signal && { signal: intent.signal }),
        ...(intent.mayDispatch && { mayRenew: intent.mayDispatch }),
      },
      (value) => {
        const sent = parseConversationMessageSent(value)
        if (
          sent.sophia !== 'asked' ||
          sent.reply?.messageId !== sent.message.id ||
          sent.message.actorId !== scope.subject
        )
          throw new Error('Live Work receipt is outside its saved message scope')
        return sent
      },
    )
  } catch (error: unknown) {
    if (!(error instanceof ApiError)) throw error
    const unavailable = intent.held ? recoveryRefusal(error) : null
    if (unavailable) throw unavailable
    if (error.code === 'stale_revision') throw changed()
    throw new LiveAskRefusal(
      error.status,
      error.code,
      'Live Ask couldn’t be admitted. Your draft is still here.',
      error.retry,
      error.unstructuredHttp,
    )
  }
}
