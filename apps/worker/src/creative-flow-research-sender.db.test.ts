import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { it } from 'node:test'
import {
  RESEARCH_PROVIDER,
  requireSettledResearchTurn,
  type ResearchClaimRequest,
} from './creative-flow-research-ledger.ts'
import { createCreativeFlowResearchAccess, type CreativeFlowResearchPolicy } from './creative-flow-research-sender.ts'
import { bindResearchRequest } from './creative-flow-research-metering.ts'
import { admitResearch, researchFixture } from './creative-flow-research-fixture.ts'

const endpoint = 'https://api.openai.com/v1/responses'
const responseId = 'resp_cf_fictional_research'

function preparedRequest(policy: CreativeFlowResearchPolicy & { framingTokens: number }) {
  const { body } = providerOptions(policy, 'fictional-vault-value', new AbortController().signal)
  if (typeof body !== 'string') throw new Error('Expected serialized fictional request')
  return bindResearchRequest(policy, {
    body,
    inputBound: policy.maxInputBytes + policy.framingTokens,
    amountUsd: policy.boundMicros / 1e6,
  })
}

function providerOptions(policy: CreativeFlowResearchPolicy, credential: string, signal: AbortSignal): RequestInit {
  return {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: {
      authorization: `Bearer ${credential}`,
      'openai-organization': policy.providerOrg,
      'openai-project': policy.providerProject,
      'content-type': 'application/json',
      'user-agent': 'fictional-research-fixture/1',
    },
    body: JSON.stringify({
      model: policy.model,
      reasoning: { effort: 'medium' },
      max_output_tokens: policy.maxOutputTokens,
      service_tier: 'default',
      stream: false,
      store: false,
      parallel_tool_calls: false,
      input: [{ role: 'user', content: 'Fictional Finch only' }],
      tools: ['research_read_context', 'research_write_draft', 'research_submit_result', 'research_report_blocker'].map(
        (name) => ({ type: 'function', name }),
      ),
    }),
  }
}

function deniedBy(message: string) {
  return (error: unknown) => error instanceof Error && error.cause instanceof Error && error.cause.message === message
}

it('checks committed Research sends and refuses revoked or closed reservations after vault lookup', async (t) => {
  const world = await researchFixture(t, { ownerMetered: true, senderTurn: true })
  const { owner, privateSender, runtime, tokenSha256, runtimeUnit, bridge } = world
  assert.ok(world.enrollment)
  const policy = { ...world.policy, ...world.enrollment }
  const { taskId, attemptId, nativeSessionId } = await admitResearch(world)
  const session = { attemptId, nativeSessionId }
  const evidence = preparedRequest(policy)
  const signal = new AbortController().signal
  let lookups = 0
  let posts = 0
  let atVault: (() => Promise<void>) | undefined
  let otherVault: string | undefined
  let ambiguous = false
  let mutated = false
  const connector = createCreativeFlowResearchAccess({
    privateSender,
    policy,
    resolveQualifiedVault: async (locator) => {
      lookups++
      assert.equal(locator.vaultRef, policy.vaultRef)
      assert.equal(locator.ownerId, policy.ownerId)
      await atVault?.()
      return { ...locator, vaultRef: otherVault ?? locator.vaultRef, credential: 'fictional-vault-value' }
    },
    openTransport: () => (url, init) => {
      assert.equal(url, endpoint)
      assert.equal(init.redirect, 'error')
      assert.equal(new Headers(init.headers).get('user-agent'), 'fictional-research-fixture/1')
      posts++
      if (ambiguous) return Promise.reject(new Error('Fictional provider response lost'))
      return Promise.resolve(
        Response.json({
          id: responseId,
          status: 'completed',
          model: policy.model,
          service_tier: 'default',
          output: [],
          usage: {
            input_tokens: 321,
            output_tokens: 22,
            total_tokens: 343,
            input_tokens_details: { cached_tokens: 0, cache_write_tokens: 321 },
          },
        }),
      )
    },
  })

  async function reserve(callId: string): Promise<ResearchClaimRequest> {
    const reservation = await runtime('research/reserve', {
      ...session,
      callId,
      kind: 'model',
      provider: RESEARCH_PROVIDER,
      amountUsd: policy.boundMicros / 1e6,
    })
    assert.equal(reservation.statusCode, 200, reservation.body)
    return {
      tokenSha256,
      runtimeUnitId: runtimeUnit,
      bridgeInstanceId: bridge,
      request: { ...session, reservationId: reservation.json<{ reservationId: string }>().reservationId },
    }
  }
  async function settle({ request }: ResearchClaimRequest, outcome: 'settled' | 'uncertain') {
    const response = await runtime('research/settle', {
      ...request,
      outcome,
      ...(outcome === 'settled' && {
        providerRequestId: responseId,
        costUsd: 0.001023,
        usage: {
          provider: RESEARCH_PROVIDER,
          model: policy.model,
          inputTokens: 0,
          outputTokens: 22,
          cacheReadTokens: 0,
          cacheWriteTokens: 321,
        },
      }),
    })
    assert.equal(response.statusCode, 200, response.body)
  }
  async function send(input: ResearchClaimRequest) {
    return connector.withSendScope(evidence, async () => {
      const authority = await connector.access.claim(input, signal)
      if (!authority) throw new Error('Already claimed')
      assert.equal(authority.taskId, taskId)
      assert.equal(authority.boundMicros, policy.boundMicros)
      const credential = await connector.access.resolveVault(policy, signal)
      const outbound = providerOptions(policy, credential, signal)
      if (mutated && typeof outbound.body === 'string') outbound.body = outbound.body.replace('Fictional', 'Changed!!')
      const response = await connector.access.fetch(endpoint, outbound)
      return { status: response.status, providerRequestId: responseId }
    })
  }
  async function claims() {
    const { rows } = await owner.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM sophia.creative_flow_research_sends WHERE (project_id,task_id)=($1,$2)',
      [policy.projectId, taskId],
    )
    return rows[0]?.count
  }

  const first = await reserve('first')
  const overprivileged = createCreativeFlowResearchAccess({
    privateSender: owner,
    policy,
    resolveQualifiedVault: () => {
      throw new Error('Overprivileged caller reached the vault')
    },
    openTransport: () => {
      throw new Error('Overprivileged caller reached the transport')
    },
  })
  await assert.rejects(
    overprivileged.withSendScope(evidence, async () => {
      await overprivileged.access.claim(first, signal)
      return { providerRequestId: responseId }
    }),
    deniedBy('Private Research sender unavailable'),
  )
  assert.equal(await claims(), 0)
  const alteredConnector = (altered: CreativeFlowResearchPolicy) =>
    createCreativeFlowResearchAccess({
      privateSender,
      policy: altered,
      resolveQualifiedVault: () => assert.fail('Changed approval reached the vault'),
      openTransport: () => assert.fail('Changed approval reached the transport'),
    })
  const noApproval = { ...policy }
  Reflect.deleteProperty(noApproval, 'approval')
  assert.throws(() => alteredConnector(noApproval), /Invalid private Research approval/)
  assert.throws(
    () => alteredConnector({ ...policy, approval: { ...policy.approval, cacheRetention: 'extended' } }),
    /Invalid private Research approval/,
  )
  assert.throws(
    () => alteredConnector({ ...policy, prices: { ...policy.prices, cacheRead: 0.2 } }),
    /Invalid private Research pilot rates/,
  )
  const drift = [
    { ...policy, maxInputBytes: policy.maxInputBytes + 1, framingTokens: policy.framingTokens - 1 },
    { ...policy, approval: { ...policy.approval, pricingRegion: 'another-fictional-region' } },
    { ...policy, approval: { ...policy.approval, senderLogin: 'different_finch_sender' } },
    { ...policy, approval: { ...policy.approval, approvalRef: randomUUID() } },
    { ...policy, policySha256: '0'.repeat(64) },
  ]
  for (const altered of drift) {
    const wrongTerms = alteredConnector(altered)
    await assert.rejects(
      wrongTerms.withSendScope({ ...evidence, policySha256: altered.policySha256 }, async () => {
        await wrongTerms.access.claim(first, signal)
        return { providerRequestId: responseId }
      }),
      deniedBy('Private Research terms differ from the enrolled approval'),
    )
  }
  assert.equal(await claims(), 0, 'altered approval terms cannot consume a claim')

  assert.throws(
    () => alteredConnector({ ...policy, boundMicros: policy.boundMicros + 1 }),
    /Invalid private Research pilot rates/,
  )
  assert.equal(await claims(), 0, 'a mismatched cap rolls the fresh claim back')
  await assert.rejects(privateSender.query('SELECT id FROM sophia.research_reservations'), { code: '42501' })
  await assert.rejects(world.api.query('SELECT sophia.check_creative_flow_research_sender_turn(NULL,NULL,NULL,NULL)'), {
    code: '42501',
  })
  const turnGrant = 'EXECUTE ON FUNCTION sophia.check_creative_flow_research_sender_turn(bytea,text,text,jsonb)'
  await owner.query(`REVOKE ${turnGrant} FROM sophia_creative_flow_research_sender`)
  try {
    await assert.rejects(send(first), deniedBy('Private Research sender unavailable'))
    assert.deepEqual([lookups, posts, await claims()], [0, 0, 0])
  } finally {
    await owner.query(`GRANT ${turnGrant} TO sophia_creative_flow_research_sender`)
  }
  atVault = async () => assert.equal(await claims(), 1, 'a separate connection can see the claim before vault access')
  const result = await send(first)
  assert.deepEqual(result, { status: 200, providerRequestId: responseId })
  await assert.rejects(send(first), /Already claimed/)
  assert.deepEqual([lookups, posts, await claims()], [1, 1, 1])
  const predecessor = { taskId, reservationId: first.request.reservationId, policySha256: policy.policySha256 }
  const control = () => ({ signal, deadline: performance.now() + 5000 })
  await assert.rejects(
    requireSettledResearchTurn(privateSender, first, predecessor, control()),
    deniedBy('Previous private Research turn is unconfirmed'),
  )
  await settle(first, 'settled')
  await requireSettledResearchTurn(privateSender, first, predecessor, control())
  await assert.rejects(
    requireSettledResearchTurn(
      privateSender,
      { ...first, request: { ...first.request, nativeSessionId: 'foreign-fictional-session' } },
      predecessor,
      control(),
    ),
  )

  const mismatched = await reserve('wrong-vault')
  atVault = undefined
  otherVault = randomUUID()
  await assert.rejects(send(mismatched), /Qualified Research vault unavailable/)
  assert.deepEqual([lookups, posts, await claims()], [2, 1, 2])
  await settle(mismatched, 'uncertain')
  otherVault = undefined

  const unknown = await reserve('ambiguous-result')
  ambiguous = true
  await assert.rejects(send(unknown), /Private Research operation unavailable/)
  assert.deepEqual([lookups, posts, await claims()], [3, 2, 3])
  await settle(unknown, 'uncertain')
  await assert.rejects(send(unknown))
  assert.deepEqual([lookups, posts, await claims()], [3, 2, 3])
  const release = await runtime('research/settle', { ...unknown.request, outcome: 'released' })
  assert.equal(release.statusCode, 403, release.body)
  ambiguous = false

  const closed = await reserve('closed-at-vault')
  atVault = () => settle(closed, 'uncertain')
  await assert.rejects(send(closed), deniedBy('Research metered send is no longer available'))
  assert.deepEqual([lookups, posts, await claims()], [4, 2, 4])

  const wrongBody = await reserve('changed-body')
  atVault = undefined
  mutated = true
  await assert.rejects(send(wrongBody), /Research request exceeds its qualification/)
  assert.deepEqual([lookups, posts, await claims()], [5, 2, 5])
  await settle(wrongBody, 'uncertain')
  mutated = false

  const revoked = await reserve('revoked-at-vault')
  atVault = async () => {
    await owner.query(
      "UPDATE sophia.creative_flow_live_stage_grants SET revoked_at=clock_timestamp() WHERE resource_id=$1 AND stage='research'",
      [policy.resourceId],
    )
  }
  await assert.rejects(send(revoked))
  assert.deepEqual([lookups, posts, await claims()], [6, 2, 6])
  await settle(revoked, 'uncertain')
  const ledger = await owner.query<{ state: string; reserved_usd: string }>(
    'SELECT state,reserved_usd FROM sophia.research_reservations WHERE project_id=$1 AND id=ANY($2::uuid[])',
    [policy.projectId, [revoked.request.reservationId, unknown.request.reservationId]],
  )
  assert.deepEqual(ledger.rows, [
    { state: 'uncertain', reserved_usd: '0.052480' },
    { state: 'uncertain', reserved_usd: '0.052480' },
  ])
  t.diagnostic(
    JSON.stringify({
      projectId: policy.projectId,
      taskId,
      successfulReservation: first.request.reservationId,
      revokedReservation: revoked.request.reservationId,
      ambiguousReservation: unknown.request.reservationId,
      committedClaims: await claims(),
      fakePosts: posts,
      revokedPosts: 0,
      gateway: 'loopback fixture',
    }),
  )
})
