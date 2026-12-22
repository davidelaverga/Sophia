import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { writeFileSync, readFileSync } from 'node:fs'
import { dispatchOnce } from '../../apps/worker/src/runtime-dispatch.ts'
import { awaitReady, readMeter, signedTask, until } from '../support/creative-flow-research-installed.fixture.mjs'

export const sha = (text) => createHash('sha256').update(text).digest('hex')

export async function dispatchEpisodeCreate(world, name) {
  const pass = await dispatchOnce(world.worker, { workerId: name })
  assert.equal(pass.lost, 0)
  assert.equal(pass.outcomes.filter(({ result }) => result === 'enqueued').length, 1)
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

export async function publishSourcedEpisodeResearch(fixture, brief) {
  const { world, runtime, approval, proceed, selectOperation, trace } = fixture
  const { conversationId } = world
  await awaitReady(world, runtime)
  writeFileSync(approval, JSON.stringify(await world.qualify()), { mode: 0o600 })
  writeFileSync(proceed, 'allow deterministic Research provider', { mode: 0o600 })
  const key = randomUUID()
  const question = 'Who acts first in each fictional Finch handoff?'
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
  const { task } = original
  selectOperation(task)
  await dispatchEpisodeCreate(world, 'fictional-funded-research')
  const { completed, meter } = await until(async () => {
    const meter = await readMeter(world, task)
    const completed = await signedTask(world, task.taskId)
    if (['failed', 'cancelled', 'outcome_unknown'].includes(completed.task.state)) {
      const { state, phase, reason } = completed.task
      const reservations = meter.map(({ state, claims, delivered, ended }) => ({ state, claims, delivered, ended }))
      throw new Error(
        'Installed Research ended without a published report: ' + JSON.stringify({ state, phase, reason, reservations }),
      )
    }
    if (!meter[0]?.ended || completed.task.phase !== 'result_ready' || !completed.result?.provider) return false
    return { completed, meter }
  }, 'Installed Research did not record its native turn end and publish the signed sourced report with usage')
  assert.equal(completed.result.provider, 'openai-creative-flow-research')
  assert.equal(completed.result.model, world.policy.model)
  assert.equal(completed.result.inputTokens, 0)
  assert.equal(completed.result.outputTokens, 22)
  assert.equal(completed.result.cacheReadTokens, 0)
  assert.equal(completed.result.cacheWriteTokens, 321)
  const output = completed.result.outputs?.find(({ format }) => format === 'markdown')
  assert.ok(output && completed.task.artifactId)
  const report = await world.read('/api/v1/sources/' + output.sourceId + '/content')
  assert.equal(report.statusCode, 200, report.body)
  const { text } = report.json()
  assert.equal(sha(text), output.sha256)
  const citations = [...text.matchAll(/\[([12])\]\(([a-f0-9-]{36})\)/gu)]
    .sort((a, b) => Number(a[1]) - Number(b[1]))
    .map((match) => match[2])
  assert.deepEqual(citations, brief.sources.slice(0, 2))

  assert.equal(meter.length, 6)
  assert.equal(new Set(meter.map(({ id }) => id)).size, 6)
  assert.ok(
    meter.every(
      ({ state, claims, delivered, settled_usd }) =>
        state === 'settled' && claims === 6 && delivered === 1 && settled_usd === '0.001023',
    ),
  )
  const providerTrace = readFileSync(trace, 'utf8')
  assert.equal(providerTrace.split('\n').filter((line) => line.startsWith('provider:')).length, 6)
  const replay = await start()
  assert.equal(replay.statusCode, 202, replay.body)
  assert.deepEqual(replay.json(), original)
  const reloaded = await signedTask(world, task.taskId)
  assert.deepEqual(reloaded.result, completed.result)
  assert.equal(readFileSync(trace, 'utf8'), providerTrace)
  return {
    publication: {
      outcome: 'published',
      taskId: task.taskId,
      artifactId: completed.task.artifactId,
      versionId: output.artifactVersionId,
      sourceId: output.sourceId,
      sha256: output.sha256,
    },
    citations,
    text,
  }
}
