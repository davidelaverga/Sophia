// The closed member command for native static directions. The database resolves sources and payer under the same
// lock as Research admission. Reading the receipt after turning off new starts does not create work.
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import type { NativeStaticDesignPreflight, NativeStaticDesignReceipt, NativeStaticDesignStart } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { withActor } from '@sophia/persistence'
import { idempotencyHeader, projectParams, UUID_PATTERN } from './schemas.ts'
import { staticDesignWorkRoutes } from './static-design-work.ts'

export const NATIVE_STATIC_DESIGN_SCHEMA = `SELECT
  coalesce(has_function_privilege(to_regprocedure('sophia.start_native_static_design(uuid,bigint,uuid,uuid,text,text,boolean)'), 'EXECUTE'), false)
  AND coalesce(has_function_privilege(to_regprocedure('sophia.read_native_static_design(uuid,uuid)'), 'EXECUTE'), false)
  AND coalesce(has_function_privilege(to_regprocedure('sophia.read_native_static_design_preflight(uuid)'), 'EXECUTE'), false)
  AS ok`

const base = '/api/v1/projects/:projectId/native-static-designs'
const requestParams = {
  ...projectParams,
  properties: { ...projectParams.properties, requestId: { type: 'string', pattern: UUID_PATTERN } },
  required: [...projectParams.required, 'requestId'],
} as const

const result = async <T>(client: pg.PoolClient, statement: string, values: readonly unknown[]): Promise<T> => {
  const { rows } = await client.query<{ result: T }>(statement, [...values])
  const row = rows[0]
  if (!row) throw new DomainError('unavailable', 'Native static design returned no receipt')
  return row.result
}

interface ProjectPath {
  projectId: string
}

async function checkInstalled(pool: pg.Pool): Promise<void> {
  const { rows } = await pool.query<{ ok: boolean }>(NATIVE_STATIC_DESIGN_SCHEMA)
  if (rows[0]?.ok !== true) throw new DomainError('projection_unavailable', 'Native static design is not installed')
}

function startNativeStaticDesign(
  client: pg.PoolClient,
  projectId: string,
  { briefRevision, decisionId, grantId, termsId }: NativeStaticDesignStart,
  key: string,
  admissions: boolean,
): Promise<NativeStaticDesignReceipt> {
  return result(client, 'SELECT sophia.start_native_static_design($1,$2,$3,$4,$5,$6,$7) AS result', [
    projectId,
    briefRevision,
    decisionId,
    grantId,
    termsId,
    key,
    admissions,
  ])
}

export function nativeStaticDesignRoutes(
  app: FastifyInstance,
  pool: pg.Pool,
  admissions: boolean,
  workAsks: boolean,
): void {
  staticDesignWorkRoutes(app, pool, admissions && workAsks)
  app.get<{ Params: ProjectPath }>(
    `${base}/preflight`,
    { schema: { params: projectParams, response: { 200: { $ref: 'NativeStaticDesignPreflight#' } } } },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      if (!admissions) return { state: 'unavailable' }
      await checkInstalled(pool)
      return withActor(pool, req.actorId, 'read', (c) =>
        result<NativeStaticDesignPreflight>(c, 'SELECT sophia.read_native_static_design_preflight($1) AS result', [
          req.params.projectId,
        ]),
      )
    },
  )
  app.post<{ Params: ProjectPath; Headers: { 'idempotency-key': string }; Body: NativeStaticDesignStart }>(
    base,
    {
      schema: {
        params: projectParams,
        headers: idempotencyHeader,
        body: { $ref: 'NativeStaticDesignStart#' },
        response: { 202: { $ref: 'NativeStaticDesignReceipt#' } },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      await checkInstalled(pool)
      const receipt = await withActor(pool, req.actorId, 'write', (c) =>
        startNativeStaticDesign(c, req.params.projectId, req.body, req.headers['idempotency-key'], admissions),
      )
      return reply.status(202).send(receipt)
    },
  )
  app.get<{ Params: ProjectPath & { requestId: string } }>(
    `${base}/:requestId`,
    { schema: { params: requestParams, response: { 200: { $ref: 'NativeStaticDesignReceipt#' } } } },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      await checkInstalled(pool)
      return withActor(pool, req.actorId, 'read', (c) =>
        result<NativeStaticDesignReceipt>(c, 'SELECT sophia.read_native_static_design($1,$2) AS result', [
          req.params.projectId,
          req.params.requestId,
        ]),
      )
    },
  )
}
