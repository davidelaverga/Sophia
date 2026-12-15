// Disposable Finch harness. The actual reply executor takes an in-process stream with no network or credentials.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { LlmRuntime, PreparedLlmCall } from '@deepseek-ai/dsh-llm'
import type {
  RuntimeCommand,
  RuntimeCommandBatch,
  RuntimeConversationClaimReply,
  RuntimeConversationClaimRequest,
  RuntimeConversationGoReply,
  RuntimeConversationGoRequest,
  RuntimeConversationReservation,
  RuntimeConversationReserveRequest,
  RuntimeConversationSettlement,
  RuntimeConversationSettleRequest,
  RuntimeHello,
  RuntimeHelloReply,
  RuntimeObservation,
  RuntimeReceipt,
  RuntimeRole,
} from '@sophia/contracts'
import type { Pool } from 'pg'
import { parseConversationStarted } from '@sophia/contracts/validate'
import { registerRuntime } from '@sophia/test-support'
import { RuntimeDispatcher } from '@sophia/worker'
import { KNOWLEDGE_CANARY, PERSONAL_CANARY, seedCreativeFlowKnowledge } from './creative-flow-knowledge.fixture.ts'
import {
  bindings,
  CREATIVE_FLOW_PATH,
  FINCH,
  OWNER,
  OTHER,
  installFinchResourceFixture,
  signedFinchToken,
} from './creative-flow-resource-fixture.ts'

const ROUTE = 'creative-flow-simulated-ask-v1'
const ARTIFACT = createHash('sha256').update('CF-04 local saved Work simulation v1').digest('hex')
const RUNTIME = 'cf04-finch-synthetic-runtime'
const CANARY = 'CF04_CROSS_PROJECT_CANARY'
export const QUESTION = 'Which workflow lets shore assign first?'
export const ANSWER = 'Simulated Finch answer: the shore-first workflow lets shore assign immediately.'
export const BOUND = 40_960
export const USED = 70
const settings = {
  mode: 'service',
  routeId: ROUTE,
  route: { provider: 'cf-local-simulation', model: 'gpt-6-luna', reasoningEffort: 'high', maxTokens: 4096 },
  prices: { input: 0, cacheRead: 0, cacheWrite: 0, output: 10 },
  executorArtifactDigest: ARTIFACT,
  retry: { requestWaitMs: 2000, retryWaitMs: 20, maxAttempts: 2 },
  deadlineMs: 6000,
} as const
type ResourceFixture = Awaited<ReturnType<typeof installFinchResourceFixture>>
type Outcome = 'answer' | 'known_failure' | 'uncertain'
type Trace = { canary: boolean; question: boolean; noTools: boolean }

interface FixtureLlm {
  prepareCall(...args: Parameters<LlmRuntime['prepareCall']>): Promise<Pick<PreparedLlmCall, 'config' | 'stream'>>
}

interface ServiceTransport {
  hello(request: RuntimeHello): Promise<RuntimeHelloReply>
  ready(state: 'ready' | 'not_ready', reason: string | null): Promise<void>
  poll(after: number, waitMs: number, signal: AbortSignal): Promise<RuntimeCommandBatch>
  conversationClaim(
    request: RuntimeConversationClaimRequest,
    signal?: AbortSignal,
  ): Promise<RuntimeConversationClaimReply>
  conversationGo(request: RuntimeConversationGoRequest, signal?: AbortSignal): Promise<RuntimeConversationGoReply>
  conversationReserve(
    request: RuntimeConversationReserveRequest,
    signal?: AbortSignal,
  ): Promise<RuntimeConversationReservation>
  conversationSettle(
    request: RuntimeConversationSettleRequest,
    signal?: AbortSignal,
  ): Promise<RuntimeConversationSettlement>
  observations(values: readonly RuntimeObservation[], signal?: AbortSignal): Promise<void>
  receipts(values: readonly RuntimeReceipt[], signal?: AbortSignal): Promise<void>
}

interface ReplyServiceExecutor {
  role(): RuntimeRole
  execute(value: unknown): RuntimeReceipt[]
  dispose(): void
}

type TransportErrorClass = new (message: string, status?: number) => Error & { readonly status?: number }

interface BuiltReply {
  ReplyServiceExecutor: new (
    owner: { projectId: string; runtimeUnitId: string; leaseId: string },
    configuration: typeof settings,
    llm: FixtureLlm,
    transport: ServiceTransport,
  ) => ReplyServiceExecutor
}

interface BuiltProtocol {
  parseCommand: (value: unknown) => RuntimeCommand
}

interface BuiltTransport {
  ServiceTransport: new (options: {
    baseUrl: string
    token: string
    runtimeUnitId: string
    bridgeInstanceId: string
  }) => ServiceTransport
  TransportError: TransportErrorClass
}

function hasFunctionExport(module: unknown, name: string): boolean {
  return typeof module === 'object' && module !== null && typeof Reflect.get(module, name) === 'function'
}

function assertBuiltRuntime(modules: {
  reply: unknown
  protocol: unknown
  transport: unknown
}): asserts modules is { reply: BuiltReply; protocol: BuiltProtocol; transport: BuiltTransport } {
  assert.ok(hasFunctionExport(modules.reply, 'ReplyServiceExecutor'))
  assert.ok(hasFunctionExport(modules.protocol, 'parseCommand'))
  assert.ok(hasFunctionExport(modules.transport, 'ServiceTransport'))
  assert.ok(hasFunctionExport(modules.transport, 'TransportError'))
}

// Use the checked-in wire contract and the LLM package's public types before build. The fixture
// loads the actual compiled executor and transport, which are built under the bundle's own tsconfig.
export async function loadSimulatedReplyRuntime() {
  const dist = new URL('../../../packages/dsh-bundle/dist/', import.meta.url)
  const reply: unknown = await import(new URL('reply-service.js', dist).href)
  const protocol: unknown = await import(new URL('protocol.js', dist).href)
  const transport: unknown = await import(new URL('transport.js', dist).href)
  const modules = { reply, protocol, transport }
  assertBuiltRuntime(modules)
  return modules
}

function localLlm() {
  let outcome: Outcome = 'answer'
  const traces: Trace[] = []
  const llm: FixtureLlm = {
    prepareCall: (config) =>
      Promise.resolve({
        config,
        async *stream(options) {
          await delay(0)
          const input = JSON.stringify(options.messages)
          traces.push({
            canary: [CANARY, PERSONAL_CANARY, KNOWLEDGE_CANARY].some((word) => input.includes(word)),
            question: input.includes(QUESTION),
            noTools: options.tools?.length === 0,
          })
          if (outcome === 'answer') yield { type: 'text-delta', index: 0, text: ANSWER }
          if (outcome !== 'uncertain') yield { type: 'usage', usage: { inputTokens: 0, outputTokens: 7 } }
          if (outcome === 'known_failure') yield { type: 'finish', reason: { kind: 'max-tokens' } }
          else yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }),
  }
  return {
    llm,
    traces,
    setOutcome: (next: Outcome) => {
      outcome = next
    },
  }
}

export async function qualifySimulatedWorkFixture(
  owner: Pool,
  terms: { projectId: string; actorId: string; resourceId: string; totalCallCap: number; includeKnowledge: boolean },
) {
  const { projectId, actorId, resourceId, totalCallCap, includeKnowledge } = terms
  const grant = await owner.query<{ result: { lineageId: string } }>(
    'SELECT sophia.conversation_new_lineage($1,$2) AS result',
    [
      projectId,
      {
        unit: 'usd',
        routeId: ROUTE,
        credentialRef: `cf-sim:${resourceId}`,
        ownerResourceRef: resourceId,
        approvalRef: `fixture-cf04-${randomUUID()}`,
        expiresAt: '2099-12-01T10:00:00Z',
        maxCallsPerReply: 1,
        totalCallCap,
        replyPriceCapMicros: BOUND,
        totalPriceCapMicros: BOUND * 8,
        subjects: [actorId],
      },
    ],
  )
  const lineageId = grant.rows[0]?.result.lineageId
  assert.ok(lineageId)
  await owner.query('SELECT sophia.conversation_pin_execution($1,$2)', [
    projectId,
    {
      lineageId,
      approvalRef: `fixture-cf04-pin-${randomUUID()}`,
      execution: 'service',
      routeId: ROUTE,
      executorArtifactDigest: ARTIFACT,
    },
  ])
  if (includeKnowledge) {
    const qualified = await owner.query(
      `INSERT INTO sophia.creative_flow_knowledge_terms(project_id,lineage_id,grant_revision)
       SELECT project_id,lineage_id,grant_revision FROM sophia.conversation_grants
       WHERE project_id=$1 AND lineage_id=$2 AND current`,
      [projectId, lineageId],
    )
    assert.equal(qualified.rowCount, 1)
  }
  return lineageId
}

async function startWork(base: ResourceFixture, token: string, projectId: string, title: string, text: string) {
  const res = await base.app.inject({
    method: 'POST',
    url: `/api/v1/projects/${projectId}/conversations`,
    headers: { authorization: `Bearer ${token}`, 'idempotency-key': randomUUID() },
    payload: { title, text, askSophia: false },
  })
  assert.equal(res.statusCode, 202, res.body)
  return parseConversationStarted(res.json<unknown>()).conversation.id
}

function pollRuntime(transport: ServiceTransport, executor: ReplyServiceExecutor, start: number) {
  const stop = new AbortController()
  const run = async () => {
    let after = start
    while (!stop.signal.aborted) {
      const batch = await transport.poll(after, 0, stop.signal)
      for (const item of batch.commands) {
        after = Math.max(after, item.seq)
        executor.execute(item.command)
      }
      await delay(50)
    }
  }
  const done = run().catch((error: unknown) => {
    if (!stop.signal.aborted) throw error
  })
  // The rejection is reported when the fixture closes even if the caller is still waiting for a receipt.
  void done.catch(() => undefined)
  return async () => {
    stop.abort()
    await done
    executor.dispose()
  }
}

export async function registerSimulatedWorkFixtureRuntime(
  ownerUrl: string,
  origin: string,
  scope: { projectId: string; actorId: string; probeReserveReplay?: boolean; manualExecution?: boolean },
) {
  const { projectId, actorId, probeReserveReplay = false, manualExecution = false } = scope
  const url = new URL(origin)
  assert.equal(url.protocol, 'http:')
  assert.equal(url.hostname, '127.0.0.1')
  const { reply, transport: builtTransport } = await loadSimulatedReplyRuntime()
  const device = localLlm()
  const runtime = await registerRuntime(ownerUrl, { projectId, admin: actorId, runtimeUnitId: RUNTIME })
  const bridge = randomUUID()
  const transport = new builtTransport.ServiceTransport({
    baseUrl: origin,
    token: runtime.token,
    runtimeUnitId: RUNTIME,
    bridgeInstanceId: bridge,
  })
  const reservationReplays = probeReserveReplay ? observeReserveReplay(transport, builtTransport.TransportError) : []
  const executor = new reply.ReplyServiceExecutor(
    { projectId, runtimeUnitId: RUNTIME, leaseId: bridge },
    settings,
    device.llm,
    transport,
  )
  const hello = await transport.hello({
    bundle: 'cf04-fixture',
    dshVersion: '0.2.0-rc.2',
    protocolVersion: 1,
    roles: [executor.role()],
  })
  assert.equal(hello.projectId, projectId)
  await transport.ready('ready', null)
  const runtimeControl = manualExecution ? { transport, leaseId: bridge, cursor: hello.cursor } : null
  const stop = runtimeControl
    ? () => {
        executor.dispose()
        return Promise.resolve()
      }
    : pollRuntime(transport, executor, hello.cursor)
  return { ...device, reservationReplays, runtimeControl, stop }
}

function observeReserveReplay(transport: ServiceTransport, ErrorClass: TransportErrorClass): Array<number | undefined> {
  const replays: Array<number | undefined> = []
  const reserve = transport.conversationReserve.bind(transport)
  transport.conversationReserve = async (request, signal) => {
    const first = await reserve(request, signal)
    try {
      await reserve(request, signal)
      replays.push(200)
    } catch (error) {
      if (!(error instanceof ErrorClass)) throw error
      replays.push(error.status)
    }
    return first
  }
  return replays
}

async function seedWork(
  base: ResourceFixture,
  token: string,
  terms: { pilotCap: number; includeKnowledge: boolean; totalCallCap: number },
) {
  await base.owner.query(
    "INSERT INTO sophia.project_revisions(project_id,revision,frame,accepted_by) VALUES ($1,1,'{}',$3),($2,1,'{}',$3)",
    [FINCH, OTHER, OWNER],
  )
  await base.owner.query("SELECT sophia.set_conversation_settings($1,'enabled','fixture-cf04')", [FINCH])
  await base.owner.query("SELECT sophia.set_conversation_settings($1,'enabled','fixture-cf04')", [OTHER])
  await base.owner.query('INSERT INTO sophia.creative_flow_budget(limit_micros) VALUES ($1)', [terms.pilotCap])
  await qualifySimulatedWorkFixture(base.owner, {
    projectId: FINCH,
    actorId: OWNER,
    resourceId: bindings.first,
    totalCallCap: terms.totalCallCap,
    includeKnowledge: terms.includeKnowledge,
  })
  await startWork(base, token, OTHER, 'Another fictional project', CANARY)
  return startWork(base, token, FINCH, 'Finch review', 'Compare both energy-exception workflows.')
}

interface SimulatedWorkFixtureOptions {
  dispatch?: boolean
  pilotCap?: number
  includeKnowledge?: boolean
  totalCallCap?: number
  probeReserveReplay?: boolean
  manualExecution?: boolean
}

export async function installSimulatedWorkFixture({
  dispatch = true,
  pilotCap = 150_000,
  includeKnowledge = false,
  totalCallCap = 8,
  probeReserveReplay = false,
  manualExecution = false,
}: SimulatedWorkFixtureOptions = {}) {
  const base = await installFinchResourceFixture(true, includeKnowledge)
  const diagnostics: string[] = []
  const worker = new RuntimeDispatcher(base.worker, {
    workerId: 'cf04-fixture-worker',
    idleMs: 100,
    assemblerUrl: base.assemblerUrl,
    log: (event) => diagnostics.push(event),
  })
  let stopRuntime: (() => Promise<void>) | undefined
  const close = async () => {
    try {
      await stopRuntime?.()
      await worker.stop()
    } finally {
      await base.close()
    }
  }
  try {
    const apiOrigin = await base.app.listen({ host: '127.0.0.1', port: 0 })
    const offOrigin = await base.off.listen({ host: '127.0.0.1', port: 0 })
    const token = await signedFinchToken(OWNER)
    const conversationId = await seedWork(base, token, { pilotCap, includeKnowledge, totalCallCap })
    const knowledge = includeKnowledge ? await seedCreativeFlowKnowledge(base.owner) : null
    const { stop, ...device } = await registerSimulatedWorkFixtureRuntime(base.ownerUrl, apiOrigin, {
      projectId: FINCH,
      actorId: OWNER,
      probeReserveReplay,
      manualExecution,
    })
    stopRuntime = stop
    if (dispatch) worker.start()
    return {
      ...base,
      ...device,
      apiOrigin,
      offOrigin,
      token,
      diagnostics,
      conversationId,
      knowledge,
      close,
      dispatch: () => worker.start(),
    }
  } catch (error) {
    await close()
    throw error
  }
}

if (import.meta.main) {
  if (!process.send) throw new Error('CF-04 Work fixture requires a test parent with IPC')
  const fixture = await installSimulatedWorkFixture({
    pilotCap: BOUND,
    includeKnowledge: process.argv[2] === 'combined',
  })
  process.once('disconnect', () => void fixture.close())
  process.send({
    api: fixture.apiOrigin,
    off: fixture.offOrigin,
    token: fixture.token,
    bindings,
    conversationId: fixture.conversationId,
    question: QUESTION,
    answer: ANSWER,
    resourcePath: CREATIVE_FLOW_PATH,
    knowledge: fixture.knowledge,
  })
}
