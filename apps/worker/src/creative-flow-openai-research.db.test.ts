import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { finchPilotResponses } from './creative-flow-finch-pilot-responses.ts'
import { loopbackResponses } from './creative-flow-openai-fixture.ts'
import {
  openAIRequestExpiry,
  openAIResponsesEndpoint,
  type PrivateOpenAIRequestInit,
} from './creative-flow-openai-http.ts'
import { preparePrivateResearchOpenAITransport } from './creative-flow-openai-private.ts'
import { admitResearch, researchFixture } from './creative-flow-research-fixture.ts'
import { RESEARCH_PROVIDER, type ResearchClaimRequest } from './creative-flow-research-ledger.ts'
import { bindResearchRequest } from './creative-flow-research-metering.ts'
import type { PrivateResearchSession } from './creative-flow-research-private.ts'
import { createCreativeFlowResearchAccess } from './creative-flow-research-sender.ts'

const key = 'fictional-finch-named-vault'
const responseId = 'resp_FictionalFinchResearch'
const cutoff = '2027-01-09T23:00:00Z'

type Policy = PrivateResearchSession['lease']['policy']
type Fixture = Awaited<ReturnType<typeof researchFixture>>
type ResearchRun = Awaited<ReturnType<typeof admitResearch>>
type AdmittedPassage = { sourceId: string; text: string; question: string }

function bodyFor(policy: Policy, admitted?: AdmittedPassage): string {
  return JSON.stringify({
    model: policy.model,
    ...(policy.model === finchPilotResponses.model && { reasoning: { effort: 'medium' } }),
    input: [{ role: 'user', content: admitted ? JSON.stringify(admitted) : 'Fictional Finch only. 🐦' }],
    tools: ['research_read_context', 'research_write_draft', 'research_submit_result', 'research_report_blocker'].map(
      (name) => ({ type: 'function', name }),
    ),
    store: false,
    stream: false,
    parallel_tool_calls: false,
    service_tier: 'default',
    max_output_tokens: policy.maxOutputTokens,
  })
}

function meteredResponse(policy: Policy) {
  return {
    id: responseId,
    model: policy.model,
    status: 'completed',
    service_tier: 'default',
    usage: {
      input_tokens: 321,
      output_tokens: 22,
      total_tokens: 343,
      input_tokens_details: { cached_tokens: 0, cache_write_tokens: 321 },
    },
  }
}

async function readOwnerMeteredPassage(world: Fixture, run: ResearchRun): Promise<AdmittedPassage> {
  const { taskId, attemptId, nativeSessionId } = run
  const hold = await world.owner.query<{ amount: number; work_id: string; promotional: boolean }>(
    `SELECT o.model_micros::int AS amount, r.conversation_id AS work_id,
       EXISTS (SELECT FROM sophia.creative_flow_live_payer p WHERE p.resource_id=o.resource_id) AS promotional
     FROM sophia.creative_flow_research_runs r JOIN sophia.creative_flow_operations o ON o.id=r.operation_id
     WHERE r.task_id=$1`,
    [taskId],
  )
  assert.deepEqual(hold.rows, [{ amount: 1_000_000, work_id: world.conversationId, promotional: false }])
  const scope = { attemptId, nativeSessionId }
  const context = await world.runtime('research/context', scope)
  assert.equal(context.statusCode, 200, context.body)
  const { question, inputs, allowance } = context.json<{
    question: string
    inputs: { sourceId: string }[]
    allowance: { capUsd: number; headroomUsd: number }
  }>()
  assert.equal(allowance.capUsd, 1)
  assert.equal(allowance.headroomUsd, 0)
  assert.match(question, /fictional Finch handoff/)
  for (const { sourceId } of inputs) {
    const read = await world.runtime('research/context', { ...scope, sourceId })
    assert.equal(read.statusCode, 200, read.body)
    const { text } = read.json<{ text: string }>()
    if (/shore team assigns first in option A/i.test(text)) return { sourceId, text, question }
  }
  throw new Error('The signed Work did not expose the reviewed passage')
}

async function publishAndReopenCitation(world: Fixture, run: ResearchRun, passage: AdmittedPassage | undefined) {
  assert.ok(passage)
  const { attemptId, nativeSessionId } = run
  const { sourceId, text } = passage
  const scope = { attemptId, nativeSessionId }
  const report = `# Fictional Finch handoff\n\n## Findings\nThe shore team assigns first in option A [1](${sourceId}).\n\n## Limitations\nThe reviewed note covers option A.\n`
  const draft = await world.runtime('research/draft', {
    ...scope,
    callId: 'owner-metered-draft',
    expectedSha256: null,
    text: report,
  })
  assert.equal(draft.statusCode, 200, draft.body)
  const saved = await world.runtime('research/submit', {
    ...scope,
    callId: 'owner-metered-submit',
    result: {
      draftSha256: draft.json<{ sha256: string }>().sha256,
      title: 'Fictional Finch handoff',
      summary: 'The shore team assigns first in option A.',
      resultSummary: 'The reviewed note identifies the shore team.',
      limitations: ['The reviewed note covers option A.'],
      citations: [sourceId],
    },
  })
  assert.equal(saved.statusCode, 200, saved.body)
  const published = saved.json<{ outcome: string; artifactId: string; versionId: string; sourceId: string }>()
  assert.equal(published.outcome, 'published')
  const reopened = await world.read(`/api/v1/sources/${published.sourceId}/content`)
  assert.equal(reopened.statusCode, 200, reopened.body)
  assert.equal(reopened.json<{ text: string }>().text, report)
  const cited = await world.read(
    `/api/v1/artifacts/${published.artifactId}/versions/${published.versionId}/sources/${sourceId}/content`,
  )
  assert.equal(cited.statusCode, 200, cited.body)
  const content = cited.json<{ sourceId: string; text: string; sha256: string }>()
  assert.equal(content.sourceId, sourceId)
  assert.equal(content.text, text)
  assert.equal(content.sha256, createHash('sha256').update(text).digest('hex'))
  const settled = await world.owner.query<{ state: string; cost: number }>(
    `SELECT o.state,o.settled_micros::int AS cost FROM sophia.creative_flow_research_runs r
     JOIN sophia.creative_flow_operations o ON o.id=r.operation_id WHERE r.task_id=$1`,
    [run.taskId],
  )
  assert.deepEqual(settled.rows, [{ state: 'settled', cost: 1023 }])
}

async function settleResponse(
  world: Fixture,
  request: ResearchClaimRequest['request'],
  model: string,
  limited: boolean,
) {
  const outcome = limited ? 'uncertain' : 'settled'
  const settled = await world.runtime('research/settle', {
    ...request,
    outcome,
    ...(limited
      ? {}
      : {
          providerRequestId: responseId,
          costUsd: 0.001023,
          usage: {
            provider: RESEARCH_PROVIDER,
            model,
            inputTokens: 0,
            cacheReadTokens: 0,
            cacheWriteTokens: 321,
            outputTokens: 22,
          },
        }),
  })
  assert.equal(settled.statusCode, 200, settled.body)
  assert.equal(settled.json<{ state: string }>().state, outcome)
  if (limited) {
    const released = await world.runtime('research/settle', { ...request, outcome: 'released' })
    assert.equal(released.statusCode, 403, released.body)
  }
}

for (const { limited, pilot } of [
  { limited: true, pilot: false },
  { limited: false, pilot: true },
  { limited: true, pilot: true },
]) {
  const behavior = limited
    ? 'signed Research holds the committed exposure on a loopback 429 without retry'
    : 'signed Research commits the receipt and settles a single bounded HTTPS request'
  const fixture = { ownerMetered: pilot, senderTurn: true }
  const admittedPassage = pilot ? readOwnerMeteredPassage : () => undefined
  const verifyPublication = pilot && !limited ? publishAndReopenCitation : () => undefined
  // The installed producer's measured peak was 7,125 bytes. The approved 16,384 byte envelope with 512 framing
  // tokens and 1,024 output tokens reserves 52,480 micro-USD per turn under the job's 1,000,000 micro-USD hold.
  const expectedBound = pilot ? 52_480 : 42_880
  const title = pilot ? 'Sol medium with 0210 owner terms' : 'Legacy promotional Research'
  const publication = pilot && !limited ? ' and reopens its cited report' : ''
  const expected = pilot ? behavior + publication : 'refuses a sender-only launch before any provider claim'
  test(`${title}: ${expected}`, { timeout: 45_000 }, async (t) => {
    const world = await researchFixture(t, fixture)
    assert.ok(world.enrollment)
    const policy = { ...world.policy, ...world.enrollment, nativeResourceId: world.nativeResourceId }
    const run = await admitResearch(world)
    const { taskId, attemptId, nativeSessionId, replay } = run
    const passage = await admittedPassage(world, run)
    const control = new AbortController()
    const lease = {
      id: randomUUID(),
      runtimeUnitId: world.runtimeUnit,
      vaultSource: 'fictional-finch-vault',
      expiresAt: new Date(Date.now() + 30_000).toISOString(),
      policy,
      stop: control.signal,
    }
    const shortDeadline = new Date(Date.now() + policy.timeoutMs - 1).toISOString()
    assert.throws(
      () => preparePrivateResearchOpenAITransport({ ...lease, expiresAt: shortDeadline }, cutoff),
      /lease unavailable/,
    )
    assert.throws(
      () =>
        preparePrivateResearchOpenAITransport(
          {
            ...lease,
            policy: { ...policy, approval: { ...policy.approval, expiresAt: shortDeadline } },
          },
          cutoff,
        ),
      /lease unavailable/,
    )
    assert.throws(() => preparePrivateResearchOpenAITransport(lease, '2027-01-09T23:00:00.001Z'), /lease unavailable/)
    const { dial, observed } = await loopbackResponses(t, (res) => {
      if (limited) {
        res.writeHead(429, { 'retry-after': '0' }).end('untrusted')
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(meteredResponse(policy)))
    })
    const body = bodyFor(policy, passage)
    const evidence = bindResearchRequest(policy, {
      body,
      amountUsd: policy.boundMicros / 1e6,
      inputBound: policy.maxInputBytes + policy.framingTokens,
    })
    assert.equal(evidence.boundMicros, expectedBound)
    const vault = t.mock.fn((locator: Parameters<PrivateResearchSession['vault']['read']>[0]) => {
      assert.equal(locator.vaultRef, policy.vaultRef)
      assert.equal(locator.leaseId, lease.id)
      return Promise.resolve({ ...locator, sourceName: lease.vaultSource, credential: key })
    })
    let signedClaimExpiry: number | undefined
    const openTransport = preparePrivateResearchOpenAITransport(lease, cutoff)
    const connector = createCreativeFlowResearchAccess({
      privateSender: world.privateSender,
      policy,
      resolveQualifiedVault: async (locator, signal) => {
        signal.throwIfAborted()
        return vault({ ...locator, leaseId: lease.id, runtimeUnitId: lease.runtimeUnitId, expiresAt: lease.expiresAt })
      },
      openTransport: () => {
        const sendHttps = openTransport()
        return (url, init: PrivateOpenAIRequestInit) => {
          assert.ok(Number.isFinite(signedClaimExpiry))
          assert.equal(init[openAIRequestExpiry], signedClaimExpiry)
          return sendHttps(url, init)
        }
      },
    })
    const scope = { attemptId, nativeSessionId }
    const reserved = await world.runtime('research/reserve', {
      ...scope,
      callId: 'fictional-shared-http-adapter',
      kind: 'model',
      provider: RESEARCH_PROVIDER,
      amountUsd: evidence.boundMicros / 1e6,
    })
    assert.equal(reserved.statusCode, 200, reserved.body)
    const { reservationId } = reserved.json<{ reservationId: string }>()
    const request = { ...scope, reservationId }
    const send = () =>
      connector.withSendScope(evidence, async () => {
        const authority = await connector.access.claim(
          { tokenSha256: world.tokenSha256, runtimeUnitId: world.runtimeUnit, bridgeInstanceId: world.bridge, request },
          control.signal,
        )
        if (!authority) throw new Error('Already claimed')
        assert.equal(authority.taskId, taskId)
        signedClaimExpiry = Date.parse(authority.expiresAt)
        const secret = await connector.access.resolveVault(policy, control.signal)
        const response = await connector.access.fetch(openAIResponsesEndpoint, {
          method: 'POST',
          redirect: 'error',
          signal: control.signal,
          body,
          headers: {
            Authorization: `Bearer ${secret}`,
            'OpenAI-Organization': policy.providerOrg,
            'OpenAI-Project': policy.providerProject,
            'Content-Type': 'application/json',
          },
        })
        const value: unknown = await response.json()
        assert.deepEqual(value, meteredResponse(policy))
        return { providerRequestId: responseId }
      })
    if (!pilot) {
      await assert.rejects(send(), /Private Research requires the owner-metered model/)
      assert.equal(vault.mock.callCount(), 0)
      assert.equal(dial.mock.callCount(), 0)
      const claims = await world.owner.query(
        'SELECT 1 FROM sophia.creative_flow_research_sends WHERE reservation_id=$1',
        [reservationId],
      )
      assert.equal(claims.rowCount, 0)
      return
    }
    if (limited) await assert.rejects(send(), /Private Research operation unavailable/)
    else assert.deepEqual(await send(), { providerRequestId: responseId })
    await settleResponse(world, request, policy.model, limited)
    await verifyPublication(world, run, passage)
    const replayed = await replay()
    assert.equal(replayed.statusCode, 202, replayed.body)
    assert.equal(replayed.json<{ task: { taskId: string } }>().task.taskId, taskId)
    assert.equal(replayed.json<{ scope: { conversationId: string } }>().scope.conversationId, world.conversationId)
    assert.equal(vault.mock.callCount(), 1)
    assert.equal(dial.mock.callCount(), 1)
    assert.equal(observed[0]?.body, body)
    assert.equal(observed[0]?.headers.authorization, `Bearer ${key}`)
    assert.equal(observed[0]?.headers['openai-organization'], policy.providerOrg)
    assert.equal(observed[0]?.headers['openai-project'], policy.providerProject)
    const claim = await world.owner.query<{
      model: string | null
      metered_cost_micros: string | null
      unreceived: boolean
    }>(
      `SELECT metered_response->>'model' AS model,metered_cost_micros,metered_response IS NULL AS unreceived
       FROM sophia.creative_flow_research_sends WHERE reservation_id=$1`,
      [reservationId],
    )
    assert.equal(claim.rowCount, 1)
    assert.equal(claim.rows[0]?.metered_cost_micros, limited ? null : '1023')
    assert.equal(claim.rows[0]?.model, limited ? null : policy.model)
    assert.equal(claim.rows[0]?.unreceived, limited)
  })
}
