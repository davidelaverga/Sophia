// Local deterministic settlement. There is no runtime dispatch, provider reservation, tool call or network transport.
import type pg from 'pg'
import type { FastifyInstance } from 'fastify'
import type { WorkSourceExcerpt } from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { UUID_PATTERN } from './routes/schemas.ts'
import {
  finishSourceBoundWork,
  listReportSources,
  markSourceBoundRead,
  prepareSourceBoundWork,
  readWorkCodeReceipt,
  withActor,
  type SourceBoundResult,
} from '@sophia/persistence'
import { resolveMarkdownPassage } from '@sophia/report'
import { createSyntheticGitHubSource, syntheticGitHubTarget, type GitHubSourceRead } from './synthetic-github-source.ts'

export const SOURCE_BOUND_WORK_SCHEMA = `SELECT
  to_regprocedure('sophia.prepare_source_bound_work(uuid,text,text)') IS NOT NULL
  AND to_regprocedure('sophia.read_source_bound_work(uuid,uuid)') IS NOT NULL
  AND to_regprocedure('sophia.finish_source_bound_work(uuid,text,text,jsonb)') IS NOT NULL AS ok`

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

function answer(knowledge: Prepared['knowledge'], passage: string, code: GitHubSourceRead): SourceBoundResult {
  if (code.status === 'denied') return { status: 'denied' }
  if (code.status === 'unavailable')
    return { status: code.reason === 'timeout' || code.reason === 'rate_limited' ? 'retryable' : 'source_unavailable' }
  const explanation = syntheticWorkExplanation(code.excerpt)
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
  actorId: string,
  inputId: string,
  prepared: Prepared,
): Promise<SourceBoundResult> {
  const { projectId, knowledge, markdown, mode } = prepared
  const cited = await listReportSources(client, knowledge.artifactId, knowledge.artifactVersionId)
  const passage = resolveMarkdownPassage(
    markdown,
    knowledge.locator,
    cited.sources.map(({ sourceId }) => sourceId),
  )
  if (!passage) return { status: 'source_changed' }
  if (Buffer.byteLength(passage, 'utf8') > 2048) return { status: 'source_unavailable' }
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

export async function settleSourceBoundWork(client: pg.PoolClient, actorId: string, inputId: string): Promise<void> {
  const { repositoryId, commitSha } = syntheticGitHubTarget
  const prepared = await prepareSourceBoundWork(client, inputId, repositoryId, commitSha)
  if (!prepared) return
  const result = prepared.status === 'ready' ? await fromSources(client, actorId, inputId, prepared) : prepared
  await finishSourceBoundWork(client, inputId, result)
}

async function reopenWorkCode(
  client: pg.PoolClient,
  actorId: string,
  conversationId: string,
  answerId: string,
): Promise<WorkSourceExcerpt> {
  const stored = await readWorkCodeReceipt(client, conversationId, answerId)
  if (!stored) throw new DomainError('not_found', 'Work source unavailable')
  const { github, projectId } = stored
  const { repositoryId, commitSha } = syntheticGitHubTarget
  const scope = { projectId, actorId }
  const read = createSyntheticGitHubSource(() => Promise.resolve({ ...scope, repositoryId, commitSha }))
  const result = await read(scope, github)
  if (result.status !== 'verified' || result.receipt.permalink !== github.permalink)
    throw new DomainError('not_found', 'Work source unavailable')
  return { github, excerpt: result.excerpt }
}

/** An explicit fresh open of the pinned synthetic code. The GET leaves the original retrieval count untouched. */
export function sourceBoundWorkReadRoute(app: FastifyInstance, pool: pg.Pool): void {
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
      return withActor(pool, request.actorId, 'read', (client) =>
        reopenWorkCode(client, request.actorId, request.params.conversationId, request.params.answerId),
      )
    },
  )
}
