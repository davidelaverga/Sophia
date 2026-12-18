// Image jobs on the worker's side (S1-06 slice 1b, db/migrations/0206). The worker claims one admitted job under a
// 5-minute lease, marks it sent immediately before the request leaves, and settles it once. A lost lease is an
// answer, not an error: the job is someone else's now, or was settled by the sweep.
import type pg from 'pg'
import { classifyDbError, pgError } from './errors.ts'
import { onlyRow } from './rows.ts'

type Queryable = Pick<pg.Pool, 'query'> | pg.PoolClient

export type ImageInputRole = 'reference' | 'base_image' | 'mask'

export interface StoredRef {
  readonly sourceId: string
  readonly sha256: string
  readonly byteLength: number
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
  /** The name of the environment variable that holds the project's Google key; never the key. */
  readonly credentialRef: string
  readonly brief: StoredRef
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
