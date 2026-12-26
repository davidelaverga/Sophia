import type { FastifyInstance, FastifyRequest } from 'fastify'
import type pg from 'pg'
import type { CreativeFlowPilotScope } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { canCommand, readFounderBuildFullVerification, withActor } from '@sophia/persistence'
import {
  bindFullBuildReviewWork,
  buildWorkIsOpen,
  fullBuildReviewPath,
  transferScope,
} from './routes/founder-build-handoff.ts'
import { retainedB2Path, retainedB2Routes } from './routes/retained-b2.ts'
import { projectParams, UUID_PATTERN } from './routes/schemas.ts'

const scopePath = '/api/v1/projects/:projectId/creative-flow-pilot'
const projectRoutes =
  /^\/api\/v1\/projects\/:projectId\/(?:creative-flow-live-resources|explore|native-interactive-runs)(?:\/|$)/
const workRoutes =
  /^\/api\/v1\/conversations\/:conversationId\/(?:creative-flow-live-ask|research\/qualified(?:\/receipt)?)$/
const artifactQuestion = '/api/v1/projects/:projectId/explore/sessions/:sessionId/versions/:versionId/work-question'
const uuid = new RegExp(UUID_PATTERN, 'u')

export function creativeFlowPilotFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): CreativeFlowPilotScope | null {
  const actorId = env.SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID?.trim()
  const projectId = env.SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID?.trim()
  const conversationId = env.SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID?.trim()
  if (actorId === undefined && projectId === undefined && conversationId === undefined) return null
  if (!actorId || !projectId || !conversationId || ![actorId, projectId, conversationId].every((id) => uuid.test(id))) {
    throw new Error(
      'Creative Flow pilot requires all three SOPHIA_CREATIVE_FLOW_PILOT_*_ID settings as canonical UUIDs',
    )
  }
  return { actorId, projectId, conversationId }
}

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? new Map(Object.entries(value)).get(key) : undefined
}

const unavailable = () => new DomainError('forbidden', 'Creative Flow pilot unavailable')
const isPilotRoute = (route: string) => route === scopePath || projectRoutes.test(route) || workRoutes.test(route)

function isFullBuildReview(req: FastifyRequest, route: string) {
  return route === fullBuildReviewPath && (req.method === 'GET' || req.method === 'POST')
}

function isReviewer(req: FastifyRequest, scope: CreativeFlowPilotScope) {
  return req.actorId !== scope.actorId && isFullBuildReview(req, req.routeOptions.url ?? '')
}

const hiddenBuildTarget = () => new DomainError('not_found', 'Founder Build target not found')

async function requirePilotReturn(client: pg.PoolClient, req: FastifyRequest, projectId: string): Promise<void> {
  const sessionId = field(req.params, 'sessionId')
  const approvalId = field(req.params, 'approvalId')
  const transferId = field(req.params, 'transferId')
  const returnId = field(req.params, 'returnId')
  if (
    typeof sessionId !== 'string' ||
    typeof approvalId !== 'string' ||
    typeof transferId !== 'string' ||
    typeof returnId !== 'string'
  )
    throw hiddenBuildTarget()
  const scope = transferScope({ params: { projectId, sessionId, approvalId }, headers: req.headers })
  try {
    const current = await readFounderBuildFullVerification(client, scope, transferId)
    if (current.currentReturnId !== returnId) throw hiddenBuildTarget()
  } catch (error) {
    if (error instanceof DomainError && (error.code === 'stale_revision' || error.code === 'invalid_state'))
      throw hiddenBuildTarget()
    throw error
  }
}

async function requireCurrentWork(pool: pg.Pool, scope: CreativeFlowPilotScope, req: FastifyRequest): Promise<void> {
  // The verifier runs in its own reviewer transaction inside the route. This founder-context read is only an
  // ownership check of the addressed transfer and current return, and its result is never returned to the caller.
  await withActor(pool, scope.actorId, 'read', async (client) => {
    if (!(await canCommand(client, scope.projectId))) throw unavailable()
    if (!(await buildWorkIsOpen(client, scope.projectId, scope.conversationId))) throw unavailable()
    if (isReviewer(req, scope)) {
      await requirePilotReturn(client, req, scope.projectId)
      bindFullBuildReviewWork(req, scope.conversationId)
    }
  })
}

function requireReviewerAddress(req: FastifyRequest, scope: CreativeFlowPilotScope): void {
  if (
    field(req.params, 'projectId') !== scope.projectId ||
    field(req.query, 'conversationId') !== scope.conversationId ||
    Object.keys(req.query ?? {}).length !== 1
  )
    throw unavailable()
}

function requireExactAddress(req: FastifyRequest, route: string, scope: CreativeFlowPilotScope): void {
  if (req.actorAnonymous) throw unavailable()
  if (isReviewer(req, scope)) return requireReviewerAddress(req, scope)
  if (req.actorId !== scope.actorId) throw unavailable()
  if (workRoutes.test(route)) {
    if (field(req.params, 'conversationId') !== scope.conversationId) throw unavailable()
    return
  }
  if (field(req.params, 'projectId') !== scope.projectId) throw unavailable()
  if (route.startsWith(retainedB2Path) && field(req.params, 'conversationId') !== scope.conversationId)
    throw unavailable()
  // These existing artifact routes take their Work address from the request as well as a project/version path.
  if (
    route === artifactQuestion &&
    field(req.method === 'POST' ? req.body : req.query, 'conversationId') !== scope.conversationId
  ) {
    throw unavailable()
  }
}

/** The signed actor hook runs first. Capability-authenticated runtime/viewer routes keep their own authorization. */
export function registerCreativeFlowPilot(
  app: FastifyInstance,
  pool: pg.Pool,
  scope: CreativeFlowPilotScope | null,
): void {
  app.addHook('preValidation', (req, reply, done) => {
    const route = req.routeOptions.url ?? ''
    if (!isPilotRoute(route)) return done()
    void reply.header('cache-control', 'private, no-store')
    if (!scope) {
      void reply
        .code(404)
        .send({ code: 'not_found', message: 'Creative Flow pilot unavailable', retry: 'never', requestId: req.id })
      return
    }
    requireExactAddress(req, route, scope)
    done()
  })
  app.addHook('preHandler', async (req) => {
    if (scope && isPilotRoute(req.routeOptions.url ?? '')) {
      await requireCurrentWork(pool, scope, req)
    }
  })
  if (scope) retainedB2Routes(app, pool)
  app.get<{ Reply: CreativeFlowPilotScope }>(
    scopePath,
    { schema: { params: projectParams, response: { 200: { $ref: 'CreativeFlowPilotScope#' } } } },
    (req) => {
      if (!scope) throw unavailable()
      return { actorId: req.actorId, projectId: scope.projectId, conversationId: scope.conversationId }
    },
  )
}
