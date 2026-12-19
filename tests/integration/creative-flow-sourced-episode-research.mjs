import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { claimRuntimeOutbox, dispatchRuntimeOutbox } from '../../packages/persistence/src/index.ts'
import { bindResearchRequest } from '../../apps/worker/src/creative-flow-research-metering.ts'
import { createCreativeFlowResearchAccess } from '../../apps/worker/src/creative-flow-research-sender.ts'

export const sha = (text) => createHash('sha256').update(text).digest('hex')

export async function dispatchEpisodeCreate(world, name) {
  const claimed = await claimRuntimeOutbox(world.worker, name, 10, 30)
  const [delivery] = claimed.filter(
    (row) => row.project_id === world.policy.projectId && row.destination === 'native.create',
  )
  assert.ok(delivery?.lease_token)
  const receipt = await dispatchRuntimeOutbox(world.worker, world.policy.projectId, delivery.id, delivery.lease_token)
  assert.equal(receipt.result, 'enqueued')
}

export async function acceptSourcedEpisodeBrief(world, pins) {
  const mission = '/api/v1/projects/' + world.policy.projectId + '/mission'
  const facts = [
    'Fictional Finch A starts with the shore analyst assigning.',
    'Fictional Finch B requires vessel acknowledgement before shore assigns.',
  ]
  const notes = []
  for (const text of facts) {
    const response = await world.signed(mission + '/entries', { kind: 'observation', epistemic: 'observed', text })
    assert.equal(response.statusCode, 202, response.body)
    notes.push(response.json())
  }
  const proposed = await world.signed(mission + '/proposals', {
    kind: 'mission',
    statement: ['Compare the fictional Finch handoffs.', ...pins].join('\n'),
    supportingEntryIds: notes.map(({ entryId }) => entryId),
  })
  assert.equal(proposed.statusCode, 202, proposed.body)
  const { decisionId, decisionRevision } = proposed.json()
  const accepted = await world.signed(mission + '/proposals/' + decisionId + '/decision', {
    decision: 'accept',
    expectedRevision: decisionRevision,
  })
  assert.equal(accepted.statusCode, 202, accepted.body)
  const { projectId, resourceId, ownerId, executorDigest } = world.policy
  await world.owner.query(
    `
    INSERT INTO sophia.creative_flow_live_research_reviews(project_id,resource_id,owner_id,brief_decision_id,
     scope_sha256,executor_digest,review_ref)
    VALUES($1,$2,$3,$4,sophia.creative_flow_live_research_scope($1,$4),$5,$6)
  `,
    [projectId, resourceId, ownerId, decisionId, executorDigest, randomUUID()],
  )
  return { decisionId, sources: [...notes.map(({ sourceId }) => sourceId), accepted.json().sourceId], facts }
}

export async function runtimeReceipt(runtime, attemptId, expectedCommand) {
  const response = await runtime('commands?after=0&waitMs=0')
  assert.equal(response.statusCode, 200, response.body)
  const { command } = response.json().commands.find(({ command: cmd }) => cmd.binding.attemptId === attemptId)
  assert.equal(command.kind, 'create')
  if (expectedCommand) assert.equal(command.payload.route, expectedCommand)
  const session = { attemptId, nativeSessionId: 'sophia-' + attemptId }
  const delivered = await runtime('receipts', {
    receipts: [
      {
        ...session,
        commandId: command.commandId,
        stage: 'delivered',
        nativeSequence: 1,
        evidenceRefs: [],
        observedAt: new Date().toISOString(),
        reason: null,
      },
    ],
  })
  assert.equal(delivered.statusCode, 204, delivered.body)
  return { command, session }
}

function researchSender(world, session) {
  const policy = { ...world.policy, ...world.enrollment }
  const provider = 'openai-creative-flow-research'
  let scripted
  let calls = 0
  const access = createCreativeFlowResearchAccess({
    privateSender: world.privateSender,
    scopedApi: world.api,
    policy,
    resolveQualifiedVault: async (locator) => ({ ...locator, credential: 'fictional-no-provider' }),
    transport: async (url, init) => {
      assert.equal(url, 'https://api.openai.com/v1/responses')
      assert.equal(init.redirect, 'error')
      assert.ok(scripted)
      const id = 'resp_episode_fictional_' + ++calls
      return Response.json({
        id,
        model: policy.model,
        status: 'completed',
        service_tier: 'default',
        output: [{ ...scripted, type: 'function_call', status: 'completed', call_id: id }],
        usage: {
          input_tokens: 321,
          output_tokens: 22,
          total_tokens: 343,
          input_tokens_details: { cached_tokens: 0, cache_write_tokens: 321 },
        },
      })
    },
  })
  return async (name, args, input) => {
    scripted = { name, arguments: JSON.stringify(args) }
    const body = JSON.stringify({
      model: policy.model,
      max_output_tokens: policy.maxOutputTokens,
      service_tier: 'default',
      stream: false,
      store: false,
      parallel_tool_calls: false,
      input: [{ role: 'user', content: input }],
      tools: ['research_read_context', 'research_write_draft', 'research_submit_result', 'research_report_blocker'].map(
        (tool) => ({ type: 'function', name: tool }),
      ),
    })
    const evidence = bindResearchRequest(policy, {
      body,
      inputBound: policy.maxInputBytes + policy.framingTokens,
      amountUsd: policy.boundMicros / 1e6,
    })
    const reserved = await world.runtime('research/reserve', {
      ...session,
      callId: name,
      kind: 'model',
      provider,
      amountUsd: policy.boundMicros / 1e6,
    })
    assert.equal(reserved.statusCode, 200, reserved.body)
    const { reservationId } = reserved.json()
    const signal = AbortSignal.timeout(5000)
    const { output } = await access.withSendScope(evidence, async () => {
      const authority = await access.access.claim(
        {
          tokenSha256: world.tokenSha256,
          runtimeUnitId: world.runtimeUnit,
          bridgeInstanceId: world.bridge,
          request: { ...session, reservationId },
        },
        signal,
      )
      assert.ok(authority)
      const key = await access.access.resolveVault(policy, signal)
      const result = await access.access.fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        redirect: 'error',
        signal,
        body,
        headers: {
          authorization: 'Bearer ' + key,
          'openai-organization': policy.providerOrg,
          'openai-project': policy.providerProject,
          'content-type': 'application/json',
          'user-agent': 'fictional-episode/1',
        },
      })
      const output = await result.json()
      return { providerRequestId: output.id, output }
    })
    const settled = await world.runtime('research/settle', {
      ...session,
      reservationId,
      outcome: 'settled',
      providerRequestId: output.id,
      costUsd: 0.001023,
      usage: {
        provider,
        model: policy.model,
        inputTokens: 0,
        outputTokens: 22,
        cacheReadTokens: 0,
        cacheWriteTokens: 321,
      },
    })
    assert.equal(settled.statusCode, 200, settled.body)
    assert.equal(output.output[0].name, name)
    return JSON.parse(output.output[0].arguments)
  }
}

export async function publishSourcedEpisodeResearch(world, brief) {
  const { conversationId, runtime } = world
  const key = randomUUID()
  const question = 'Which actor can act first in each fictional Finch workflow?'
  const start = () =>
    world.signed(
      '/api/v1/conversations/' + conversationId + '/research/qualified',
      { briefDecisionId: brief.decisionId, question },
      key,
    )
  const admitted = await start()
  assert.equal(admitted.statusCode, 202, admitted.body)
  const original = admitted.json()
  assert.equal(original.message.text, question)
  await dispatchEpisodeCreate(world, 'fictional-funded-research')
  const { session } = await runtimeReceipt(runtime, original.task.attemptId, 'creative-flow-research-model-v1')
  const reportContext = await runtime('research/context', session)
  assert.equal(reportContext.statusCode, 200, reportContext.body)
  const { inputs, question: recordedQuestion } = reportContext.json()
  assert.equal(recordedQuestion, question)
  const facts = []
  const citations = brief.sources.slice(0, 2)
  for (const citation of citations) {
    assert.ok(inputs.some(({ sourceId }) => sourceId === citation))
    const page = await runtime('research/context', { ...session, sourceId: citation })
    assert.equal(page.statusCode, 200, page.body)
    facts.push(page.json().text)
  }
  for (const [index, fact] of facts.entries()) assert.ok(fact.includes(brief.facts[index]))
  const send = researchSender(world, session)
  const text = `# Fictional Finch handoffs\n\nIn A, shore assigns first [${citations[0]}]. In B, vessel acknowledgement precedes shore assignment [${citations[1]}].\n`
  const draft = await send('research_write_draft', { text, expectedSha256: null }, [question, ...facts].join('\n'))
  const written = await runtime('research/draft', { ...session, ...draft, callId: 'write-episode' })
  assert.equal(written.statusCode, 200, written.body)
  const result = await send(
    'research_submit_result',
    {
      draftSha256: sha(text),
      title: 'Fictional Finch handoffs',
      summary: 'Two fictional orders.',
      resultSummary: 'A and B start with different roles.',
      limitations: ['Fictional data only.'],
      citations,
    },
    text,
  )
  const submitted = await runtime('research/submit', { ...session, callId: 'submit-episode', result })
  assert.equal(submitted.statusCode, 200, submitted.body)
  const publication = submitted.json()
  assert.equal(publication.taskId, original.task.taskId)
  assert.equal(publication.sha256, sha(text))
  const replay = await start()
  assert.equal(replay.statusCode, 202, replay.body)
  assert.deepEqual(replay.json(), original)
  return { publication, citations, text }
}
