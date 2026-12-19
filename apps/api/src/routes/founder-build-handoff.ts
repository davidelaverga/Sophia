import type {
  FounderBuildBindingRequest,
  FounderBuildExportRequest,
  FounderBuildFullVerificationRequest,
  FounderBuildPrepareTransferRequest,
  FounderBuildReturnRequest,
  FounderBuildSourceVerificationRequest,
  FounderBuildTransferFileRole,
  FounderBuildTransferReturnRequest,
  FounderBuildVerificationRequest,
} from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import {
  bindFounderBuildRepository,
  prepareFounderBuildExport,
  prepareFounderBuildTransfer,
  readFounderBuildBindingEntry,
  readFounderBuildCurrentTransfer,
  readFounderBuildDestination,
  readFounderBuildExport,
  readFounderBuildExportFile,
  readFounderBuildFullReview,
  readFounderBuildFullVerification,
  readFounderBuildSourceDestination,
  readFounderBuildTransfer,
  readFounderBuildTransferBundle,
  readFounderBuildTransferFile,
  recordFounderBuildReturn,
  recordFounderBuildFullReview,
  recordFounderBuildSourceVerification,
  recordFounderBuildTransferReturn,
  recordFounderBuildVerification,
  readFounderBuildVerification,
  withActor,
  type FounderBuildScope,
} from '@sophia/persistence'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type pg from 'pg'
import type { ByteStore } from '../byte-store.ts'
import { readRetainedPrototype } from '../retained-prototype.ts'
import { idempotencyHeader, UUID_PATTERN } from './schemas.ts'

export const FOUNDER_BUILD_SCHEMA = `SELECT
  to_regprocedure('sophia.read_founder_build(uuid,uuid,uuid,text,uuid,uuid)') IS NOT NULL
  AND to_regprocedure('sophia.write_founder_build(uuid,uuid,uuid,text,text,jsonb)') IS NOT NULL
  AND to_regclass('sophia.founder_build_grants') IS NOT NULL
  AS ok`

const base = '/api/v1/projects/:projectId/explore/sessions/:sessionId/handoff/:approvalId'
export const fullBuildReviewPath = `${base}/transfers/:transferId/returns/:returnId/verification`
const params = (...additional: string[]) => {
  const names = ['projectId', 'sessionId', 'approvalId', ...additional]
  return {
    type: 'object',
    additionalProperties: false,
    required: names,
    properties: Object.fromEntries(names.map((name) => [name, { type: 'string', pattern: UUID_PATTERN }])),
  }
}
const ref = (schema: string) => ({ $ref: `${schema}#` })
const write = (body: string, result: string) => ({
  params: params(),
  headers: idempotencyHeader,
  body: ref(body),
  response: { 200: ref(result) },
})
const verificationRead = {
  params: params(),
  querystring: {
    type: 'object',
    additionalProperties: false,
    required: ['returnId'],
    properties: { returnId: { type: 'string', pattern: UUID_PATTERN } },
  },
  response: { 200: ref('FounderBuildVerificationAccess') },
}
type Headers = { 'idempotency-key': string }
type ExportPath = FounderBuildScope & { exportId: string }
type FilePath = ExportPath & { fileId: string }
type TransferPath = FounderBuildScope & { transferId: string }
type FullReviewPath = TransferPath & { returnId: string }
type TransferFilePath = TransferPath & { role: FounderBuildTransferFileRole }

interface Deps {
  pool: pg.Pool
  store: ByteStore | null
}

function noStore(reply: FastifyReply): void {
  reply.header('cache-control', 'private, no-store')
}

function registerWrites(app: FastifyInstance, { pool, store }: Deps): void {
  app.post<{ Params: FounderBuildScope; Headers: Headers; Body: FounderBuildBindingRequest }>(
    `${base}/repository-binding`,
    { schema: write('FounderBuildBindingRequest', 'FounderBuildBinding') },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'write', (c) =>
        bindFounderBuildRepository(c, req.params, req.headers['idempotency-key'], req.body),
      )
    },
  )
  app.post<{ Params: FounderBuildScope; Headers: Headers; Body: FounderBuildExportRequest }>(
    `${base}/exports`,
    { schema: write('FounderBuildExportRequest', 'FounderBuildExport') },
    async (req, reply) => {
      noStore(reply)
      const entry = await withActor(pool, req.actorId, 'read', (c) =>
        readFounderBuildBindingEntry(c, req.params, req.body.bindingId),
      )
      // Verify actual storage availability first; the write then rechecks the scoped approval, binding and sources.
      await readRetainedPrototype(entry, store)
      return withActor(pool, req.actorId, 'write', (c) =>
        prepareFounderBuildExport(c, req.params, req.headers['idempotency-key'], req.body),
      )
    },
  )
  app.post<{ Params: FounderBuildScope; Headers: Headers; Body: FounderBuildReturnRequest }>(
    `${base}/returns`,
    { schema: write('FounderBuildReturnRequest', 'FounderBuildReturn') },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'write', (c) =>
        recordFounderBuildReturn(c, req.params, req.headers['idempotency-key'], req.body),
      )
    },
  )
}

function registerReads(app: FastifyInstance, { pool, store }: Deps): void {
  app.get<{ Params: FounderBuildScope }>(
    `${base}/destination`,
    { schema: { params: params(), response: { 200: ref('FounderBuildDestination') } } },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'read', (c) => readFounderBuildDestination(c, req.params))
    },
  )
  app.get<{ Params: FounderBuildScope }>(
    `${base}/destination/source-evidence`,
    { schema: { params: params(), response: { 200: ref('FounderBuildSourceDestination') } } },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'read', (c) => readFounderBuildSourceDestination(c, req.params))
    },
  )
  app.get<{ Params: ExportPath }>(
    `${base}/exports/:exportId/manifest`,
    { schema: { params: params('exportId'), response: { 200: ref('FounderBuildExport') } } },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'read', (c) => readFounderBuildExport(c, req.params, req.params.exportId))
    },
  )
  app.get<{ Params: FilePath }>(
    `${base}/exports/:exportId/files/:fileId`,
    { schema: { params: params('exportId', 'fileId') } },
    async (req, reply) => {
      noStore(reply)
      const { exportId, fileId } = req.params
      const read = () =>
        withActor(pool, req.actorId, 'read', (c) => readFounderBuildExportFile(c, req.params, exportId, fileId))
      const entry = await read()
      const bytes = await readRetainedPrototype(entry, store)
      if (entry.text === null) await read()
      return reply
        .type('text/plain; charset=utf-8')
        .headers({
          'content-disposition': 'attachment; filename="index.html"',
          'content-length': bytes.byteLength,
          'x-content-type-options': 'nosniff',
          'content-security-policy': "sandbox; default-src 'none'",
        })
        .send(Buffer.from(bytes))
    },
  )
}

function registerVerifications(app: FastifyInstance, pool: pg.Pool): void {
  app.get<{ Params: FounderBuildScope; Querystring: { returnId: string } }>(
    `${base}/verifications`,
    { schema: verificationRead },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'read', (c) =>
        readFounderBuildVerification(c, req.params, req.query.returnId),
      )
    },
  )
  app.post<{ Params: FounderBuildScope; Headers: Headers; Body: FounderBuildVerificationRequest }>(
    `${base}/verifications`,
    { schema: write('FounderBuildVerificationRequest', 'FounderBuildVerification') },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'write', (c) =>
        recordFounderBuildVerification(c, req.params, req.headers['idempotency-key'], req.body),
      )
    },
  )
  app.get<{ Params: FounderBuildScope; Querystring: { returnId: string } }>(
    `${base}/verifications/source-evidence`,
    { schema: verificationRead },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'read', (c) =>
        readFounderBuildVerification(c, req.params, req.query.returnId, true),
      )
    },
  )
  app.post<{ Params: FounderBuildScope; Headers: Headers; Body: FounderBuildSourceVerificationRequest }>(
    `${base}/verifications/source-evidence`,
    { schema: write('FounderBuildSourceVerificationRequest', 'FounderBuildSourceVerificationReceipt') },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'write', (c) =>
        recordFounderBuildSourceVerification(c, req.params, req.headers['idempotency-key'], req.body),
      )
    },
  )
}

function downloadTransfer(reply: FastifyReply, text: string, fileName: string) {
  return reply
    .type('text/plain; charset=utf-8')
    .headers({
      'content-disposition': `attachment; filename="${fileName}"`,
      'x-content-type-options': 'nosniff',
      'content-security-policy': "sandbox; default-src 'none'",
    })
    .send(Buffer.from(text, 'utf8'))
}

// Accept advertises the caller's ability to validate the precision receipt before any transfer effect.
export function transferScope<T extends FounderBuildScope>(req: {
  params: T
  headers: { accept?: string | undefined }
}): T & { precisionTransfer: boolean } {
  return {
    ...req.params,
    precisionTransfer:
      req.headers.accept === 'application/json; profile=precision-build' ||
      req.headers.accept === 'text/plain; profile=precision-build',
  }
}

function registerTransferReads(app: FastifyInstance, pool: pg.Pool): void {
  app.get<{ Params: FounderBuildScope }>(
    `${base}/transfers`,
    { schema: { params: params(), response: { 200: ref('FounderBuildCurrentTransfer') } } },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'read', (c) => readFounderBuildCurrentTransfer(c, transferScope(req)))
    },
  )
  const transferPath = `${base}/transfers/:transferId`
  const transferParams = params('transferId')
  app.get<{ Params: TransferPath }>(
    transferPath,
    { schema: { params: transferParams, response: { 200: ref('FounderBuildTransferStatus') } } },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'read', (c) =>
        readFounderBuildTransfer(c, transferScope(req), req.params.transferId),
      )
    },
  )
  app.get<{ Params: TransferPath }>(
    `${transferPath}/bundle`,
    { schema: { params: transferParams } },
    async (req, reply) => {
      noStore(reply)
      const { text } = await withActor(pool, req.actorId, 'read', (c) =>
        readFounderBuildTransferBundle(c, transferScope(req), req.params.transferId),
      )
      return downloadTransfer(reply, text, 'sophia-build-transfer.json')
    },
  )
  const fileParams = params('transferId', 'role')
  app.get<{ Params: TransferFilePath }>(
    `${transferPath}/files/:role`,
    {
      schema: {
        params: { ...fileParams, properties: { ...fileParams.properties, role: ref('FounderBuildTransferFileRole') } },
      },
    },
    async (req, reply) => {
      noStore(reply)
      const { transferId, role } = req.params
      const { file, text } = await withActor(pool, req.actorId, 'read', (c) =>
        readFounderBuildTransferFile(c, transferScope(req), transferId, role),
      )
      if (
        !/^(source\.(html|json)|index\.html|behavior-contract\.json|test-vectors\.json|brief\.txt|build-brief\.txt)$/u.test(
          file.path,
        )
      ) {
        throw new DomainError('invalid_state', 'Invalid Build transfer filename')
      }
      return downloadTransfer(reply, text, file.path)
    },
  )
}

function registerTransferWrites(app: FastifyInstance, pool: pg.Pool): void {
  app.post<{ Params: FounderBuildScope; Headers: Headers; Body: FounderBuildPrepareTransferRequest }>(
    `${base}/transfers`,
    { schema: write('FounderBuildPrepareTransferRequest', 'FounderBuildTransferReceipt') },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'write', (c) =>
        prepareFounderBuildTransfer(c, transferScope(req), req.headers['idempotency-key'], req.body),
      )
    },
  )
  app.post<{ Params: TransferPath; Headers: Headers; Body: FounderBuildTransferReturnRequest }>(
    `${base}/transfers/:transferId/returns`,
    {
      schema: {
        ...write('FounderBuildTransferReturnRequest', 'FounderBuildTransferReturn'),
        params: params('transferId'),
      },
    },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'write', (c) =>
        recordFounderBuildTransferReturn(
          c,
          transferScope(req),
          req.params.transferId,
          req.headers['idempotency-key'],
          req.body,
        ),
      )
    },
  )
}

const reviewerWork = new WeakMap<FastifyRequest, string>()

export function bindFullBuildReviewWork(req: FastifyRequest, conversationId: string): void {
  reviewerWork.set(req, conversationId)
}

export async function buildWorkIsOpen(
  client: pg.PoolClient,
  projectId: string,
  conversationId: string,
): Promise<boolean> {
  const { rows } = await client.query<{ eligible: boolean }>(
    `SELECT EXISTS (
      SELECT FROM sophia.conversations AS work
      JOIN sophia.conversation_settings AS settings USING (project_id)
      JOIN sophia.projects AS project ON project.id = work.project_id
      WHERE work.project_id = $1 AND work.id = $2 AND work.state = 'open'
        AND settings.state = 'enabled' AND project.archived_at IS NULL
    ) AS eligible`,
    [projectId, conversationId],
  )
  return rows[0]?.eligible === true
}

async function requireBoundReviewWork(client: pg.PoolClient, req: FastifyRequest<{ Params: FullReviewPath }>) {
  const conversationId = reviewerWork.get(req)
  if (conversationId && !(await buildWorkIsOpen(client, req.params.projectId, conversationId)))
    throw new DomainError('forbidden', 'Creative Flow pilot unavailable')
}

async function writeFullReview(
  client: pg.PoolClient,
  req: FastifyRequest<{
    Params: FullReviewPath
    Headers: Headers
    Body: FounderBuildFullVerificationRequest
  }>,
) {
  const receipt = await recordFounderBuildFullReview(
    client,
    transferScope(req),
    req.headers['idempotency-key'],
    req.body,
  )
  // 0166 holds the project lock. Recheck Work after any wait for that lock and roll back the review if it closed.
  await requireBoundReviewWork(client, req)
  return receipt
}

function registerFullReviews(app: FastifyInstance, pool: pg.Pool): void {
  const transferPath = `${base}/transfers/:transferId`
  const reviewParams = params('transferId', 'returnId')
  app.get<{ Params: TransferPath }>(
    `${transferPath}/verification`,
    { schema: { params: params('transferId'), response: { 200: ref('FounderBuildFullVerificationStatus') } } },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'read', (c) =>
        readFounderBuildFullVerification(c, transferScope(req), req.params.transferId),
      )
    },
  )
  app.get<{ Params: FullReviewPath }>(
    fullBuildReviewPath,
    { schema: { params: reviewParams, response: { 200: ref('FounderBuildFullVerificationAccess') } } },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'read', async (c) => {
        // Work and the review target must share the reviewer's repeatable-read snapshot.
        await requireBoundReviewWork(c, req)
        return readFounderBuildFullReview(c, transferScope(req), req.params.transferId, req.params.returnId)
      })
    },
  )
  app.post<{ Params: FullReviewPath; Headers: Headers; Body: FounderBuildFullVerificationRequest }>(
    fullBuildReviewPath,
    {
      schema: {
        ...write('FounderBuildFullVerificationRequest', 'FounderBuildFullVerificationReceipt'),
        params: reviewParams,
      },
    },
    (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'write', (c) => writeFullReview(c, req))
    },
  )
}

export function founderBuildRoutes(app: FastifyInstance, deps: Deps): void {
  void app.register((scoped, _opts, done) => {
    scoped.setErrorHandler((err, req, reply) => {
      noStore(reply)
      if (!(err instanceof DomainError) || err.code !== 'not_found') throw err
      return reply.status(404).send({
        code: 'not_found',
        message: 'Founder Build target not found',
        retry: 'never',
        requestId: req.id,
      })
    })
    registerReads(scoped, deps)
    registerWrites(scoped, deps)
    registerVerifications(scoped, deps.pool)
    registerTransferReads(scoped, deps.pool)
    registerTransferWrites(scoped, deps.pool)
    registerFullReviews(scoped, deps.pool)
    done()
  })
}
