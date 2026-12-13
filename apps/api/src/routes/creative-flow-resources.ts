// This explicitly composed, simulated Resources boundary can only select or revoke an existing binding.
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import type { CreativeFlowResourceChange } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { changeCreativeFlowResource, readCreativeFlowResources, withActor } from '@sophia/persistence'
import { projectParams } from './schemas.ts'

const path = '/api/v1/projects/:projectId/creative-flow-resources'
const schema = { params: projectParams, response: { 200: { $ref: 'CreativeFlowResourceView#' } } }
const missing = (requestId: string) => ({
  code: 'not_found',
  message: 'No matching project resource for this member',
  retry: 'never',
  requestId,
})

async function requireInstalled(pool: pg.Pool): Promise<void> {
  const { rows } = await pool.query<{ installed: boolean }>(`
    SELECT to_regprocedure('sophia.read_creative_flow_resource_selection(uuid)') IS NOT NULL
     AND to_regprocedure('sophia.change_creative_flow_resource_selection(uuid,uuid,text,text)') IS NOT NULL AS installed`)
  if (rows[0]?.installed !== true)
    throw new DomainError('projection_unavailable', 'Resource selection is unavailable here')
}

export function creativeFlowResourceRoutes(app: FastifyInstance, pool: pg.Pool): void {
  app.get<{ Params: { projectId: string } }>(path, { schema }, async (req, reply) => {
    void reply.header('cache-control', 'no-store')
    await requireInstalled(pool)
    const view = await withActor(pool, req.actorId, 'read', (client) =>
      readCreativeFlowResources(client, req.params.projectId),
    )
    if (view === null) return reply.status(404).send(missing(req.id))
    return view
  })
  app.put<{ Params: { projectId: string }; Body: CreativeFlowResourceChange }>(
    path,
    { schema: { ...schema, body: { $ref: 'CreativeFlowResourceChange#' } } },
    async (req, reply) => {
      void reply.header('cache-control', 'no-store')
      await requireInstalled(pool)
      const change = await withActor(pool, req.actorId, 'write', (client) =>
        changeCreativeFlowResource(client, req.params.projectId, req.body),
      )
      if (change.result === 'missing') return reply.status(404).send(missing(req.id))
      if (change.result === 'stale') throw new DomainError('stale_revision', 'The selected resource changed')
      if (change.result !== 'changed')
        throw new DomainError('invalid_state', 'This resource cannot be changed in its current state')
      return change.view
    },
  )
}
