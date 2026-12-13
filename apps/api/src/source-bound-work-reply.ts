// Local deterministic Work settlement with separately opted-in, bounded Contents transports.
import { isDeepStrictEqual } from 'node:util'
import type pg from 'pg'
import type { FastifyInstance } from 'fastify'
import type { WorkSourceExcerpt } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { UUID_PATTERN } from './routes/schemas.ts'
import {
  finishSourceBoundWork,
  listReportSources,
  lockWorkGitHubConnection,
  markSourceBoundRead,
  prepareKnowledgeOnlyWork,
  prepareSourceBoundWork,
  readConversationMessage,
  readWorkCodeReceipt,
  withActor,
  type SourceBoundResult,
  type SyntheticWorkMode,
} from '@sophia/persistence'
import { resolveMarkdownPassage } from '@sophia/report'
import { answerSelectedWorkflow, isSyntheticReportQuestion } from './source-bound-work-simulated-answer.ts'
import { createSyntheticGitHubSource, syntheticGitHubTarget, type GitHubSourceRead } from './synthetic-github-source.ts'
import {
  isPinnedGitHubContentsSource,
  publicContentsProvider,
  type GitHubContentsPurpose,
  type ProjectGitHubContents,
} from './project-github-contents.ts'

export const SOURCE_BOUND_WORK_SCHEMA = `SELECT
  to_regprocedure('sophia.prepare_source_bound_work(uuid,text,text)') IS NOT NULL
  AND to_regprocedure('sophia.read_source_bound_work(uuid,uuid)') IS NOT NULL
  AND to_regprocedure('sophia.prepare_knowledge_only_work(uuid)') IS NOT NULL
  AND to_regprocedure('sophia.finish_source_bound_work(uuid,text,text,jsonb)') IS NOT NULL AS ok`

export const PROJECT_GITHUB_CONTENTS_SCHEMA = `SELECT
  to_regprocedure('sophia.prepare_source_bound_work(uuid,text,text,boolean)') IS NOT NULL
  AND to_regprocedure('sophia.lock_work_github_connection(uuid,uuid)') IS NOT NULL AS ok`

export const PUBLIC_GITHUB_CONTENTS_SCHEMA = `SELECT
  to_regprocedure('sophia.prepare_source_bound_work(uuid,text,text,text)') IS NOT NULL
  AND to_regprocedure('sophia.lock_work_github_connection(uuid,uuid)') IS NOT NULL AS ok`

export const contentsSchema = (contents: ProjectGitHubContents) =>
  contents.provider === publicContentsProvider ? PUBLIC_GITHUB_CONTENTS_SCHEMA : PROJECT_GITHUB_CONTENTS_SCHEMA

interface WorkSend {
  actorId: string
  inputId: string
  messageId: string
  conversationId: string
}

type Prepared = Extract<NonNullable<Awaited<ReturnType<typeof prepareSourceBoundWork>>>, { status: 'ready' }>

const SUPPORTED_EXPLANATION = [
  ['Studio submits an authenticated report request to the API.', 'Studio sends an authenticated request to the API.'],
  [
    'The API validates the project and queues a render job for the immutable report version.',
    'The API validates the project and queues a job for that report version.',
  ],
  [
    'A render worker produces the PDF and records the rendition for that version.',
    'The worker renders the PDF and records its rendition.',
  ],
  ['Studio shows the recorded rendition for that same version.', 'Studio displays the rendition for the same version.'],
] as const

/** Only recognized statements in the fixture become claims. Other text is inert, including the line used in P5. */
export function syntheticWorkExplanation(excerpt: string): string | null {
  const lines = excerpt.split('\n').map((line) => line.replace(/^\/\/ /, ''))
  if (!SUPPORTED_EXPLANATION.every(([supported]) => lines.includes(supported))) return null
  return SUPPORTED_EXPLANATION.map(([, explanation]) => explanation).join(' ')
}

function contentsWorkExplanation(excerpt: string): string | null {
  const lines = excerpt.split('\n').map((line) => line.trim())
  if (
    !lines.includes('export const requestRendition = (') ||
    !lines.includes('): Promise<ResearchRendition> =>') ||
    !lines.includes(
      'callApi(`/api/v1/projects/${projectId}/native-tasks/${taskId}/rendition`, { token, key }, parseResearchRendition)',
    )
  )
    return null
  return 'Studio’s requestRendition calls the rendition route with the project ID and native task ID in the path. It passes the token and idempotency key to the API client.'
}

function answer(
  knowledge: Prepared['knowledge'],
  passage: string,
  code: GitHubSourceRead,
  provider?: ProjectGitHubContents['provider'],
): SourceBoundResult {
  if (code.status === 'denied') return { status: 'denied' }
  if (code.status === 'unavailable') {
    // The public pilot has already consumed its only retrieval slot. Its audit retains the transport cause.
    const retryable =
      provider !== publicContentsProvider && (code.reason === 'timeout' || code.reason === 'rate_limited')
    return { status: retryable ? 'retryable' : 'source_unavailable' }
  }
  const explanation =
    code.receipt.provider === 'synthetic_github_v1'
      ? syntheticWorkExplanation(code.excerpt)
      : contentsWorkExplanation(code.excerpt)
  if (!explanation) return { status: 'source_unavailable' }
  const quote = passage.replaceAll(/([\\`*_[\]<>])/g, '\\$1')
  return {
    status: 'answered',
    body: `The selected Knowledge passage says “${quote}”.\n\n${explanation} The source is commit \`${code.receipt.commitSha}\`.`,
    receipts: { version: 1, knowledge, github: code.receipt },
  }
}

async function fromSources(
  client: pg.PoolClient,
  send: WorkSend,
  prepared: Prepared,
  contents?: ProjectGitHubContents,
): Promise<SourceBoundResult> {
  const { projectId, knowledge, markdown, mode } = prepared
  const { actorId, inputId } = send
  const cited = await listReportSources(client, knowledge.artifactId, knowledge.artifactVersionId)
  const passage = resolveMarkdownPassage(
    markdown,
    knowledge.locator,
    cited.sources.map(({ sourceId }) => sourceId),
  )
  if (!passage) return { status: 'source_changed' }
  if (Buffer.byteLength(passage, 'utf8') > 2048) return { status: 'source_unavailable' }
  if (mode === 'knowledge_only') {
    const question = await admittedQuestion(client, send)
    await markSourceBoundRead(client, inputId)
    const body = answerSelectedWorkflow(question, passage)
    return body
      ? { status: 'answered', body, receipts: { version: 1, knowledge } }
      : { status: 'insufficient_evidence' }
  }
  if (prepared.github) {
    if (contents?.provider !== prepared.github.provider || !isPinnedGitHubContentsSource(prepared.github))
      return { status: 'denied' }
    await markSourceBoundRead(client, inputId)
    const code = await contents.read(prepared.github, {
      kind: 'retrieval',
      projectId,
      actorId,
      inputId,
      conversationId: send.conversationId,
    })
    return answer(knowledge, passage, code, contents.provider)
  }
  return fromSyntheticReport(client, send, { projectId, knowledge, mode }, passage)
}

async function fromSyntheticReport(
  client: pg.PoolClient,
  send: WorkSend,
  { projectId, knowledge, mode }: Pick<Prepared, 'projectId' | 'knowledge'> & { mode: SyntheticWorkMode },
  passage: string,
): Promise<SourceBoundResult> {
  const { actorId, inputId } = send
  if (!isSyntheticReportQuestion(await admittedQuestion(client, send), passage))
    return { status: 'insufficient_evidence' }
  const { repositoryId, commitSha, path } = syntheticGitHubTarget
  const scope = { projectId, actorId }
  const failure = mode === 'normal' || mode === 'instruction' ? undefined : mode
  const read = createSyntheticGitHubSource(() => Promise.resolve({ ...scope, repositoryId, commitSha }), failure)
  await markSourceBoundRead(client, inputId)
  const code = await read(scope, {
    repositoryId,
    commitSha,
    path,
    startLine: 2,
    endLine: mode === 'instruction' ? 6 : 5,
  })
  return answer(knowledge, passage, code)
}

async function admittedQuestion(client: pg.PoolClient, send: WorkSend): Promise<string> {
  const saved = await readConversationMessage(client, send.messageId)
  if (saved.author !== 'member' || saved.actorId !== send.actorId || saved.withdrawn || !saved.text)
    throw new DomainError('forbidden', 'Work question unavailable')
  return saved.text
}

export async function settleSourceBoundWork(
  client: pg.PoolClient,
  send: WorkSend,
  contents?: ProjectGitHubContents,
  simulationSelection?: string,
): Promise<void> {
  const { repositoryId, commitSha } = syntheticGitHubTarget
  const knowledgeOnly = contents ? null : await prepareKnowledgeOnlyWork(client, send.inputId, simulationSelection)
  const prepared =
    simulationSelection === undefined
      ? (knowledgeOnly ??
        (await prepareSourceBoundWork(client, send.inputId, repositoryId, commitSha, contents?.provider)))
      : knowledgeOnly
  if (!prepared) return
  const result = prepared.status === 'ready' ? await fromSources(client, send, prepared, contents) : prepared
  await finishSourceBoundWork(client, send.inputId, result)
}

async function reopenContents(
  client: pg.PoolClient,
  github: WorkSourceExcerpt['github'],
  purpose: Extract<GitHubContentsPurpose, { kind: 'reopen' }>,
  contents?: ProjectGitHubContents,
): Promise<WorkSourceExcerpt> {
  const { projectId, conversationId, answerId } = purpose
  if (!contents || !github.connectionId || contents.provider !== github.provider)
    throw new DomainError('not_found', 'Work source unavailable')
  const source = await lockWorkGitHubConnection(client, projectId, github.connectionId)
  if (source?.provider !== github.provider || !(await readWorkCodeReceipt(client, conversationId, answerId)))
    throw new DomainError('not_found', 'Work source unavailable')
  const read = await contents.read(source, purpose)
  if (
    read.status !== 'verified' ||
    !isDeepStrictEqual({ ...read.receipt, fetchedAt: github.fetchedAt }, github) ||
    !(await readWorkCodeReceipt(client, conversationId, answerId))
  )
    throw new DomainError('not_found', 'Work source unavailable')
  return { github, excerpt: read.excerpt }
}

async function reopenWorkCode(
  client: pg.PoolClient,
  actorId: string,
  conversationId: string,
  answerId: string,
  contents?: ProjectGitHubContents,
): Promise<WorkSourceExcerpt> {
  const stored = await readWorkCodeReceipt(client, conversationId, answerId)
  if (!stored) throw new DomainError('not_found', 'Work source unavailable')
  const { github, projectId } = stored
  if (github.provider !== 'synthetic_github_v1') {
    return reopenContents(
      client,
      github,
      { kind: 'reopen', projectId, actorId, conversationId, answerId, initialFetchedAt: github.fetchedAt },
      contents,
    )
  }
  const { repositoryId, commitSha } = syntheticGitHubTarget
  const scope = { projectId, actorId }
  const read = createSyntheticGitHubSource(() => Promise.resolve({ ...scope, repositoryId, commitSha }))
  const result = await read(scope, github)
  if (result.status !== 'verified' || result.receipt.permalink !== github.permalink)
    throw new DomainError('not_found', 'Work source unavailable')
  return { github, excerpt: result.excerpt }
}

/** Freshly open pinned code without incrementing the initial Work retrieval count. */
export function sourceBoundWorkReadRoute(app: FastifyInstance, pool: pg.Pool, contents?: ProjectGitHubContents): void {
  app.get<{ Params: { conversationId: string; answerId: string } }>(
    '/api/v1/conversations/:conversationId/messages/:answerId/source-excerpt',
    {
      schema: {
        params: {
          type: 'object',
          additionalProperties: false,
          required: ['conversationId', 'answerId'],
          properties: {
            conversationId: { type: 'string', pattern: UUID_PATTERN },
            answerId: { type: 'string', pattern: UUID_PATTERN },
          },
        },
        response: { 200: { $ref: 'WorkSourceExcerpt#' } },
      },
    },
    async (request, reply) => {
      void reply.header('cache-control', 'no-store')
      return withActor(pool, request.actorId, contents ? 'write' : 'read', (client) =>
        reopenWorkCode(client, request.actorId, request.params.conversationId, request.params.answerId, contents),
      )
    },
  )
}
