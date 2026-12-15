import type pg from 'pg'
import type { CreativeFlowAskIntent, CreativeFlowOutcome, CreativeFlowReceipt } from './creative-flow-ask.ts'
import { onlyRow } from './rows.ts'

export type CreativeFlowLiveStage = 'ask' | 'research' | 'design' | 'prototype'

type ProjectQuote = Omit<
  CreativeFlowAskIntent,
  'replyId' | 'draftDigest' | 'grantLineage' | 'grantRevision' | 'routeId'
> & {
  // The trusted caller supplies the pinned stage route and stable work ID, both independent of the idempotency key.
  routeId: string
  workId: string
  deadline: string
}

export type CreativeFlowLiveIntent = ProjectQuote &
  (
    | ({ stage: 'ask' } & Pick<CreativeFlowAskIntent, 'replyId' | 'draftDigest' | 'grantLineage' | 'grantRevision'>)
    | { stage: Exclude<CreativeFlowLiveStage, 'ask'> }
  )

interface LiveDispatch {
  projectId: string
  ownerId: string
  resourceId: string
  payerAccountId: string
  provider: 'openai'
  providerOrg: string
  providerProject: string
  routeId: string
  workId: string
  secretRef: string
  expiresAt: string
  modelMicros: number
  toolMicros: number
  boundMicros: number
}

export type CreativeFlowLiveClaim = CreativeFlowReceipt & {
  send?: LiveDispatch &
    (
      | { stage: 'ask'; model: 'gpt-6-luna'; reasoningEffort: 'high'; maxOutputTokens: 4096 }
      | { stage: Exclude<CreativeFlowLiveStage, 'ask'> }
    )
}

async function run<R>(client: pg.PoolClient, statement: string, values: readonly unknown[]): Promise<R> {
  const { rows } = await client.query<{ receipt: R }>(statement, [...values])
  return onlyRow(rows, 'creative_flow_live').receipt
}

/** Actor-scoped. The quote is server-built for the exact saved work and includes all possible tool exposure. */
export function queueCreativeFlowLive(
  client: pg.PoolClient,
  projectId: string,
  key: string,
  intent: CreativeFlowLiveIntent,
): Promise<CreativeFlowReceipt> {
  return run(client, 'SELECT sophia.queue_creative_flow_live($1,$2,$3) AS receipt', [projectId, key, intent])
}

/** Recover the original actor's safe receipt independently of sending or re-quoting. */
export function readCreativeFlowLive(
  client: pg.PoolClient,
  projectId: string,
  key: string,
): Promise<CreativeFlowReceipt | null> {
  return run(client, 'SELECT sophia.read_creative_flow_live($1,$2) AS receipt', [projectId, key])
}

/** Actor-free trusted sender. Use send only after successful commit, before expiresAt, without retries or fallback. */
export function claimCreativeFlowLive(
  client: pg.PoolClient,
  projectId: string,
  operationId: string,
  executorArtifactDigest: string,
): Promise<CreativeFlowLiveClaim> {
  return run(client, 'SELECT sophia.claim_creative_flow_live($1,$2,$3) AS receipt', [
    projectId,
    operationId,
    executorArtifactDigest,
  ])
}

/** Report verified usage or keep the entire exposure outstanding when provider acceptance or usage is ambiguous. */
export function finishCreativeFlowLive(
  client: pg.PoolClient,
  projectId: string,
  operationId: string,
  outcome: CreativeFlowOutcome,
): Promise<CreativeFlowReceipt> {
  return run(client, 'SELECT sophia.finish_creative_flow_live($1,$2,$3,$4) AS receipt', [
    projectId,
    operationId,
    outcome.state,
    outcome.usedMicros,
  ])
}
