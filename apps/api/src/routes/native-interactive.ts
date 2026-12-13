import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import type {
  NativeInteractiveRevisionPreflightRequest,
  NativeInteractiveRevisionQuoteRequest,
  NativeInteractiveRevisionStartRequest,
  NativeInteractiveStart,
} from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import {
  quoteNativeInteractiveRevision,
  readNativeInteractive,
  readNativeInteractivePreflight,
  readNativeInteractiveProgress,
  readNativeInteractiveRevisionPreflight,
  startNativeInteractive,
  startNativeInteractiveRevision,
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

export const NATIVE_INTERACTIVE_REVISION_SCHEMA = `SELECT bool_and(
  coalesce(has_function_privilege(to_regprocedure('sophia.'||signature), 'EXECUTE'), false)) AS ok
FROM unnest(ARRAY[
  'quote_native_interactive_revision(uuid,uuid,uuid,jsonb,boolean)',
  'start_native_interactive_revision(uuid,uuid,uuid,jsonb,text,boolean)'
]) AS s(signature)`

const base = '/api/v1/projects/:projectId/native-interactive-runs'
const runParams = {
  ...projectParams,
  properties: { ...projectParams.properties, runId: { type: 'string', pattern: UUID_PATTERN } },
  required: [...projectParams.required, 'runId'],
} as const

const revisionBase = '/api/v1/projects/:projectId/explore/sessions/:sessionId/versions/:versionId'
const revisionParams = {
  ...projectParams,
  properties: {
    ...projectParams.properties,
    sessionId: { type: 'string', pattern: UUID_PATTERN },
    versionId: { type: 'string', pattern: UUID_PATTERN },
  },
  required: [...projectParams.required, 'sessionId', 'versionId'],
} as const
const revisionSchema = `SELECT coalesce(has_function_privilege(to_regprocedure(
  'sophia.read_native_interactive_revision_preflight(uuid,uuid,uuid,uuid,bigint,bigint,uuid,bigint,text,text)'
), 'EXECUTE'), false) AS ok`

interface ProjectPath {
  projectId: string
}

interface RevisionPath extends ProjectPath {
  sessionId: string
  versionId: string
}

async function checkInstalled(pool: pg.Pool): Promise<void> {
  const { rows } = await pool.query<{ ok: boolean }>(NATIVE_INTERACTIVE_SCHEMA)
  if (rows[0]?.ok !== true)
    throw new DomainError('projection_unavailable', 'Native interactive admission is not installed')
}

function nativeInteractiveRevisionPreflightRoute(app: FastifyInstance, pool: pg.Pool): void {
  app.post<{
    Params: RevisionPath
    Body: NativeInteractiveRevisionPreflightRequest
  }>(
    `${revisionBase}/revision-preflight`,
    {
      bodyLimit: 4 * 1024,
      schema: {
        params: revisionParams,
        body: { $ref: 'NativeInteractiveRevisionPreflightRequest#' },
        response: { 200: { $ref: 'NativeInteractiveRevisionPreflight#' } },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      const { rows } = await pool.query<{ ok: boolean }>(revisionSchema)
      if (rows[0]?.ok !== true)
        throw new DomainError('projection_unavailable', 'Native interactive revision preflight is not installed')
      const { projectId, sessionId, versionId } = req.params
      return withActor(pool, req.actorId, 'read', (c) =>
        readNativeInteractiveRevisionPreflight(c, projectId, sessionId, versionId, req.body),
      )
    },
  )
}

function nativeInteractiveRevisionAdmissionRoutes(app: FastifyInstance, pool: pg.Pool, enabled: boolean): void {
  const installed = async () => {
    const { rows } = await pool.query<{ ok: boolean }>(NATIVE_INTERACTIVE_REVISION_SCHEMA)
    if (rows[0]?.ok !== true)
      throw new DomainError('projection_unavailable', 'Native interactive revision admission is not installed')
  }
  app.post<{ Params: RevisionPath; Body: NativeInteractiveRevisionQuoteRequest }>(
    `${revisionBase}/revision-quote`,
    {
      bodyLimit: 4 * 1024,
      schema: {
        params: revisionParams,
        body: { $ref: 'NativeInteractiveRevisionQuoteRequest#' },
        response: { 200: { $ref: 'NativeInteractiveRevisionQuote#' } },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      await installed()
      return withActor(pool, req.actorId, 'read', (c) =>
        quoteNativeInteractiveRevision(c, req.params, req.body, enabled),
      )
    },
  )
  app.post<{
    Params: RevisionPath
    Headers: { 'idempotency-key': string }
    Body: NativeInteractiveRevisionStartRequest
  }>(
    `${revisionBase}/revisions`,
    {
      bodyLimit: 4 * 1024,
      schema: {
        params: revisionParams,
        headers: idempotencyHeader,
        body: { $ref: 'NativeInteractiveRevisionStartRequest#' },
        response: { 202: { $ref: 'NativeInteractiveRevisionReceipt#' } },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      await installed()
      const receipt = await withActor(pool, req.actorId, 'write', (c) =>
        startNativeInteractiveRevision(c, req.params, req.body, req.headers['idempotency-key'], enabled),
      )
      return reply.status(202).send(receipt)
    },
  )
}

function nativeInteractiveRootRoutes(app: FastifyInstance, pool: pg.Pool, admissions: boolean): void {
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
  app.get<{ Params: ProjectPath & { runId: string } }>(
    `${base}/:runId/progress`,
    { schema: { params: runParams, response: { 200: { $ref: 'NativeInteractiveProgress#' } } } },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      return withActor(pool, req.actorId, 'read', (c) =>
        readNativeInteractiveProgress(c, req.params.projectId, req.params.runId),
      )
    },
  )
}

export function nativeInteractiveRoutes(
  app: FastifyInstance,
  pool: pg.Pool,
  admissions: boolean,
  revisions: boolean,
): void {
  nativeInteractiveRuntimeRoutes(app, pool)
  nativeInteractiveRootRoutes(app, pool, admissions)
  nativeInteractiveRevisionPreflightRoute(app, pool)
  nativeInteractiveRevisionAdmissionRoutes(app, pool, revisions)
}
