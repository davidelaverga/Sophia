import { DomainError } from '@sophia/domain'
import { readNativeSourcedExploreEligibility, withActor } from '@sophia/persistence'
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { readSourcedExplorePair } from '../../../../packages/persistence/src/sourced-explore-pair.ts'
import {
  bindNativeSourcedExplore,
  type SourcedExploreInput,
} from '../../../../packages/persistence/src/native-interactive.ts'
import { projectParams, UUID_PATTERN } from './schemas.ts'

export const SOURCED_EXPLORE_SCHEMA = `SELECT
  to_regprocedure('sophia.read_sourced_explore_pair(uuid,uuid)') IS NOT NULL
  AND to_regclass('sophia.managed_explore_sourced_preview_scopes') IS NOT NULL
  AND EXISTS (SELECT 1 FROM pg_attribute
    WHERE attrelid=to_regclass('sophia.managed_explore_preview_permits')
      AND attname='sourced_pair_sha256' AND NOT attisdropped)
  AS ok`

interface PairPath {
  projectId: string
  sessionId: string
}

const params = {
  ...projectParams,
  properties: { ...projectParams.properties, sessionId: { type: 'string', pattern: UUID_PATTERN } },
  required: [...projectParams.required, 'sessionId'],
} as const

/** Register inside the signed Studio API with the sourced pair migration installed. */
export function sourcedExplorePairRoutes(app: FastifyInstance, pool: pg.Pool): void {
  app.get<{ Params: PairPath }>(
    '/api/v1/projects/:projectId/explore/sessions/:sessionId/sourced-pair',
    { schema: { params } },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      const { projectId, sessionId } = req.params
      const pair = await withActor(pool, req.actorId, 'read', async (client) => {
        const { rows } = await client.query<{ ok: boolean }>(SOURCED_EXPLORE_SCHEMA)
        if (!rows[0]?.ok) throw new DomainError('unavailable', 'Sourced Explore is unavailable')
        return readSourcedExplorePair(client, projectId, sessionId)
      })
      return (
        pair ??
        reply.status(404).send({
          code: 'not_found',
          message: 'Sourced Explore pair not found',
          retry: 'never',
          requestId: req.id,
        })
      )
    },
  )
}

const uuid = { type: 'string', pattern: UUID_PATTERN } as const
export const sourcedExploreInputSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    versionId: uuid,
    sourceId: uuid,
    sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' },
    citationA: uuid,
    citationB: uuid,
  },
  required: ['versionId', 'sourceId', 'sha256', 'citationA', 'citationB'],
} as const

export function sourcedExploreEligibilityRoute(app: FastifyInstance, pool: pg.Pool): void {
  app.post<{ Params: { projectId: string }; Body: { grantId: string; sourcedInput: SourcedExploreInput } }>(
    '/api/v1/projects/:projectId/native-interactive-runs/sourced-eligibility',
    {
      bodyLimit: 4096,
      schema: {
        params: projectParams,
        body: {
          type: 'object',
          additionalProperties: false,
          properties: { grantId: uuid, sourcedInput: sourcedExploreInputSchema },
          required: ['grantId', 'sourcedInput'],
        },
        response: {
          200: {
            type: 'object',
            additionalProperties: false,
            properties: { eligible: { type: 'boolean' } },
            required: ['eligible'],
          },
        },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      const { projectId } = req.params
      const { grantId, sourcedInput } = req.body
      return withActor(pool, req.actorId, 'read', async (client) => {
        const { rows } = await client.query<{ installed: boolean }>(
          `SELECT has_function_privilege(
             to_regprocedure('sophia.read_native_sourced_explore_eligibility(uuid,uuid,uuid,uuid,text,uuid,uuid)'),
             'EXECUTE'
           ) AS installed`,
        )
        if (rows[0]?.installed !== true)
          throw new DomainError('unavailable', 'Sourced Explore eligibility is unavailable')
        return { eligible: await readNativeSourcedExploreEligibility(client, projectId, grantId, sourcedInput) }
      })
    },
  )
}

export function sourcedExploreInputRoute(app: FastifyInstance, pool: pg.Pool): void {
  app.post<{ Params: { projectId: string; runId: string }; Body: SourcedExploreInput }>(
    '/api/v1/projects/:projectId/native-interactive-runs/:runId/sourced-input',
    {
      bodyLimit: 4096,
      schema: {
        params: {
          ...projectParams,
          properties: { ...projectParams.properties, runId: uuid },
          required: [...projectParams.required, 'runId'],
        },
        body: sourcedExploreInputSchema,
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      const { projectId, runId } = req.params
      return withActor(pool, req.actorId, 'write', (client) =>
        bindNativeSourcedExplore(client, projectId, runId, req.body),
      )
    },
  )
}
