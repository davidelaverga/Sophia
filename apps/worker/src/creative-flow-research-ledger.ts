// Private metered Research ledger crossing. The ordinary worker cannot claim provider sends.
import type pg from 'pg'
import { PRIVATE_FINCH_MEMBERSHIP_SQL, withService, type ServiceControl } from '@sophia/persistence'

const claimRoutine = 'sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)'
const receiptRoutine = 'sophia.record_creative_flow_research_metered_response(uuid,jsonb)'
const turnRoutine = 'sophia.check_creative_flow_research_sender_turn(bytea,text,text,jsonb)'
const roleSafety = `
  NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcreaterole
  AND NOT pg_has_role(r.oid,n.nspowner,'USAGE')`

const senderReady = `SELECT (
  ${roleSafety}
  AND r.rolcanlogin AND NOT r.rolreplication AND current_user=session_user
  AND ${PRIVATE_FINCH_MEMBERSHIP_SQL}
  AND NOT pg_has_role(r.oid,'sophia_api','MEMBER')
  AND NOT pg_has_role(r.oid,'sophia_worker','MEMBER')
  AND NOT has_function_privilege(r.oid,'sophia.claim_creative_flow_research_model_send(bytea,text,text,jsonb)','EXECUTE')
  AND p.prosecdef AND NOT pg_has_role(r.oid,p.proowner,'MEMBER')
  AND has_function_privilege(r.oid,p.oid,'EXECUTE')
  AND NOT has_function_privilege('sophia_api',p.oid,'EXECUTE')
  AND NOT has_function_privilege('sophia_worker',p.oid,'EXECUTE')
  AND NOT EXISTS (
   SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e
   WHERE e.grantee=0 AND e.privilege_type='EXECUTE'
  )
) IS TRUE AS ready FROM pg_roles r
JOIN pg_namespace n ON n.nspname='sophia'
LEFT JOIN pg_proc p ON p.oid=to_regprocedure($1)
WHERE r.rolname=current_user`

export const RESEARCH_ROUTE = 'creative-flow-research-model-v1'
export const RESEARCH_PROVIDER = 'openai-creative-flow-research'

export interface ResearchClaimRequest {
  readonly tokenSha256: Uint8Array
  readonly runtimeUnitId: string
  readonly bridgeInstanceId: string
  readonly request: {
    readonly attemptId: string
    readonly nativeSessionId: string
    readonly reservationId: string
  }
}

export interface ResearchVaultLocator {
  readonly projectId: string
  readonly ownerId: string
  readonly payerAccountId: string
  readonly vaultRef: string
  readonly providerOrg: string
  readonly providerProject: string
}

export interface ResearchSendAuthority extends ResearchVaultLocator {
  readonly taskId: string
  readonly reservationId: string
  readonly resourceId: string
  readonly executorDigest: string
  readonly routeId: typeof RESEARCH_ROUTE
  readonly expiresAt: string
  readonly boundMicros: number
}

export interface ResearchRequestEvidence {
  readonly policySha256: string
  readonly requestSha256: string
  readonly requestBytes: number
  readonly inputCap: number
  readonly outputCap: number
  readonly boundMicros: number
}

export interface ResearchMeterApproval {
  readonly executorId: string
  readonly senderLogin: string
  readonly approvalRef: string
  /** Original PostgreSQL timestamp text with an explicit offset and full fractional precision. */
  readonly expiresAt: string
  readonly serviceTier: string
  readonly pricingRegion: string
  readonly cacheRetention: string
}

export interface ResearchApprovalTerms {
  readonly approval: ResearchMeterApproval
  readonly resourceId: string
  readonly model: string
  readonly maxInputBytes: number
  readonly framingTokens: number
  readonly maxOutputTokens: number
  readonly prices: Readonly<{ input: number; cacheRead: number; cacheWrite: number; output: number }>
}

export interface ResearchResponseEvidence {
  readonly policySha256: string
  readonly requestSha256: string
  readonly responseId: string
  readonly model: string
  readonly serviceTier: 'default'
  readonly inputTokens: number
  readonly cachedTokens: number
  readonly cacheWriteTokens: number
  readonly outputTokens: number
  readonly totalTokens: number
}

function runtimeArgs({ tokenSha256, runtimeUnitId, bridgeInstanceId }: ResearchClaimRequest) {
  return [Buffer.from(tokenSha256), runtimeUnitId, bridgeInstanceId] as const
}

type CheckedResearchTurn = { readonly taskId: string; readonly reservationId: string; readonly policySha256: string }
type ResearchTurnCheck = CheckedResearchTurn &
  (
    | { readonly action: 'previous_settled' }
    | { readonly action: 'authorize_launch'; readonly requestSha256: string; readonly boundMicros: number }
  )

async function checkSenderTurn(client: pg.PoolClient, request: ResearchClaimRequest, check: ResearchTurnCheck) {
  await requirePrivateRoutine(client, turnRoutine)
  const { attemptId, nativeSessionId } = request.request
  const { rows } = await client.query<{ authorized: boolean }>(
    'SELECT sophia.check_creative_flow_research_sender_turn($1::bytea,$2::text,$3::text,$4::jsonb) AS authorized',
    [...runtimeArgs(request), JSON.stringify({ attemptId, nativeSessionId, ...check })],
  )
  return rows.length === 1 && rows[0]?.authorized === true
}

async function requirePrivateRoutine(client: pg.PoolClient, signature: string) {
  const { rows } = await client.query<{ ready: boolean }>(senderReady, [signature])
  if (rows[0]?.ready !== true) throw new Error('Private Research sender unavailable')
}

// Keep this projection identical to the immutable 0204 enrollment trigger. It reads no approval data.
const presentedApprovalDigest = `
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(
   'creative-flow-research-meter-v1',$1::uuid,$2::uuid,'research',r.rolname,r.oid,
   $3::uuid,extract(epoch FROM $4::timestamptz),$5::text,$6::text,$7::text,$8::text,
   $9::integer,$10::integer,$11::integer,pg_catalog.trim_scale($12::numeric),pg_catalog.trim_scale($13::numeric),
   pg_catalog.trim_scale($14::numeric),pg_catalog.trim_scale($15::numeric)
 )::text,'UTF8')),'hex') AS digest
 FROM pg_catalog.pg_roles r
 WHERE r.rolname=session_user AND current_user=session_user AND r.rolname=$16::text
`

async function requireMeterApproval(client: pg.PoolClient, terms: ResearchApprovalTerms, expectedDigest: string) {
  const { approval, prices } = terms
  const { rows } = await client.query<{ digest: string }>(presentedApprovalDigest, [
    approval.executorId,
    terms.resourceId,
    approval.approvalRef,
    approval.expiresAt,
    terms.model,
    approval.serviceTier,
    approval.pricingRegion,
    approval.cacheRetention,
    terms.maxInputBytes,
    terms.framingTokens,
    terms.maxOutputTokens,
    String(prices.input),
    String(prices.cacheRead),
    String(prices.cacheWrite),
    String(prices.output),
    approval.senderLogin,
  ])
  if (rows[0]?.digest !== expectedDigest) throw new Error('Private Research terms differ from the enrolled approval')
}

const committedClaim = Symbol('committed Research claim')
type ClaimTicket = { readonly kind: typeof committedClaim }
const committed = new WeakMap<
  ClaimTicket,
  {
    request: ResearchClaimRequest
    authority: ResearchSendAuthority
    evidence: Readonly<ResearchRequestEvidence>
  }
>()

/** Check the exact payer and cap inside the claiming transaction. Resolve only after its successful COMMIT. */
export async function claimCreativeFlowResearch(
  pool: pg.Pool,
  request: ResearchClaimRequest,
  { evidence, terms }: { evidence: ResearchRequestEvidence; terms: ResearchApprovalTerms },
  control: ServiceControl,
  qualify: (value: unknown) => ResearchSendAuthority,
) {
  const authority = await withService(
    pool,
    async (client) => {
      await requirePrivateRoutine(client, claimRoutine)
      await requirePrivateRoutine(client, receiptRoutine)
      await requirePrivateRoutine(client, turnRoutine)
      await requireMeterApproval(client, terms, evidence.policySha256)
      const { rows } = await client.query<{ authority: unknown }>(
        'SELECT sophia.claim_creative_flow_research_metered_send($1,$2,$3,$4,$5) AS authority',
        [...runtimeArgs(request), JSON.stringify(request.request), JSON.stringify(evidence)],
      )
      if (!rows[0]) throw new Error('Private Research claim unavailable')
      return rows[0].authority === null ? null : qualify(rows[0].authority)
    },
    control,
  )
  if (authority === null) return null
  const ticket: ClaimTicket = Object.freeze({ kind: committedClaim })
  committed.set(ticket, { request, authority, evidence })
  return { authority, ticket }
}

/** Publish the receipt using the same private login. A lost acknowledgement must stay ambiguous. */
export function recordCreativeFlowResearchResponse(
  pool: pg.Pool,
  reservationId: string,
  evidence: ResearchResponseEvidence,
  control: ServiceControl,
) {
  return withService(
    pool,
    async (client) => {
      await requirePrivateRoutine(client, receiptRoutine)
      const { rows } = await client.query<{ recorded: boolean }>(
        'SELECT sophia.record_creative_flow_research_metered_response($1,$2) AS recorded',
        [reservationId, JSON.stringify(evidence)],
      )
      if (rows[0]?.recorded !== true) throw new Error('Private Research response could not be recorded')
    },
    control,
  )
}

/** A later model turn requires the preceding private receipt to have settled through the runtime. */
export function requireSettledResearchTurn(
  privateSender: pg.Pool,
  request: ResearchClaimRequest,
  binding: CheckedResearchTurn,
  control: ServiceControl,
) {
  return withService(
    privateSender,
    async (client) => {
      if (!(await checkSenderTurn(client, request, { ...binding, action: 'previous_settled' }))) {
        throw new Error('Previous private Research turn is unconfirmed')
      }
    },
    control,
  )
}

/** Keep the database fence through transport initiation. The result wrapper lets the provider wait outside it. */
export function withCreativeFlowResearchSend<T>(
  privateSender: pg.Pool,
  ticket: ClaimTicket,
  authority: ResearchSendAuthority,
  control: ServiceControl,
  launch: () => { response: Promise<T> },
): Promise<{ response: Promise<T> }> {
  const claim = committed.get(ticket)
  committed.delete(ticket)
  if (claim?.authority !== authority || claim.request.request.reservationId !== authority.reservationId) {
    throw new Error('No matching committed Research claim')
  }
  const { request, evidence } = claim
  return withService(
    privateSender,
    async (client) => {
      const authorized = await checkSenderTurn(client, request, {
        action: 'authorize_launch',
        taskId: authority.taskId,
        reservationId: authority.reservationId,
        policySha256: evidence.policySha256,
        requestSha256: evidence.requestSha256,
        boundMicros: evidence.boundMicros,
      })
      if (!authorized || Date.parse(authority.expiresAt) <= Date.now()) {
        throw new Error('Research reservation unavailable')
      }
      control.signal.throwIfAborted()
      if (performance.now() >= control.deadline) throw new Error('Research deadline elapsed')
      return launch()
    },
    control,
  )
}
