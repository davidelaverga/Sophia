import type { FastifyInstance, FastifyRequest } from 'fastify'
import type pg from 'pg'
import type {
  NativeStaticDesignFeedback,
  NativeStaticDesignFeedbackList,
  NativeStaticDesignFeedbackStart,
  NativeStaticDesignRevisionPreflight,
  NativeStaticDesignRevisionQuote,
  NativeStaticDesignRevisionReceipt,
  NativeStaticDesignRevisionStart,
} from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { withActor } from '@sophia/persistence'
import { idempotencyHeader, projectParams, UUID_PATTERN } from './schemas.ts'

const base = '/api/v1/projects/:projectId/native-static-designs/:requestId'
const id = { type: 'string', pattern: UUID_PATTERN } as const
const params = {
  ...projectParams,
  properties: { ...projectParams.properties, requestId: id },
  required: [...projectParams.required, 'requestId'],
} as const
const revisionParams = {
  ...params,
  properties: { ...params.properties, revisionId: id },
  required: [...params.required, 'revisionId'],
} as const

interface Path {
  projectId: string
  requestId: string
}
interface Keyed {
  'idempotency-key': string
}

const schema = (body: string, result: string, status: 200 | 202) => ({
  params,
  ...(status === 202 ? { headers: idempotencyHeader } : {}),
  body: { $ref: `${body}#` },
  response: { [status]: { $ref: `${result}#` } },
})

const present = `SELECT coalesce(has_function_privilege(to_regprocedure(
  'sophia.start_native_static_design_revision(uuid,uuid,uuid,bigint,uuid,uuid,text,text,boolean)'), 'EXECUTE'), false) AS ok`

// Only route-owned function names reach this SQL. The actor and base scope come from the normal authenticated API.
function operations(pool: pg.Pool) {
  return async <T>(
    req: FastifyRequest<{ Params: Path }>,
    mode: 'read' | 'write',
    name: string,
    values: readonly unknown[],
  ) => {
    const { rows } = await pool.query<{ ok: boolean }>(present)
    if (!rows[0]?.ok) throw new DomainError('projection_unavailable', 'Native static design revision is not installed')
    const args = [req.params.projectId, req.params.requestId, ...values]
    const placeholders = args.map((_, i) => `$${i + 1}`).join(',')
    return withActor(pool, req.actorId, mode, async (c) => {
      const answer = await c.query<{ result: T }>(`SELECT sophia.${name}(${placeholders}) AS result`, args)
      const row = answer.rows[0]
      if (!row) throw new DomainError('unavailable', 'Native static design revision returned no response')
      return row.result
    })
  }
}

function feedbackRoutes(app: FastifyInstance, operation: ReturnType<typeof operations>): void {
  app.get<{ Params: Path }>(
    `${base}/feedback`,
    { schema: { params, response: { 200: { $ref: 'NativeStaticDesignFeedbackList#' } } } },
    (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      return operation<NativeStaticDesignFeedbackList>(req, 'read', 'read_native_static_design_feedback', [])
    },
  )
  app.post<{ Params: Path; Headers: Keyed; Body: NativeStaticDesignFeedbackStart }>(
    `${base}/feedback`,
    { schema: schema('NativeStaticDesignFeedbackStart', 'NativeStaticDesignFeedback', 202) },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      const feedback = await operation<NativeStaticDesignFeedback>(
        req,
        'write',
        'record_native_static_design_feedback',
        [req.headers['idempotency-key'], JSON.stringify(req.body.target), req.body.text],
      )
      return reply.status(202).send(feedback)
    },
  )
}

export function nativeStaticDesignRevisionRoutes(app: FastifyInstance, pool: pg.Pool, admissions: boolean): void {
  const operation = operations(pool)
  feedbackRoutes(app, operation)
  app.post<{ Params: Path; Body: NativeStaticDesignRevisionQuote }>(
    `${base}/revision-preflight`,
    { schema: schema('NativeStaticDesignRevisionQuote', 'NativeStaticDesignRevisionPreflight', 200) },
    (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      if (!admissions) return { state: 'unavailable' }
      const { feedbackId, briefRevision, decisionId } = req.body
      return operation<NativeStaticDesignRevisionPreflight>(req, 'read', 'preflight_native_static_design_revision', [
        feedbackId,
        briefRevision,
        decisionId,
      ])
    },
  )
  app.post<{ Params: Path; Headers: Keyed; Body: NativeStaticDesignRevisionStart }>(
    `${base}/revisions`,
    { schema: schema('NativeStaticDesignRevisionStart', 'NativeStaticDesignRevisionReceipt', 202) },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      const { feedbackId, briefRevision, decisionId, grantId, termsId } = req.body
      const receipt = await operation<NativeStaticDesignRevisionReceipt>(
        req,
        'write',
        'start_native_static_design_revision',
        [feedbackId, briefRevision, decisionId, grantId, termsId, req.headers['idempotency-key'], admissions],
      )
      return reply.status(202).send(receipt)
    },
  )
  app.get<{ Params: Path & { revisionId: string } }>(
    `${base}/revisions/:revisionId`,
    { schema: { params: revisionParams, response: { 200: { $ref: 'NativeStaticDesignRevisionReceipt#' } } } },
    (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      return operation<NativeStaticDesignRevisionReceipt>(req, 'read', 'read_native_static_design_revision', [
        req.params.revisionId,
      ])
    },
  )
}
