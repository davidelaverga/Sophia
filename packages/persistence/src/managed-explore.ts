import type pg from 'pg'
import type {
  ManagedExploreApproval,
  ManagedExploreApprovalRequest,
  ManagedExploreDirectionSelection,
  ManagedExploreFeedback,
  ManagedExploreFeedbackList,
  ManagedExploreFeedbackRequest,
  ManagedExploreHandoff,
  ManagedExplorePrecisionDraft,
  ManagedExplorePrecisionPatch,
  ManagedExplorePrecisionReceipt,
  ManagedExplorePrecisionSave,
  ManagedExplorePrecisionSelection,
  ManagedExplorePreviewPermit,
  ManagedExplorePreviewRequest,
  ManagedExplorePreflight,
  ManagedExploreRevision,
  ManagedExploreSessionView,
  ManagedExploreRetainedPackage,
  ManagedExploreSourcePackageContent,
  ManagedExploreStartReceipt,
  ManagedExploreStartRequest,
  ManagedExploreTurnReceipt,
  ManagedExploreTurnRequest,
} from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { onlyRow } from './rows.ts'
import { withService } from './tx.ts'

/** Run under withActor. SQL owns authorization, locks, receipts and the outbox transaction. */
async function exploreQuery<T>(c: pg.PoolClient, query: string, parameters: unknown[]): Promise<T> {
  const { rows } = await c.query<{ result: T | null }>(query, parameters)
  const { result } = onlyRow(rows, 'managed Explore')
  if (result === null) throw new DomainError('unavailable', 'Managed Explore is unavailable')
  return result
}

export const readManagedExplorePreflight = (
  c: pg.PoolClient,
  projectId: string,
  entryId: string,
  revision: number,
  admissions: boolean,
) =>
  exploreQuery<ManagedExplorePreflight>(c, 'SELECT sophia.read_managed_explore_preflight($1,$2,$3,$4) AS result', [
    projectId,
    entryId,
    revision,
    admissions,
  ])

export const startManagedExplore = (
  c: pg.PoolClient,
  projectId: string,
  key: string,
  { seedEntryId, expectedSeedRevision, routeId }: ManagedExploreStartRequest,
) =>
  exploreQuery<ManagedExploreStartReceipt>(c, 'SELECT sophia.start_managed_explore($1,$2,$3,$4,$5) AS result', [
    projectId,
    seedEntryId,
    expectedSeedRevision,
    routeId,
    key,
  ])

export const readManagedExploreSession = (c: pg.PoolClient, projectId: string, sessionId: string) =>
  exploreQuery<ManagedExploreSessionView>(c, 'SELECT sophia.read_managed_explore_session($1,$2) AS result', [
    projectId,
    sessionId,
  ])

export const readManagedExploreTurnReceipt = (c: pg.PoolClient, projectId: string, sessionId: string, key: string) =>
  exploreQuery<ManagedExploreTurnReceipt>(c, 'SELECT sophia.read_managed_explore_turn_receipt($1,$2,$3) AS result', [
    projectId,
    sessionId,
    key,
  ])

export const admitManagedExploreTurn = (
  c: pg.PoolClient,
  projectId: string,
  sessionId: string,
  key: string,
  request: ManagedExploreTurnRequest,
) =>
  exploreQuery<ManagedExploreTurnReceipt>(c, 'SELECT sophia.admit_managed_explore_turn($1,$2,$3,$4) AS result', [
    projectId,
    sessionId,
    key,
    JSON.stringify(request),
  ])

export const selectManagedExploreDirection = (
  c: pg.PoolClient,
  projectId: string,
  sessionId: string,
  key: string,
  { directionId, expectedDirectionRevision, expectedSessionRevision }: ManagedExploreDirectionSelection,
) =>
  exploreQuery<ManagedExploreRevision>(
    c,
    'SELECT sophia.select_managed_explore_direction($1,$2,$3,$4,$5,$6) AS result',
    [projectId, sessionId, key, directionId, expectedDirectionRevision, expectedSessionRevision],
  )

interface ManagedExploreVersionPath {
  projectId: string
  sessionId: string
  versionId: string
}

export const recordManagedExploreFeedback = (
  c: pg.PoolClient,
  { projectId, sessionId, versionId }: ManagedExploreVersionPath,
  key: string,
  request: ManagedExploreFeedbackRequest,
) =>
  exploreQuery<ManagedExploreFeedback>(c, 'SELECT sophia.record_managed_explore_feedback($1,$2,$3,$4,$5) AS result', [
    projectId,
    sessionId,
    versionId,
    key,
    JSON.stringify(request),
  ])

export const readManagedExploreFeedback = (
  c: pg.PoolClient,
  { projectId, sessionId, versionId }: ManagedExploreVersionPath,
  before?: string,
) =>
  exploreQuery<ManagedExploreFeedbackList>(c, 'SELECT sophia.read_managed_explore_feedback($1,$2,$3,$4) AS result', [
    projectId,
    sessionId,
    versionId,
    before ?? null,
  ])

interface ManagedExplorePreviewLease extends Omit<ManagedExplorePreviewPermit, 'url'> {
  token: string
}

export interface ManagedExploreRetainedEntry {
  entrySha256: string
  byteLength: number
  projectId: string
  sourceId: string
  storageKey: string
  text: string | null
}

export interface ManagedExplorePreviewEntry extends ManagedExploreRetainedEntry {
  expiresAt: string
}

export const readManagedExploreEntry = (c: pg.PoolClient, projectId: string, sessionId: string, versionId: string) =>
  exploreQuery<ManagedExploreRetainedEntry>(c, 'SELECT sophia.read_managed_explore_entry($1,$2,$3) AS result', [
    projectId,
    sessionId,
    versionId,
  ])

interface SourcePackageVersion {
  projectId: string
  sessionId: string
  versionId: string
}

export function readManagedExploreSourcePackage(
  c: pg.PoolClient,
  version: SourcePackageVersion,
): Promise<ManagedExploreRetainedPackage>
export function readManagedExploreSourcePackage(
  c: pg.PoolClient,
  version: SourcePackageVersion,
  fileId: string,
): Promise<ManagedExploreSourcePackageContent>
export async function readManagedExploreSourcePackage(
  c: pg.PoolClient,
  { projectId, sessionId, versionId }: SourcePackageVersion,
  fileId?: string,
): Promise<ManagedExploreRetainedPackage | ManagedExploreSourcePackageContent> {
  const availability = await c.query<{ installed: boolean }>(
    "SELECT to_regprocedure('sophia.read_managed_explore_source_package(uuid,uuid,uuid,uuid)') IS NOT NULL AS installed",
  )
  if (!onlyRow(availability.rows, 'Explore source-package schema').installed) {
    throw new DomainError('not_found', 'Explore source package not found')
  }
  const { rows } = await c.query<{ result: ManagedExploreRetainedPackage | ManagedExploreSourcePackageContent | null }>(
    'SELECT sophia.read_managed_explore_source_package($1,$2,$3,$4) AS result',
    [projectId, sessionId, versionId, fileId ?? null],
  )
  const { result } = onlyRow(rows, 'Explore source package')
  if (result === null) throw new DomainError('not_found', 'Explore source package not found')
  return result
}

type CheckedSourceDraft = ManagedExplorePrecisionDraft & {
  componentIds: string[]
  behaviorContract: string
  testVectors: string
}

export function readManagedExplorePrecision(
  c: pg.PoolClient,
  version: SourcePackageVersion,
): Promise<ManagedExplorePrecisionSelection>
export function readManagedExplorePrecision(
  c: pg.PoolClient,
  version: SourcePackageVersion,
  patch: ManagedExplorePrecisionPatch,
  requireHead?: boolean,
): Promise<CheckedSourceDraft>
export async function readManagedExplorePrecision(
  c: pg.PoolClient,
  { projectId, sessionId, versionId }: SourcePackageVersion,
  patch?: ManagedExplorePrecisionPatch,
  requireHead = true,
): Promise<ManagedExplorePrecisionSelection | CheckedSourceDraft> {
  const availability = await c.query<{ installed: boolean }>(
    "SELECT to_regprocedure('sophia.read_managed_explore_precision(uuid,uuid,uuid,jsonb,boolean)') IS NOT NULL AS installed",
  )
  if (!onlyRow(availability.rows, 'Explore precision schema').installed) {
    throw new DomainError('not_found', 'Editable Explore component not found')
  }
  return exploreQuery(c, 'SELECT sophia.read_managed_explore_precision($1,$2,$3,$4,$5) AS result', [
    projectId,
    sessionId,
    versionId,
    patch ?? null,
    requireHead,
  ])
}

export function saveManagedExplorePrecision(
  c: pg.PoolClient,
  { projectId, sessionId, versionId }: SourcePackageVersion,
  key: string,
  { patch, previewEntrySha256, confirmed }: ManagedExplorePrecisionSave,
): Promise<ManagedExplorePrecisionReceipt> {
  return exploreQuery(c, 'SELECT sophia.save_managed_explore_precision($1,$2,$3,$4,$5,$6,$7) AS result', [
    projectId,
    sessionId,
    versionId,
    key,
    patch,
    previewEntrySha256,
    confirmed,
  ])
}

export const issueManagedExplorePreview = (
  c: pg.PoolClient,
  { projectId, sessionId, versionId }: ManagedExploreVersionPath,
  key: string,
  { manifestSha256, entrySha256 }: ManagedExplorePreviewRequest,
) =>
  exploreQuery<ManagedExplorePreviewLease>(
    c,
    'SELECT sophia.issue_managed_explore_preview($1,$2,$3,$4,$5,$6) AS result',
    [projectId, sessionId, versionId, key, manifestSha256, entrySha256],
  )

/** Call withoutActor. The permit's founder and current project/version/source are resolved by the database. */
export async function resolveManagedExplorePreviewEntry(
  c: pg.PoolClient,
  token: string,
): Promise<ManagedExplorePreviewEntry | null> {
  const { rows } = await c.query<{ result: ManagedExplorePreviewEntry | null }>(
    'SELECT sophia.resolve_managed_explore_preview($1) AS result',
    [token],
  )
  return onlyRow(rows, 'resolve managed Explore preview').result
}

/** The content listener calls this only after verifying policy and the exact bytes of a GET. */
export async function markManagedExplorePreviewServed(pool: pg.Pool, token: string): Promise<boolean> {
  return withService(pool, async (c) => {
    const { rows } = await c.query<{ served: boolean }>(
      'SELECT sophia.mark_managed_explore_preview_served($1) AS served',
      [token],
    )
    return onlyRow(rows, 'mark managed Explore preview served').served
  })
}

export function approveManagedExploreVersion(
  c: pg.PoolClient,
  projectId: string,
  sessionId: string,
  key: string,
  request: ManagedExploreApprovalRequest,
) {
  const args = [
    projectId,
    sessionId,
    key,
    request.prototypeVersionId,
    request.expectedManifestDigest,
    request.expectedSessionRevision,
    request.acceptanceCriteria,
  ]
  if (request.viewId !== undefined) {
    return exploreQuery<ManagedExploreApproval>(
      c,
      'SELECT sophia.approve_managed_explore_version($1,$2,$3,$4,$5,$6,$7,$8) AS result',
      [...args, request.viewId],
    )
  }
  return exploreQuery<ManagedExploreApproval>(
    c,
    'SELECT sophia.approve_managed_explore_version($1,$2,$3,$4,$5,$6,$7) AS result',
    args,
  )
}

export const readManagedExploreHandoff = (c: pg.PoolClient, projectId: string, sessionId: string, approvalId: string) =>
  exploreQuery<ManagedExploreHandoff>(c, 'SELECT sophia.read_managed_explore_handoff($1,$2,$3) AS result', [
    projectId,
    sessionId,
    approvalId,
  ])
