import type pg from 'pg'
import { PRIVATE_FINCH_MEMBERSHIP_SQL, withService, type ServiceControl } from '@sophia/persistence'
import {
  exactFinchKeys,
  finchRecord,
  finchUuid,
  type FinchReceiptEvidence,
  type FundedFinchCallBinding,
} from './creative-flow-finch-wire.ts'

const claimRoutine = 'sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb)'
const authorizeRoutine = 'sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)'
const receiptRoutine = 'sophia.record_creative_flow_finch_outcome(uuid,jsonb)'
const routines = [claimRoutine, authorizeRoutine, receiptRoutine]

const eligibleLogin = `SELECT (
  r.rolcanlogin AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolreplication)
  AND current_user=session_user AND current_user=$2::text AND r.oid=$3::oid
  -- The dedicated login cannot execute sophia.actor_id(). Read its setting directly.
  AND nullif(pg_catalog.current_setting('sophia.actor_id',true),'') IS NULL
  AND NOT pg_has_role(r.oid,n.nspowner,'MEMBER')
  AND ${PRIVATE_FINCH_MEMBERSHIP_SQL}
  AND NOT pg_has_role(r.oid,'sophia_api','MEMBER') AND NOT pg_has_role(r.oid,'sophia_worker','MEMBER')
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
WHERE r.rolname=session_user`

export interface FinchPayer {
  readonly payerAccountId: string
  readonly ownerId: string
  readonly vaultRef: string
  readonly providerOrg: string
  readonly providerProject: string
}

export interface FinchSenderLogin {
  readonly senderLogin: string
  readonly senderRoleOid: number
}

type FinchEnrolledPayer = FinchPayer & { readonly approvalRef: string }

export interface FinchClaim extends FinchEnrolledPayer {
  readonly claimId: string
  readonly projectId: string
  readonly operationId: string
  readonly taskId: string
  readonly nativeReservationId: string
  readonly callId: string
  readonly requestSha256: string
  readonly payerResourceId: string
  readonly expiresAt: string
  readonly boundMicros: number
}

export type FinchLedgerOutcome =
  | { outcome: 'uncertain'; requestSha256: string }
  | (FinchReceiptEvidence & { outcome: 'settled'; requestSha256: string })

export type FinchLedgerReceipt = Pick<FinchClaim, 'callId' | 'nativeReservationId' | 'requestSha256'> &
  ({ outcome: 'uncertain' } | { outcome: 'settled'; providerRequestId: string; costMicros: number })

export type FinchSettledOutcome = Extract<FinchLedgerOutcome, { outcome: 'settled' }>
export type FinchSettledReceipt = Extract<FinchLedgerReceipt, { outcome: 'settled' }>
export type FinchReceiptBinding = Pick<FinchClaim, 'claimId' | 'callId' | 'nativeReservationId' | 'requestSha256'>

const finchPayerKeys = [
  'approvalRef',
  'payerAccountId',
  'ownerId',
  'vaultRef',
  'providerOrg',
  'providerProject',
] as const
const claimScope = [
  'projectId',
  'nativeReservationId',
  'callId',
  'requestSha256',
  'payerResourceId',
  'boundMicros',
] as const

function scopeArguments(binding: FundedFinchCallBinding, requestBytes: number) {
  const { tokenSha256, runtimeUnitId, bridgeInstanceId, ...scope } = binding
  return {
    service: [Buffer.from(tokenSha256, 'hex'), runtimeUnitId, bridgeInstanceId] as const,
    request: JSON.stringify({ ...scope, requestBytes }),
  }
}

async function requireLogin(client: pg.PoolClient, signature: string, login: FinchSenderLogin) {
  const { rows } = await client.query<{ ready: boolean }>(eligibleLogin, [
    signature,
    login.senderLogin,
    login.senderRoleOid,
  ])
  if (rows[0]?.ready !== true) throw new Error('Private Finch sender refused')
}

function isClaim(value: unknown, binding: FundedFinchCallBinding, payer: FinchEnrolledPayer): value is FinchClaim {
  return (
    finchRecord(value) &&
    exactFinchKeys(value, [...claimScope, ...finchPayerKeys, 'claimId', 'operationId', 'taskId', 'expiresAt']) &&
    claimScope.every((key) => value[key] === binding[key]) &&
    finchPayerKeys.every((key) => value[key] === payer[key]) &&
    [value.claimId, value.operationId, value.taskId].every((id) => typeof id === 'string' && finchUuid.test(id)) &&
    typeof value.expiresAt === 'string' &&
    Date.parse(value.expiresAt) > Date.now() &&
    Date.parse(value.expiresAt) <= Date.parse(binding.expiresAt)
  )
}

function validateReceipt(value: unknown, claim: FinchReceiptBinding, outcome: FinchLedgerOutcome): FinchLedgerReceipt {
  const scope = {
    callId: claim.callId,
    nativeReservationId: claim.nativeReservationId,
    requestSha256: claim.requestSha256,
  }
  const receipt: FinchLedgerReceipt =
    outcome.outcome === 'settled'
      ? { ...scope, outcome: 'settled', providerRequestId: outcome.responseId, costMicros: outcome.costMicros }
      : { ...scope, outcome: 'uncertain' }
  if (
    !finchRecord(value) ||
    !exactFinchKeys(value, Object.keys(receipt)) ||
    Object.entries(receipt).some(([key, expected]) => value[key] !== expected)
  ) {
    throw new Error('Private Finch receipt refused')
  }
  return receipt
}

export function privateFinchLedger(pool: pg.Pool, login: FinchSenderLogin, payer: FinchEnrolledPayer) {
  return {
    claim: (binding: FundedFinchCallBinding, requestBytes: number, control: ServiceControl) =>
      withService(
        pool,
        async (client) => {
          for (const signature of routines) await requireLogin(client, signature, login)
          const { service, request } = scopeArguments(binding, requestBytes)
          const { rows } = await client.query<{ result: unknown }>(
            'SELECT sophia.claim_creative_flow_finch_send($1,$2,$3,$4) AS result',
            [...service, request],
          )
          const result = rows[0]?.result
          if (!isClaim(result, binding, payer)) throw new Error('Private Finch claim refused')
          return Object.freeze(result)
        },
        control,
      ),
    authorize: <T>(
      binding: FundedFinchCallBinding,
      hold: { claim: FinchClaim; requestBytes: number },
      control: ServiceControl,
      launch: () => { response: Promise<T> },
    ) =>
      withService(
        pool,
        async (client) => {
          await requireLogin(client, authorizeRoutine, login)
          const { service, request } = scopeArguments(binding, hold.requestBytes)
          const { rows } = await client.query<{ ready: boolean }>(
            'SELECT sophia.authorize_creative_flow_finch_send($1,$2,$3,$4,$5) AS ready',
            [...service, hold.claim.claimId, request],
          )
          control.signal.throwIfAborted()
          if (rows[0]?.ready !== true || performance.now() >= control.deadline)
            throw new Error('Private Finch send refused')
          return launch()
        },
        control,
      ),
    record: (claim: FinchClaim, outcome: FinchLedgerOutcome, control: ServiceControl) =>
      withService(
        pool,
        async (client) => {
          await requireLogin(client, receiptRoutine, login)
          return validateReceipt(await recordOutcome(client, claim.claimId, outcome), claim, outcome)
        },
        control,
      ),
  }
}

async function recordOutcome(client: pg.PoolClient, claimId: string, outcome: FinchLedgerOutcome) {
  const { rows } = await client.query<{ result: unknown }>(
    'SELECT sophia.record_creative_flow_finch_outcome($1,$2) AS result',
    [claimId, JSON.stringify(outcome)],
  )
  return rows[0]?.result
}

/** Replay an already settled outcome only. The first call holds the original claim lock through the exact replay. */
export function replaySettledFinchClosure(
  pool: pg.Pool,
  login: FinchSenderLogin,
  binding: FinchReceiptBinding,
  outcome: FinchSettledOutcome,
  control: ServiceControl,
) {
  return withService(
    pool,
    async (client) => {
      await requireLogin(client, receiptRoutine, login)
      // 0205 reports the existing settled receipt for an uncertainty request. A pending
      // claim could become uncertain in this probe, so roll back unless both calls match.
      const existing = await recordOutcome(client, binding.claimId, {
        outcome: 'uncertain',
        requestSha256: binding.requestSha256,
      })
      validateReceipt(existing, binding, outcome)
      return validateReceipt(await recordOutcome(client, binding.claimId, outcome), binding, outcome)
    },
    control,
  )
}
