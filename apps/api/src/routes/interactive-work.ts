import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import type { ConversationMessageSent, InteractiveWorkAvailability, InteractiveWorkQuestion } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import {
  nameActor,
  readConversationMessage,
  readConversationReply,
  withActor,
  type ConversationReceipt,
} from '@sophia/persistence'
import { namesOf } from './profile.ts'
import { idempotencyHeader, projectParams, UUID_PATTERN } from './schemas.ts'

const path = '/api/v1/projects/:projectId/explore/sessions/:sessionId/versions/:versionId/work-question'
const uuid = { type: 'string', pattern: UUID_PATTERN } as const
const params = {
  ...projectParams,
  properties: { ...projectParams.properties, sessionId: uuid, versionId: uuid },
  required: [...projectParams.required, 'sessionId', 'versionId'],
} as const
const querystring = {
  type: 'object',
  additionalProperties: false,
  properties: {
    conversationId: uuid,
    manifestSha256: { type: 'string', pattern: '^[0-9a-f]{64}$' },
    relatedRunId: uuid,
    passageMessageId: uuid,
    passageSourceId: uuid,
    includePassages: { type: 'string', enum: ['true', 'false', 'labeled'] },
  },
  required: ['conversationId', 'manifestSha256'],
} as const

interface Params {
  projectId: string
  sessionId: string
  versionId: string
}

interface Query {
  conversationId: string
  manifestSha256: string
  relatedRunId?: string
  passageMessageId?: string
  passageSourceId?: string
  includePassages?: 'true' | 'false' | 'labeled'
}

async function installed(pool: pg.Pool): Promise<boolean> {
  const { rows } = await pool.query<{ ok: boolean }>(`SELECT
    coalesce(has_function_privilege(
      to_regprocedure('sophia.read_interactive_work_ask(uuid,uuid,uuid,text,uuid,uuid,uuid,uuid)'), 'EXECUTE'), false)
    AND coalesce(has_function_privilege(
      to_regprocedure('sophia.ask_interactive_work(uuid,uuid,uuid,text,uuid,uuid,uuid,uuid,text,text,text,boolean)'),
      'EXECUTE'), false) AS ok`)
  return rows[0]?.ok === true
}

async function passageDiscovery(client: pg.PoolClient, address: readonly (string | null)[], labeled: boolean) {
  const signature = labeled
    ? 'sophia.read_labeled_interactive_work_passages(uuid,uuid,uuid,text,uuid,uuid)'
    : 'sophia.read_interactive_work_passages(uuid,uuid,uuid,text,uuid,uuid)'
  const support = await client.query<{ found: boolean }>(
    "SELECT coalesce(has_function_privilege(to_regprocedure($1), 'EXECUTE'), false) AS found",
    [signature],
  )
  if (!support.rows[0]?.found) return undefined
  const read = await client.query<{ result: InteractiveWorkAvailability }>(
    labeled
      ? 'SELECT sophia.read_labeled_interactive_work_passages($1,$2,$3,$4,$5,$6) AS result'
      : 'SELECT sophia.read_interactive_work_passages($1,$2,$3,$4,$5,$6) AS result',
    [...address],
  )
  return read.rows[0]?.result
}

function availabilityRoute(app: FastifyInstance, pool: pg.Pool, allowNew: boolean): void {
  app.get<{ Params: Params; Querystring: Query }>(
    path,
    { schema: { params, querystring, response: { 200: { $ref: 'InteractiveWorkAvailability#' } } } },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      if (!allowNew || !(await installed(pool))) return { available: false }
      const { projectId, sessionId, versionId } = req.params
      const { conversationId, manifestSha256, relatedRunId, passageMessageId, passageSourceId, includePassages } =
        req.query
      return withActor(pool, req.actorId, 'read', async (client) => {
        const address = [projectId, sessionId, versionId, manifestSha256, conversationId, relatedRunId ?? null]
        const discover = includePassages === 'true' || includePassages === 'labeled'
        if (discover && relatedRunId && !passageMessageId && !passageSourceId) {
          const discovered = await passageDiscovery(client, address, includePassages === 'labeled')
          if (discovered) return discovered
        }
        const { rows } = await client.query<{ result: InteractiveWorkAvailability }>(
          'SELECT sophia.read_interactive_work_ask($1,$2,$3,$4,$5,$6,$7,$8) AS result',
          [...address, passageMessageId ?? null, passageSourceId ?? null],
        )
        return rows[0]?.result ?? { available: false }
      })
    },
  )
}

function askRoute(app: FastifyInstance, pool: pg.Pool, allowNew: boolean): void {
  app.post<{ Params: Params; Headers: { 'idempotency-key': string }; Body: InteractiveWorkQuestion }>(
    path,
    {
      schema: {
        params,
        headers: idempotencyHeader,
        body: { $ref: 'InteractiveWorkQuestion#' },
        response: { 202: { $ref: 'ConversationMessageSent#' } },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      if (!(await installed(pool)))
        throw new DomainError('projection_unavailable', 'Prototype questions are unavailable')
      const { projectId, sessionId, versionId } = req.params
      const { conversationId, manifestSha256, relatedRunId, passage, text } = req.body
      const saved = await withActor(pool, req.actorId, 'write', async (client): Promise<ConversationMessageSent> => {
        const { rows } = await client.query<{ receipt: ConversationReceipt }>(
          'SELECT sophia.ask_interactive_work($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) AS receipt',
          [
            projectId,
            sessionId,
            versionId,
            manifestSha256,
            conversationId,
            relatedRunId,
            passage?.messageId ?? null,
            passage?.sourceId ?? null,
            req.headers['idempotency-key'],
            text,
            await nameActor(client, namesOf(req)),
            allowNew,
          ],
        )
        const receipt = rows[0]?.receipt
        if (!receipt?.replyId) throw new DomainError('unavailable', 'The Work question could not be read')
        const message = await readConversationMessage(client, receipt.messageId)
        const answer = await readConversationReply(client, receipt.replyId)
        return { message, sophia: receipt.sophia, reply: answer }
      })
      return reply.status(202).send(saved)
    },
  )
}

export function interactiveWorkRoutes(app: FastifyInstance, pool: pg.Pool, allowNew: boolean): void {
  availabilityRoute(app, pool, allowNew)
  askRoute(app, pool, allowNew)
}
