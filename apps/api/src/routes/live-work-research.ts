// Signed Work admission for an explicitly qualified Research executor. One database command owns the
// Work input, admission and replay. The generic Research writer and the loopback route are separate paths.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type pg from 'pg'
import { parseLocalWorkResearchReceipt } from '@sophia/contracts/validate'
import { DomainError } from '@sophia/domain'
import { canCommand, readConversationMessage, withActor } from '@sophia/persistence'
import { UUID_PATTERN } from './schemas.ts'

interface StartResearch {
  Params: { conversationId: string }
  Headers: { 'idempotency-key': string }
  Body: { briefDecisionId: string; question: string }
}

const uuidValue = new RegExp(UUID_PATTERN, 'u')
const uuid = { type: 'string', pattern: UUID_PATTERN } as const
const schema = {
  params: {
    type: 'object',
    additionalProperties: false,
    required: ['conversationId'],
    properties: { conversationId: uuid },
  },
  headers: { type: 'object', required: ['idempotency-key'], properties: { 'idempotency-key': uuid } },
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['briefDecisionId', 'question'],
    properties: { briefDecisionId: uuid, question: { type: 'string', minLength: 1, maxLength: 2000, pattern: '\\S' } },
  },
} as const

const unavailable = () => new DomainError('native_capability_unavailable', 'Qualified Work Research is unavailable.')

async function currentProject(client: pg.PoolClient, conversationId: string): Promise<string> {
  const { rows } = await client.query<{ project_id: string }>(
    "SELECT project_id FROM sophia.conversations WHERE id = $1 AND state = 'open'",
    [conversationId],
  )
  const projectId = rows[0]?.project_id
  if (!projectId || !(await canCommand(client, projectId)))
    throw new DomainError('forbidden', 'Research is unavailable here.')
  return projectId
}

async function admit(client: pg.PoolClient, request: FastifyRequest<StartResearch>, delivery: boolean) {
  const { conversationId } = request.params
  const { briefDecisionId } = request.body
  const question = request.body.question.trim()
  if (!question) throw new DomainError('invalid_request', 'Write a research question first.')

  const { rows: schemaState } = await client.query<{ installed: boolean }>(
    `SELECT has_function_privilege(
       to_regprocedure('sophia.start_qualified_work_research(uuid,uuid,text,text)'), 'EXECUTE'
     ) AS installed`,
  )
  if (!schemaState[0]?.installed) throw unavailable()
  const projectId = await currentProject(client, conversationId)

  // The installed command must lock and recheck the project, signer, open Work, current accepted Brief and
  // reviewed source versions, approved recipient and exact qualified executor, and live budget and funding.
  // It owns the research task/outbox write and checks the same current binding before returning a replay.
  // It must give the attempt a model-only reservation policy and fence stale authority at delivery/reserve.
  const { rows } = await client.query<{ receipt: unknown }>(
    delivery
      ? 'SELECT sophia.start_work_research_delivery($1,$2,$3,$4) AS receipt'
      : 'SELECT sophia.start_qualified_work_research($1,$2,$3,$4) AS receipt',
    [conversationId, briefDecisionId, request.headers['idempotency-key'], question],
  )
  // The saved input, authored message and native task receipt have the same shape as the local Work action.
  const receipt = await readReceipt(client, rows[0]?.receipt)
  requireReceiptBinding(receipt, request, projectId, question)
  return receipt
}

async function readReceipt(client: pg.PoolClient, value: unknown) {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('messageId' in value) ||
    typeof value.messageId !== 'string' ||
    !uuidValue.test(value.messageId)
  )
    throw new DomainError('unavailable', 'Qualified Work Research receipt is unavailable.')
  const { messageId, ...receipt } = value
  const message = await readConversationMessage(client, messageId)
  return parseLocalWorkResearchReceipt({ ...receipt, message })
}

function requireReceiptBinding(
  receipt: ReturnType<typeof parseLocalWorkResearchReceipt>,
  request: FastifyRequest<StartResearch>,
  projectId: string,
  question: string,
): void {
  const { scope, message, task } = receipt
  if (
    scope.conversationId !== request.params.conversationId ||
    scope.briefDecisionId !== request.body.briefDecisionId ||
    message.author !== 'member' ||
    message.actorId !== request.actorId ||
    message.text !== question ||
    message.withdrawn !== null ||
    task.kind !== 'research' ||
    task.projectId !== projectId
  )
    throw unavailable()
}

/** Composition requires explicit opt-in and the ordinary signed-user authentication hook. */
export function liveWorkResearchRoutes(
  app: FastifyInstance,
  { enabled = false, delivery = false, pool }: { enabled?: boolean; delivery?: boolean; pool: pg.Pool },
): void {
  if (!enabled) return
  if (delivery) researchDeliveryRead(app, pool)
  app.post<StartResearch>(
    '/api/v1/conversations/:conversationId/research/qualified',
    { schema },
    async (request, reply) => {
      void reply.header('cache-control', 'private, no-store')
      const body = await withActor(pool, request.actorId, 'write', async (client) => {
        const receipt = await admit(client, request, delivery)
        if (!delivery) return receipt
        const bytes = Buffer.from(JSON.stringify(receipt))
        const { rows } = await client.query<{ staged: boolean }>(
          'SELECT sophia.stage_work_research_delivery($1,$2,$3) AS staged',
          [receipt.task.projectId, receipt.task.attemptId, bytes],
        )
        if (!rows[0]?.staged) throw unavailable()
        return bytes
      })
      if (Buffer.isBuffer(body)) return reply.status(202).type('application/json; charset=utf-8').send(body)
      return reply.status(202).send(body)
    },
  )
}

function researchDeliveryRead(app: FastifyInstance, pool: pg.Pool): void {
  app.get<{
    Params: StartResearch['Params']
    Headers: StartResearch['Headers']
    Querystring: { briefDecisionId: string }
  }>(
    '/api/v1/conversations/:conversationId/research/qualified/receipt',
    {
      schema: {
        params: schema.params,
        headers: schema.headers,
        querystring: {
          type: 'object',
          additionalProperties: false,
          required: ['briefDecisionId'],
          properties: { briefDecisionId: uuid },
        },
      },
    },
    async (request, reply) => {
      void reply.header('cache-control', 'private, no-store')
      const { conversationId } = request.params
      const result = await withActor(pool, request.actorId, 'read', async (client) => {
        const projectId = await currentProject(client, conversationId)
        const { rows } = await client.query<{ result: unknown }>(
          'SELECT sophia.read_work_research_delivery($1,$2,$3,$4) AS result',
          [projectId, conversationId, request.query.briefDecisionId, request.headers['idempotency-key']],
        )
        return rows[0]?.result
      })
      if (!result)
        return reply.code(404).send({
          code: 'not_found',
          message: 'Work Research receipt is unavailable.',
          retry: 'never',
          requestId: request.id,
        })
      return result
    },
  )
}
