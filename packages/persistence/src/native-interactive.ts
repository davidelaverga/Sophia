import type pg from 'pg'
import type {
  NativeInteractiveContextReply,
  NativeInteractivePreflight,
  NativeInteractiveReceipt,
  NativeInteractiveStart,
  ResearchContextRequest,
  ResearchReservation,
  ResearchReserveRequest,
  NativeInteractiveSettlementRequest,
  ResearchSettlement,
} from '@sophia/contracts'
import { onlyRow } from './rows.ts'
import type { RuntimeCaller } from './runtime.ts'

async function result<T>(c: pg.PoolClient, statement: string, values: readonly unknown[]): Promise<T> {
  const { rows } = await c.query<{ result: T }>(statement, [...values])
  return onlyRow(rows, 'native interactive operation').result
}

export function readNativeInteractivePreflight(c: pg.PoolClient, project: string, admissions: boolean) {
  return result<NativeInteractivePreflight>(c, 'SELECT sophia.read_native_interactive_preflight($1,$2) AS result', [
    project,
    admissions,
  ])
}

export function readNativeInteractive(c: pg.PoolClient, project: string, run: string) {
  return result<NativeInteractiveReceipt>(c, 'SELECT sophia.read_native_interactive($1,$2) AS result', [project, run])
}

export function startNativeInteractive(
  c: pg.PoolClient,
  project: string,
  request: NativeInteractiveStart,
  key: string,
  admissions: boolean,
) {
  return result<NativeInteractiveReceipt>(
    c,
    'SELECT sophia.start_native_interactive($1,$2,$3,$4,$5,$6,$7,$8) AS result',
    [
      project,
      request.missionRevision,
      request.decisionId,
      request.decisionRevision,
      request.grantId,
      request.termsId,
      key,
      admissions,
    ],
  )
}

const runtimeArgs = (who: RuntimeCaller, request: object) =>
  [who.tokenSha256, who.runtimeUnitId, who.bridgeInstanceId, JSON.stringify(request)] as const

export function runtimeNativeInteractiveContext(c: pg.PoolClient, who: RuntimeCaller, request: ResearchContextRequest) {
  return result<NativeInteractiveContextReply>(
    c,
    'SELECT sophia.runtime_native_interactive_context($1,$2,$3,$4) AS result',
    runtimeArgs(who, request),
  )
}

export function runtimeNativeInteractiveReserve(c: pg.PoolClient, who: RuntimeCaller, request: ResearchReserveRequest) {
  return result<ResearchReservation>(
    c,
    'SELECT sophia.runtime_native_interactive_reserve($1,$2,$3,$4) AS result',
    runtimeArgs(who, request),
  )
}

export function runtimeNativeInteractiveSettle(
  c: pg.PoolClient,
  who: RuntimeCaller,
  request: NativeInteractiveSettlementRequest,
) {
  return result<ResearchSettlement>(
    c,
    'SELECT sophia.runtime_native_interactive_settle($1,$2,$3,$4) AS result',
    runtimeArgs(who, request),
  )
}
