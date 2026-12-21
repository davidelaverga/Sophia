import type { FastifyInstance, FastifyRequest } from 'fastify'
import type pg from 'pg'
import type { CreativeFlowPilotScope } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { canCommand, withActor } from '@sophia/persistence'
import {
  asPrototypeRecord,
  prototypeDigest,
  prototypeError,
  prototypeUuid,
  qualifyPrototype,
  type AdmissionContext,
  type PrototypeAuthority,
} from './finch-prototype-authority.ts'
import { passesFinchPrototypeCatalog } from './finch-prototype-catalog.ts'

const native = '/api/v1/projects/:projectId/native-interactive-runs'
const revise = '/api/v1/projects/:projectId/explore/sessions/:sessionId/versions/:versionId'
const routes = new Map<string, AdmissionContext['action']>([
  ['POST ' + native, 'create'],
  ['GET ' + native + '/preflight', 'create'],
  ['POST ' + native + '/sourced-eligibility', 'create'],
  ['POST ' + revise + '/revision-preflight', 'revise'],
  ['POST ' + revise + '/revision-quote', 'revise'],
  ['POST ' + revise + '/revisions', 'revise'],
])

async function currentPilot(pool: pg.Pool, pilot: CreativeFlowPilotScope): Promise<boolean> {
  return withActor(pool, pilot.actorId, 'read', async (client) => {
    if (!(await canCommand(client, pilot.projectId))) return false
    const { rows } = await client.query<{ ok: boolean }>(
      `SELECT EXISTS (SELECT FROM sophia.conversations AS work JOIN sophia.conversation_settings AS settings USING (project_id)
         JOIN sophia.projects project ON project.id=work.project_id
         WHERE work.project_id=$1 AND work.id=$2 AND work.state='open' AND settings.state='enabled'
           AND project.archived_at IS NULL) AS ok`,
      [pilot.projectId, pilot.conversationId],
    )
    return rows[0]?.ok === true
  })
}

export interface QualifiedPrototype {
  pilot: CreativeFlowPilotScope
  verify(context: AdmissionContext): Promise<void>
}

export async function openPrototypeAdmission(
  pool: pg.Pool,
  authority: PrototypeAuthority,
  pilot: CreativeFlowPilotScope,
): Promise<QualifiedPrototype> {
  try {
    if (!(await passesFinchPrototypeCatalog(pool)) || !(await currentPilot(pool, pilot)))
      throw new Error(prototypeError)
    const pinned = await qualifyPrototype(authority, pilot, {
      action: 'startup',
      grantId: null,
      requestSha256: null,
      target: null,
    })
    return {
      pilot,
      async verify(context) {
        if (!(await passesFinchPrototypeCatalog(pool))) throw new Error(prototypeError)
        if (context.action === 'ready' && !(await currentPilot(pool, pilot))) throw new Error(prototypeError)
        await qualifyPrototype(authority, pilot, context, pinned)
      },
    }
  } catch {
    throw new Error(prototypeError)
  }
}

function requestContext(req: FastifyRequest, action: AdmissionContext['action']): AdmissionContext {
  const { grantId: grant, bindingSha256 } = asPrototypeRecord(req.body)
  const { sessionId, versionId } = asPrototypeRecord(req.params)
  const target =
    action === 'revise' && typeof sessionId === 'string' && typeof versionId === 'string'
      ? { sessionId, versionId, bindingSha256: typeof bindingSha256 === 'string' ? bindingSha256 : null }
      : null
  return {
    action,
    target,
    grantId: typeof grant === 'string' && prototypeUuid.test(grant) ? grant : null,
    requestSha256: prototypeDigest(
      JSON.stringify([req.method, req.routeOptions.url, req.params, req.body, req.headers['idempotency-key'] ?? null]),
    ),
  }
}

function requireExactMutation(req: FastifyRequest, context: AdmissionContext): void {
  if (req.method !== 'POST') return
  const route = req.routeOptions.url
  if (route === native && !asPrototypeRecord(req.body).sourcedInput)
    throw new DomainError('unavailable', 'Sourced Prototype input is required')
  if ((route === native || route === revise + '/revisions') && !context.grantId)
    throw new DomainError('unavailable', 'Prototype grant is required')
}

async function verifyMutation(req: FastifyRequest, action: AdmissionContext['action'], admission: QualifiedPrototype) {
  if (
    req.actorAnonymous ||
    req.actorId !== admission.pilot.actorId ||
    asPrototypeRecord(req.params).projectId !== admission.pilot.projectId
  )
    throw new DomainError('forbidden', 'Creative Flow pilot unavailable')
  const context = requestContext(req, action)
  requireExactMutation(req, context)
  try {
    await admission.verify(context)
  } catch {
    throw new DomainError('unavailable', 'Prototype authoring is unavailable')
  }
}

export function registerPrototypeAdmission(app: FastifyInstance, admission: QualifiedPrototype): void {
  app.addHook('preHandler', async (req, reply) => {
    if (req.routeOptions.url === '/ready') {
      try {
        await admission.verify({ action: 'ready', grantId: null, requestSha256: null, target: null })
      } catch {
        return reply.code(503).send({ ready: false, reason: 'prototype_host_unqualified' })
      }
      return undefined
    }
    const route = req.method + ' ' + (req.routeOptions.url ?? '')
    // Funded B1 binds the source in its existing transactional start. A separate write cannot retrofit it.
    if (route === 'POST ' + native + '/:runId/sourced-input')
      throw new DomainError('unavailable', 'Sourced Prototype input must be bound at admission')
    const action = routes.get(route)
    if (action) {
      void reply.header('cache-control', 'private, no-store')
      await verifyMutation(req, action, admission)
    }
    return undefined
  })
}
