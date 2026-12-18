// Image jobs (S1-06 slice 1b, db/migrations/0206). Members admit, cancel and read; the API's runner claims one admitted
// job under a 5-minute lease (withService), marks it sent immediately before the request leaves, records each image
// and settles it once. A lost lease is an answer, not an error: the job is someone else's now, or was settled by the
// sweep.
import type pg from 'pg'
import { classifyDbError, pgError } from './errors.ts'
import { onlyRow } from './rows.ts'

type Queryable = Pick<pg.Pool, 'query'> | pg.PoolClient

export type ImageInputRole = 'reference' | 'base_image' | 'mask'

export interface StoredRef {
  readonly sourceId: string
  readonly sha256: string
  readonly byteLength: number
  /** `objects/<project>/<source>` in the byte store, or `inline/...` for a text kept in the database. */
  readonly storageKey: string
}

export interface StoredBrief extends StoredRef {
  /** The brief itself when it is an inline text; null when its bytes are in the byte store. */
  readonly text: string | null
}

export interface ImageJobInput extends StoredRef {
  readonly ordinal: number
  readonly role: ImageInputRole
  readonly mime: string
}

export interface ImageJobClaim {
  readonly jobId: string
  readonly projectId: string
  readonly leaseToken: string
  readonly leaseUntil: string
  readonly model: string
  readonly imageSize: '1K' | '2K' | '4K'
  readonly outputCount: number
  /** The request as the member asked it (A113 ImageRequest). */
  readonly request: Readonly<Record<string, unknown>>
  readonly brief: StoredBrief
  readonly inputs: readonly ImageJobInput[]
}

export type ImageSettleOutcome = 'images' | 'refused' | 'http_error' | 'outcome_unknown'

export interface ImageSettled {
  readonly jobId: string
  readonly outcome: ImageSettleOutcome
  readonly settledMicros: number
  readonly candidates: number
}

const LEASE_LOST = '40001'

async function call<T>(p: Promise<T>): Promise<T | 'lease_lost'> {
  try {
    return await p
  } catch (err) {
    if (pgError(err).code === LEASE_LOST) return 'lease_lost'
    throw classifyDbError(err)
  }
}

/** The oldest admitted image job, now leased to this worker; null when none is waiting. */
export async function claimImageJob(db: Queryable): Promise<ImageJobClaim | null> {
  try {
    const { rows } = await db.query<{ claim: ImageJobClaim | null }>(`SELECT sophia.image_claim() AS claim`)
    return onlyRow(rows, 'image_claim').claim
  } catch (err) {
    throw classifyDbError(err)
  }
}

const args = (claim: ImageJobClaim) => [claim.projectId, claim.jobId, claim.leaseToken]

/** Record that the request leaves now. After this the job is never sent again. */
export async function markImageJobSent(db: Queryable, claim: ImageJobClaim): Promise<'sent' | 'lease_lost'> {
  const result = await call(db.query(`SELECT sophia.image_mark_sent($1, $2, $3)`, args(claim)))
  return result === 'lease_lost' ? result : 'sent'
}

/** End a job that cannot be sent as asked; nothing is billed. `reason` is a short snake_case code. */
export async function cancelUnsentImageJob(
  db: Queryable,
  claim: ImageJobClaim,
  reason: string,
): Promise<'cancelled' | 'lease_lost'> {
  const result = await call(db.query(`SELECT sophia.image_cancel_unsent($1, $2, $3, $4)`, [...args(claim), reason]))
  return result === 'lease_lost' ? result : 'cancelled'
}

/** Settle a sent job once: `images` only after the API recorded at least one candidate. */
export async function settleImageJob(
  db: Queryable,
  claim: ImageJobClaim,
  outcome: ImageSettleOutcome,
  interactionId: string | null,
  usage: Readonly<Record<string, unknown>> | null,
): Promise<ImageSettled | 'lease_lost'> {
  const result = await call(
    db.query<{ settled: ImageSettled }>(`SELECT sophia.image_settle($1, $2, $3, $4, $5, $6) AS settled`, [
      ...args(claim),
      outcome,
      interactionId,
      usage === null ? null : JSON.stringify(usage),
    ]),
  )
  return result === 'lease_lost' ? result : onlyRow(result.rows, 'image_settle').settled
}

/** startImageJob, inside withActor(..., 'write'): one job for the request; the same key answers the same job. */
export async function admitImageJob(
  c: pg.PoolClient,
  projectId: string,
  idempotencyKey: string,
  request: Readonly<Record<string, unknown>>,
): Promise<{ jobId: string; projectId: string; commandId: string; state: string }> {
  try {
    const { rows } = await c.query<{
      accepted: { jobId: string; projectId: string; commandId: string; state: string }
    }>(`SELECT sophia.admit_image_job($1, $2, $3) AS accepted`, [projectId, idempotencyKey, JSON.stringify(request)])
    return onlyRow(rows, 'admit_image_job').accepted
  } catch (err) {
    throw classifyDbError(err)
  }
}

export interface ImageCandidateRow {
  readonly candidateId: string
  readonly sourceId: string
  readonly ordinal: number
  readonly mime: string
  readonly width: number
  readonly height: number
  readonly editedFrom: string | null
  readonly storageKey: string
  readonly sha256: string
  readonly byteLength: number
}

export interface ImageJobRow {
  readonly jobId: string
  readonly projectId: string
  readonly state: string
  readonly outcome: string | null
  readonly model: string
  readonly request: Readonly<Record<string, unknown>>
  readonly createdAt: string
  readonly settledAt: string | null
  readonly candidates: readonly ImageCandidateRow[]
}

/** getImageJob, inside withActor(..., 'read'): the job and its candidates, or null when it is not the member's to read. */
export async function readImageJob(c: pg.PoolClient, jobId: string): Promise<ImageJobRow | null> {
  try {
    const { rows } = await c.query<{ job: ImageJobRow | null }>(`SELECT sophia.read_image_job($1) AS job`, [jobId])
    return onlyRow(rows, 'read_image_job').job
  } catch (err) {
    throw classifyDbError(err)
  }
}

export interface ImageCandidateRecord {
  readonly ordinal: number
  readonly sourceId: string
  readonly sha256: string
  readonly byteLength: number
  readonly mime: string
  readonly width: number
  readonly height: number
}

/** Bind one image, already written once at objects/<project>/<source>, to its sent job as a ready project source. */
export async function recordImageCandidate(
  db: Queryable,
  claim: ImageJobClaim,
  record: ImageCandidateRecord,
): Promise<'recorded' | 'lease_lost'> {
  const result = await call(
    db.query(`SELECT sophia.record_image_candidate($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`, [
      ...args(claim),
      record.ordinal,
      record.sourceId,
      record.sha256,
      record.byteLength,
      record.mime,
      record.width,
      record.height,
    ]),
  )
  return result === 'lease_lost' ? result : 'recorded'
}
