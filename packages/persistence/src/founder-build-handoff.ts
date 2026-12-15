import type pg from 'pg'
import { DomainError } from '@sophia/domain'
import type {
  FounderBuildBinding,
  FounderBuildBindingRequest,
  FounderBuildCurrentTransfer,
  FounderBuildDestination,
  FounderBuildExport,
  FounderBuildExportRequest,
  FounderBuildFullVerificationAccess,
  FounderBuildFullVerificationReceipt,
  FounderBuildFullVerificationRequest,
  FounderBuildFullVerificationStatus,
  FounderBuildPrepareTransferRequest,
  FounderBuildReturn,
  FounderBuildReturnRequest,
  FounderBuildSourceDestination,
  FounderBuildSourceMatch,
  FounderBuildSourceObservation,
  FounderBuildSourceVerificationReceipt,
  FounderBuildSourceVerificationRequest,
  FounderBuildTransferFile,
  FounderBuildTransferFileRole,
  FounderBuildTransferReceipt,
  FounderBuildTransferReturn,
  FounderBuildTransferReturnRequest,
  FounderBuildTransferStatus,
  FounderBuildVerification,
  FounderBuildVerificationAccess,
  FounderBuildVerificationRequest,
} from '@sophia/contracts'
import type { ManagedExploreRetainedEntry } from './managed-explore.ts'
import { onlyRow } from './rows.ts'

export interface FounderBuildScope {
  precisionTransfer?: boolean
  projectId: string
  sessionId: string
  approvalId: string
}

async function buildQuery<T>(c: pg.PoolClient, sql: string, parameters: unknown[]): Promise<T> {
  const { rows } = await c.query<{ result: T }>(sql, parameters)
  return onlyRow(rows, 'founder Build handoff').result
}

const readBuild = 'SELECT sophia.read_founder_build($1,$2,$3,$4,$5,$6) AS result'
function read<T>(c: pg.PoolClient, scope: FounderBuildScope, kind: string, target?: string, fileId?: string) {
  return buildQuery<T>(c, readBuild, [
    scope.projectId,
    scope.sessionId,
    scope.approvalId,
    kind,
    target ?? null,
    fileId ?? null,
  ])
}

function write<T>(c: pg.PoolClient, scope: FounderBuildScope, kind: string, key: string, request: object) {
  return buildQuery<T>(c, 'SELECT sophia.write_founder_build($1,$2,$3,$4,$5,$6) AS result', [
    scope.projectId,
    scope.sessionId,
    scope.approvalId,
    kind,
    key,
    JSON.stringify(request),
  ])
}

// Each wrapper runs under withActor. Source references returned to the API may only be resolved through its byte store.
export const readFounderBuildDestination = (c: pg.PoolClient, scope: FounderBuildScope) =>
  read<FounderBuildDestination>(c, scope, 'destination')

export const bindFounderBuildRepository = (
  c: pg.PoolClient,
  scope: FounderBuildScope,
  key: string,
  request: FounderBuildBindingRequest,
) => write<FounderBuildBinding>(c, scope, 'binding', key, request)

export const readFounderBuildBindingEntry = (c: pg.PoolClient, scope: FounderBuildScope, bindingId: string) =>
  read<ManagedExploreRetainedEntry>(c, scope, 'binding_entry', bindingId)

export const prepareFounderBuildExport = (
  c: pg.PoolClient,
  scope: FounderBuildScope,
  key: string,
  request: FounderBuildExportRequest,
) => write<FounderBuildExport>(c, scope, 'export', key, request)

export const readFounderBuildExport = (c: pg.PoolClient, scope: FounderBuildScope, exportId: string) =>
  read<FounderBuildExport>(c, scope, 'manifest', exportId)

export const readFounderBuildExportFile = (
  c: pg.PoolClient,
  scope: FounderBuildScope,
  exportId: string,
  fileId: string,
) => read<ManagedExploreRetainedEntry>(c, scope, 'file', exportId, fileId)

export const recordFounderBuildReturn = (
  c: pg.PoolClient,
  scope: FounderBuildScope,
  key: string,
  request: FounderBuildReturnRequest,
) => write<FounderBuildReturn>(c, scope, 'return', key, request)

async function verification<T>(
  c: pg.PoolClient,
  sql: string,
  args: unknown[],
  requiresExactSourceEvidence = false,
): Promise<T> {
  const installed = await buildQuery<boolean>(
    c,
    `SELECT to_regprocedure('sophia.read_founder_build_verification(uuid,uuid,uuid,uuid)') IS NOT NULL
        AND to_regprocedure('sophia.write_founder_build_verification(uuid,uuid,uuid,text,jsonb)') IS NOT NULL
        AND (NOT $1::boolean
          OR to_regprocedure('sophia.write_founder_build_source_verification(uuid,uuid,uuid,text,jsonb)') IS NOT NULL) AS result`,
    [requiresExactSourceEvidence],
  )
  if (!installed) throw new DomainError('unavailable', 'Build verification is unavailable')
  return buildQuery<T>(c, sql, args)
}

export const readFounderBuildSourceDestination = (c: pg.PoolClient, scope: FounderBuildScope) =>
  verification<FounderBuildSourceDestination>(
    c,
    readBuild,
    [scope.projectId, scope.sessionId, scope.approvalId, 'destination_source_evidence', null, null],
    true,
  )

export const readFounderBuildVerification = (
  c: pg.PoolClient,
  scope: FounderBuildScope,
  returnId: string,
  exactSourceEvidence = false,
) =>
  verification<FounderBuildVerificationAccess>(
    c,
    'SELECT sophia.read_founder_build_verification($1,$2,$3,$4) AS result',
    [scope.projectId, scope.sessionId, scope.approvalId, returnId],
    exactSourceEvidence,
  )

export const recordFounderBuildVerification = (
  c: pg.PoolClient,
  scope: FounderBuildScope,
  key: string,
  request: FounderBuildVerificationRequest,
) =>
  verification<FounderBuildVerification>(
    c,
    'SELECT sophia.write_founder_build_verification($1,$2,$3,$4,$5) AS result',
    [scope.projectId, scope.sessionId, scope.approvalId, key, JSON.stringify(request)],
  )

export async function recordFounderBuildSourceVerification(
  c: pg.PoolClient,
  scope: FounderBuildScope,
  key: string,
  request: FounderBuildSourceVerificationRequest,
): Promise<FounderBuildSourceVerificationReceipt> {
  const { sourceObservation, sourceMatchAtRecord, ...receipt } = await verification<
    FounderBuildVerification & {
      sourceObservation?: FounderBuildSourceObservation
      sourceMatchAtRecord?: FounderBuildSourceMatch
    }
  >(
    c,
    'SELECT sophia.write_founder_build_source_verification($1,$2,$3,$4,$5) AS result',
    [
      scope.projectId,
      scope.sessionId,
      scope.approvalId,
      key,
      JSON.stringify({ ...request.verification, sourceObservation: request.sourceObservation }),
    ],
    true,
  )
  return {
    receipt,
    ...(sourceObservation && sourceMatchAtRecord
      ? {
          sourceEvidence: { receiptId: receipt.id, observation: sourceObservation, matchAtRecord: sourceMatchAtRecord },
        }
      : {}),
  }
}

const transferSignatures = {
  read_founder_build_transfer: 'uuid,uuid,uuid,uuid,text,text',
  write_founder_build_transfer: 'uuid,uuid,uuid,uuid,text,jsonb',
  read_founder_build_current_transfer: 'uuid,uuid,uuid',
  read_founder_build_full_verification: 'uuid,uuid,uuid,uuid',
  read_founder_build_full_review: 'uuid,uuid,uuid,uuid,uuid',
  write_founder_build_full_review: 'uuid,uuid,uuid,uuid,uuid,text,jsonb',
} as const

async function transferQuery<T>(
  c: pg.PoolClient,
  scope: FounderBuildScope,
  name: keyof typeof transferSignatures,
  args: unknown[],
): Promise<T> {
  const signature = transferSignatures[name]
  const { rows } = await c.query<{ note: boolean; native: boolean; precision: boolean }>(
    `SELECT to_regprocedure($1) IS NOT NULL AS note,
            to_regprocedure($2) IS NOT NULL AS native,
            to_regprocedure($3) IS NOT NULL AS precision`,
    [`sophia.${name}(${signature})`, `sophia.${name}_v2(${signature})`, `sophia.${name}_v3(${signature})`],
  )
  const { note, native, precision } = onlyRow(rows, 'founder Build transfer capability')
  if (!note && !native && !(scope.precisionTransfer && precision)) {
    const message =
      name === 'read_founder_build_current_transfer'
        ? 'Build transfer lookup is unavailable'
        : name.includes('_full_')
          ? 'Full Build verification is unavailable'
          : 'Full Build transfers are unavailable'
    throw new DomainError('unavailable', message)
  }
  // Each wire generation opts in at the SQL boundary before creating a transfer.
  const procedure = scope.precisionTransfer && precision ? `${name}_v3` : native ? `${name}_v2` : name
  const values = [scope.projectId, scope.sessionId, scope.approvalId, ...args]
  const parameters = values.map((_, index) => `$${index + 1}`).join(',')
  return buildQuery<T>(c, `SELECT sophia.${procedure}(${parameters}) AS result`, values)
}

export const prepareFounderBuildTransfer = (
  c: pg.PoolClient,
  scope: FounderBuildScope,
  key: string,
  request: FounderBuildPrepareTransferRequest,
) =>
  transferQuery<FounderBuildTransferReceipt>(c, scope, 'write_founder_build_transfer', [
    null,
    key,
    JSON.stringify(request),
  ])

export const recordFounderBuildTransferReturn = (
  c: pg.PoolClient,
  scope: FounderBuildScope,
  transferId: string,
  key: string,
  request: FounderBuildTransferReturnRequest,
) =>
  transferQuery<FounderBuildTransferReturn>(c, scope, 'write_founder_build_transfer', [
    transferId,
    key,
    JSON.stringify(request),
  ])

export const readFounderBuildTransfer = (c: pg.PoolClient, scope: FounderBuildScope, transferId: string) =>
  transferQuery<FounderBuildTransferStatus>(c, scope, 'read_founder_build_transfer', [transferId, 'status', null])

export const readFounderBuildCurrentTransfer = (c: pg.PoolClient, scope: FounderBuildScope) =>
  transferQuery<FounderBuildCurrentTransfer>(c, scope, 'read_founder_build_current_transfer', [])

export const readFounderBuildTransferBundle = (c: pg.PoolClient, scope: FounderBuildScope, transferId: string) =>
  transferQuery<{ text: string }>(c, scope, 'read_founder_build_transfer', [transferId, 'bundle', null])

export const readFounderBuildTransferFile = (
  c: pg.PoolClient,
  scope: FounderBuildScope,
  transferId: string,
  role: FounderBuildTransferFileRole,
) =>
  transferQuery<{ file: FounderBuildTransferFile; text: string }>(c, scope, 'read_founder_build_transfer', [
    transferId,
    'file',
    role,
  ])

export const readFounderBuildFullVerification = (c: pg.PoolClient, scope: FounderBuildScope, transferId: string) =>
  transferQuery<FounderBuildFullVerificationStatus>(c, scope, 'read_founder_build_full_verification', [transferId])

export const readFounderBuildFullReview = (
  c: pg.PoolClient,
  scope: FounderBuildScope,
  transferId: string,
  returnId: string,
) =>
  transferQuery<FounderBuildFullVerificationAccess>(c, scope, 'read_founder_build_full_review', [transferId, returnId])

export const recordFounderBuildFullReview = (
  c: pg.PoolClient,
  scope: FounderBuildScope & { transferId: string; returnId: string },
  key: string,
  request: FounderBuildFullVerificationRequest,
) =>
  transferQuery<FounderBuildFullVerificationReceipt>(c, scope, 'write_founder_build_full_review', [
    scope.transferId,
    scope.returnId,
    key,
    JSON.stringify(request),
  ])
