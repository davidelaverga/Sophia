import type pg from 'pg'
import type { CreativeFlowLiveClaim } from './creative-flow-live-funding.ts'
import { onlyRow } from './rows.ts'

/** A legacy three-rate writer has the same signature. Qualify its corrected body and both storage checks. */
export const LIVE_ASK_METERING_SCHEMA = `SELECT NOT EXISTS (
  SELECT FROM (VALUES
    ('creative_flow_live_ask_current(sophia.creative_flow_operations)','eb0da0fda174098ce08c0b0f1063b0b5',false),
    ('read_creative_flow_live_ask_authorization(uuid,uuid,text)','7433442230b65da1dc10aa8d123b3e83',true),
    ('claim_creative_flow_live_ask(uuid,uuid,text)','850023608965c8bf022eb8d77ea94352',true),
    ('authorize_creative_flow_live_ask_send(uuid,uuid,text,uuid)','698b9945af75ed50fe7e71a86e6586d8',true),
    ('record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)','1e6926a6aaf935a6de5595aa40253ff1',true)
  ) expected(signature,body,definer)
  LEFT JOIN pg_catalog.pg_proc p ON p.oid=pg_catalog.to_regprocedure('sophia.'||expected.signature)
  LEFT JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
  WHERE (pg_catalog.md5(p.prosrc)=expected.body AND p.prosecdef=expected.definer
    AND p.proowner=n.nspowner AND p.proconfig=ARRAY['search_path=pg_catalog, sophia, pg_temp']) IS DISTINCT FROM true
) AND NOT EXISTS (
  SELECT FROM (VALUES
    ('creative_flow_live_ask_egress','creative_flow_live_ask_luna_standard_price','50ce5c59504789012d6575ddcfe9b2b4'),
    ('creative_flow_live_ask_dispatches','creative_flow_live_ask_complete_cache_count','b9e32a97ddf2c3d872bcdfa9f6b9045a')
  ) expected(relation,name,body)
  LEFT JOIN pg_catalog.pg_constraint c
    ON c.conrelid=pg_catalog.to_regclass('sophia.'||expected.relation) AND c.conname=expected.name
  WHERE (c.contype='c' AND c.convalidated
    AND pg_catalog.md5(pg_catalog.pg_get_expr(c.conbin,c.conrelid))=expected.body) IS DISTINCT FROM true
)`

export interface CreativeFlowLiveAskBinding {
  projectId: string
  operationId: string
  scope: 'synthetic-finch'
  funding: 'verified-isolated-promotion'
  signedActorId: string
  ownerId: string
  resourceId: string
  payerAccountId: string
  providerOrg: string
  providerProject: string
  workId: string
  replyId: string
  requestKey: string
  grantLineage: string
  grantRevision: number
  selectionRevision: string
  executorArtifactDigest: string
  credentialRef: string
  draftDigest: string
  sourceDigest: string
  expiresAt: string
}

export interface CreativeFlowLiveAskAuthorization {
  binding: CreativeFlowLiveAskBinding
  question: string
  source: string
  price: {
    inputTokensUpperBound: number
    inputMicrosPerMillion: number
    cachedMicrosPerMillion: number
    cacheWriteMicrosPerMillion: number
    outputMicrosPerMillion: number
  }
}

export type CreativeFlowLiveAskClaim = CreativeFlowLiveClaim & { claimId?: string }

type Usage = {
  inputTokens: number
  outputTokens: number
  cachedInputTokens: number
  cacheWriteInputTokens: number
  totalTokens: number
}
type ProviderEvidence = { responseId: string; usedMicros: number; answer: string; evidenceQuote: string; usage: Usage }
export type CreativeFlowLiveAskOutcome =
  | { state: 'uncertain'; usedMicros: null; reason: string }
  | { state: 'refused'; usedMicros: 0; reason: string }
  | { state: 'settled'; usedMicros: number; evidence: ProviderEvidence }

export type CreativeFlowLiveAskCompletion =
  | { result: 'unavailable' | 'conflict' }
  | {
      result: 'published' | 'withheld' | 'withdrawn' | 'refused' | 'uncertain'
      replyId: string
      answerId: string | null
      usedMicros: number | null
    }

async function run<R>(client: pg.PoolClient, statement: string, values: readonly unknown[]): Promise<R> {
  const { rows } = await client.query<{ receipt: R }>(statement, [...values])
  return onlyRow(rows, 'creative_flow_live_ask').receipt
}

/** A private actor-free read for quoting the exact approved question, source and normalized prices. */
export function readCreativeFlowLiveAskAuthorization(
  client: pg.PoolClient,
  projectId: string,
  operationId: string,
  executorArtifactDigest: string,
): Promise<CreativeFlowLiveAskAuthorization | null> {
  return run(client, 'SELECT sophia.read_creative_flow_live_ask_authorization($1,$2,$3) AS receipt', [
    projectId,
    operationId,
    executorArtifactDigest,
  ])
}

/** The original committed claim is the only result that carries claimId and send. */
export function claimCreativeFlowLiveAsk(
  client: pg.PoolClient,
  projectId: string,
  operationId: string,
  executorArtifactDigest: string,
): Promise<CreativeFlowLiveAskClaim> {
  return run(client, 'SELECT sophia.claim_creative_flow_live_ask($1,$2,$3) AS receipt', [
    projectId,
    operationId,
    executorArtifactDigest,
  ])
}

/** One final authorization. Commit before the immediate bounded send. A null or unconfirmed result cannot send. */
export function authorizeCreativeFlowLiveAskSend(
  client: pg.PoolClient,
  projectId: string,
  operationId: string,
  executorArtifactDigest: string,
  claimId: string,
): Promise<CreativeFlowLiveAskBinding | null> {
  return run(client, 'SELECT sophia.authorize_creative_flow_live_ask_send($1,$2,$3,$4) AS receipt', [
    projectId,
    operationId,
    executorArtifactDigest,
    claimId,
  ])
}

/** Atomically records usage, disposition and any answer for the original private claim. */
export function recordCreativeFlowLiveAskOutcome(
  client: pg.PoolClient,
  claim: { projectId: string; operationId: string; executorArtifactDigest: string; claimId: string },
  outcome: CreativeFlowLiveAskOutcome,
): Promise<CreativeFlowLiveAskCompletion> {
  return run(client, 'SELECT sophia.record_creative_flow_live_ask_outcome($1,$2,$3,$4,$5) AS receipt', [
    claim.projectId,
    claim.operationId,
    claim.executorArtifactDigest,
    claim.claimId,
    outcome,
  ])
}
