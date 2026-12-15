import { createHash } from 'node:crypto'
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
import { pgError } from './errors.ts'
import { onlyRow } from './rows.ts'
import type { RuntimeCaller } from './runtime.ts'
import { readSourcedExplorePair } from './sourced-explore-pair.ts'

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

/**
 * The native start writers share a project/actor key space. Sourced starts use a server-only key in that space so
 * their replay can never attach to an older plain start. Probe the other form without admitting work while holding
 * the same transaction lock across both signed start handlers.
 */
export async function nativeInteractiveAdmissionKey(
  c: pg.PoolClient,
  projectId: string,
  key: string,
  sourced: boolean,
  replayOnly: (key: string) => Promise<unknown>,
): Promise<string> {
  if (key.includes('\n')) throw new DomainError('invalid_request', 'Invalid idempotency key.')
  const sourcedKey = '\nnative-sourced:' + createHash('sha256').update(key).digest('hex')
  await c.query(
    `SELECT pg_advisory_xact_lock(hashtextextended(
       jsonb_build_array('native-interactive-start',$1::uuid,sophia.actor_id(),$2::text)::text,0))`,
    [projectId, key],
  )
  await c.query('SAVEPOINT native_interactive_replay')
  try {
    await replayOnly(sourced ? key : sourcedKey)
  } catch (error) {
    // Both stock writers use P0D05 when new admission is off and the signed key has no prior run.
    if (pgError(error).code !== 'P0D05') throw error
    await c.query('ROLLBACK TO SAVEPOINT native_interactive_replay')
    await c.query('RELEASE SAVEPOINT native_interactive_replay')
    return sourced ? sourcedKey : key
  }
  throw new DomainError('idempotency_conflict', 'This request key is already bound to different Explore inputs.')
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

export interface SourcedExploreInput {
  versionId: string
  sourceId: string
  sha256: string
  citationA: string
  citationB: string
}

export interface NativeSourcedExploreResultRequest {
  b: NativeInteractiveResultRequest
  a: {
    direction: NativeInteractiveResultRequest['direction']
    entry: NativeInteractiveResultRequest['export']
    changeSummary: string
  }
  research: SourcedExploreInput
}

export function bindNativeSourcedExplore(
  c: pg.PoolClient,
  projectId: string,
  runId: string,
  input: SourcedExploreInput,
) {
  return result<{ runId: string; versionId: string; sourceId: string; sha256: string }>(
    c,
    'SELECT sophia.bind_native_sourced_explore($1,$2,$3,$4,$5,$6,$7) AS result',
    [projectId, runId, input.versionId, input.sourceId, input.sha256, input.citationA, input.citationB],
  )
}

/** Bind a fresh or active run, or verify its exact currently visible pair after successful retention. */
export async function bindSourcedExploreAdmission(
  c: pg.PoolClient,
  projectId: string,
  runId: string,
  input: SourcedExploreInput,
): Promise<void> {
  const progress = await readNativeInteractiveProgress(c, projectId, runId)
  if (progress.stage !== 'draft_ready' || !progress.result) {
    await bindNativeSourcedExplore(c, projectId, runId, input)
    return
  }
  const pair = await readSourcedExplorePair(c, projectId, progress.result.sessionId)
  if (!pair) throw new DomainError('source_ineligible', 'The released Research is unavailable.')
  const matches = pair.directions.every(
    ({ research }, index) =>
      research.versionId === input.versionId &&
      research.sourceId === input.sourceId &&
      research.sha256 === input.sha256 &&
      research.citationSourceId === (index === 0 ? input.citationA : input.citationB),
  )
  if (!matches)
    throw new DomainError('idempotency_conflict', 'This request key is already bound to different Explore inputs.')
}

export function runtimeNativeSourcedExploreContext(
  c: pg.PoolClient,
  who: RuntimeCaller,
  request: ResearchContextRequest,
) {
  return result<SourcedExploreInput & { runId: string; briefSha256: string; sourceDigest: string; text: string }>(
    c,
    'SELECT sophia.runtime_native_sourced_explore_context($1,$2,$3,$4) AS result',
    runtimeArgs(who, request),
  )
}

export function runtimeNativeSourcedExploreResult(
  c: pg.PoolClient,
  who: RuntimeCaller,
  { a, b, research }: NativeSourcedExploreResultRequest,
  verified: { sourceBytes: Buffer; entryBytes: Buffer; alternateBytes: Buffer },
) {
  const {
    direction: { id, ...direction },
    entry,
    changeSummary,
  } = a
  return result<NativeInteractiveResultReceipt>(
    c,
    'SELECT sophia.runtime_native_sourced_explore_result($1,$2,$3,$4,$5,$6,$7,$8,$9) AS result',
    [
      ...nativeResultArgs(who, b, verified.sourceBytes, verified.entryBytes),
      JSON.stringify({ id, direction, entrySha256: entry.sha256, changeSummary }),
      verified.alternateBytes,
      JSON.stringify(research),
    ],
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
