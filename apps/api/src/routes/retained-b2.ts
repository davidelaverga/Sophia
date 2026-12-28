import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import type { RetainedB2DigestSealRequest, RetainedB2DigestViewRequest } from '@sophia/contracts'
import {
  parseRetainedB2DigestReceipt,
  parseRetainedB2DigestReview,
  parseRetainedB2DigestView,
  parseRetainedB2RecoveryReceipt,
  parseRetainedB2RecoveryStatus,
} from '@sophia/contracts/validate'
import { DomainError } from '@sophia/domain'
import { withActor } from '@sophia/persistence'
import { UUID_PATTERN } from './schemas.ts'

export const retainedB2Path = '/api/v1/projects/:projectId/explore/retained-b2-digest/:conversationId'
const recoveryPath = retainedB2Path + '/recovery'
type Scope = { projectId: string; conversationId: string }
type Headers = { 'idempotency-key': string }
const uuid = { type: 'string', pattern: UUID_PATTERN }
const params = {
  type: 'object',
  additionalProperties: false,
  properties: { projectId: uuid, conversationId: uuid },
  required: ['projectId', 'conversationId'],
}
const headers = {
  type: 'object',
  properties: { 'idempotency-key': { type: 'string', minLength: 64, maxLength: 64, pattern: '^[0-9a-f]{64}$' } },
  required: ['idempotency-key'],
}
const querystring = { type: 'object', properties: {}, additionalProperties: false }
const schema = (type: string) => ({ params, querystring, response: { 200: { $ref: type + '#' } } })

async function recover<T>(
  pool: pg.Pool,
  { actorId: actor, params: { projectId, conversationId } }: { actorId: string; params: Scope },
  action: 'read' | 'consume',
  parse: (value: unknown) => T,
  key: string | null = null,
): Promise<T> {
  return withActor(pool, actor, 'write', async (client) => {
    const check = await client.query<{ installed: boolean }>(`SELECT has_function_privilege(
  to_regprocedure('sophia.retained_b2_recovery_work(uuid,uuid,text,text)'), 'EXECUTE') AS installed`)
    if (!check.rows[0]?.installed) throw new DomainError('not_found', 'Retained download recovery unavailable')
    const result = await client.query<{ reply: unknown }>(
      'SELECT sophia.retained_b2_recovery_work($1,$2,$3,$4) AS reply',
      [projectId, conversationId, action, key],
    )
    return parse(result.rows[0]?.reply)
  })
}

/** The signed Work scope exchanges digests and approval receipts with Studio. */
export function retainedB2Routes(app: FastifyInstance, pool: pg.Pool): void {
  async function run<T>(
    { actorId: actor, params: { projectId, conversationId } }: { actorId: string; params: Scope },
    action: 'read' | 'view' | 'seal',
    parse: (value: unknown) => T,
    body: RetainedB2DigestSealRequest | RetainedB2DigestViewRequest | Record<string, never> = {},
    key: string | null = null,
  ): Promise<T> {
    // The Work and grant locks also order receipt reads against consent, withdrawal and erasure.
    return withActor(pool, actor, 'write', async (client) => {
      const schemaCheck = await client.query<{ installed: boolean }>(`SELECT has_function_privilege(
    to_regprocedure('sophia.retained_b2_digest_work(uuid,uuid,text,text,jsonb)'), 'EXECUTE') AS installed`)
      if (!schemaCheck.rows[0]?.installed) throw new DomainError('not_found', 'Retained review unavailable')
      const result = await client.query<{ reply: unknown }>(
        'SELECT sophia.retained_b2_digest_work($1,$2,$3,$4,$5) AS reply',
        [projectId, conversationId, action, key, body],
      )
      return parse(result.rows[0]?.reply)
    })
  }
  app.get<{ Params: Scope }>(recoveryPath, { schema: schema('RetainedB2RecoveryStatus') }, (req) =>
    recover(pool, req, 'read', parseRetainedB2RecoveryStatus),
  )
  app.post<{ Params: Scope; Headers: Headers }>(
    recoveryPath,
    { schema: { ...schema('RetainedB2RecoveryReceipt'), headers } },
    (req) => {
      if (req.body !== undefined) throw new DomainError('invalid_request', 'Download recovery takes no request body')
      return recover(pool, req, 'consume', parseRetainedB2RecoveryReceipt, req.headers['idempotency-key'])
    },
  )
  app.get<{ Params: Scope }>(retainedB2Path, { schema: schema('RetainedB2DigestReview') }, (req) =>
    run(req, 'read', parseRetainedB2DigestReview),
  )
  app.post<{ Params: Scope; Headers: Headers; Body: RetainedB2DigestViewRequest }>(
    retainedB2Path + '/view',
    { schema: { ...schema('RetainedB2DigestView'), headers, body: { $ref: 'RetainedB2DigestViewRequest#' } } },
    (req) => run(req, 'view', parseRetainedB2DigestView, req.body, req.headers['idempotency-key']),
  )
  app.post<{ Params: Scope; Headers: Headers; Body: RetainedB2DigestSealRequest }>(
    retainedB2Path + '/seal',
    { schema: { ...schema('RetainedB2DigestReceipt'), headers, body: { $ref: 'RetainedB2DigestSealRequest#' } } },
    (req) => run(req, 'seal', parseRetainedB2DigestReceipt, req.body, req.headers['idempotency-key']),
  )
}
