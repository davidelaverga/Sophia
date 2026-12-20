import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { loopbackResponses } from './creative-flow-openai-fixture.ts'
import {
  openAIRequestExpiry,
  openAIResponsesEndpoint,
  type PrivateOpenAIRequestInit,
} from './creative-flow-openai-http.ts'
import { preparePrivateResearchOpenAITransport } from './creative-flow-openai-private.ts'
import { admitResearch, researchFixture } from './creative-flow-research-fixture.ts'
import { RESEARCH_PROVIDER } from './creative-flow-research-ledger.ts'
import { bindResearchRequest } from './creative-flow-research-metering.ts'
import type { PrivateResearchSession } from './creative-flow-research-private.ts'
import { createCreativeFlowResearchAccess } from './creative-flow-research-sender.ts'

const key = 'fictional-finch-named-vault'
const responseId = 'resp_FictionalFinchResearch'
const cutoff = '2027-01-09T23:00:00Z'

type Policy = PrivateResearchSession['lease']['policy']

function bodyFor(policy: Policy): string {
  return JSON.stringify({
    model: policy.model,
    input: [{ role: 'user', content: 'Fictional Finch only. 🐦' }],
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

for (const limited of [false, true]) {
  const title = limited
    ? 'signed Research holds the committed exposure on a loopback 429 without retry'
    : 'signed Research commits the receipt and settles a single bounded HTTPS request'
  test(title, { timeout: 45_000 }, async (t) => {
    const world = await researchFixture(t)
    assert.ok(world.enrollment)
    const policy = { ...world.policy, ...world.enrollment, nativeResourceId: world.nativeResourceId }
    const { taskId, attemptId, nativeSessionId, replay } = await admitResearch(world)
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
    const body = bodyFor(policy)
    const evidence = bindResearchRequest(policy, {
      body,
      amountUsd: policy.boundMicros / 1e6,
      inputBound: policy.maxInputBytes + policy.framingTokens,
    })
    const vault = t.mock.fn((locator: Parameters<PrivateResearchSession['vault']['read']>[0]) => {
      assert.equal(locator.vaultRef, policy.vaultRef)
      assert.equal(locator.leaseId, lease.id)
      return Promise.resolve({ ...locator, sourceName: lease.vaultSource, credential: key })
    })
    let signedClaimExpiry: number | undefined
    const openTransport = preparePrivateResearchOpenAITransport(lease, cutoff)
    const connector = createCreativeFlowResearchAccess({
      privateSender: world.privateSender,
      scopedApi: world.api,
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
    if (limited) await assert.rejects(send(), /Private Research operation unavailable/)
    else assert.deepEqual(await send(), { providerRequestId: responseId })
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
              model: policy.model,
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
    const replayed = await replay()
    assert.equal(replayed.statusCode, 202, replayed.body)
    assert.equal(replayed.json<{ task: { taskId: string } }>().task.taskId, taskId)
    assert.equal(vault.mock.callCount(), 1)
    assert.equal(dial.mock.callCount(), 1)
    assert.equal(observed[0]?.body, body)
    assert.equal(observed[0]?.headers.authorization, `Bearer ${key}`)
    assert.equal(observed[0]?.headers['openai-organization'], policy.providerOrg)
    assert.equal(observed[0]?.headers['openai-project'], policy.providerProject)
    const claim = await world.owner.query<{ metered_response: object | null; metered_cost_micros: string | null }>(
      'SELECT metered_response,metered_cost_micros FROM sophia.creative_flow_research_sends WHERE reservation_id=$1',
      [reservationId],
    )
    assert.equal(claim.rowCount, 1)
    assert.equal(claim.rows[0]?.metered_cost_micros, limited ? null : '1023')
    assert.equal(claim.rows[0]?.metered_response === null, limited)
  })
}
