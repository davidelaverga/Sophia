import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import type { CreativeFlowResourceChange } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { admitLiveAsk, changeLiveResource, readLiveResources, type LiveAsk } from '../creative-flow-live.ts'
import { namesOf } from './profile.ts'
import { idempotencyHeader, projectParams, UUID_PATTERN } from './schemas.ts'

const RESOURCES = '/api/v1/projects/:projectId/creative-flow-live-resources'
const ASK = '/api/v1/conversations/:conversationId/creative-flow-live-ask'
const id = { type: 'string', pattern: UUID_PATTERN } as const
const selectionRevision = { type: 'string', pattern: '^[1-9][0-9]{0,18}:(0|[1-9][0-9]{0,18})$' } as const

const resourceFields = {
  resourceId: id,
  provider: { type: 'string', const: 'openai' },
  organization: { type: 'string', pattern: '^org[-_][a-zA-Z0-9_-]{1,100}$' },
  providerProject: { type: 'string', pattern: '^proj[-_][a-zA-Z0-9_-]{1,100}$' },
  payer: { type: 'string', minLength: 1, maxLength: 80 },
  model: { type: 'string', const: 'gpt-6-luna' },
  allowedTools: { type: 'array', maxItems: 0, items: { type: 'string' } },
  status: { type: 'string', enum: ['eligible', 'unknown', 'expired', 'revoked'] },
  fundingEvidence: { type: 'string', enum: ['verified_no_cash', 'unknown'] },
  expiresAt: { anyOf: [{ type: 'string', format: 'date-time' }, { type: 'null' }] },
  capMicros: { anyOf: [{ type: 'integer', minimum: 1, maximum: 150_000_000 }, { type: 'null' }] },
} as const

const resourceSchema = {
  params: projectParams,
  response: {
    200: {
      type: 'object',
      additionalProperties: false,
      properties: {
        mode: { type: 'string', const: 'live' },
        projectId: id,
        selectionRevision,
        connectedResourceId: { anyOf: [id, { type: 'null' }] },
        resources: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: resourceFields,
            required: Object.keys(resourceFields),
          },
        },
      },
      required: ['mode', 'projectId', 'selectionRevision', 'connectedResourceId', 'resources'],
    },
  },
} as const

const askSchema = {
  params: {
    type: 'object',
    additionalProperties: false,
    properties: { conversationId: id },
    required: ['conversationId'],
  },
  headers: idempotencyHeader,
  body: {
    type: 'object',
    additionalProperties: false,
    properties: { text: { type: 'string', minLength: 1, maxLength: 4000 }, resourceId: id, selectionRevision },
    required: ['text', 'resourceId', 'selectionRevision'],
  },
  response: { 202: { $ref: 'ConversationMessageSent#' } },
} as const

export function creativeFlowLiveRoutes(app: FastifyInstance, pool: pg.Pool): void {
  app.get<{ Params: { projectId: string } }>(RESOURCES, { schema: resourceSchema }, async (request, reply) => {
    void reply.header('cache-control', 'private, no-store')
    const view = await readLiveResources(pool, request.actorId, request.params.projectId)
    if (!view) throw new DomainError('forbidden', 'No live Work binding is available to this member.')
    return view
  })
  app.put<{ Params: { projectId: string }; Body: CreativeFlowResourceChange }>(
    RESOURCES,
    { schema: { ...resourceSchema, body: { $ref: 'CreativeFlowResourceChange#' } } },
    async (request, reply) => {
      void reply.header('cache-control', 'private, no-store')
      const view = await changeLiveResource(pool, request.actorId, request.params.projectId, request.body)
      if (!view) throw new DomainError('forbidden', 'No live Work binding is available to this member.')
      return view
    },
  )
  app.post<{ Params: { conversationId: string }; Headers: { 'idempotency-key': string }; Body: LiveAsk }>(
    ASK,
    { schema: askSchema },
    async (request, reply) => {
      void reply.header('cache-control', 'private, no-store')
      const receipt = await admitLiveAsk(
        pool,
        request.actorId,
        request.params.conversationId,
        { ...request.body, key: request.headers['idempotency-key'] },
        namesOf(request),
      )
      return reply.status(202).send(receipt)
    },
  )
}
