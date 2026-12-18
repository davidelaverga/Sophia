// Image jobs (S1-06, amendments A113 and A114, db/migrations/0206). startImageJob admits one job and answers 202; the
// API's runner sends it to Nano Banana 3 on the deployment's Google key. getImageJob reads the job with a short-lived
// signed URL for each image kept. Served only when this API can run them: a key and a byte store.
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import type { ImageRequest } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { admitImageJob, readImageJob, withActor, type ImageJobRow } from '@sophia/persistence'
import { objectPath, storedKey, type ByteStore } from '../byte-store.ts'
import { idempotencyHeader, UUID_PATTERN } from './schemas.ts'

/** How long a signed image URL reads (seconds). */
const URL_SECONDS = 600

export interface ImageJobDeps {
  pool: pg.Pool
  /** Null: this API has no Google key or no byte store; admissions answer 503 and nothing is queued. */
  runner: { nudge(): void } | null
  store: ByteStore | null
}

const jobParams = {
  type: 'object',
  additionalProperties: false,
  properties: { jobId: { type: 'string', pattern: UUID_PATTERN } },
  required: ['jobId'],
} as const

async function withUrls(store: ByteStore, job: ImageJobRow) {
  const candidates = await Promise.all(
    job.candidates.map(async ({ storageKey, ...candidate }) => {
      if (storageKey !== storedKey(job.projectId, candidate.sourceId)) {
        throw new DomainError('unavailable', 'An image is not where it was recorded')
      }
      const url = await store.signedUrl(objectPath(job.projectId, candidate.sourceId), URL_SECONDS, null)
      return { ...candidate, url }
    }),
  )
  return { ...job, candidates }
}

export function imageJobRoutes(app: FastifyInstance, { pool, runner, store }: ImageJobDeps): void {
  app.post<{ Headers: { 'idempotency-key': string }; Body: ImageRequest }>(
    '/api/v1/assets/image-jobs',
    {
      schema: {
        headers: idempotencyHeader,
        body: { $ref: 'ImageRequest#' },
        response: { 202: { $ref: 'AcceptedJob#' } },
      },
    },
    async (req, reply) => {
      if (!runner || !store) throw new DomainError('unavailable', 'Image generation is not configured here')
      // The database reads ids in their lowercase spelling (schemas.ts canonicalId).
      const body = { ...req.body, projectId: req.body.projectId.slice(-36).toLowerCase() }
      const accepted = await withActor(pool, req.actorId, 'write', (c) =>
        admitImageJob(c, body.projectId, req.headers['idempotency-key'], body),
      )
      runner.nudge()
      return reply.status(202).send(accepted)
    },
  )

  app.get<{ Params: { jobId: string } }>(
    '/api/v1/assets/image-jobs/:jobId',
    { schema: { params: jobParams, response: { 200: { $ref: 'ImageJob#' } } } },
    async (req, reply) => {
      void reply.header('cache-control', 'no-store')
      if (!store) throw new DomainError('unavailable', 'Image storage is not configured here')
      const job = await withActor(pool, req.actorId, 'read', (c) => readImageJob(c, req.params.jobId))
      if (!job) {
        return reply
          .status(404)
          .send({ code: 'not_found', message: 'No such image job for this member', retry: 'never', requestId: req.id })
      }
      return withUrls(store, job)
    },
  )
}
