import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import type { ConversationMessageSent, StaticDesignWorkAvailability, StaticDesignWorkQuestion } from '@sophia/contracts'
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

const path = '/api/v1/projects/:projectId/native-static-designs/:requestId/question'
const params = {
  ...projectParams,
  properties: { ...projectParams.properties, requestId: { type: 'string', pattern: UUID_PATTERN } },
  required: [...projectParams.required, 'requestId'],
} as const
const querystring = {
  type: 'object',
  additionalProperties: false,
  properties: {
    conversationId: { type: 'string', pattern: UUID_PATTERN },
    viewedVersionId: { type: 'string', pattern: UUID_PATTERN },
  },
  required: ['conversationId'],
} as const

interface Params {
  projectId: string
  requestId: string
}

async function installed(pool: pg.Pool): Promise<boolean> {
  const { rows } = await pool.query<{ ok: boolean }>(
    `SELECT coalesce(has_function_privilege(
      to_regprocedure('sophia.ask_static_design_work(uuid,uuid,uuid,uuid,uuid,text,text,text,boolean)'), 'EXECUTE'), false)
      AND coalesce(has_function_privilege(
      to_regprocedure('sophia.read_static_design_work_ask(uuid,uuid,uuid,uuid)'), 'EXECUTE'), false) AS ok`,
  )
  return rows[0]?.ok === true
}

export function staticDesignWorkRoutes(app: FastifyInstance, pool: pg.Pool, allowNew: boolean): void {
  app.get<{ Params: Params; Querystring: { conversationId: string; viewedVersionId?: string } }>(
    path,
    { schema: { params, querystring, response: { 200: { $ref: 'StaticDesignWorkAvailability#' } } } },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      if (!allowNew || !(await installed(pool))) return { available: false }
      const { projectId, requestId } = req.params
      const { conversationId, viewedVersionId } = req.query
      return withActor(pool, req.actorId, 'read', async (client) => {
        const { rows } = await client.query<{ scope: StaticDesignWorkAvailability }>(
          'SELECT sophia.read_static_design_work_ask($1,$2,$3,$4) AS scope',
          [projectId, requestId, viewedVersionId ?? null, conversationId],
        )
        return rows[0]?.scope ?? { available: false }
      })
    },
  )

  app.post<{ Params: Params; Headers: { 'idempotency-key': string }; Body: StaticDesignWorkQuestion }>(
    path,
    {
      schema: {
        params,
        headers: idempotencyHeader,
        body: { $ref: 'StaticDesignWorkQuestion#' },
        response: { 202: { $ref: 'ConversationMessageSent#' } },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      if (!(await installed(pool))) throw new DomainError('projection_unavailable', 'Design questions are unavailable')
      const { projectId, requestId } = req.params
      const { conversationId, viewedVersionId, relatedRevisionId, text } = req.body
      const saved = await withActor(pool, req.actorId, 'write', async (client): Promise<ConversationMessageSent> => {
        const { rows } = await client.query<{ receipt: ConversationReceipt }>(
          'SELECT sophia.ask_static_design_work($1,$2,$3,$4,$5,$6,$7,$8,$9) AS receipt',
          [
            projectId,
            requestId,
            viewedVersionId,
            conversationId,
            relatedRevisionId,
            req.headers['idempotency-key'],
            text,
            await nameActor(client, namesOf(req)),
            allowNew,
          ],
        )
        const receipt = rows[0]?.receipt
        if (!receipt || !receipt.replyId) throw new DomainError('unavailable', 'The Work question could not be read')
        const message = await readConversationMessage(client, receipt.messageId)
        const answer = await readConversationReply(client, receipt.replyId)
        return { message, sophia: receipt.sophia, reply: answer }
      })
      return reply.status(202).send(saved)
    },
  )
}
