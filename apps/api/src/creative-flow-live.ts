// The member-side adapter can select and queue only. Provider custody and effects belong to a separate executor.
import type { CreativeFlowResourceChange, ConversationMessageSent } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import {
  LIVE_ASK_METERING_SCHEMA,
  nameActor,
  readConversationMessage,
  readConversationReply,
  withActor,
  type ActorNames,
  type ConversationReceipt,
} from '@sophia/persistence'
import type pg from 'pg'

export interface LiveAsk {
  text: string
  resourceId: string
  selectionRevision: string
}

type LiveResource = {
  resourceId: string
  provider: string
  organization: string
  providerProject: string
  payer: string
  model: string
  allowedTools: string[]
  status: 'eligible' | 'unknown' | 'expired' | 'revoked'
  fundingEvidence: string
  expiresAt: string | null
  capMicros: number | null
}

type LiveResources = {
  mode: string
  projectId: string
  selectionRevision: string
  connectedResourceId: string | null
  resources: LiveResource[]
}

type ResourceChange = { result: string; view: LiveResources | null }

type AskAdmission = ConversationReceipt | { state: string; reason: string }

export function creativeFlowLiveWorkFromEnv(value: string | undefined): true | undefined {
  const mode = value?.trim()
  if (!mode || mode === 'off') return undefined
  if (mode === 'on') return true
  throw new Error('SOPHIA_CREATIVE_FLOW_LIVE_WORK is on, off or unset')
}

export const LIVE_WORK_SCHEMA = `WITH entry AS (
  SELECT to_regprocedure('sophia.'||signature) AS oid
  FROM unnest(ARRAY[
    'read_creative_flow_live_resource_selection(uuid)',
    'change_creative_flow_live_resource_selection(uuid,uuid,text,text)',
    'send_creative_flow_live_ask(uuid,text,text,text,uuid,text)'
  ]) AS s(signature)
)
SELECT bool_and(coalesce(
  allowed.prosecdef AND allowed.proowner<>to_regrole('sophia_api')
    AND allowed.proconfig @> ARRAY['search_path=pg_catalog, sophia']
    AND has_function_privilege(e.oid,'EXECUTE'),false
) AND NOT EXISTS (
  SELECT FROM aclexplode(coalesce(allowed.proacl,acldefault('f',allowed.proowner))) acl
  WHERE acl.privilege_type='EXECUTE' AND acl.grantee<>allowed.proowner
    AND (acl.grantee<>to_regrole('sophia_api') OR acl.is_grantable)
)) AND NOT EXISTS (
  SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='sophia' AND p.proname IN ('read_creative_flow_resource','read_creative_flow',
    'queue_creative_flow','claim_creative_flow','finish_creative_flow','read_creative_flow_live',
    'queue_creative_flow_live','claim_creative_flow_live','finish_creative_flow_live',
    'read_creative_flow_live_ask_authorization','claim_creative_flow_live_ask',
    'authorize_creative_flow_live_ask_send','record_creative_flow_live_ask_outcome')
    AND (has_function_privilege(p.oid,'EXECUTE') OR
      has_function_privilege(to_regrole('sophia_worker'),p.oid,'EXECUTE'))
) AND NOT EXISTS (
  SELECT FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace
  WHERE n.nspname='sophia' AND t.relname IN ('creative_flow_resources','creative_flow_operations',
    'creative_flow_live_payer','creative_flow_live_stage_grants')
    AND has_table_privilege(t.oid,'SELECT,INSERT,UPDATE,DELETE')
) AND NOT EXISTS (
  SELECT FROM pg_roles WHERE rolname IN ('sophia_worker','sophia_conversation_assembler')
    AND pg_has_role(oid,'MEMBER')
) AND (${LIVE_ASK_METERING_SCHEMA}) AS ok
FROM entry e LEFT JOIN pg_proc allowed ON allowed.oid=e.oid`

// Translate only contract dispositions. No database detail, provider metadata, private reference or SQL cause reaches
// the response or Fastify's 5xx log. An unclear write still reports the incumbent same-key outcome.
const liveErrorMessages: Partial<Record<DomainError['code'], string>> = {
  outcome_unknown: 'The outcome is unconfirmed. Keep the draft and its original request key.',
  idempotency_conflict: 'This request key is already bound to different Work.',
  stale_revision: 'The live Work binding changed. Check the selection and keep the draft.',
  forbidden: 'No live Work operation is available to this member.',
  invalid_request: 'The live Work request is invalid.',
  invalid_state: 'A current qualified live Work binding and allowance are required. Keep the draft.',
}

function liveFailure(error: unknown): DomainError {
  if (error instanceof DomainError) {
    const code = error.code === 'not_found' || error.code === 'conversations_closed' ? 'forbidden' : error.code
    const message = liveErrorMessages[code]
    if (message) return new DomainError(code, message)
  }
  return new DomainError('projection_unavailable', 'Live Work is unavailable. Keep the draft.')
}

async function liveTransaction<T>(
  pool: pg.Pool,
  actor: string,
  intent: 'read' | 'write',
  run: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  try {
    return await withActor(pool, actor, intent, async (caller) => {
      const { rows } = await caller.query<{ ok: boolean }>(LIVE_WORK_SCHEMA)
      if (rows[0]?.ok !== true) throw new DomainError('projection_unavailable', 'Live Work admission is not installed')
      return run(caller)
    })
  } catch (error) {
    throw liveFailure(error)
  }
}

export function readLiveResources(pool: pg.Pool, actor: string, project: string) {
  return liveTransaction(pool, actor, 'read', async (client) => {
    const { rows } = await client.query<{ view: LiveResources | null }>(
      'SELECT sophia.read_creative_flow_live_resource_selection($1) AS view',
      [project],
    )
    if (!rows[0]) throw new DomainError('projection_unavailable', 'Missing live Work projection')
    return scopedView(rows[0].view, project)
  })
}

function boundedResource(resource: LiveResource): boolean {
  return (
    resource.provider === 'openai' &&
    resource.model === 'gpt-6-luna' &&
    Array.isArray(resource.allowedTools) &&
    resource.allowedTools.length === 0 &&
    (resource.fundingEvidence === 'verified_no_cash' ||
      (resource.fundingEvidence === 'unknown' && resource.status !== 'eligible'))
  )
}

function scopedView(view: LiveResources | null, project: string): LiveResources | null {
  if (view === null) return null
  if (
    view.mode !== 'live' ||
    view.projectId !== project ||
    !Array.isArray(view.resources) ||
    !view.resources.every(boundedResource) ||
    new Set(view.resources.map(({ resourceId }) => resourceId)).size !== view.resources.length ||
    (view.connectedResourceId !== null &&
      !view.resources.some(({ resourceId }) => resourceId === view.connectedResourceId))
  )
    throw new DomainError('projection_unavailable', 'Unexpected live Work resource scope')
  return view
}

export function changeLiveResource(pool: pg.Pool, actor: string, project: string, change: CreativeFlowResourceChange) {
  return liveTransaction(pool, actor, 'write', async (client) => {
    const { rows } = await client.query<ResourceChange>(
      'SELECT * FROM sophia.change_creative_flow_live_resource_selection($1,$2,$3,$4)',
      [project, change.resourceId, change.action, change.selectionRevision],
    )
    const result = rows[0]
    if (result?.result === 'missing') return null
    if (result?.result === 'stale') throw new DomainError('stale_revision', 'Live Work binding changed')
    if (result?.result === 'ineligible') throw new DomainError('invalid_state', 'Live Work binding unavailable')
    if (result?.result !== 'changed' || result.view === null)
      throw new DomainError('projection_unavailable', 'Missing live Work change receipt')
    return scopedView(result.view, project)
  })
}

function requireAskReceipt(
  receipt: AskAdmission | null | undefined,
  conversation: string,
): { replyId: string; messageId: string } {
  if (receipt && 'state' in receipt && receipt.state === 'denied') {
    if (receipt.reason === 'key_conflict') throw new DomainError('idempotency_conflict', 'Live Ask key conflict')
    if (receipt.reason === 'stale_selection') throw new DomainError('stale_revision', 'Live Work binding changed')
    if (receipt.reason === 'forbidden') throw new DomainError('forbidden', 'Live Ask is outside this member’s scope')
    throw new DomainError('invalid_state', 'Live Ask denied')
  }
  if (
    !receipt ||
    !('sophia' in receipt) ||
    receipt.sophia !== 'asked' ||
    receipt.conversationId !== conversation ||
    !receipt.replyId
  )
    throw new DomainError('projection_unavailable', 'Missing live Work admission receipt')
  return { replyId: receipt.replyId, messageId: receipt.messageId }
}

export function admitLiveAsk(
  pool: pg.Pool,
  actor: string,
  conversation: string,
  request: LiveAsk & { key: string },
  actorNames: ActorNames,
): Promise<ConversationMessageSent> {
  return liveTransaction(pool, actor, 'write', async (client) => {
    const name = await nameActor(client, actorNames)
    const { rows } = await client.query<{ receipt: AskAdmission | null }>(
      'SELECT sophia.send_creative_flow_live_ask($1,$2,$3,$4,$5,$6) AS receipt',
      [conversation, request.key, request.text, name, request.resourceId, request.selectionRevision],
    )
    const { messageId, replyId } = requireAskReceipt(rows[0]?.receipt, conversation)
    const message = await readConversationMessage(client, messageId)
    const reply = await readConversationReply(client, replyId)
    if (!reply || message.actorId !== actor || reply.messageId !== message.id)
      throw new DomainError('projection_unavailable', 'Live Work admission receipt is out of scope')
    return { message, sophia: 'asked', reply }
  })
}
