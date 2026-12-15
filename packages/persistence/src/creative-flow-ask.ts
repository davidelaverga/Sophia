// CF-01's private persistence calls. Queue and read use the actor in the verified transaction, and no
// request path can invoke claim or settlement. The first claim's server-only locator must never reach a client.
import type pg from 'pg'
import { onlyRow } from './rows.ts'

export const CREATIVE_FLOW_OPENAI_ROUTE = 'creative-flow-openai-responses-v1'

interface ProjectFundingSelection {
  scope: 'project'
  resourceId: string
  routeId: typeof CREATIVE_FLOW_OPENAI_ROUTE
  payerAccountId: string
}

interface Exposure {
  modelMicros: number
  toolMicros: number
}

/** Built by the server from the saved input and qualified profile, with integer worst-case micro-USD. */
export interface CreativeFlowAskIntent extends ProjectFundingSelection, Exposure {
  replyId: string
  draftDigest: string
  grantLineage: string
  grantRevision: number
}

/** Each other stage reserves against the same pilot and payer. This contract issues send details only for Ask. */
export interface CreativeFlowStageIntent extends ProjectFundingSelection, Exposure {
  stage: string
}

export interface CreativeFlowResource {
  id: string
  projectId: string
  ownerId: string
  payerAccountId: string
  provider: 'openai'
  routeId: typeof CREATIVE_FLOW_OPENAI_ROUTE
  providerOrg: string
  providerProject: string
  expiresAt: string | null
  fundingLimitMicros: number | null
  holdReason:
    'resource_revoked' | 'expiry_unknown' | 'resource_expired' | 'funding_unverified' | 'simulated_resource' | null
}

export interface CreativeFlowReceipt {
  operationId: string | null
  state: 'queued' | 'claimed' | 'denied' | 'uncertain' | 'settled' | 'refused'
  reason: string | null
  preserveDraft: true
}

export interface CreativeFlowClaim extends CreativeFlowReceipt {
  send?: {
    projectId: string
    ownerId: string
    resourceId: string
    payerAccountId: string
    provider: 'openai'
    routeId: typeof CREATIVE_FLOW_OPENAI_ROUTE
    providerOrg: string
    providerProject: string
    model: 'gpt-6-luna'
    reasoningEffort: 'high'
    maxOutputTokens: 4096
    secretRef: string
    expiresAt: string
    boundMicros: number
  }
}

export type CreativeFlowOutcome =
  { state: 'uncertain'; usedMicros: null } | { state: 'settled' | 'refused'; usedMicros: number }

async function receipt<R>(client: pg.PoolClient, statement: string, values: readonly unknown[]): Promise<R> {
  const { rows } = await client.query<{ receipt: R }>(statement, [...values])
  return onlyRow(rows, 'creative_flow').receipt
}

export function queueCreativeFlowAsk(
  client: pg.PoolClient,
  projectId: string,
  key: string,
  intent: CreativeFlowAskIntent,
): Promise<CreativeFlowReceipt> {
  return receipt(client, 'SELECT sophia.queue_creative_flow($1,$2,$3) AS receipt', [
    projectId,
    key,
    { ...intent, stage: 'ask' },
  ])
}

export function queueCreativeFlowStageExposure(
  client: pg.PoolClient,
  projectId: string,
  key: string,
  intent: CreativeFlowStageIntent,
): Promise<CreativeFlowReceipt> {
  return receipt(client, 'SELECT sophia.queue_creative_flow($1,$2,$3) AS receipt', [projectId, key, intent])
}

export function readCreativeFlowResource(
  client: pg.PoolClient,
  projectId: string,
  resourceId: string,
): Promise<CreativeFlowResource | null> {
  return receipt(client, 'SELECT sophia.read_creative_flow_resource($1,$2) AS receipt', [projectId, resourceId])
}

export function readCreativeFlow(
  client: pg.PoolClient,
  projectId: string,
  key: string,
): Promise<CreativeFlowReceipt | null> {
  return receipt(client, 'SELECT sophia.read_creative_flow($1,$2) AS receipt', [projectId, key])
}

export function claimCreativeFlow(
  client: pg.PoolClient,
  projectId: string,
  operationId: string,
  executorArtifactDigest?: string,
): Promise<CreativeFlowClaim> {
  return receipt(client, 'SELECT sophia.claim_creative_flow($1,$2,$3) AS receipt', [
    projectId,
    operationId,
    executorArtifactDigest ?? null,
  ])
}

export function finishCreativeFlow(
  client: pg.PoolClient,
  projectId: string,
  operationId: string,
  outcome: CreativeFlowOutcome,
): Promise<CreativeFlowReceipt> {
  return receipt(client, 'SELECT sophia.finish_creative_flow($1,$2,$3,$4) AS receipt', [
    projectId,
    operationId,
    outcome.state,
    outcome.usedMicros,
  ])
}
