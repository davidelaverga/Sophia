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
import {
  bindSourcedExploreAdmission,
  nativeInteractiveAdmissionKey,
  type SourcedExploreInput,
} from '../../../../packages/persistence/src/native-interactive.ts'
import { nativeInteractiveRuntimeRoutes, nativeSourcedExploreRuntimeRoutes } from './runtime.ts'
import {
  sourcedExploreEligibilityRoute,
  sourcedExploreInputRoute,
  sourcedExploreInputSchema,
} from './sourced-explore-pair.ts'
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

type NativeInteractiveStartBody = NativeInteractiveStart & { sourcedInput?: SourcedExploreInput }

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
      const receipt = await withActor(pool, req.actorId, 'write', async (c) => {
        const key = await nativeInteractiveAdmissionKey(
          c,
          req.params.projectId,
          req.headers['idempotency-key'],
          false,
          (other) => startNativeInteractiveRevision(c, req.params, req.body, other, false),
        )
        return startNativeInteractiveRevision(c, req.params, req.body, key, enabled)
      })
      return reply.status(202).send(receipt)
    },
  )
}

async function requireSourcedAdmission(c: pg.PoolClient, enabled: boolean): Promise<void> {
  if (!enabled) throw new DomainError('unavailable', 'Sourced Explore admission is unavailable.')
  const { rows } = await c.query<{ installed: boolean }>(
    `SELECT has_function_privilege(
      to_regprocedure('sophia.bind_native_sourced_explore(uuid,uuid,uuid,uuid,text,uuid,uuid)'),'EXECUTE'
    ) AS installed`,
  )
  if (rows[0]?.installed !== true) throw new DomainError('unavailable', 'Sourced Explore admission is unavailable.')
}

function nativeInteractiveStartSchema(app: FastifyInstance) {
  // Extend the registered request schema while keeping its existing validation rules.
  const start = app.getSchema('NativeInteractiveStart')
  if (
    typeof start !== 'object' ||
    start === null ||
    !('$id' in start) ||
    !('properties' in start) ||
    typeof start.properties !== 'object' ||
    start.properties === null
  )
    throw new Error('The native interactive start schema is unavailable')
  const { $id: _id, properties, ...startSchema } = start
  return { ...startSchema, properties: { ...properties, sourcedInput: sourcedExploreInputSchema } }
}

function nativeInteractiveStartRoute(app: FastifyInstance, pool: pg.Pool, admissions: boolean, sourced: boolean): void {
  app.post<{ Params: ProjectPath; Headers: { 'idempotency-key': string }; Body: NativeInteractiveStartBody }>(
    base,
    {
      bodyLimit: 16 * 1024,
      schema: {
        params: projectParams,
        headers: idempotencyHeader,
        body: nativeInteractiveStartSchema(app),
        response: { 202: { $ref: 'NativeInteractiveReceipt#' } },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      await checkInstalled(pool)
      const { projectId } = req.params
      const { sourcedInput, ...input } = req.body
      const receipt = await withActor(pool, req.actorId, 'write', async (c) => {
        if (sourcedInput) await requireSourcedAdmission(c, sourced && admissions)
        const key = await nativeInteractiveAdmissionKey(
          c,
          projectId,
          req.headers['idempotency-key'],
          sourcedInput !== undefined,
          (other) => startNativeInteractive(c, projectId, input, other, false),
        )
        const run = await startNativeInteractive(c, projectId, input, key, admissions)
        if (sourcedInput) await bindSourcedExploreAdmission(c, projectId, run.id, sourcedInput)
        return run
      })
      return reply.status(202).send(receipt)
    },
  )
}

function nativeInteractiveRootRoutes(app: FastifyInstance, pool: pg.Pool, admissions: boolean, sourced: boolean): void {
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
  nativeInteractiveStartRoute(app, pool, admissions, sourced)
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
  sourced: boolean,
): void {
  nativeInteractiveRuntimeRoutes(app, pool)
  if (sourced && admissions) {
    sourcedExploreEligibilityRoute(app, pool)
    sourcedExploreInputRoute(app, pool)
    nativeSourcedExploreRuntimeRoutes(app, pool)
  }
  nativeInteractiveRootRoutes(app, pool, admissions, sourced)
  nativeInteractiveRevisionPreflightRoute(app, pool)
  nativeInteractiveRevisionAdmissionRoutes(app, pool, revisions)
}
