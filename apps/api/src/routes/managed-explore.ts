import { createHash } from 'node:crypto'
import type {
  ManagedExploreApprovalRequest,
  ManagedExploreDirectionSelection,
  ManagedExploreFeedbackRequest,
  ManagedExplorePrecisionPatch,
  ManagedExplorePrecisionQuestionPreflight,
  ManagedExplorePrecisionQuestionPreflightRequest,
  ManagedExplorePrecisionSave,
  ManagedExplorePreviewRequest,
  ManagedExploreStartRequest,
  ManagedExploreTurnRequest,
} from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import {
  hasOnlyLocalPrototypeResources,
  parsePrototypeSourceDeclaration,
  validatePrototypeSource,
} from '@sophia/design'
import {
  admitManagedExploreTurn,
  approveManagedExploreVersion,
  issueManagedExplorePreview,
  readManagedExploreFeedback,
  recordManagedExploreFeedback,
  readManagedExploreEntry,
  readManagedExplorePrecision,
  saveManagedExplorePrecision,
  readManagedExploreSourcePackage,
  readManagedExploreHandoff,
  type ManagedExploreRetainedEntry,
  resolveManagedExplorePreviewEntry,
  readManagedExplorePreflight,
  readManagedExploreSession,
  readManagedExploreTurnReceipt,
  selectManagedExploreDirection,
  startManagedExplore,
  withActor,
  withoutActor,
} from '@sophia/persistence'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type pg from 'pg'
import type { ByteStore } from '../byte-store.ts'
import { withManagedExploreAccount, type ManagedExploreAccountConfig } from '../managed-explore-account.ts'
import {
  FIXED_PREVIEW_ENTRY,
  PREVIEW_CAPABILITY,
  PREVIEW_CAPABILITY_PATTERN,
  type PrototypePreviewTransport,
} from '../prototype-preview-transport.ts'
import { readRetainedPrototype } from '../retained-prototype.ts'
import { idempotencyHeader, projectParams, UUID_PATTERN } from './schemas.ts'

export const MANAGED_EXPLORE_SCHEMA = `SELECT
  EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('sophia.managed_explore_grants')
    AND conname='managed_explore_openai_agents_hard_spend_required' AND convalidated)
  AND to_regprocedure('sophia.read_managed_explore_preflight(uuid,uuid,bigint,boolean)') IS NOT NULL
  AND to_regprocedure('sophia.record_managed_explore_worker_readiness(text,text,text,bigint,uuid,boolean)') IS NOT NULL
  AND to_regprocedure('sophia.start_managed_explore(uuid,uuid,bigint,text,text)') IS NOT NULL
  AND to_regprocedure('sophia.read_managed_explore_session(uuid,uuid)') IS NOT NULL
  AND to_regprocedure('sophia.read_managed_explore_turn_receipt(uuid,uuid,text)') IS NOT NULL
  AND to_regprocedure('sophia.admit_managed_explore_turn(uuid,uuid,text,jsonb)') IS NOT NULL
  AND to_regprocedure('sophia.select_managed_explore_direction(uuid,uuid,text,uuid,bigint,bigint)') IS NOT NULL
  AND to_regprocedure('sophia.read_managed_explore_entry(uuid,uuid,uuid)') IS NOT NULL
  AND to_regprocedure('sophia.issue_managed_explore_preview(uuid,uuid,uuid,text,text,text)') IS NOT NULL
  AND to_regprocedure('sophia.resolve_managed_explore_preview(text)') IS NOT NULL
  AND to_regprocedure('sophia.mark_managed_explore_preview_served(text)') IS NOT NULL
  AND to_regprocedure('sophia.approve_managed_explore_version(uuid,uuid,text,uuid,text,bigint,text[])') IS NOT NULL
  AND to_regprocedure('sophia.read_managed_explore_handoff(uuid,uuid,uuid)') IS NOT NULL
  AS ok`

const base = '/api/v1/projects/:projectId/explore'
const uuid = { type: 'string', pattern: UUID_PATTERN } as const
const sessionParams = {
  ...projectParams,
  properties: { ...projectParams.properties, sessionId: uuid },
  required: [...projectParams.required, 'sessionId'],
} as const
const preflightQuery = {
  type: 'object',
  additionalProperties: false,
  properties: { seedEntryId: uuid, expectedSeedRevision: { type: 'string', pattern: '^[1-9][0-9]{0,15}$' } },
  required: ['seedEntryId', 'expectedSeedRevision'],
} as const
const schemaRef = (name: string) => ({ $ref: `${name}#` })
const write = (params: object, body: string, response: string | object, status = 202) => ({
  params,
  headers: idempotencyHeader,
  body: schemaRef(body),
  response: { [status]: typeof response === 'string' ? schemaRef(response) : response },
})

interface ProjectPath {
  projectId: string
}

interface SessionPath extends ProjectPath {
  sessionId: string
}

interface ExploreHeaders {
  'idempotency-key': string
}

interface Deps {
  pool: pg.Pool
  store: ByteStore | null
  admissions: boolean
  accountSnapshot?: ManagedExploreAccountConfig | undefined
  previewOrigin?: string
  previewTransport?: PrototypePreviewTransport | undefined
  studioOrigins?: readonly string[]
}

function noStore(reply: FastifyReply): void {
  reply.header('cache-control', 'private, no-store')
}

function requireAdmissions(admissions: boolean): void {
  if (!admissions) throw new DomainError('unavailable', 'Managed Explore is unavailable')
}

function admissionRoutes(app: FastifyInstance, { pool, admissions, accountSnapshot }: Deps): void {
  app.get<{ Params: ProjectPath; Querystring: { seedEntryId: string; expectedSeedRevision: string } }>(
    `${base}/preflight`,
    {
      schema: {
        params: projectParams,
        querystring: preflightQuery,
        response: { 200: schemaRef('ManagedExplorePreflight') },
      },
    },
    async (req, reply) => {
      noStore(reply)
      const { seedEntryId, expectedSeedRevision } = req.query
      const revision = Number(expectedSeedRevision)
      if (!Number.isSafeInteger(revision)) throw new DomainError('invalid_request', 'Invalid saved brief revision')
      const view = await withActor(pool, req.actorId, 'read', (c) =>
        readManagedExplorePreflight(c, req.params.projectId, seedEntryId, revision, admissions),
      )
      return withManagedExploreAccount(view, req.params.projectId, req.actorId, accountSnapshot)
    },
  )

  app.post<{ Params: ProjectPath; Headers: ExploreHeaders; Body: ManagedExploreStartRequest }>(
    `${base}/sessions`,
    { schema: write(projectParams, 'ManagedExploreStartRequest', 'ManagedExploreStartReceipt') },
    async (req, reply) => {
      noStore(reply)
      requireAdmissions(admissions)
      const result = await withActor(pool, req.actorId, 'write', (c) =>
        startManagedExplore(c, req.params.projectId, req.headers['idempotency-key'], req.body),
      )
      return reply.status(202).send(result)
    },
  )

  app.post<{ Params: SessionPath; Headers: ExploreHeaders; Body: ManagedExploreTurnRequest }>(
    `${base}/sessions/:sessionId/turns`,
    { schema: write(sessionParams, 'ManagedExploreTurnRequest', 'ManagedExploreTurnReceipt') },
    async (req, reply) => {
      noStore(reply)
      requireAdmissions(admissions)
      const { projectId, sessionId } = req.params
      const result = await withActor(pool, req.actorId, 'write', (c) =>
        admitManagedExploreTurn(c, projectId, sessionId, req.headers['idempotency-key'], req.body),
      )
      return reply.status(202).send(result)
    },
  )
}

export function managedExploreRoutes(app: FastifyInstance, deps: Deps): void {
  const preview = previewOrigin(deps.previewOrigin, deps.studioOrigins ?? [])
  if (deps.previewTransport === 'fixed-v1' && !preview)
    throw new Error('Fixed preview requires SOPHIA_MANAGED_EXPLORE_PREVIEW_ORIGIN')
  void app.register((scoped, _opts, done) => {
    scoped.setErrorHandler((err, req, reply) => {
      if (!(err instanceof DomainError) || err.code !== 'not_found') throw err
      return reply.status(404).send({
        code: 'not_found',
        message: 'Managed Explore target not found',
        retry: 'never',
        requestId: req.id,
      })
    })
    admissionRoutes(scoped, deps)
    sessionRoutes(scoped, deps)
    previewPermitRoutes(scoped, deps, preview)
    retentionRoutes(scoped, deps)
    feedbackRoutes(scoped, deps.pool)
    sourcePackageRoutes(scoped, deps.pool)
    precisionRoutes(scoped, deps.pool)
    precisionQuestionPreflightRoute(scoped, deps.pool)
    done()
  })
}

function sessionRoutes(app: FastifyInstance, { pool, accountSnapshot }: Deps): void {
  app.get<{ Params: SessionPath }>(
    `${base}/sessions/:sessionId`,
    { schema: { params: sessionParams, response: { 200: schemaRef('ManagedExploreSessionView') } } },
    async (req, reply) => {
      noStore(reply)
      const { projectId, sessionId } = req.params
      const view = await withActor(pool, req.actorId, 'read', (c) => readManagedExploreSession(c, projectId, sessionId))
      return 'funding' in view ? withManagedExploreAccount(view, projectId, req.actorId, accountSnapshot) : view
    },
  )

  app.get<{ Params: SessionPath; Headers: ExploreHeaders }>(
    `${base}/sessions/:sessionId/turn-receipt`,
    {
      schema: {
        params: sessionParams,
        headers: idempotencyHeader,
        response: { 200: schemaRef('ManagedExploreTurnReceipt') },
      },
    },
    async (req, reply) => {
      noStore(reply)
      const { projectId, sessionId } = req.params
      return withActor(pool, req.actorId, 'read', (c) =>
        readManagedExploreTurnReceipt(c, projectId, sessionId, req.headers['idempotency-key']),
      )
    },
  )

  app.post<{ Params: SessionPath; Headers: ExploreHeaders; Body: ManagedExploreDirectionSelection }>(
    `${base}/sessions/:sessionId/direction-selection`,
    { schema: write(sessionParams, 'ManagedExploreDirectionSelection', 'ManagedExploreRevision', 200) },
    async (req, reply) => {
      noStore(reply)
      const { projectId, sessionId } = req.params
      return withActor(pool, req.actorId, 'write', (c) =>
        selectManagedExploreDirection(c, projectId, sessionId, req.headers['idempotency-key'], req.body),
      )
    },
  )
}

function previewOrigin(value: string | undefined, studioOrigins: readonly string[]): URL | null {
  if (value === undefined) return null
  const url = new URL(value)
  if (
    url.protocol !== 'https:' ||
    url.origin !== value ||
    studioOrigins.some((origin) => new URL(origin).hostname === url.hostname)
  )
    throw new Error('Managed Explore preview requires a distinct HTTPS content origin')
  return url
}

const withTarget = (name: string) => ({
  ...sessionParams,
  properties: { ...sessionParams.properties, [name]: uuid },
  required: [...sessionParams.required, name],
})

const versionRoute = `${base}/sessions/:sessionId/versions/:versionId`
const versionParams = withTarget('versionId')
type VersionPath = SessionPath & { versionId: string }

function feedbackRoutes(app: FastifyInstance, pool: pg.Pool): void {
  app.post<{ Params: VersionPath; Headers: ExploreHeaders; Body: ManagedExploreFeedbackRequest }>(
    `${versionRoute}/feedback`,
    { schema: write(versionParams, 'ManagedExploreFeedbackRequest', 'ManagedExploreFeedback') },
    async (req, reply) => {
      noStore(reply)
      const result = await withActor(pool, req.actorId, 'write', (c) =>
        recordManagedExploreFeedback(c, req.params, req.headers['idempotency-key'], req.body),
      )
      return reply.status(202).send(result)
    },
  )
  app.get<{ Params: VersionPath; Querystring: { before?: string } }>(
    `${versionRoute}/feedback`,
    {
      schema: {
        params: versionParams,
        querystring: { type: 'object', additionalProperties: false, properties: { before: uuid } },
        response: { 200: schemaRef('ManagedExploreFeedbackList') },
      },
    },
    async (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'read', (c) => readManagedExploreFeedback(c, req.params, req.query.before))
    },
  )
}

type PreviewPermitRoute = {
  Params: VersionPath
  Headers: ExploreHeaders
  Body: ManagedExplorePreviewRequest
}

function previewPermitResponse(app: FastifyInstance, fixed: boolean, name: string) {
  if (!fixed) return name
  // Keep the legacy component closed. Only the opted-in serializer exposes the capability in the response body.
  const schema = app.getSchema(name)
  if (
    !schema ||
    typeof schema !== 'object' ||
    !('properties' in schema) ||
    typeof schema.properties !== 'object' ||
    schema.properties === null ||
    !('required' in schema) ||
    !Array.isArray(schema.required) ||
    !schema.required.every((field) => typeof field === 'string')
  ) {
    throw new Error('Missing preview permit response schema')
  }
  return {
    type: 'object',
    additionalProperties: false,
    properties: { ...schema.properties, capability: { type: 'string', pattern: PREVIEW_CAPABILITY_PATTERN } },
    required: [...schema.required, 'capability'],
  }
}

function previewPermitRoutes(app: FastifyInstance, { pool, store, previewTransport }: Deps, preview: URL | null): void {
  const fixed = previewTransport === 'fixed-v1'
  const authorize = async (req: FastifyRequest<PreviewPermitRoute>, reply: FastifyReply) => {
    noStore(reply)
    if (!preview || req.hostname.toLowerCase() === preview.hostname) {
      throw new DomainError('unavailable', 'Managed Explore preview is unavailable')
    }
    const { projectId, sessionId, versionId } = req.params
    const entry = await withActor(pool, req.actorId, 'read', (c) =>
      readManagedExploreEntry(c, projectId, sessionId, versionId),
    )
    await readRetainedEntry(entry, store)
    const { token, ...lease } = await withActor(pool, req.actorId, 'write', (c) =>
      issueManagedExplorePreview(c, req.params, req.headers['idempotency-key'], req.body),
    )
    if (fixed && !PREVIEW_CAPABILITY.test(token))
      throw new DomainError('unavailable', 'Managed Explore preview is unavailable')
    const path = fixed ? FIXED_PREVIEW_ENTRY : `/v1/previews/${token}/index.html`
    return { token, permit: { ...lease, url: new URL(path, preview).href, ...(fixed ? { capability: token } : {}) } }
  }

  app.post<PreviewPermitRoute>(
    `${versionRoute}/preview-permits`,
    {
      schema: write(
        versionParams,
        'ManagedExplorePreviewRequest',
        previewPermitResponse(app, fixed, 'ManagedExplorePreviewPermit'),
        200,
      ),
    },
    async (req, reply) => (await authorize(req, reply)).permit,
  )
  app.post<PreviewPermitRoute>(
    `${versionRoute}/feedback/preview-permits`,
    {
      schema: write(
        versionParams,
        'ManagedExplorePreviewRequest',
        previewPermitResponse(app, fixed, 'ManagedExploreFeedbackPreviewPermit'),
        200,
      ),
    },
    async (req, reply) => {
      const { token, permit } = await authorize(req, reply)
      // The digest identifies this permit without granting access to the content listener.
      const viewId = createHash('sha256').update(token, 'utf8').digest('hex')
      return { ...permit, viewId }
    },
  )
}

function retentionRoutes(app: FastifyInstance, { pool, store }: Deps): void {
  app.post<{ Params: SessionPath; Headers: ExploreHeaders; Body: ManagedExploreApprovalRequest }>(
    `${base}/sessions/:sessionId/approvals`,
    { schema: write(sessionParams, 'ManagedExploreApprovalRequest', 'ManagedExploreApproval', 200) },
    async (req, reply) => {
      noStore(reply)
      const { projectId, sessionId } = req.params
      const entry = await withActor(pool, req.actorId, 'read', (c) =>
        readManagedExploreEntry(c, projectId, sessionId, req.body.prototypeVersionId),
      )
      await readRetainedEntry(entry, store)
      return withActor(pool, req.actorId, 'write', (c) =>
        approveManagedExploreVersion(c, projectId, sessionId, req.headers['idempotency-key'], req.body),
      )
    },
  )
  app.get<{ Params: SessionPath & { approvalId: string } }>(
    `${base}/sessions/:sessionId/handoff/:approvalId`,
    { schema: { params: withTarget('approvalId'), response: { 200: schemaRef('ManagedExploreHandoff') } } },
    async (req, reply) => {
      noStore(reply)
      const { projectId, sessionId, approvalId } = req.params
      return withActor(pool, req.actorId, 'read', (c) => readManagedExploreHandoff(c, projectId, sessionId, approvalId))
    },
  )
}

function sourcePackageRoutes(app: FastifyInstance, pool: pg.Pool): void {
  const path = `${base}/sessions/:sessionId/versions/:versionId/source-package`
  const params = withTarget('versionId')
  app.get<{ Params: SessionPath & { versionId: string } }>(
    path,
    { schema: { params, response: { 200: schemaRef('ManagedExploreRetainedPackage') } } },
    async (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'read', (c) => readManagedExploreSourcePackage(c, req.params))
    },
  )
  app.get<{ Params: SessionPath & { versionId: string; fileId: string } }>(
    `${path}/files/:fileId`,
    {
      schema: {
        params: {
          ...params,
          properties: { ...params.properties, fileId: uuid },
          required: [...params.required, 'fileId'],
        },
        response: { 200: schemaRef('ManagedExploreSourcePackageContent') },
      },
    },
    async (req, reply) => {
      noStore(reply)
      void reply.header('x-content-type-options', 'nosniff')
      return withActor(pool, req.actorId, 'read', (c) =>
        readManagedExploreSourcePackage(c, req.params, req.params.fileId),
      )
    },
  )
}

function validatePrecisionText({ after }: ManagedExplorePrecisionPatch): void {
  if (!after.text.isWellFormed() || /\p{Cc}/u.test(after.text) || !after.text.trim()) {
    throw new DomainError('invalid_request', 'Enter one line of label text')
  }
}

function checkedPrecisionDraft({
  html,
  componentIds,
  behaviorContract,
  testVectors,
  ...change
}: Awaited<ReturnType<typeof readManagedExplorePrecision>>) {
  const declaration = parsePrototypeSourceDeclaration({
    profile: 'standalone-html-v1',
    componentIds,
    behaviorContract,
    testVectors,
  })
  const bytes = Buffer.from(html, 'utf8')
  if (
    !declaration ||
    createHash('sha256').update(bytes).digest('hex') !== change.entrySha256 ||
    !validatePrototypeSource(bytes, bytes, declaration)
  ) {
    throw new DomainError('invalid_state', 'The edited prototype did not meet checked source policy')
  }
  return { ...change, html }
}

const precisionParams = {
  ...versionParams,
  properties: { ...versionParams.properties, componentId: { const: 'explanation_label' } },
  required: [...versionParams.required, 'componentId'],
}
type PrecisionPath = VersionPath & { componentId: 'explanation_label' }
const precisionRoute = `${versionRoute}/precision-edit/:componentId`

type PrecisionQuestionProjection =
  ManagedExplorePrecisionQuestionPreflight | { state: 'stale'; target: 'view' | 'selection' } | null

const precisionQuestionReader = 'sophia.read_native_precision_question_preflight(uuid,uuid,uuid,text,uuid,jsonb,uuid)'

function precisionQuestionPreflightRoute(app: FastifyInstance, pool: pg.Pool): void {
  app.post<{ Params: PrecisionPath; Body: ManagedExplorePrecisionQuestionPreflightRequest }>(
    `${precisionRoute}/question-preflight`,
    {
      schema: {
        params: precisionParams,
        body: schemaRef('ManagedExplorePrecisionQuestionPreflightRequest'),
        response: { 200: schemaRef('ManagedExplorePrecisionQuestionPreflight') },
      },
    },
    async (req, reply) => {
      noStore(reply)
      const { projectId, sessionId, versionId } = req.params
      const { base: selectedBase, viewId, selectionRevision, resourceId } = req.body
      return withActor(pool, req.actorId, 'read', async (client) => {
        const { rows: schema } = await client.query<{ installed: boolean }>(
          'SELECT to_regprocedure($1) IS NOT NULL AS installed',
          [precisionQuestionReader],
        )
        if (!schema[0]?.installed)
          throw new DomainError('projection_unavailable', 'Precision question eligibility is unavailable')
        const { rows } = await client.query<{ result: PrecisionQuestionProjection }>(
          'SELECT sophia.read_native_precision_question_preflight($1,$2,$3,$4,$5,$6,$7) AS result',
          [projectId, sessionId, versionId, viewId, selectionRevision, selectedBase, resourceId ?? null],
        )
        const result = rows[0]?.result
        if (!result) throw new DomainError('not_found', 'Editable Explore component not found')
        if (result.state === 'stale') {
          const message =
            result.target === 'view' ? 'Open the exact B2 preview again' : 'Select the current B2 address again'
          throw new DomainError('stale_revision', message)
        }
        return result
      })
    },
  )
}

function precisionRoutes(app: FastifyInstance, pool: pg.Pool): void {
  app.get<{ Params: PrecisionPath }>(
    precisionRoute,
    { schema: { params: precisionParams, response: { 200: schemaRef('ManagedExplorePrecisionSelection') } } },
    async (req, reply) => {
      noStore(reply)
      return withActor(pool, req.actorId, 'read', (c) => readManagedExplorePrecision(c, req.params))
    },
  )
  app.post<{ Params: PrecisionPath; Body: ManagedExplorePrecisionPatch }>(
    `${precisionRoute}/preview`,
    {
      schema: {
        params: precisionParams,
        body: schemaRef('ManagedExplorePrecisionPatch'),
        response: { 200: schemaRef('ManagedExplorePrecisionDraft') },
      },
    },
    async (req, reply) => {
      noStore(reply)
      void reply.header('x-content-type-options', 'nosniff')
      validatePrecisionText(req.body)
      return withActor(pool, req.actorId, 'read', async (c) =>
        checkedPrecisionDraft(await readManagedExplorePrecision(c, req.params, req.body)),
      )
    },
  )
  app.post<{ Params: PrecisionPath; Headers: ExploreHeaders; Body: ManagedExplorePrecisionSave }>(
    `${precisionRoute}/save`,
    { schema: write(precisionParams, 'ManagedExplorePrecisionSave', 'ManagedExplorePrecisionReceipt', 200) },
    async (req, reply) => {
      noStore(reply)
      validatePrecisionText(req.body.patch)
      return withActor(pool, req.actorId, 'write', async (c) => {
        checkedPrecisionDraft(await readManagedExplorePrecision(c, req.params, req.body.patch, false))
        return saveManagedExplorePrecision(c, req.params, req.headers['idempotency-key'], req.body)
      })
    },
  )
}

async function readRetainedEntry(entry: ManagedExploreRetainedEntry, store: ByteStore | null): Promise<Uint8Array> {
  const bytes = await readRetainedPrototype(entry, store)
  if (!hasOnlyLocalPrototypeResources(bytes)) {
    throw new DomainError('invalid_state', 'The exact retained prototype did not meet preview policy')
  }
  return bytes
}

/** For a distinct content-origin server. No member bearer or arbitrary path enters this reader. */
export function managedExplorePreviewReader(pool: pg.Pool, store: ByteStore | null) {
  return async (token: string) => {
    const entry = await withoutActor(pool, (c) => resolveManagedExplorePreviewEntry(c, token))
    if (!entry) return null
    const { text, expiresAt, entrySha256, byteLength } = entry
    const bytes = await readRetainedEntry(entry, store)
    // Fetching the store may take time. Recheck current scope before passing its bytes to the content handler.
    if (text === null && !(await withoutActor(pool, (c) => resolveManagedExplorePreviewEntry(c, token)))) return null
    return { expiresAt, entrySha256, byteLength, bytes }
  }
}
