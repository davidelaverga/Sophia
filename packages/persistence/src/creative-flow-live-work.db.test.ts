import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { test, type TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { createTestDatabase, seedProject, type TestDatabase } from '@sophia/test-support'
import type { CreativeFlowPilotScope } from '@sophia/contracts'
import {
  parseConversationMessagePage,
  parseConversationMessageSent,
  parseConversationStarted,
} from '@sophia/contracts/validate'
import type pg from 'pg'
import { buildSignedApp } from '../../../apps/api/src/app.ts'
import { createActorVerifier } from '../../../apps/api/src/auth.ts'
import { CREATIVE_FLOW_OPENAI_ROUTE } from './creative-flow-ask.ts'
import { claimCreativeFlowLive, finishCreativeFlowLive } from './creative-flow-live-funding.ts'
import {
  authorizeCreativeFlowLiveAskSend,
  claimCreativeFlowLiveAsk,
  readCreativeFlowLiveAskAuthorization,
  recordCreativeFlowLiveAskOutcome,
  type CreativeFlowLiveAskOutcome,
} from './creative-flow-live-ask-completion.ts'
import { createPool, withActor, withService } from './tx.ts'

const issuer = 'http://127.0.0.1/auth/v1'
const digest = createHash('sha256').update('fictional Finch private Work executor').digest('hex')
const question = 'What changes after the fictional Finch vessel acknowledges the finding?'
const expires = () => new Date(Date.now() + 3_600_000).toISOString()
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

function bearer(actor: string, secret: string): string {
  const token = `${encode({ alg: 'HS256' })}.${encode({ sub: actor, iss: issuer, aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600 })}`
  return 'Bearer ' + token + '.' + createHmac('sha256', secret).update(token).digest('base64url')
}

async function startStockApi(t: TestContext, db: TestDatabase, pilot: CreativeFlowPilotScope) {
  const secret = randomBytes(32).toString('base64url')
  const child = spawn(process.execPath, ['apps/api/src/server.ts'], {
    env: {
      PATH: process.env.PATH ?? '',
      HOST: '127.0.0.1',
      PORT: '0',
      SOPHIA_API_DATABASE_URL: db.apiUrl,
      SOPHIA_CONVERSATIONS: 'on',
      SOPHIA_CREATIVE_FLOW_LIVE_WORK: 'on',
      SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID: pilot.actorId,
      SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID: pilot.projectId,
      SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID: pilot.conversationId,
      SUPABASE_JWT_ISSUER: issuer,
      SUPABASE_JWT_SECRET: secret,
      STUDIO_ORIGINS: 'http://127.0.0.1:4173',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const closed = once(child, 'close')
  const lines = createInterface({ input: child.stdout })
  let stderr = ''
  child.stderr.setEncoding('utf8').on('data', (part: string) => (stderr += part))
  t.after(async () => {
    lines.close()
    child.kill('SIGTERM')
    if ((await Promise.race([closed, delay(5_000, 'timeout', { ref: false })])) === 'timeout') child.kill('SIGKILL')
    await closed
  })
  const listening = Promise.withResolvers<string>()
  lines.on('line', (line) => {
    const origin = /Server listening at (http:\/\/127\.0\.0\.1:\d+)/.exec(line)?.[1]
    if (origin) listening.resolve(origin)
  })
  const origin = await Promise.race([listening.promise, closed.then(() => null), delay(10_000, null, { ref: false })])
  assert.ok(origin, stderr)
  return async (path: string, method: 'GET' | 'PUT' | 'POST', actor?: string, payload?: object, key?: string) =>
    fetch(origin + path, {
      method,
      signal: AbortSignal.timeout(5_000),
      headers: {
        ...(actor ? { authorization: bearer(actor, secret) } : {}),
        ...(key ? { 'idempotency-key': key } : {}),
        ...(payload ? { 'content-type': 'application/json' } : {}),
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    })
}

async function openPilotWork(
  pool: pg.Pool,
  store: pg.Pool,
  { actorId, projectId }: Pick<CreativeFlowPilotScope, 'actorId' | 'projectId'>,
  { title, text }: { title: string; text: string },
): Promise<CreativeFlowPilotScope> {
  await store.query("SELECT sophia.set_conversation_settings($1,'enabled','Fictional Finch signed live Work')", [
    projectId,
  ])
  const secret = randomBytes(32).toString('base64url')
  const app = buildSignedApp(
    {
      pool,
      conversations: true,
      verifyActor: createActorVerifier({ issuer, audience: 'authenticated', secret }),
    },
    null,
  )
  try {
    const opened = await app.inject({
      method: 'POST',
      url: `/api/v1/projects/${projectId}/conversations`,
      headers: { authorization: bearer(actorId, secret), 'idempotency-key': randomUUID() },
      payload: { title, text, askSophia: false },
    })
    assert.equal(opened.statusCode, 202)
    const { conversation } = parseConversationStarted(opened.json<unknown>())
    return { actorId, projectId, conversationId: conversation.id }
  } finally {
    await app.close()
  }
}

async function enrollFixture(store: pg.Pool, project: string, founder: string, metered = false) {
  const resource = randomUUID()
  const payer = randomUUID()
  const secretRef = randomUUID()
  const evidence = randomUUID()
  const expiry = expires()
  await store.query(
    "INSERT INTO sophia.api_accounts(id,owner_id,provider,label,total_cap_usd) VALUES($1,$2,'openai','Fictional Finch pilot',150)",
    [payer, founder],
  )
  await store.query(
    `INSERT INTO sophia.creative_flow_resources(id,project_id,owner_id,account_id,provider_org,provider_project,
      secret_ref,qualification_ref,no_cash_evidence_ref,expiry_evidence,funding_limit_micros)
      VALUES ($1,$2,$3,$4,'org-fictional-finch','proj-fictional-finch',$5,$6,$7,$8,9000)`,
    [resource, project, founder, payer, secretRef, randomUUID(), evidence, expiry],
  )
  await store.query('INSERT INTO sophia.creative_flow_budget(limit_micros) VALUES(5000)')
  await store.query(
    `INSERT INTO sophia.creative_flow_live_payer(resource_id,no_cash_evidence_ref,isolation_evidence_ref,
     external_limit_micros,attested_at,assurance_expiry,promotional_expiry) VALUES($1,$2,$3,4500,clock_timestamp(),$4,$4)`,
    [resource, evidence, randomUUID(), expiry],
  )
  const grant = await store.query<{ id: string }>("SELECT sophia.conversation_new_lineage($1,$2)->>'lineageId' AS id", [
    project,
    {
      unit: 'usd',
      routeId: CREATIVE_FLOW_OPENAI_ROUTE,
      credentialRef: `cf-vault:${secretRef}`,
      ownerResourceRef: resource,
      approvalRef: 'fictional-live-work',
      expiresAt: expiry,
      subjects: [founder],
      maxCallsPerReply: 1,
      totalCallCap: 10,
      replyPriceCapMicros: metered ? 4500 : 3000,
      totalPriceCapMicros: metered ? 4800 : 4000,
    },
  ])
  const lineageId = grant.rows[0]?.id
  assert.ok(lineageId)
  await store.query('SELECT sophia.conversation_pin_execution($1,$2)', [
    project,
    {
      lineageId,
      routeId: CREATIVE_FLOW_OPENAI_ROUTE,
      execution: 'service',
      approvalRef: 'fictional-live-work-executor',
      executorArtifactDigest: digest,
    },
  ])
  await store.query('INSERT INTO sophia.creative_flow_private_executors VALUES ($1,$2,$3,$4,1,$5)', [
    project,
    resource,
    founder,
    lineageId,
    digest,
  ])
  await store.query("INSERT INTO sophia.creative_flow_live_stage_grants VALUES ($1,'ask',$2,$3,$5,$6,$4,NULL)", [
    resource,
    CREATIVE_FLOW_OPENAI_ROUTE,
    digest,
    expiry,
    metered ? 4500 : 3500,
    metered ? 4048 : 1000,
  ])
  return { resource, payer, secretRef, evidence }
}

async function counts(store: pg.Pool, project: string) {
  const { rows } = await store.query<Record<string, number>>(
    `SELECT (SELECT count(*)::int FROM sophia.conversation_messages WHERE project_id=$1) AS messages,
      (SELECT count(*)::int FROM sophia.creative_flow_operations WHERE project_id=$1) AS operations,
      (SELECT count(*)::int FROM sophia.conversation_replies WHERE project_id=$1) AS replies,
      (SELECT count(*)::int FROM sophia.conversation_requests WHERE project_id=$1) AS requests,
      (SELECT count(*)::int FROM sophia.conversation_reservations WHERE project_id=$1) AS reservations,
      (SELECT count(*)::int FROM sophia.work_attempts WHERE project_id=$1) AS attempts,
      (SELECT count(*)::int FROM sophia.outbox WHERE project_id=$1) AS outbox`,
    [project],
  )
  return rows[0]
}

async function selection(response: Response) {
  assert.equal(response.status, 200)
  const raw = await response.text()
  const value: unknown = JSON.parse(raw)
  assert.ok(
    value && typeof value === 'object' && 'selectionRevision' in value && typeof value.selectionRevision === 'string',
  )
  return { revision: value.selectionRevision, raw }
}

test('stock signed live Work atomically saves one private reply, replays its key and irrevocably revokes queued work', async (t) => {
  const db = await createTestDatabase(undefined, { assembler: false })
  const store = createPool(db.ownerUrl)
  const api = createPool(db.apiUrl)
  t.after(async () => {
    await Promise.all([store.end(), api.end()])
    await db.drop()
  })
  const founder = randomUUID()
  const editor = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { title: 'Fictional Finch', admin: founder, editors: [editor] })
  const pilot = await openPilotWork(
    api,
    store,
    { actorId: founder, projectId },
    {
      title: 'Finch signed live Work',
      text: 'Fictional shared Team context.',
    },
  )
  const request = await startStockApi(t, db, pilot)
  const resources = `/api/v1/projects/${projectId}/creative-flow-live-resources`
  assert.equal((await request('/ready', 'GET')).status, 200)
  assert.equal((await request(resources, 'GET', founder)).status, 403)
  const { resource, secretRef, evidence } = await enrollFixture(store, projectId, founder)
  assert.equal((await request(resources, 'GET')).status, 401)
  assert.equal((await request(resources, 'GET', editor)).status, 403)
  const initial = await selection(await request(resources, 'GET', founder))
  for (const hidden of [secretRef, evidence, digest]) assert.ok(!initial.raw.includes(hidden))
  assert.match(initial.raw, /verified_no_cash/)
  assert.match(initial.raw, /"capMicros":3000/)
  const askPath = `/api/v1/conversations/${pilot.conversationId}/creative-flow-live-ask`
  const connect = { action: 'connect', resourceId: resource, selectionRevision: initial.revision }
  assert.equal((await request(resources, 'PUT', editor, connect)).status, 403)
  const priorToConnect = await withActor(api, founder, 'write', (client) =>
    client.query('SELECT sophia.send_creative_flow_live_ask($1,$2,$3,NULL,$4,$5) AS receipt', [
      pilot.conversationId,
      randomUUID(),
      question,
      resource,
      initial.revision,
    ]),
  )
  assert.deepEqual(priorToConnect.rows[0]?.receipt, { state: 'denied', reason: 'stale_selection' })
  assert.equal(
    (await request(askPath, 'POST', founder, { ...connect, action: undefined, text: question }, randomUUID())).status,
    409,
  )
  const connected = await selection(await request(resources, 'PUT', founder, connect))
  assert.match(connected.raw, new RegExp(resource))
  assert.notEqual(connected.revision, initial.revision)
  assert.equal(
    (await selection(await request(resources, 'PUT', founder, { ...connect, selectionRevision: connected.revision })))
      .revision,
    connected.revision,
  )

  const ask = { text: question, resourceId: resource, selectionRevision: connected.revision }
  assert.equal((await request(askPath, 'POST', editor, ask, randomUUID())).status, 403)
  const key = randomUUID()
  const first = await request(askPath, 'POST', founder, ask, key)
  assert.equal(first.status, 202, first.status === 202 ? '' : await first.text())
  const sent = parseConversationMessageSent(await first.json())
  assert.equal(sent.reply?.state, 'running')
  assert.equal(sent.message.text, question)
  assert.equal((await request(askPath, 'POST', founder, { ...ask, text: question + ' Again?' }, key)).status, 409)
  const ordinary = `/api/v1/conversations/${pilot.conversationId}/messages`
  assert.equal((await request(ordinary, 'POST', founder, { text: question, askSophia: false }, key)).status, 409)

  const busyKey = randomUUID()
  const denied = await withActor(api, founder, 'write', (client) =>
    client.query<{ receipt: { state: string } }>(
      'SELECT sophia.send_creative_flow_live_ask($1,$2,$3,NULL,$4,$5) AS receipt',
      [pilot.conversationId, busyKey, 'Fictional second message must remain a draft.', resource, connected.revision],
    ),
  )
  assert.equal(denied.rows[0]?.receipt.state, 'denied')
  assert.deepEqual(await counts(store, projectId), {
    messages: 2,
    operations: 1,
    replies: 1,
    requests: 2,
    reservations: 0,
    attempts: 0,
    outbox: 0,
  })

  const operation = async (requestKey: string) => {
    const { rows } = await store.query<{ id: string }>(
      'SELECT id FROM sophia.creative_flow_operations WHERE (project_id,request_key)=($1,$2)',
      [projectId, requestKey],
    )
    const id = rows[0]?.id
    assert.ok(id)
    return id
  }
  const firstId = await operation(key)
  const provider = await withService(store, (c) => claimCreativeFlowLive(c, projectId, firstId, digest))
  assert.equal(provider.send?.boundMicros, 1000)
  assert.equal(provider.send?.toolMicros, 0)
  assert.equal(provider.send?.secretRef, secretRef)
  assert.equal((await withService(store, (c) => claimCreativeFlowLive(c, projectId, firstId, digest))).send, undefined)
  await withService(store, (c) => finishCreativeFlowLive(c, projectId, firstId, { state: 'refused', usedMicros: 17 }))
  const replay = await request(askPath, 'POST', founder, ask, key)
  assert.equal(replay.status, 202)
  assert.deepEqual(parseConversationMessageSent(await replay.json()), sent)

  const nextKey = randomUUID()
  const next = await request(askPath, 'POST', founder, ask, nextKey)
  assert.equal(next.status, 202)
  const queued = parseConversationMessageSent(await next.json())
  const revoke = await selection(
    await request(resources, 'PUT', founder, { ...connect, action: 'revoke', selectionRevision: connected.revision }),
  )
  assert.match(revoke.raw, /"connectedResourceId":null/)
  assert.match(revoke.raw, /"status":"revoked"/)
  const nextId = await operation(nextKey)
  const blocked = await withService(store, (c) => claimCreativeFlowLive(c, projectId, nextId, digest))
  assert.deepEqual(blocked, { operationId: nextId, state: 'denied', reason: 'resource_revoked', preserveDraft: true })
  const after = await request(askPath, 'POST', founder, ask, nextKey)
  assert.equal(after.status, 202)
  const blockedReplay = parseConversationMessageSent(await after.json())
  assert.equal(blockedReplay.message.id, queued.message.id)
  assert.equal(blockedReplay.reply?.id, queued.reply?.id)
  assert.equal(blockedReplay.reply?.state, 'blocked')
  assert.equal(
    (await request(resources, 'PUT', founder, { ...connect, selectionRevision: revoke.revision })).status,
    409,
  )
  assert.equal(
    (await request(askPath, 'POST', founder, { ...ask, selectionRevision: revoke.revision }, randomUUID())).status,
    409,
  )
  assert.deepEqual(await counts(store, projectId), {
    messages: 3,
    operations: 2,
    replies: 2,
    requests: 3,
    reservations: 1,
    attempts: 0,
    outbox: 0,
  })
})

const approvedSource =
  'Fictional Finch protocol. The shore analyst assigns follow-up after the vessel team acknowledges the finding.'
const exactQuote = 'The shore analyst assigns follow-up after the vessel team acknowledges the finding.'
const answer = 'After the vessel team acknowledges the finding, the shore analyst assigns follow-up.'

async function completionFixture(t: TestContext) {
  const db = await createTestDatabase(undefined, { assembler: false })
  const store = createPool(db.ownerUrl)
  const api = createPool(db.apiUrl)
  t.after(async () => {
    await Promise.all([store.end(), api.end()])
    await db.drop()
  })
  const actor = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { title: 'Fictional Finch completion', admin: actor })
  const pilot = await openPilotWork(
    api,
    store,
    { actorId: actor, projectId },
    {
      title: 'Fictional Finch provider completion',
      text: 'Fictional Team discussion.',
    },
  )
  const request = await startStockApi(t, db, pilot)
  const { resource } = await enrollFixture(store, projectId, actor, true)
  const resources = `/api/v1/projects/${projectId}/creative-flow-live-resources`
  const initial = await selection(await request(resources, 'GET', actor))
  const { revision } = await selection(
    await request(resources, 'PUT', actor, {
      action: 'connect',
      resourceId: resource,
      selectionRevision: initial.revision,
    }),
  )
  const key = randomUUID()
  const asks = `/api/v1/conversations/${pilot.conversationId}/creative-flow-live-ask`
  const envelope = { text: question, resourceId: resource, selectionRevision: revision }
  const post = () => request(asks, 'POST', actor, envelope, key)
  const sentResponse = await post()
  assert.equal(sentResponse.status, 202)
  const sent = parseConversationMessageSent(await sentResponse.json())
  const { rows } = await store.query<{ id: string }>(
    'SELECT id FROM sophia.creative_flow_operations WHERE (project_id,request_key)=($1,$2)',
    [projectId, key],
  )
  const operationId = rows[0]?.id
  assert.ok(operationId)
  const sourceId = randomUUID()
  const approve = async () => {
    await store.query(
      `INSERT INTO sophia.source_objects(project_id,id,owner_id,scope,sha256,mime,storage_key,byte_length,eligible,state)
     VALUES($1,$2,$3,'project',sophia.conversation_digest($4),'text/plain','fictional-finch/'||$2::uuid::text,octet_length($4),true,'ready')`,
      [projectId, sourceId, actor, approvedSource],
    )
    await store.query('INSERT INTO sophia.source_texts VALUES($1,$2,$3)', [projectId, sourceId, approvedSource])
    await store.query(
      `INSERT INTO sophia.creative_flow_live_ask_egress(project_id,operation_id,source_id,source_sha256,
     source_revision,audience_revision,draft_sha256,approval_ref,expires_at,input_tokens_limit,input_micros_per_million,
     cached_micros_per_million,output_micros_per_million,cache_write_micros_per_million)
     SELECT p.id,o.id,s.id,s.sha256,s.eligibility_revision,p.audience_revision,o.draft_digest,$4,$5,16000,100000,10000,500000,125000
     FROM sophia.projects p JOIN sophia.creative_flow_operations o ON o.project_id=p.id
     JOIN sophia.source_objects s ON s.project_id=p.id WHERE (p.id,o.id,s.id)=($1,$2,$3)`,
      [projectId, operationId, sourceId, randomUUID(), expires()],
    )
  }
  const revoke = () =>
    request(resources, 'PUT', actor, { action: 'revoke', resourceId: resource, selectionRevision: revision })
  const messages = async () => {
    const response = await request(`/api/v1/conversations/${pilot.conversationId}/messages`, 'GET', actor)
    assert.equal(response.status, 200)
    return parseConversationMessagePage(await response.json()).messages
  }
  const read = () => withService(store, (c) => readCreativeFlowLiveAskAuthorization(c, projectId, operationId, digest))
  const claim = () => withService(store, (c) => claimCreativeFlowLiveAsk(c, projectId, operationId, digest))
  const authorize = (claimId: string) =>
    withService(store, (c) => authorizeCreativeFlowLiveAskSend(c, projectId, operationId, digest, claimId))
  const complete = (claimId: string, outcome: CreativeFlowLiveAskOutcome) =>
    withService(store, (c) =>
      recordCreativeFlowLiveAskOutcome(c, { projectId, operationId, executorArtifactDigest: digest, claimId }, outcome),
    )
  return {
    store,
    api,
    actor,
    projectId,
    operationId,
    sourceId,
    sent,
    approve,
    revoke,
    messages,
    post,
    read,
    claim,
    authorize,
    complete,
  }
}

type CompletionFixture = Awaited<ReturnType<typeof completionFixture>>

async function takeClaim(f: CompletionFixture): Promise<string> {
  const receipt = await f.claim()
  assert.equal(receipt.state, 'claimed', receipt.reason ?? '')
  assert.equal(receipt.send?.boundMicros, 4048)
  assert.ok(receipt.claimId)
  return receipt.claimId
}

const settledAnswer = () =>
  ({
    state: 'settled',
    usedMicros: 604,
    evidence: {
      responseId: 'resp_fixture_' + randomUUID(),
      answer,
      evidenceQuote: exactQuote,
      usedMicros: 604,
      usage: {
        inputTokens: 4608,
        outputTokens: 80,
        cachedInputTokens: 0,
        cacheWriteInputTokens: 4096,
        totalTokens: 4688,
      },
    },
  }) satisfies CreativeFlowLiveAskOutcome

async function accounting(f: CompletionFixture) {
  const { rows } = await f.store.query<{
    result: string
    response_id: string | null
    input_tokens: number | null
    output_tokens: number | null
    cached_input_tokens: number | null
    cache_write_input_tokens: number | null
    used: string | null
    held: string
    committed: string
  }>(
    `SELECT d.result,d.response_id,d.input_tokens,d.output_tokens,d.cached_input_tokens,d.cache_write_input_tokens,
    r.used_price_micros AS used,r.amount_price_micros AS held,sophia.creative_flow_committed(NULL) AS committed
   FROM sophia.creative_flow_live_ask_dispatches d JOIN sophia.creative_flow_operations o ON (o.project_id,o.id)=(d.project_id,d.operation_id)
   JOIN sophia.conversation_reservations r ON (r.project_id,r.reply_id)=(o.project_id,o.reply_id)
   WHERE (d.project_id,d.operation_id)=($1,$2)`,
    [f.projectId, f.operationId],
  )
  return rows[0]
}

test('private Ask completion publishes one linked answer through fresh signed Work readback', async (t) => {
  const f = await completionFixture(t)
  assert.equal(await f.read(), null)
  assert.equal((await f.claim()).send, undefined)
  await f.approve()
  const view = await f.read()
  assert.equal(view?.question, question)
  assert.equal(view?.source, approvedSource)
  assert.equal(view?.binding.signedActorId, f.actor)
  assert.equal(view?.binding.replyId, f.sent.reply?.id)
  assert.equal(view?.price.inputTokensUpperBound, 16000)
  await assert.rejects(
    withService(f.api, (c) => readCreativeFlowLiveAskAuthorization(c, f.projectId, f.operationId, digest)),
  )
  await assert.rejects(
    withActor(f.store, f.actor, 'write', (c) => claimCreativeFlowLiveAsk(c, f.projectId, f.operationId, digest)),
  )
  const id = await takeClaim(f)
  assert.equal((await f.claim()).claimId, undefined)
  assert.equal(await f.authorize(randomUUID()), null)
  const finals = await Promise.all([f.authorize(id), f.authorize(id)])
  assert.equal(finals.filter(Boolean).length, 1)
  assert.deepEqual(finals.find(Boolean), view?.binding)
  const outcome = settledAnswer()
  const proof = await f.complete(id, outcome)
  assert.equal(proof.result, 'published')
  assert.deepEqual(await f.complete(id, outcome), proof)
  assert.deepEqual(
    await f.complete(id, { ...outcome, evidence: { ...outcome.evidence, answer: 'Different answer.' } }),
    { result: 'conflict' },
  )
  const messages = await f.messages()
  const original = messages.find(({ id: messageId }) => messageId === f.sent.message.id)
  assert.ok(original)
  const originalReply = original.ask
  assert.ok(originalReply)
  assert.equal(originalReply.state, 'answered')
  const answers = messages.filter((row) => row.author === 'sophia')
  assert.equal(answers.length, 1)
  const published = answers[0]
  assert.ok(published)
  assert.equal(published.id, originalReply.answerId)
  assert.equal(published.text, answer)
  assert.deepEqual(published.replyTo, { messageId: original.id, replyId: originalReply.id })
  const replay = await f.post()
  assert.equal(replay.status, 202)
  assert.equal(parseConversationMessageSent(await replay.json()).message.id, original.id)
  assert.deepEqual(await counts(f.store, f.projectId), {
    messages: 3,
    operations: 1,
    replies: 1,
    requests: 2,
    reservations: 1,
    attempts: 0,
    outbox: 0,
  })
  assert.deepEqual(await accounting(f), {
    result: 'published',
    response_id: outcome.evidence.responseId,
    input_tokens: 4608,
    output_tokens: 80,
    cached_input_tokens: 0,
    cache_write_input_tokens: 4096,
    used: '604',
    held: '4048',
    committed: '604',
  })
  await f.store.query('UPDATE sophia.source_objects SET eligible=false WHERE (project_id,id)=($1,$2)', [
    f.projectId,
    f.sourceId,
  ])
  assert.equal((await f.messages()).find((row) => row.id === published.id)?.text, null)
  assert.equal((await f.complete(id, outcome)).result, 'withdrawn')
  assert.equal((await accounting(f))?.committed, '604')
})

test('private Ask completion settles a verified in-flight charge after signed revocation and withholds the answer', async (t) => {
  const f = await completionFixture(t)
  await f.approve()
  const id = await takeClaim(f)
  assert.ok(await f.authorize(id))
  assert.equal((await f.revoke()).status, 200)
  const outcome = settledAnswer()
  const result = await f.complete(id, outcome)
  assert.deepEqual(result, { result: 'withheld', replyId: f.sent.reply?.id, answerId: null, usedMicros: 604 })
  assert.deepEqual(await f.complete(id, outcome), result)
  assert.equal((await accounting(f))?.response_id, outcome.evidence.responseId)
  assert.equal((await accounting(f))?.committed, '604')
  assert.equal((await f.messages()).find((row) => row.id === f.sent.message.id)?.ask?.state, 'blocked')
  assert.equal((await f.messages()).filter(({ author }) => author === 'sophia').length, 0)
})

test('private Ask final authorization is blocked after signed revocation of a merely claimed operation', async (t) => {
  const f = await completionFixture(t)
  await f.approve()
  const id = await takeClaim(f)
  assert.equal((await f.revoke()).status, 200)
  assert.equal(await f.authorize(id), null)
  const result = await f.complete(id, { state: 'refused', usedMicros: 0, reason: 'authority_changed' })
  assert.deepEqual(result, { result: 'refused', replyId: f.sent.reply?.id, answerId: null, usedMicros: 0 })
  assert.equal((await accounting(f))?.committed, '0')
  assert.equal((await f.messages()).filter(({ author }) => author === 'sophia').length, 0)
})

const timeout = { state: 'uncertain', usedMicros: null, reason: 'timeout' } satisfies CreativeFlowLiveAskOutcome

for (const [label, usedMicros] of Object.entries({
  timeout: null,
  'over-bound usage': 4049,
  'the legacy 501 micro-USD price': 501,
})) {
  test(`private Ask completion holds the full claim after ${label}`, async (t) => {
    const f = await completionFixture(t)
    await f.approve()
    const id = await takeClaim(f)
    assert.ok(await f.authorize(id))
    const valid = settledAnswer()
    const outcome =
      usedMicros === null ? timeout : { ...valid, usedMicros, evidence: { ...valid.evidence, usedMicros } }
    const result = await f.complete(id, outcome)
    assert.deepEqual(result, { result: 'uncertain', replyId: f.sent.reply?.id, answerId: null, usedMicros: null })
    assert.deepEqual(await f.complete(id, timeout), result)
    assert.deepEqual(await f.complete(id, valid), { result: 'conflict' })
    assert.equal(await f.authorize(id), null)
    assert.equal((await f.claim()).send, undefined)
    assert.deepEqual(await accounting(f), {
      result: 'uncertain',
      response_id: null,
      input_tokens: null,
      output_tokens: null,
      cached_input_tokens: null,
      cache_write_input_tokens: null,
      used: null,
      held: '4048',
      committed: '4048',
    })
    assert.equal((await f.messages()).find((row) => row.id === f.sent.message.id)?.ask?.state, 'outcome_unknown')
    assert.equal((await f.messages()).filter(({ author }) => author === 'sophia').length, 0)
  })
}

for (const [label, patch] of Object.entries({
  'missing cache reads': { cachedInputTokens: undefined },
  'missing cache writes': { cacheWriteInputTokens: undefined },
  'impossible cache sum': { cachedInputTokens: 513 },
  'inconsistent total': { totalTokens: 4687 },
})) {
  test(`metered SQL holds the full signed Ask reserve with ${label}`, async (t) => {
    const f = await completionFixture(t)
    await f.approve()
    const claimId = await takeClaim(f)
    assert.ok(await f.authorize(claimId))
    const valid = settledAnswer()
    const usage = { ...valid.evidence.usage, ...patch }
    const { rows } = await withService(f.store, (c) =>
      c.query<{ receipt: unknown }>('SELECT sophia.record_creative_flow_live_ask_outcome($1,$2,$3,$4,$5) AS receipt', [
        f.projectId,
        f.operationId,
        digest,
        claimId,
        { ...valid, evidence: { ...valid.evidence, usage } },
      ]),
    )
    assert.deepEqual(rows[0]?.receipt, {
      result: 'uncertain',
      replyId: f.sent.reply?.id,
      answerId: null,
      usedMicros: null,
    })
    assert.deepEqual(await f.complete(claimId, valid), { result: 'conflict' })
    assert.equal((await accounting(f))?.committed, '4048')
    assert.equal((await f.messages()).filter(({ author }) => author === 'sophia').length, 0)
  })
}
