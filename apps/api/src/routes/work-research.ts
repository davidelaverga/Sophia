import type { FastifyInstance, FastifyRequest } from 'fastify'
import type pg from 'pg'
import type { LocalWorkResearchReceipt, LocalWorkResearchStart, NativeTaskReceipt } from '@sophia/contracts'
import { parseNativeTaskReceipt } from '@sophia/contracts/validate'
import { DomainError } from '@sophia/domain'
import {
  admitResearchTask,
  canCommand,
  nameActor,
  readConversationMessage,
  sendAddressedConversationInput,
  withActor,
} from '@sophia/persistence'
import { specialistFor } from '../research-tools.ts'
import { conversationInputRef } from './conversation-inputs.ts'
import { namesOf } from './profile.ts'
import { UUID_PATTERN } from './schemas.ts'

const behaviorHash = '1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506'
const behaviorMarker = 'Finch B1 behavior SHA-256'
const output = ['markdown'] as const
const simulatedRuntimeLabel = 'Fictional Finch simulated Research (loopback)'
const simulatedGrantRef = 'approval:cf06-disposable'
const sourceConstraints = (briefDecisionId: string) =>
  `Compare only the admitted Finch fixture and accepted Brief decision ${briefDecisionId}. State what they leave uncertain.`

interface Ask {
  Params: { conversationId: string }
  Headers: { 'idempotency-key': string }
  Body: LocalWorkResearchStart
}

const params = {
  type: 'object',
  additionalProperties: false,
  required: ['conversationId'],
  properties: { conversationId: { type: 'string', pattern: UUID_PATTERN } },
} as const

/** The local profile's only research action from a saved conversation. */
export function localWorkResearchRoutes(app: FastifyInstance, pool: pg.Pool, installed: () => Promise<void>): void {
  app.post<Ask>(
    '/api/v1/conversations/:conversationId/research',
    {
      schema: {
        params,
        headers: {
          type: 'object',
          required: ['idempotency-key'],
          properties: { 'idempotency-key': { type: 'string', pattern: UUID_PATTERN } },
        },
        body: { $ref: 'LocalWorkResearchStart#' },
        response: { 202: { $ref: 'LocalWorkResearchReceipt#' } },
      },
    },
    async (request, reply) => {
      void reply.header('cache-control', 'private, no-store')
      await installed()
      const receipt = await withActor(pool, request.actorId, 'write', (client) => recordResearch(client, request))
      return reply.status(202).send(receipt)
    },
  )
}

async function projectFor(c: pg.PoolClient, conversationId: string): Promise<string> {
  const { rows } = await c.query<{ project_id: string }>(
    "SELECT project_id FROM sophia.conversations WHERE id = $1 AND state = 'open'",
    [conversationId],
  )
  const projectId = rows[0]?.project_id
  if (!projectId || !(await canCommand(c, projectId)))
    throw new DomainError('forbidden', 'Research is unavailable here.')
  return projectId
}

async function researchSources(c: pg.PoolClient, projectId: string, briefDecisionId: string) {
  const { rows } = await c.query<{ statement: string; brief_id: string | null; fixture_id: string | null }>(
    `SELECT d.proposal->>'statement' AS statement, brief.id AS brief_id, fixture.id AS fixture_id
       FROM sophia.decisions d
       LEFT JOIN sophia.source_objects brief ON (brief.project_id,brief.id)=(d.project_id,d.body_source_id)
        AND brief.scope='project' AND brief.eligible AND brief.state='ready'
       LEFT JOIN sophia.source_objects fixture ON fixture.project_id=d.project_id
        AND fixture.sha256=$2 AND fixture.scope='project' AND fixture.eligible AND fixture.state='ready'
      WHERE d.project_id=$1 AND d.id=$3 AND d.kind='mission' AND d.state='accepted'
      ORDER BY fixture.id LIMIT 1`,
    [projectId, behaviorHash, briefDecisionId],
  )
  const sources = rows[0]
  if (!sources)
    throw new DomainError('stale_revision', 'The accepted Finch Brief changed. Open the Brief and try again.')
  if (!hasPinnedBehavior(sources.statement) || !sources.brief_id || !sources.fixture_id)
    throw new DomainError('source_ineligible', 'Research needs the accepted Finch Brief and its evidence.')
  return [sources.fixture_id, sources.brief_id]
}

function hasPinnedBehavior(statement: string): boolean {
  const claims = statement.split(/\r?\n/u).filter((line) => /\bFinch[ \t]+B1[ \t]+behavior[ \t]+SHA-256\b/iu.test(line))
  return claims.length === 1 && claims[0] === `${behaviorMarker} ${behaviorHash}`
}

const unavailable = () => new DomainError('native_capability_unavailable', 'Simulated Finch Research is unavailable.')

async function requireSyntheticGrant(c: pg.PoolClient, projectId: string): Promise<void> {
  const { rows } = await c.query<{ available: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM sophia.research_grants
      WHERE project_id=$1 AND state='enabled' AND source_policy='web-pilot-v1' AND approval_ref=$2) AS available`,
    [projectId, simulatedGrantRef],
  )
  if (!rows[0]?.available) throw unavailable()
}

/** A wrong canonical selection rolls back with its Work input and outbox before any worker can see it. */
async function requireSyntheticBinding(c: pg.PoolClient, task: NativeTaskReceipt): Promise<void> {
  const { rows } = await c.query<{ simulated: boolean }>(
    `SELECT EXISTS (
      SELECT 1 FROM sophia.execution_bindings b
      JOIN sophia.executor_resources r ON (r.project_id,r.id)=(b.project_id,b.resource_id)
      WHERE b.project_id=$1 AND b.attempt_id=$2 AND r.harness='dsh' AND r.label=$3
        AND sophia.research_task_funding($1,$4)->>'funding'='project'
    ) AS simulated`,
    [task.projectId, task.attemptId, simulatedRuntimeLabel, task.taskId],
  )
  if (!rows[0]?.simulated) throw unavailable()
}

interface InputDecision {
  fresh: boolean
  enabled: boolean
  receipt: unknown
  sources: unknown
  constraints: string | null
}

/** The canonical writer already holds the project lock. Only its new row can start Research. */
async function inputDecision(c: pg.PoolClient, projectId: string, inputId: string): Promise<InputDecision> {
  const { rows } = await c.query<InputDecision>(
    `SELECT i.xmin=pg_current_xact_id()::xid AS fresh, s.state='enabled' AS enabled,
            cmd.receipt, cmd.semantic_request->'inputSourceIds' AS sources,
            cmd.semantic_request->'preferences'->>'sourceConstraints' AS constraints
       FROM sophia.saved_conversation_inputs i
       LEFT JOIN sophia.conversation_settings s ON s.project_id=i.project_id
       LEFT JOIN sophia.commands cmd ON cmd.project_id=i.project_id AND cmd.actor_id=i.actor_id
        AND cmd.idempotency_key='finch-work-research:'||i.id::text AND cmd.kind='native_task'
        AND cmd.semantic_request->>'kind'='research' AND cmd.semantic_request->>'exchangeId' IS NULL
        AND EXISTS(SELECT 1 FROM sophia.jobs j JOIN sophia.research_tasks t
          ON (t.project_id,t.job_id)=(j.project_id,j.id)
          WHERE j.project_id=i.project_id AND j.command_id=cmd.id AND t.actor_id=i.actor_id AND t.exchange_id IS NULL
            AND cmd.receipt->>'taskId'=j.id::text AND cmd.receipt->>'attemptId'=j.attempt_id::text)
      WHERE i.project_id=$1 AND i.id=$2 AND i.actor_id=sophia.actor_id()`,
    [projectId, inputId],
  )
  const decision = rows[0]
  if (!decision || (!decision.fresh && !decision.receipt))
    throw new DomainError('idempotency_conflict', 'This saved Work input has no matching Research admission.')
  return decision
}

async function admit(
  c: pg.PoolClient,
  projectId: string,
  inputId: string,
  request: LocalWorkResearchStart,
): Promise<NativeTaskReceipt> {
  const decision = await inputDecision(c, projectId, inputId)
  const sources = await researchSources(c, projectId, request.briefDecisionId)
  const constraints = sourceConstraints(request.briefDecisionId)
  if (decision.receipt) {
    if (decision.constraints !== constraints || JSON.stringify(decision.sources) !== JSON.stringify(sources))
      throw new DomainError('stale_revision', 'The Research evidence changed. Open the Brief and try again.')
    return parseNativeTaskReceipt(decision.receipt)
  }
  if (!decision.enabled) throw new DomainError('conversations_closed', 'Work is read-only in this project now.')
  await requireSyntheticGrant(c, projectId)
  const specialist = specialistFor(output)
  if (!specialist) throw unavailable()
  const result = await admitResearchTask(c, projectId, {
    key: 'finch-work-research:' + inputId,
    exchangeId: null,
    request: {
      question: request.question,
      outputs: output,
      inputSourceIds: sources,
      preferences: { depth: 'brief', sourceConstraints: constraints },
    },
    specialist,
  })
  const task = 'admitted' in result ? result.admitted : result.receipt
  await requireSyntheticBinding(c, task)
  return task
}

async function recordResearch(c: pg.PoolClient, request: FastifyRequest<Ask>): Promise<LocalWorkResearchReceipt> {
  const { conversationId } = request.params
  const question = request.body.question.trim()
  if (!question) throw new DomainError('invalid_request', 'Write a research question first.')
  await projectFor(c, conversationId)
  // The addressed writer locks the project and checks current thread, membership and settings. Admission shares its
  // transaction. A refused task rolls back the newly recorded message and cannot leave unbacked intent in the thread.
  const result = await sendAddressedConversationInput(
    c,
    conversationId,
    'finch-research-question:' + request.headers['idempotency-key'],
    { text: question, interactionContract: 'automatic_v1', addressingVersion: 1, mentions: [], replyToMessageId: null },
    await nameActor(c, namesOf(request)),
  )
  const projectId = await projectFor(c, conversationId)
  const message = await readConversationMessage(c, result.messageId)
  if (message.text !== question || message.withdrawn)
    throw new DomainError('stale_revision', 'The Work question changed.')
  const task = await admit(c, projectId, result.inputId, { ...request.body, question })
  return {
    scope: { conversationId, briefDecisionId: request.body.briefDecisionId },
    message,
    input: conversationInputRef(result),
    task,
  }
}
