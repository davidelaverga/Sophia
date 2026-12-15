// The private runtime service (contract amendment A04): the Sophia side of the dsh control bridge's transport
// (packages/dsh-bundle/src/transport.ts). These routes answer one registered runtime instance, authenticated by
// its capability (app.ts), never a member. Every call reaches a sophia.runtime_* function that checks the
// capability, runtime unit and lease itself; this file only shapes HTTP around them.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type pg from 'pg'
import type {
  NativeInteractiveResultRequest,
  NativeInteractiveRevisionResultRequest,
  NativeInteractiveSettlementRequest,
  ResearchCaptureRequest,
  ResearchContextRequest,
  ResearchDraftRequest,
  ResearchRenderRequest,
  ResearchRenderResultRequest,
  ResearchReserveRequest,
  ResearchSettleRequest,
  ResearchSubmitRequest,
  RuntimeConversationClaimRequest,
  RuntimeConversationGoRequest,
  RuntimeConversationReserveRequest,
  RuntimeConversationSettleRequest,
  RuntimeConversationAcknowledgedRequest,
  RuntimeHello,
  RuntimeObservationBatch,
  RuntimeReady,
  RuntimeReceiptBatch,
} from '@sophia/contracts'
import {
  hasOnlyLocalPrototypeResources,
  parsePrototypeSourceDeclaration,
  prototypeEntrySha256,
  validatePrototypeSource,
} from '@sophia/design'
import { DomainError } from '@sophia/domain'
import {
  recordRuntimeObservations,
  recordRuntimeReady,
  recordRuntimeReceipts,
  runtimeConversationClaim,
  runtimeConversationGo,
  runtimeConversationReserve,
  runtimeConversationSettle,
  runtimeConversationAcknowledged,
  runtimeHello,
  runtimeNativeInteractiveContext,
  runtimeNativeInteractiveReserve,
  runtimeNativeInteractiveResult,
  runtimeNativeInteractiveRevisionResult,
  runtimeNativeInteractiveSettle,
  runtimePoll,
  runtimeResearchCapture,
  runtimeResearchContext,
  runtimeResearchDraft,
  runtimeResearchRender,
  runtimeResearchRenderResult,
  runtimeResearchReserve,
  runtimeResearchSettle,
  runtimeResearchSubmit,
  withService,
  type RuntimeCaller,
} from '@sophia/persistence'
import type { NotificationHub } from '../notification-hub.ts'
import { DESIGN_ROUTES } from './design.ts'
import { qualifyFinchPrecision } from './finch-precision-mapping.ts'

import {
  runtimeNativeSourcedExploreContext,
  runtimeNativeSourcedExploreResult,
  type NativeSourcedExploreResultRequest,
} from '../../../../packages/persistence/src/native-interactive.ts'
import { sourcedExploreInputSchema } from './sourced-explore-pair.ts'

/** The routes a runtime capability may call, and nothing else may: checked by exact route in app.ts. */
export const RUNTIME_ROUTES: ReadonlySet<string> = new Set([
  '/v1/runtime/hello',
  '/v1/runtime/commands',
  '/v1/runtime/receipts',
  '/v1/runtime/observations',
  '/v1/runtime/ready',
  '/v1/runtime/conversation/claim',
  '/v1/runtime/conversation/go',
  '/v1/runtime/conversation/reserve',
  '/v1/runtime/conversation/settle',
  '/v1/runtime/conversation/acknowledged',

  '/v1/runtime/native-interactive/context',
  '/v1/runtime/native-interactive/reserve',
  '/v1/runtime/native-interactive/settle',
  '/v1/runtime/native-interactive/result',
  '/v1/runtime/native-interactive/sourced-context',
  '/v1/runtime/native-interactive/sourced-result',
  '/v1/runtime/native-interactive/revision-result',
  '/v1/runtime/research/context',
  '/v1/runtime/research/reserve',
  '/v1/runtime/research/settle',
  '/v1/runtime/research/capture',
  '/v1/runtime/research/draft',
  '/v1/runtime/research/submit',
  '/v1/runtime/research/render',
  '/v1/runtime/research/render-result',
  ...DESIGN_ROUTES,
])

/** The transport headers every runtime call carries (A04). */
const runtimeHeaders = {
  type: 'object',
  properties: {
    'x-sophia-runtime-unit': { type: 'string', minLength: 1, maxLength: 160 },
    'x-sophia-bridge-instance': { type: 'string', minLength: 1, maxLength: 64 },
    'x-sophia-bridge-protocol': { type: 'string', enum: ['1'] },
  },
  required: ['x-sophia-runtime-unit', 'x-sophia-bridge-instance', 'x-sophia-bridge-protocol'],
} as const

/** Query values are strings on the wire and the API never coerces types: decimal digits, converted below. */
const pollQuery = {
  type: 'object',
  additionalProperties: false,
  properties: {
    after: { type: 'string', pattern: '^(0|[1-9][0-9]{0,15})$' },
    waitMs: { type: 'string', pattern: '^(0|[1-9][0-9]{0,4})$' },
  },
  required: ['after', 'waitMs'],
} as const

/** The cursor and wait as numbers: a safe integer cursor, a wait of at most 25 s (A04). */
function pollBounds(query: { after: string; waitMs: string }): { after: number; waitMs: number } {
  const after = Number(query.after)
  if (!Number.isSafeInteger(after)) throw new DomainError('invalid_request', 'after is not a safe integer')
  return { after, waitMs: Math.min(Number(query.waitMs), 25_000) }
}

/** Observation batches carry assistant text; receipts carry inspect summaries. Both stay bounded per item. */
const BATCH_BODY_LIMIT = 8 * 1024 * 1024
/** A research capture or draft carries up to 256 KiB of text, which JSON escaping can grow. */
const RESEARCH_BODY_LIMIT = 2 * 1024 * 1024

interface Deps {
  pool: pg.Pool
  hub: NotificationHub
}

/** The authenticated caller app.ts attached; a runtime route without one is a wiring error, not a request. */
function callerOf(req: FastifyRequest): RuntimeCaller {
  if (!req.runtimeCaller) throw new DomainError('runtime_capability_required', 'Runtime capability required')
  return req.runtimeCaller
}

/** An AbortSignal that fires when the client goes away, so a waiting poll ends with its connection. */
function closedSignal(req: FastifyRequest): AbortSignal {
  const controller = new AbortController()
  req.raw.once('close', () => controller.abort())
  return controller.signal
}

export function runtimeRoutes(app: FastifyInstance, { pool, hub }: Deps): void {
  app.post<{ Body: RuntimeHello }>(
    '/v1/runtime/hello',
    {
      schema: {
        headers: runtimeHeaders,
        body: { $ref: 'RuntimeHello#' },
        response: { 200: { $ref: 'RuntimeHelloReply#' } },
      },
    },
    async (req) => withService(pool, (c) => runtimeHello(c, callerOf(req), req.body)),
  )

  // Long poll: read, and when nothing is queued, listen for this runtime's notification, read again (a command
  // committed before the listening began), then wait for the notification or the timeout and read once more.
  // Listening before the second read means a command committed at any point wakes the wait at once.
  app.get<{ Querystring: { after: string; waitMs: string } }>(
    '/v1/runtime/commands',
    {
      schema: { headers: runtimeHeaders, querystring: pollQuery, response: { 200: { $ref: 'RuntimeCommandBatch#' } } },
    },
    async (req) => {
      const who = callerOf(req)
      const { after, waitMs } = pollBounds(req.query)
      const first = await withService(pool, (c) => runtimePoll(c, who, after))
      if (first.commands.length > 0 || waitMs === 0) return { commands: first.commands, cursor: first.cursor }
      const waiter = await hub.arm(first.runtimeId)
      try {
        let next = await withService(pool, (c) => runtimePoll(c, who, after))
        if (next.commands.length === 0) {
          await waiter.wait(waitMs, closedSignal(req))
          next = await withService(pool, (c) => runtimePoll(c, who, after))
        }
        return { commands: next.commands, cursor: next.cursor }
      } finally {
        waiter.cancel()
      }
    },
  )

  app.post<{ Body: RuntimeReceiptBatch }>(
    '/v1/runtime/receipts',
    { bodyLimit: BATCH_BODY_LIMIT, schema: { headers: runtimeHeaders, body: { $ref: 'RuntimeReceiptBatch#' } } },
    async (req, reply) => {
      await withService(pool, (c) => recordRuntimeReceipts(c, callerOf(req), req.body.receipts))
      return reply.status(204).send()
    },
  )

  app.post<{ Body: RuntimeObservationBatch }>(
    '/v1/runtime/observations',
    { bodyLimit: BATCH_BODY_LIMIT, schema: { headers: runtimeHeaders, body: { $ref: 'RuntimeObservationBatch#' } } },
    async (req, reply) => {
      await withService(pool, (c) => recordRuntimeObservations(c, callerOf(req), req.body.observations))
      return reply.status(204).send()
    },
  )

  app.post<{ Body: RuntimeReady }>(
    '/v1/runtime/ready',
    { schema: { headers: runtimeHeaders, body: { $ref: 'RuntimeReady#' } } },
    async (req, reply) => {
      await withService(pool, (c) => recordRuntimeReady(c, callerOf(req), req.body))
      return reply.status(204).send()
    },
  )
}

const runtimeToolShape = (body: string, response: string, bodyLimit = RESEARCH_BODY_LIMIT) => ({
  bodyLimit,
  schema: { headers: runtimeHeaders, body: { $ref: `${body}#` }, response: { 200: { $ref: `${response}#` } } },
})

function verifiedPrototypeResult({
  source,
  export: rendition,
  profile,
  componentIds,
  behaviorContract,
  testVectors,
}: NativeInteractiveResultRequest) {
  const declaration = parsePrototypeSourceDeclaration({ profile, componentIds, behaviorContract, testVectors })
  const sourceBytes = Buffer.from(source.text, 'utf8')
  const entryBytes = Buffer.from(rendition.text, 'utf8')
  if (
    !declaration ||
    !source.text.isWellFormed() ||
    !rendition.text.isWellFormed() ||
    prototypeEntrySha256(sourceBytes) !== source.sha256 ||
    prototypeEntrySha256(entryBytes) !== rendition.sha256 ||
    !validatePrototypeSource(sourceBytes, entryBytes, declaration)
  ) {
    throw new DomainError('invalid_request', 'Native prototype source, export or components failed validation')
  }
  return { sourceBytes, entryBytes }
}

/** Interactive context and accounting use the same scoped runtime authentication and wire bounds. */
export function nativeInteractiveRuntimeRoutes(app: FastifyInstance, pool: pg.Pool): void {
  const bodyLimit = 16 * 1024
  app.post<{ Body: ResearchContextRequest }>(
    '/v1/runtime/native-interactive/context',
    runtimeToolShape('ResearchContextRequest', 'NativeInteractiveContextReply', bodyLimit),
    async (req) => withService(pool, (c) => runtimeNativeInteractiveContext(c, callerOf(req), req.body)),
  )
  app.post<{ Body: ResearchReserveRequest }>(
    '/v1/runtime/native-interactive/reserve',
    runtimeToolShape('ResearchReserveRequest', 'ResearchReservation', bodyLimit),
    async (req) => withService(pool, (c) => runtimeNativeInteractiveReserve(c, callerOf(req), req.body)),
  )
  app.post<{ Body: NativeInteractiveSettlementRequest }>(
    '/v1/runtime/native-interactive/settle',
    runtimeToolShape('NativeInteractiveSettlementRequest', 'ResearchSettlement', bodyLimit),
    async (req) => withService(pool, (c) => runtimeNativeInteractiveSettle(c, callerOf(req), req.body)),
  )
  app.post<{ Body: NativeInteractiveResultRequest }>(
    '/v1/runtime/native-interactive/result',
    runtimeToolShape('NativeInteractiveResultRequest', 'NativeInteractiveResultReceipt', 6 * 1024 * 1024),
    async (req) => {
      const caller = callerOf(req)
      const { sourceBytes, entryBytes } = verifiedPrototypeResult(req.body)
      return withService(pool, (c) => runtimeNativeInteractiveResult(c, caller, req.body, sourceBytes, entryBytes))
    },
  )
  app.post<{ Body: NativeInteractiveRevisionResultRequest }>(
    '/v1/runtime/native-interactive/revision-result',
    runtimeToolShape(
      'NativeInteractiveRevisionResultRequest',
      'NativeInteractiveRevisionResultReceipt',
      6 * 1024 * 1024,
    ),
    async (req) => {
      const caller = callerOf(req)
      const verified = verifiedPrototypeResult(req.body)
      const { profile, source, componentIds } = req.body
      const mapping = profile === 'standalone-html-v1' ? qualifyFinchPrecision(source.text, componentIds) : null
      return withService(pool, (c) => runtimeNativeInteractiveRevisionResult(c, caller, req.body, verified, mapping))
    },
  )
}

export function nativeSourcedExploreRuntimeRoutes(app: FastifyInstance, pool: pg.Pool): void {
  app.post<{ Body: ResearchContextRequest }>(
    '/v1/runtime/native-interactive/sourced-context',
    { bodyLimit: 4096, schema: { headers: runtimeHeaders, body: { $ref: 'ResearchContextRequest#' } } },
    async (req, reply) => {
      reply.header('cache-control', 'private, no-store')
      return withService(pool, (c) => runtimeNativeSourcedExploreContext(c, callerOf(req), req.body))
    },
  )
  app.post<{ Body: NativeSourcedExploreResultRequest }>(
    '/v1/runtime/native-interactive/sourced-result',
    {
      bodyLimit: 10 * 1024 * 1024,
      schema: {
        headers: runtimeHeaders,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['a', 'b', 'research'],
          properties: {
            a: {
              type: 'object',
              additionalProperties: false,
              required: ['direction', 'entry', 'changeSummary'],
              properties: {
                direction: { $ref: 'NativeInteractiveResultDirection#' },
                entry: { $ref: 'NativeInteractiveResultFile#' },
                changeSummary: { type: 'string', minLength: 1, maxLength: 2000 },
              },
            },
            b: { $ref: 'NativeInteractiveResultRequest#' },
            research: sourcedExploreInputSchema,
          },
        },
        response: { 200: { $ref: 'NativeInteractiveResultReceipt#' } },
      },
    },
    async (req) => {
      const who = callerOf(req)
      const { a, b } = req.body
      const verified = verifiedPrototypeResult(b)
      const alternateBytes = Buffer.from(a.entry.text, 'utf8')
      if (
        !a.entry.text.isWellFormed() ||
        prototypeEntrySha256(alternateBytes) !== a.entry.sha256 ||
        !hasOnlyLocalPrototypeResources(alternateBytes)
      ) {
        throw new DomainError('invalid_request', 'Native A prototype failed validation')
      }
      return withService(pool, (c) =>
        runtimeNativeSourcedExploreResult(c, who, req.body, { ...verified, alternateBytes }),
      )
    },
  )
}

/** The research tools' operations (SMC-M03 S4, A11): authenticated like observations, then fenced in SQL. */
export function researchRoutes(app: FastifyInstance, pool: pg.Pool): void {
  app.post<{ Body: ResearchContextRequest }>(
    '/v1/runtime/research/context',
    runtimeToolShape('ResearchContextRequest', 'ResearchContextReply'),
    async (req) => withService(pool, (c) => runtimeResearchContext(c, callerOf(req), req.body)),
  )
  app.post<{ Body: ResearchReserveRequest }>(
    '/v1/runtime/research/reserve',
    runtimeToolShape('ResearchReserveRequest', 'ResearchReservation'),
    async (req) => withService(pool, (c) => runtimeResearchReserve(c, callerOf(req), req.body)),
  )
  app.post<{ Body: ResearchSettleRequest }>(
    '/v1/runtime/research/settle',
    runtimeToolShape('ResearchSettleRequest', 'ResearchSettlement'),
    async (req) => withService(pool, (c) => runtimeResearchSettle(c, callerOf(req), req.body)),
  )
  app.post<{ Body: ResearchCaptureRequest }>(
    '/v1/runtime/research/capture',
    runtimeToolShape('ResearchCaptureRequest', 'ResearchCapture'),
    async (req) => withService(pool, (c) => runtimeResearchCapture(c, callerOf(req), req.body)),
  )
  app.post<{ Body: ResearchDraftRequest }>(
    '/v1/runtime/research/draft',
    runtimeToolShape('ResearchDraftRequest', 'ResearchDraft'),
    async (req) => withService(pool, (c) => runtimeResearchDraft(c, callerOf(req), req.body)),
  )
  app.post<{ Body: ResearchSubmitRequest }>(
    '/v1/runtime/research/submit',
    runtimeToolShape('ResearchSubmitRequest', 'ResearchSubmission'),
    async (req) => withService(pool, (c) => runtimeResearchSubmit(c, callerOf(req), req.body)),
  )
  // The PDF (S5b, 0031): the API prints the draft with the report template inside the same transaction.
  app.post<{ Body: ResearchRenderRequest }>(
    '/v1/runtime/research/render',
    runtimeToolShape('ResearchRenderRequest', 'ResearchRender'),
    async (req) => withService(pool, (c) => runtimeResearchRender(c, callerOf(req), req.body)),
  )
  app.post<{ Body: ResearchRenderResultRequest }>(
    '/v1/runtime/research/render-result',
    runtimeToolShape('ResearchRenderResultRequest', 'ResearchRender'),
    async (req) => withService(pool, (c) => runtimeResearchRenderResult(c, callerOf(req), req.body)),
  )
}

/** CON reply-only service calls; each is authenticated/fenced again by its PostgreSQL entrypoint. */
export function conversationRuntimeRoutes(app: FastifyInstance, pool: pg.Pool): void {
  const shape = (body: string, response: string) => ({
    schema: { headers: runtimeHeaders, body: { $ref: `${body}#` }, response: { 200: { $ref: `${response}#` } } },
  })
  app.post<{ Body: RuntimeConversationClaimRequest }>(
    '/v1/runtime/conversation/claim',
    shape('RuntimeConversationClaimRequest', 'RuntimeConversationClaimReply'),
    async (req) => withService(pool, (c) => runtimeConversationClaim(c, callerOf(req), req.body)),
  )
  app.post<{ Body: RuntimeConversationGoRequest }>(
    '/v1/runtime/conversation/go',
    shape('RuntimeConversationGoRequest', 'RuntimeConversationGoReply'),
    async (req) => withService(pool, (c) => runtimeConversationGo(c, callerOf(req), req.body)),
  )
  app.post<{ Body: RuntimeConversationReserveRequest }>(
    '/v1/runtime/conversation/reserve',
    shape('RuntimeConversationReserveRequest', 'RuntimeConversationReservation'),
    async (req) => withService(pool, (c) => runtimeConversationReserve(c, callerOf(req), req.body)),
  )
  app.post<{ Body: RuntimeConversationSettleRequest }>(
    '/v1/runtime/conversation/settle',
    shape('RuntimeConversationSettleRequest', 'RuntimeConversationSettlement'),
    async (req) => withService(pool, (c) => runtimeConversationSettle(c, callerOf(req), req.body)),
  )
  app.post<{ Body: RuntimeConversationAcknowledgedRequest }>(
    '/v1/runtime/conversation/acknowledged',
    shape('RuntimeConversationAcknowledgedRequest', 'RuntimeConversationAcknowledgement'),
    async (req) => withService(pool, (c) => runtimeConversationAcknowledged(c, callerOf(req), req.body)),
  )
}
