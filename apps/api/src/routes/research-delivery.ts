import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import type { CreativeFlowPilotScope } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { withService } from '@sophia/persistence'
import { UUID_PATTERN } from './schemas.ts'

export const RESEARCH_DELIVERY_ROUTE = '/v1/runtime/research/delivery'

interface DeliveryScope {
  action: 'status' | 'claim' | 'ack'
  projectId: string
  ownerId: string
  conversationId: string
  briefDecisionId: string
  executorId: string
  executorDigest: string
  leaseId: string
  leaseEpoch: number
  receiptSha256?: string
}

const uuid = { type: 'string', pattern: UUID_PATTERN }
const digest = { type: 'string', pattern: '^[a-f0-9]{64}$' }
const schema = {
  headers: {
    type: 'object',
    required: ['x-sophia-runtime-unit', 'x-sophia-bridge-instance', 'x-sophia-bridge-protocol'],
    properties: {
      'x-sophia-runtime-unit': { type: 'string', minLength: 1, maxLength: 160 },
      'x-sophia-bridge-instance': uuid,
      'x-sophia-bridge-protocol': { type: 'string', const: '1' },
    },
  },
  body: {
    type: 'object',
    additionalProperties: false,
    required: [
      'action',
      'projectId',
      'ownerId',
      'conversationId',
      'briefDecisionId',
      'executorId',
      'executorDigest',
      'leaseId',
      'leaseEpoch',
    ],
    properties: {
      action: { enum: ['status', 'claim', 'ack'] },
      projectId: uuid,
      ownerId: uuid,
      conversationId: uuid,
      briefDecisionId: uuid,
      executorId: uuid,
      executorDigest: digest,
      leaseId: uuid,
      leaseEpoch: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
      receiptSha256: digest,
    },
  },
} as const

export function researchDeliveryRoutes(app: FastifyInstance, pool: pg.Pool, pilot: CreativeFlowPilotScope): void {
  registerExpiryCleanup(app, pool)
  app.post<{ Body: DeliveryScope }>(RESEARCH_DELIVERY_ROUTE, { schema, bodyLimit: 2048 }, async (request, reply) => {
    void reply.header('cache-control', 'private, no-store')
    const who = request.runtimeCaller
    const body = request.body
    if (
      !who ||
      body.projectId !== pilot.projectId ||
      body.ownerId !== pilot.actorId ||
      body.conversationId !== pilot.conversationId ||
      (body.action === 'ack') !== (body.receiptSha256 !== undefined)
    ) {
      throw new DomainError('forbidden', 'Private Work Research delivery unavailable')
    }
    return withService(pool, async (client) => {
      const { rows } = await client.query<{ result: unknown }>(
        'SELECT sophia.runtime_work_research_delivery($1,$2,$3,$4) AS result',
        [who.tokenSha256, who.runtimeUnitId, who.bridgeInstanceId, JSON.stringify(body)],
      )
      return rows[0]?.result
    })
  })
}

/** Retire expired undelivered bytes even when no worker connects. Keep the mailbox's one-use identity. */
function registerExpiryCleanup(app: FastifyInstance, pool: pg.Pool): void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: Promise<void> | undefined
  let closed = false
  const prune = () =>
    withService(pool, async (client) => {
      await client.query('SELECT sophia.prune_work_research_delivery()')
    })
  function schedule(): void {
    if (closed) return
    timer = setTimeout(() => {
      pending = prune()
        .catch(() => {
          app.log.warn('Private Research receipt cleanup failed')
        })
        .then(schedule)
    }, 30_000).unref()
  }
  app.addHook('onReady', async () => {
    await prune()
    schedule()
  })
  app.addHook('onClose', async () => {
    closed = true
    clearTimeout(timer)
    await pending
  })
}
