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

export function changeLiveResource({ projectId, token }: LiveResourceScope, body: CreativeFlowResourceChange) {
  return callApi(projectPath(projectId), { token, method: 'PUT', body }, scopedView(projectId))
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
}

async function checkAskIntent(scope: LiveResourceScope, { selection, held, signal }: LiveAskIntent) {
  const sameProject = selection.projectId === scope.projectId
  if (held) {
    // Only the signed endpoint can settle the held request. A local cancellation leaves its outcome unknown.
    if (!sameProject || signal?.aborted)
      throw new LiveAskRefusal(503, 'projection_unavailable', 'Live Work access couldn’t be confirmed.')
    return
  }
  if (!sameProject) throw changed()
  if (signal?.aborted) throw cancelled()
  const view = await readLiveResources(scope, signal).catch(() => {
    throw new LiveAskRefusal(
      503,
      'projection_unavailable',
      'Live Work access couldn’t be confirmed. Your draft is still here.',
    )
  })
  if (!sameLiveSelection(eligibleLiveSelection(view), selection)) throw changed()
  if (signal?.aborted) throw cancelled()
}

const cancelled = () =>
  new LiveAskRefusal(409, 'invalid_state', 'The live Ask was cancelled. Your draft is still here.')

export async function sendLiveAsk(
  scope: LiveResourceScope,
  conversationId: string,
  key: string,
  intent: LiveAskIntent,
) {
  await checkAskIntent(scope, intent)
  const { resourceId, selectionRevision } = intent.selection
  const body: CreativeFlowLiveAsk = { text: intent.text, resourceId, selectionRevision }
  const route = `/api/v1/conversations/${encodeURIComponent(conversationId)}/creative-flow-live-ask` as const
  try {
    return await callApi(
      route,
      { token: scope.token, key, body, ...(intent.signal ? { signal: intent.signal } : {}) },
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
