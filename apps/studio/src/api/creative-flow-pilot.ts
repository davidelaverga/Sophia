import { apiUrl } from './base.ts'
import { inTime } from './client.ts'
import { apiFetch } from './renew.ts'
import { READ_TIMEOUT_MS } from './timeouts.ts'

export interface CreativeFlowPilotScope {
  actorId: string
  projectId: string
  conversationId: string
}

export const pilotUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(value)

export async function readCreativeFlowPilot(
  token: string,
  projectId: string,
  subject: string,
  signal: AbortSignal,
): Promise<CreativeFlowPilotScope | null> {
  return inTime(
    READ_TIMEOUT_MS,
    async (limit) => {
      const reply = await apiFetch(apiUrl(`/api/v1/projects/${projectId}/creative-flow-pilot`), {
        headers: { authorization: `Bearer ${token}` },
        cache: 'no-store',
        redirect: 'error',
        signal: limit,
      })
      const cache = reply.headers
        .get('cache-control')
        ?.toLowerCase()
        .split(',')
        .map((part) => part.trim())
      if (reply.status !== 200 || !cache?.includes('private') || !cache.includes('no-store')) return null
      const body: unknown = await reply.json()
      limit.throwIfAborted()
      return exactScope(body, projectId, subject)
    },
    signal,
  )
}

function exactScope(body: unknown, projectId: string, subject: string): CreativeFlowPilotScope | null {
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).length !== 3 ||
    !('actorId' in body) ||
    !('projectId' in body) ||
    !('conversationId' in body) ||
    body.actorId !== subject ||
    body.projectId !== projectId ||
    !pilotUuid(body.conversationId)
  )
    return null
  return { actorId: subject, projectId, conversationId: body.conversationId }
}
