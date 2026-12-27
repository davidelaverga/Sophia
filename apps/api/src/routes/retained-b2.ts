import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import type { RetainedB2SealRequest, RetainedB2ViewRequest } from '@sophia/contracts'
import {
  parseRetainedB2Review,
  parseRetainedB2Receipt,
  parseRetainedB2View,
  parseRetainedB2Bundle,
} from '@sophia/contracts/validate'
import { DomainError } from '@sophia/domain'
import { withActor } from '@sophia/persistence'
import { idempotencyHeader, UUID_PATTERN } from './schemas.ts'

export const retainedB2Path = '/api/v1/projects/:projectId/explore/retained-b2/:conversationId'
type Scope = { projectId: string; conversationId: string }
type Headers = { 'idempotency-key': string }
const uuid = { type: 'string', pattern: UUID_PATTERN }
const params = {
  type: 'object',
  additionalProperties: false,
  properties: { projectId: uuid, conversationId: uuid },
  required: ['projectId', 'conversationId'],
}
const transferParams = {
  ...params,
  properties: { ...params.properties, transferId: uuid },
  required: [...params.required, 'transferId'],
}
const querystring = { type: 'object', properties: {}, additionalProperties: false }
const schema = (type: string) => ({ params, querystring, response: { 200: { $ref: type + '#' } } })

/** Signed pilot only. No bearer upload, runtime admission, provider capability or checkout access. */
export function retainedB2Routes(app: FastifyInstance, pool: pg.Pool): void {
  async function run<T>(
    { actorId: actor, params: { projectId, conversationId } }: { actorId: string; params: Scope },
    action: 'read' | 'view' | 'seal' | 'bundle',
    parse: (value: unknown) => T,
    body: object = {},
    key: string | null = null,
  ): Promise<T> {
    // Even GET takes row locks to serialize reads with grant withdrawal and changes to Work.
    return withActor(pool, actor, 'write', async (client) => {
      const schemaCheck = await client.query<{ installed: boolean }>(`SELECT has_function_privilege(
    to_regprocedure('sophia.retained_b2_work(uuid,uuid,text,text,jsonb)'), 'EXECUTE') AS installed`)
      if (!schemaCheck.rows[0]?.installed) throw new DomainError('not_found', 'Retained review unavailable')
      const result = await client.query<{ reply: unknown }>('SELECT sophia.retained_b2_work($1,$2,$3,$4,$5) AS reply', [
        projectId,
        conversationId,
        action,
        key,
        body,
      ])
      return parse(result.rows[0]?.reply)
    })
  }
  app.get<{ Params: Scope }>(retainedB2Path, { schema: schema('RetainedB2Review') }, (req) =>
    run(req, 'read', parseRetainedB2Review),
  )
  app.post<{ Params: Scope; Headers: Headers; Body: RetainedB2ViewRequest }>(
    retainedB2Path + '/view',
    { schema: { ...schema('RetainedB2View'), headers: idempotencyHeader, body: { $ref: 'RetainedB2ViewRequest#' } } },
    (req) => run(req, 'view', parseRetainedB2View, req.body, req.headers['idempotency-key']),
  )
  app.post<{ Params: Scope; Headers: Headers; Body: RetainedB2SealRequest }>(
    retainedB2Path + '/seal',
    {
      schema: { ...schema('RetainedB2Receipt'), headers: idempotencyHeader, body: { $ref: 'RetainedB2SealRequest#' } },
    },
    (req) => run(req, 'seal', parseRetainedB2Receipt, req.body, req.headers['idempotency-key']),
  )
  app.get<{ Params: Scope & { transferId: string } }>(
    retainedB2Path + '/bundle/:transferId',
    { schema: { ...schema('RetainedB2Bundle'), params: transferParams } },
    (req) => run(req, 'bundle', parseRetainedB2Bundle, { transferId: req.params.transferId }),
  )
}
