import type pg from 'pg'
import type {
  NativeInteractiveContextReply,
  NativeInteractivePreflight,
  NativeInteractiveProgress,
  NativeInteractiveResultReceipt,
  NativeInteractiveResultRequest,
  NativeInteractiveRevisionResultReceipt,
  NativeInteractiveRevisionResultRequest,
  NativeInteractiveReceipt,
  NativeInteractiveRevisionPreflight,
  NativeInteractiveRevisionPreflightRequest,
  NativeInteractiveRevisionQuote,
  NativeInteractiveRevisionQuoteRequest,
  NativeInteractiveRevisionReceipt,
  NativeInteractiveRevisionStartRequest,
  NativeInteractiveStart,
  ResearchContextRequest,
  ResearchReservation,
  ResearchReserveRequest,
  NativeInteractiveSettlementRequest,
  ResearchSettlement,
} from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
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

export function readNativeInteractiveRevisionPreflight(
  c: pg.PoolClient,
  project: string,
  session: string,
  version: string,
  request: NativeInteractiveRevisionPreflightRequest,
) {
  return result<NativeInteractiveRevisionPreflight>(
    c,
    'SELECT sophia.read_native_interactive_revision_preflight($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS result',
    [
      project,
      session,
      version,
      request.feedbackId,
      request.expectedLineageRevision,
      request.missionRevision,
      request.decisionId,
      request.decisionRevision,
      request.manifestSha256,
      request.entrySha256,
    ],
  )
}

interface RevisionTarget {
  projectId: string
  sessionId: string
  versionId: string
}

export function quoteNativeInteractiveRevision(
  c: pg.PoolClient,
  target: RevisionTarget,
  request: NativeInteractiveRevisionQuoteRequest,
  enabled: boolean,
) {
  return result<NativeInteractiveRevisionQuote>(
    c,
    'SELECT sophia.quote_native_interactive_revision($1,$2,$3,$4,$5) AS result',
    [target.projectId, target.sessionId, target.versionId, JSON.stringify(request), enabled],
  )
}

export function startNativeInteractiveRevision(
  c: pg.PoolClient,
  target: RevisionTarget,
  request: NativeInteractiveRevisionStartRequest,
  key: string,
  enabled: boolean,
) {
  return result<NativeInteractiveRevisionReceipt>(
    c,
    'SELECT sophia.start_native_interactive_revision($1,$2,$3,$4,$5,$6) AS result',
    [target.projectId, target.sessionId, target.versionId, JSON.stringify(request), key, enabled],
  )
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

export function readNativeInteractiveProgress(c: pg.PoolClient, project: string, run: string) {
  return result<NativeInteractiveProgress>(c, 'SELECT sophia.read_native_interactive_progress($1,$2) AS result', [
    project,
    run,
  ])
}

function nativeResultArgs(
  who: RuntimeCaller,
  request: NativeInteractiveResultRequest,
  source: Buffer,
  rendition: Buffer,
) {
  const { source: sourceFile, export: exportFile, ...metadata } = request
  return [
    ...runtimeArgs(who, { ...metadata, sourceSha256: sourceFile.sha256, entrySha256: exportFile.sha256 }),
    source,
    rendition,
  ]
}

export function runtimeNativeInteractiveResult(
  c: pg.PoolClient,
  who: RuntimeCaller,
  request: NativeInteractiveResultRequest,
  source: Buffer,
  rendition: Buffer,
) {
  return result<NativeInteractiveResultReceipt>(
    c,
    'SELECT sophia.runtime_native_interactive_result($1,$2,$3,$4,$5,$6) AS result',
    nativeResultArgs(who, request, source, rendition),
  )
}

type NativeFinchByteRange = { start: number; end: number; sha256: string }

export type NativeFinchPrecisionMapping = {
  componentId: 'explanation_label'
  ownerComponentId: 'vessel_response'
  controlId: 'explanation'
  mappingRevision: 'finch-explanation-label.v1'
  properties: { text: NativeFinchByteRange; spacingPx: NativeFinchByteRange }
  script: NativeFinchByteRange
}

export async function runtimeNativeInteractiveRevisionResult(
  c: pg.PoolClient,
  who: RuntimeCaller,
  request: NativeInteractiveRevisionResultRequest,
  { sourceBytes, entryBytes }: { sourceBytes: Buffer; entryBytes: Buffer },
  mapping: NativeFinchPrecisionMapping | null = null,
) {
  const { rows } = await c.query<{ installed: boolean; mapped: boolean }>(
    `SELECT
      to_regprocedure('sophia.runtime_native_interactive_revision_result(bytea,text,text,jsonb,bytea,bytea)') IS NOT NULL AS installed,
      to_regprocedure('sophia.runtime_native_interactive_revision_result(bytea,text,text,jsonb,bytea,bytea,jsonb)') IS NOT NULL AS mapped`,
  )
  const { installed, mapped } = onlyRow(rows, 'native revision result schema')
  if (!installed) {
    throw new DomainError('unavailable', 'Native revision result retention is unavailable')
  }
  const args = nativeResultArgs(who, request, sourceBytes, entryBytes)
  if (mapping && mapped) {
    return result<NativeInteractiveRevisionResultReceipt>(
      c,
      'SELECT sophia.runtime_native_interactive_revision_result($1,$2,$3,$4,$5,$6,$7) AS result',
      [...args, mapping],
    )
  }
  return result<NativeInteractiveRevisionResultReceipt>(
    c,
    'SELECT sophia.runtime_native_interactive_revision_result($1,$2,$3,$4,$5,$6) AS result',
    args,
  )
}

export async function readNativeInteractiveSnapshot(
  c: pg.PoolClient,
  project: string,
): Promise<{ goalIds: string[]; runs: NativeInteractiveProgress[] }> {
  const { rows } = await c.query<{ installed: boolean }>(
    "SELECT to_regprocedure('sophia.read_native_interactive_snapshot(uuid)') IS NOT NULL AS installed",
  )
  if (!onlyRow(rows, 'native interactive progress schema').installed) return { goalIds: [], runs: [] }
  return result(c, 'SELECT sophia.read_native_interactive_snapshot($1) AS result', [project])
}
