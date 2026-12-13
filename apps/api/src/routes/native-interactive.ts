import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import type { NativeInteractiveStart } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import {
  readNativeInteractive,
  readNativeInteractivePreflight,
  startNativeInteractive,
  withActor,
} from '@sophia/persistence'
import { nativeInteractiveRuntimeRoutes } from './runtime.ts'
import { idempotencyHeader, projectParams, UUID_PATTERN } from './schemas.ts'

export const NATIVE_INTERACTIVE_SCHEMA = `SELECT bool_and(
  coalesce(has_function_privilege(to_regprocedure('sophia.'||signature), 'EXECUTE'), false)) AS ok
FROM unnest(ARRAY[
  'read_native_interactive_preflight(uuid,boolean)',
  'read_native_interactive(uuid,uuid)',
  'start_native_interactive(uuid,bigint,uuid,bigint,uuid,text,text,boolean)',
  'runtime_native_interactive_context(bytea,text,text,jsonb)',
  'runtime_native_interactive_reserve(bytea,text,text,jsonb)',
  'runtime_native_interactive_settle(bytea,text,text,jsonb)'
]) AS s(signature)`

const base = '/api/v1/projects/:projectId/native-interactive-runs'
const runParams = {
  ...projectParams,
  properties: { ...projectParams.properties, runId: { type: 'string', pattern: UUID_PATTERN } },
  required: [...projectParams.required, 'runId'],
} as const

interface ProjectPath {
  projectId: string
}

async function checkInstalled(pool: pg.Pool): Promise<void> {
  const { rows } = await pool.query<{ ok: boolean }>(NATIVE_INTERACTIVE_SCHEMA)
  if (rows[0]?.ok !== true)
    throw new DomainError('projection_unavailable', 'Native interactive admission is not installed')
}

export function nativeInteractiveRoutes(app: FastifyInstance, pool: pg.Pool, admissions: boolean): void {
  nativeInteractiveRuntimeRoutes(app, pool)
  app.get<{ Params: ProjectPath }>(
    `${base}/preflight`,
    { schema: { params: projectParams, response: { 200: { $ref: 'NativeInteractivePreflight#' } } } },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      await checkInstalled(pool)
      return withActor(pool, req.actorId, 'read', (c) =>
        readNativeInteractivePreflight(c, req.params.projectId, admissions),
      )
    },
  )
  app.post<{ Params: ProjectPath; Headers: { 'idempotency-key': string }; Body: NativeInteractiveStart }>(
    base,
    {
      bodyLimit: 16 * 1024,
      schema: {
        params: projectParams,
        headers: idempotencyHeader,
        body: { $ref: 'NativeInteractiveStart#' },
        response: { 202: { $ref: 'NativeInteractiveReceipt#' } },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      await checkInstalled(pool)
      const receipt = await withActor(pool, req.actorId, 'write', (c) =>
        startNativeInteractive(c, req.params.projectId, req.body, req.headers['idempotency-key'], admissions),
      )
      return reply.status(202).send(receipt)
    },
  )
  app.get<{ Params: ProjectPath & { runId: string } }>(
    `${base}/:runId`,
    { schema: { params: runParams, response: { 200: { $ref: 'NativeInteractiveReceipt#' } } } },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      await checkInstalled(pool)
      return withActor(pool, req.actorId, 'read', (c) =>
        readNativeInteractive(c, req.params.projectId, req.params.runId),
      )
    },
  )
}
