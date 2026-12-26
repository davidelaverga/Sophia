// Saved project conversations (CON-01, contract amendment A33, db/migrations/0063). Members read; writers (admins and
// editors) start and continue them in a project whose conversations are on; an author withdraws their own message and
// an admin any, or erases a conversation. Each write is one sophia.* function under the member's own identity,
// idempotent per Idempotency-Key, and answers with the records read back under that member in the same transaction.
// The author's name is their display name from their own token (0062's nameActor), never the client's and never an
// address; members read it through actor_label. Nothing here reaches a model:
// asking Sophia records a reply request that says its own state.
import type { FastifyInstance } from 'fastify'
import { DomainError } from '@sophia/domain'
import type pg from 'pg'
import type {
  ConversationMessageSent,
  ConversationSend,
  ConversationStart,
  ConversationStarted,
  ConversationWithdrawal,
  CreativeFlowPilotScope,
} from '@sophia/contracts'
import {
  eraseConversation,
  readConversationList,
  readConversationMessage,
  readConversationPage,
  readConversationReply,
  readProjectConversationPage,
  readConversationSummary,
  nameActor,
  readFeedPosition,
  startConversation,
  withActor,
  withdrawConversationMessage,
  type ConversationReceipt,
} from '@sophia/persistence'
import { savedWorkSend } from '../creative-flow-ask.ts'
import {
  finchReplyList,
  recoverFinchWorkReply,
  refuseFinchReply,
  requireFinchReplyAddress,
  sendFinchWorkReply,
} from '../finch-work-reply.ts'
import { sourceBoundWorkReadRoute } from '../source-bound-work-reply.ts'
import type { ProjectGitHubContents } from '../project-github-contents.ts'
import { namesOf } from './profile.ts'
import { idempotencyHeader, projectParams, UUID_PATTERN } from './schemas.ts'

const conversationParams = {
  type: 'object',
  additionalProperties: false,
  properties: { conversationId: { type: 'string', pattern: UUID_PATTERN } },
  required: ['conversationId'],
} as const

const projectConversationParams = {
  type: 'object',
  additionalProperties: false,
  properties: {
    projectId: { type: 'string', pattern: UUID_PATTERN },
    conversationId: { type: 'string', pattern: UUID_PATTERN },
  },
  required: ['projectId', 'conversationId'],
} as const

const messageParams = {
  type: 'object',
  additionalProperties: false,
  properties: {
    conversationId: { type: 'string', pattern: UUID_PATTERN },
    messageId: { type: 'string', pattern: UUID_PATTERN },
  },
  required: ['conversationId', 'messageId'],
} as const

const pageQuery = {
  type: 'object',
  additionalProperties: false,
  properties: { before: { type: 'string', minLength: 1, maxLength: 200 } },
} as const

/**
 * The functions these routes call (0063), the list's Ask capability (0089, which this login must be able to call), and
 * the reply runtime's five entry points (0064) that the /v1/runtime/conversation routes call: /ready requires them only
 * while those routes are served.
 */
export const CONVERSATION_SCHEMA = `SELECT to_regprocedure('sophia.start_conversation(uuid,text,text,text,boolean,text)') IS NOT NULL
  AND to_regprocedure('sophia.send_conversation_message(uuid,text,text,boolean,text)') IS NOT NULL
  AND to_regprocedure('sophia.withdraw_conversation_message(uuid,uuid,text)') IS NOT NULL
  AND to_regprocedure('sophia.erase_conversation(uuid,text)') IS NOT NULL
  AND to_regprocedure('sophia.conversation_access(uuid)') IS NOT NULL
  AND coalesce(has_function_privilege(to_regprocedure('sophia.conversation_ask_capability(uuid)'), 'EXECUTE'), false)
  AND to_regprocedure('sophia.runtime_conversation_claim(bytea,text,text,jsonb)') IS NOT NULL
  AND to_regprocedure('sophia.runtime_conversation_go(bytea,text,text,jsonb)') IS NOT NULL
  AND to_regprocedure('sophia.runtime_conversation_reserve(bytea,text,text,jsonb)') IS NOT NULL
  AND to_regprocedure('sophia.runtime_conversation_settle(bytea,text,text,jsonb)') IS NOT NULL
  AND to_regprocedure('sophia.runtime_conversation_acknowledged(bytea,text,text,jsonb)') IS NOT NULL AS ok`

/** The message and its reply request, as the write left them, read under the writer. */
async function written(c: pg.PoolClient, r: ConversationReceipt): Promise<ConversationMessageSent> {
  const message = await readConversationMessage(c, r.messageId)
  const reply = r.replyId ? await readConversationReply(c, r.replyId) : null
  return { message, sophia: r.sophia, reply }
}

interface ConversationRouteOptions {
  pool: pg.Pool
  sourceBoundWork?: boolean
  projectGitHubContents?: ProjectGitHubContents | undefined
  simulateAsk?: boolean
  finchReply?: CreativeFlowPilotScope | undefined
}

export function projectConversationRoutes(app: FastifyInstance, deps: ConversationRouteOptions): void {
  listRoute(app, deps)
  pageRoutes(app, deps)
  if (deps.sourceBoundWork) sourceBoundWorkReadRoute(app, deps.pool, deps.projectGitHubContents)
  startRoute(app, deps)
  sendRoute(app, deps)
  finchReceiptRoute(app, deps)
  removalRoutes(app, deps)
}

/** The project list describes advisory reply availability under the reader. */
function listRoute(app: FastifyInstance, { pool, sourceBoundWork, finchReply }: ConversationRouteOptions): void {
  app.get<{ Params: { projectId: string } }>(
    '/api/v1/projects/:projectId/conversations',
    { schema: { params: projectParams, response: { 200: { $ref: 'ConversationList#' } } } },
    async (req, reply) => {
      if (finchReply?.projectId === req.params.projectId) void reply.header('cache-control', 'private, no-store')
      return withActor(pool, req.actorId, 'read', async (c) =>
        finchReplyList(
          c,
          await readConversationList(c, req.params.projectId, sourceBoundWork),
          finchReply,
          req.actorId,
          req.actorAnonymous,
        ),
      )
    },
  )
}

/** A conversation's pages: members, viewers included. */
function pageRoutes(app: FastifyInstance, { pool, sourceBoundWork }: ConversationRouteOptions): void {
  app.get<{ Params: { conversationId: string }; Querystring: { before?: string } }>(
    '/api/v1/conversations/:conversationId/messages',
    {
      schema: {
        params: conversationParams,
        querystring: pageQuery,
        response: { 200: { $ref: 'ConversationMessagePage#' } },
      },
    },
    async (req) =>
      withActor(pool, req.actorId, 'read', (c) =>
        readConversationPage(c, req.params.conversationId, req.query.before ?? null, sourceBoundWork),
      ),
  )

  // Within its project, in one snapshot: a non-member is refused (403) before anything of the conversation is read;
  // to a member, not found means none open in this project (CON-01-CC-0072).
  app.get<{ Params: { projectId: string; conversationId: string }; Querystring: { before?: string } }>(
    '/api/v1/projects/:projectId/conversations/:conversationId/messages',
    {
      schema: {
        params: projectConversationParams,
        querystring: pageQuery,
        response: { 200: { $ref: 'ConversationMessagePage#' } },
      },
    },
    async (req) =>
      withActor(pool, req.actorId, 'read', (c) =>
        readProjectConversationPage(
          c,
          req.params.projectId,
          req.params.conversationId,
          req.query.before ?? null,
          sourceBoundWork,
        ),
      ),
  )
}

/** Start a conversation as a writer and read the receipt in the same transaction. */
function startRoute(app: FastifyInstance, { pool, simulateAsk = false, finchReply }: ConversationRouteOptions): void {
  app.post<{ Params: { projectId: string }; Headers: { 'idempotency-key': string }; Body: ConversationStart }>(
    '/api/v1/projects/:projectId/conversations',
    {
      schema: {
        params: projectParams,
        headers: idempotencyHeader,
        body: { $ref: 'ConversationStart#' },
        response: { 202: { $ref: 'ConversationStarted#' } },
      },
    },
    async (req, reply) => {
      if (finchReply?.projectId === req.params.projectId && req.body.askSophia) refuseFinchReply()
      if (req.headers['x-sophia-simulation-selection'] !== undefined || (simulateAsk && req.body.askSophia))
        throw new DomainError('invalid_state', 'Open a saved conversation to ask with a simulated binding')
      const started = await withActor(pool, req.actorId, 'write', async (c): Promise<ConversationStarted> => {
        const r = await startConversation(
          c,
          req.params.projectId,
          req.headers['idempotency-key'],
          req.body,
          await nameActor(c, namesOf(req)),
        )
        const conversation = await readConversationSummary(c, r.conversationId)
        const receipt = await written(c, r)
        // Where this receipt is current: read last, under the project lock the start holds until commit.
        return { conversation, ...receipt, cursor: await readFeedPosition(c, req.params.projectId) }
      })
      return reply.status(202).send(started)
    },
  )
}

/** Continue a conversation as a writer and read the receipt in the same transaction. */
function sendRoute(app: FastifyInstance, { pool, simulateAsk = false, finchReply }: ConversationRouteOptions): void {
  app.post<{ Params: { conversationId: string }; Headers: { 'idempotency-key': string }; Body: ConversationSend }>(
    '/api/v1/conversations/:conversationId/messages',
    {
      schema: {
        params: conversationParams,
        headers: idempotencyHeader,
        body: { $ref: 'ConversationSend#' },
        response: { 202: { $ref: 'ConversationMessageSent#' } },
      },
    },
    async (req, reply) => {
      const sent = await withActor(pool, req.actorId, 'write', async (c) => {
        const { conversationId } = req.params
        const scoped =
          finchReply &&
          req.body.askSophia &&
          (await requireFinchReplyAddress(c, finchReply, req.actorId, req.actorAnonymous, conversationId))
        if (scoped && req.headers['x-sophia-simulation-selection'] !== undefined)
          throw new DomainError('invalid_state', 'The simulated Ask is unavailable here')
        const name = await nameActor(c, namesOf(req))
        const receipt = scoped
          ? await sendFinchWorkReply(c, conversationId, req.headers['idempotency-key'], req.body.text, name)
          : await savedWorkSend(c, req, name, simulateAsk)
        return written(c, receipt)
      })
      return reply.status(202).send(sent)
    },
  )
}

/** Check an unanswered scoped Finch send without admitting a message on a receipt miss. */
function finchReceiptRoute(app: FastifyInstance, { pool, finchReply }: ConversationRouteOptions): void {
  app.post<{ Params: { conversationId: string }; Headers: { 'idempotency-key': string }; Body: ConversationSend }>(
    '/api/v1/conversations/:conversationId/messages/receipt',
    {
      schema: {
        params: conversationParams,
        headers: idempotencyHeader,
        body: { $ref: 'ConversationSend#' },
        response: { 200: { $ref: 'ConversationMessageSent#' } },
      },
    },
    async (req, reply) => {
      void reply.header('cache-control', 'private, no-store')
      const { conversationId } = req.params
      if (!finchReply || !req.body.askSophia || req.headers['x-sophia-simulation-selection'] !== undefined)
        refuseFinchReply()
      return withActor(pool, req.actorId, 'write', async (c) => {
        if (!(await requireFinchReplyAddress(c, finchReply, req.actorId, req.actorAnonymous, conversationId)))
          refuseFinchReply()
        return written(c, await recoverFinchWorkReply(c, conversationId, req.headers['idempotency-key'], req.body.text))
      })
    },
  )
}

/** Withdrawal (an author their own, an admin any) and erasure (admins): never switched off. */
function removalRoutes(app: FastifyInstance, { pool }: { pool: pg.Pool }): void {
  app.post<{ Params: { conversationId: string; messageId: string }; Headers: { 'idempotency-key': string } }>(
    '/api/v1/conversations/:conversationId/messages/:messageId/withdrawal',
    {
      schema: {
        params: messageParams,
        headers: idempotencyHeader,
        response: { 202: { $ref: 'ConversationWithdrawal#' } },
      },
    },
    async (req, reply) => {
      const { conversationId, messageId } = req.params
      const withdrawn = await withActor(pool, req.actorId, 'write', async (c): Promise<ConversationWithdrawal> => {
        await withdrawConversationMessage(c, conversationId, messageId, req.headers['idempotency-key'])
        return { conversationId, message: await readConversationMessage(c, messageId) }
      })
      return reply.status(202).send(withdrawn)
    },
  )

  app.post<{ Params: { conversationId: string }; Headers: { 'idempotency-key': string } }>(
    '/api/v1/conversations/:conversationId/erasure',
    {
      schema: {
        params: conversationParams,
        headers: idempotencyHeader,
        response: { 202: { $ref: 'ConversationErasure#' } },
      },
    },
    async (req, reply) => {
      const { conversationId } = req.params
      await withActor(pool, req.actorId, 'write', (c) =>
        eraseConversation(c, conversationId, req.headers['idempotency-key']),
      )
      return reply.status(202).send({ conversationId, erased: true })
    },
  )
}
