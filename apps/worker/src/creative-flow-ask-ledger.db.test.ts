// Exercises signed HTTP handlers and the metered 0202 transactions with an offline provider fixture.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { promisify } from 'node:util'
import { createPool } from '@sophia/persistence'
import { createTestDatabase, seedProject } from '@sophia/test-support'
import type pg from 'pg'
import { buildApp } from '../../api/src/app.ts'
import { createActorVerifier } from '../../api/src/auth.ts'
import {
  parseConversationMessagePage,
  parseConversationMessageSent,
  parseConversationStarted,
  parseCreativeFlowLiveResourceView,
} from '../../../packages/contracts/src/validate.ts'
import { ASK_DELIVERY_ROUTINE, dispatchPrivateCreativeFlowAsk } from './creative-flow-ask-ledger.ts'
import { executePrivateAsk, type PrivateAskSenderSession } from './creative-flow-ask-private.ts'
import { ASK_MODEL, ASK_ROUTE, ASK_URL, responsesBody, sha256 } from './creative-flow-ask-responses.ts'

const issuer = 'http://127.0.0.1/auth/v1'
const executorArtifactDigest = sha256('Fictional Finch private Work executor')
const question = 'What follows the fictional vessel’s acknowledgment?'
const evidenceQuote = 'The shore analyst assigns follow-up after the vessel team acknowledges the finding.'
const source = 'Fictional Finch protocol. ' + evidenceQuote
const answer = 'After acknowledgment, the shore analyst assigns the follow-up.'
const fixtureKey = 'finch-mocked-transport-only'
const providerOrg = 'org-fictional-finch'
const providerProject = 'proj-fictional-finch'
const expiry = () => new Date(Date.now() + 3_600_000).toISOString()
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
const requestSha256 = sha256(responsesBody(question, source))

function bearer(actor: string, secret: string): string {
  const token =
    encode({ alg: 'HS256' }) +
    '.' +
    encode({
      sub: actor,
      iss: issuer,
      aud: 'authenticated',
      role: 'authenticated',
      exp: Math.floor(Date.now() / 1000) + 600,
    })
  return 'Bearer ' + token + '.' + createHmac('sha256', secret).update(token).digest('base64url')
}

/** Operator-owned setup only. Selection, saved Work and revocation run through the signed API. */
async function enrollFixture(store: pg.Pool, projectId: string, actor: string, stageMicros: number) {
  const resourceId = randomUUID()
  const payerAccountId = randomUUID()
  const secretRef = randomUUID()
  const evidence = randomUUID()
  const expiresAt = expiry()
  await store.query("SELECT sophia.set_conversation_settings($1,'enabled','Fictional Finch')", [projectId])
  await store.query(
    "INSERT INTO sophia.api_accounts(id,owner_id,provider,label,total_cap_usd) VALUES($1,$2,'openai','Fictional Finch',150)",
    [payerAccountId, actor],
  )
  await store.query(
    `INSERT INTO sophia.creative_flow_resources(id,project_id,owner_id,account_id,provider_org,provider_project,
      secret_ref,qualification_ref,no_cash_evidence_ref,expiry_evidence,funding_limit_micros)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,9000)`,
    [
      resourceId,
      projectId,
      actor,
      payerAccountId,
      providerOrg,
      providerProject,
      secretRef,
      randomUUID(),
      evidence,
      expiresAt,
    ],
  )
  await store.query('INSERT INTO sophia.creative_flow_budget(limit_micros) VALUES(5000)')
  await store.query(
    `INSERT INTO sophia.creative_flow_live_payer(resource_id,no_cash_evidence_ref,isolation_evidence_ref,
      external_limit_micros,attested_at,assurance_expiry,promotional_expiry) VALUES($1,$2,$3,4500,clock_timestamp(),$4,$4)`,
    [resourceId, evidence, randomUUID(), expiresAt],
  )
  const grant = await store.query<{ id: string }>("SELECT sophia.conversation_new_lineage($1,$2)->>'lineageId' AS id", [
    projectId,
    {
      unit: 'usd',
      routeId: ASK_ROUTE,
      credentialRef: `cf-vault:${secretRef}`,
      ownerResourceRef: resourceId,
      approvalRef: 'fictional-live-work',
      expiresAt,
      subjects: [actor],
      maxCallsPerReply: 1,
      totalCallCap: 10,
      replyPriceCapMicros: 4500,
      totalPriceCapMicros: 4800,
    },
  ])
  const lineageId = grant.rows[0]?.id
  assert.ok(lineageId)
  await store.query('SELECT sophia.conversation_pin_execution($1,$2)', [
    projectId,
    { lineageId, routeId: ASK_ROUTE, execution: 'service', approvalRef: 'fixture-executor', executorArtifactDigest },
  ])
  await store.query('INSERT INTO sophia.creative_flow_private_executors VALUES ($1,$2,$3,$4,1,$5)', [
    projectId,
    resourceId,
    actor,
    lineageId,
    executorArtifactDigest,
  ])
  await store.query("INSERT INTO sophia.creative_flow_live_stage_grants VALUES ($1,'ask',$2,$3,4500,$5,$4,NULL)", [
    resourceId,
    ASK_ROUTE,
    executorArtifactDigest,
    expiresAt,
    stageMicros,
  ])
  return { payer: { projectId, resourceId, payerAccountId, providerOrg, providerProject }, secretRef }
}

async function approveEgress(
  store: pg.Pool,
  projectId: string,
  operationId: string,
  actor: string,
  writeRate: number | null,
) {
  const sourceId = randomUUID()
  const approvalRef = randomUUID()
  await store.query(
    `INSERT INTO sophia.source_objects(project_id,id,owner_id,scope,sha256,mime,storage_key,byte_length,eligible,state)
      VALUES($1,$2,$3,'project',sophia.conversation_digest($4),'text/plain','fictional-finch/'||$2::uuid::text,octet_length($4),true,'ready')`,
    [projectId, sourceId, actor, source],
  )
  await store.query('INSERT INTO sophia.source_texts VALUES($1,$2,$3)', [projectId, sourceId, source])
  const approval = await store.query(
    `INSERT INTO sophia.creative_flow_live_ask_egress(project_id,operation_id,source_id,source_sha256,
      source_revision,audience_revision,draft_sha256,approval_ref,expires_at,input_tokens_limit,input_micros_per_million,
      cached_micros_per_million,output_micros_per_million,cache_write_micros_per_million)
      SELECT p.id,o.id,s.id,s.sha256,s.eligibility_revision,p.audience_revision,o.draft_digest,$4,$5,16000,100000,10000,500000,$6
      FROM sophia.projects p JOIN sophia.creative_flow_operations o ON o.project_id=p.id
      JOIN sophia.source_objects s ON s.project_id=p.id WHERE (p.id,o.id,s.id)=($1,$2,$3)`,
    [projectId, operationId, sourceId, approvalRef, expiry(), writeRate],
  )
  assert.equal(approval.rowCount, 1)
  return approvalRef
}

async function fixtureSender(store: pg.Pool, databaseUrl: string) {
  const senderLogin = 'finch_ask_' + randomBytes(6).toString('hex')
  const password = randomBytes(24).toString('hex')
  await store.query(`CREATE ROLE ${senderLogin} LOGIN PASSWORD '${password}'`)
  await store.query(`GRANT USAGE ON SCHEMA sophia TO ${senderLogin}`)
  await store.query(`GRANT EXECUTE ON FUNCTION
    sophia.read_creative_flow_live_ask_authorization(uuid,uuid,text),
    sophia.claim_creative_flow_live_ask(uuid,uuid,text),
    sophia.authorize_creative_flow_live_ask_send(uuid,uuid,text,uuid),
    sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb) TO ${senderLogin}`)
  const url = new URL(databaseUrl)
  url.username = senderLogin
  url.password = password
  return { senderLogin, sender: createPool(url.href), senderUrl: url.href }
}

async function signedWork(t: TestContext, stageMicros = 4048, loopback = false) {
  const db = await createTestDatabase(undefined, { assembler: false })
  const store = createPool(db.ownerUrl)
  const api = createPool(db.apiUrl)
  const worker = createPool(db.workerUrl)
  const { senderLogin, sender, senderUrl } = await fixtureSender(store, db.ownerUrl)
  const secret = randomBytes(32).toString('base64url')
  const verifyActor = createActorVerifier({ issuer, audience: 'authenticated', secret })
  const app = buildApp({ pool: api, verifyActor, conversations: true, creativeFlowLiveWork: true })
  t.after(async () => {
    await app.close()
    await Promise.all([sender.end(), api.end(), worker.end()])
    await store.query(`DROP OWNED BY ${senderLogin}`)
    await store.query(`DROP ROLE ${senderLogin}`)
    await store.end()
    await db.drop()
  })
  const origin = loopback ? await app.listen({ host: '127.0.0.1', port: 0 }) : undefined
  const request = async ({
    url,
    method = 'GET',
    headers,
    payload,
  }: {
    url: string
    method?: 'GET' | 'PUT' | 'POST'
    headers: Record<string, string>
    payload?: object
  }) => {
    if (!origin) return app.inject({ url, method, headers, ...(payload ? { payload } : {}) })
    const response = await fetch(origin + url, {
      method,
      headers: payload ? { ...headers, 'content-type': 'application/json' } : headers,
      body: payload ? JSON.stringify(payload) : null,
      redirect: 'error',
    })
    const body = await response.text()
    return { statusCode: response.status, body, json: (): unknown => JSON.parse(body) }
  }

  const actor = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { title: 'Fictional Finch sender', admin: actor })
  const headers = { authorization: bearer(actor, secret) }
  const { payer, secretRef } = await enrollFixture(store, projectId, actor, stageMicros)
  const resources = `/api/v1/projects/${projectId}/creative-flow-live-resources`
  const selection = await request({ url: resources, headers })
  assert.equal(selection.statusCode, 200)
  const initial = parseCreativeFlowLiveResourceView(selection.json())
  assert.equal(initial.resources.find(({ resourceId }) => resourceId === payer.resourceId)?.capMicros, 4500)
  const change = (action: 'connect' | 'revoke', selectionRevision: string) =>
    request({
      method: 'PUT',
      url: resources,
      headers,
      payload: { action, resourceId: payer.resourceId, selectionRevision },
    })
  const connected = await change('connect', initial.selectionRevision)
  assert.equal(connected.statusCode, 200)
  const { selectionRevision } = parseCreativeFlowLiveResourceView(connected.json())
  const opened = await request({
    method: 'POST',
    url: `/api/v1/projects/${projectId}/conversations`,
    headers: { ...headers, 'idempotency-key': randomUUID() },
    payload: { title: 'Fictional Finch Work', text: 'Fictional Team discussion.', askSophia: false },
  })
  assert.equal(opened.statusCode, 202)
  const { conversation } = parseConversationStarted(opened.json())
  const key = loopback ? `${randomUUID()} Finch` : randomUUID()
  const post = (signedHeaders: Record<string, string> = headers, requestKey = key) =>
    request({
      method: 'POST',
      url: `/api/v1/conversations/${conversation.id}/creative-flow-live-ask`,
      headers: { ...signedHeaders, 'idempotency-key': requestKey },
      payload: { text: question, resourceId: payer.resourceId, selectionRevision },
    })
  assert.equal((await post({ authorization: bearer(randomUUID(), secret) })).statusCode, 403)
  const admitted = await post()
  assert.equal(admitted.statusCode, 202, admitted.body)
  const sent = parseConversationMessageSent(admitted.json())
  assert.equal(sent.reply?.state, 'running')
  const { rows } = await store.query<{ id: string }>(
    'SELECT id FROM sophia.creative_flow_operations WHERE (project_id,request_key)=($1,$2)',
    [projectId, key],
  )
  const operationId = rows[0]?.id
  assert.ok(operationId)
  return {
    address: { projectId, operationId },
    actorId: actor,
    conversationId: conversation.id,
    store,
    api,
    worker,
    sender,
    senderLogin,
    senderUrl,
    key,
    payer,
    secretRef,
    sent,
    post,
    approve: (writeRate: number | null = 125000) => approveEgress(store, projectId, operationId, actor, writeRate),
    newAsk: () => post(headers, randomUUID()),
    revoke: () => change('revoke', selectionRevision),
    messages: async () => {
      const reading = await request({ url: `/api/v1/conversations/${conversation.id}/messages`, headers })
      assert.equal(reading.statusCode, 200)
      return parseConversationMessagePage(reading.json()).messages
    },
  }
}

type SignedWork = Awaited<ReturnType<typeof signedWork>>
type SenderOptions = Parameters<typeof dispatchPrivateCreativeFlowAsk>[1]

async function accounting({ store, address, payer }: SignedWork) {
  const { rows } = await store.query(
    `SELECT d.result, d.authorized_at IS NOT NULL AS authorized, d.response_id, d.input_tokens, d.output_tokens,
      d.cached_input_tokens, d.cache_write_input_tokens, r.used_price_micros AS used, r.amount_price_micros AS held, o.state,
      sophia.creative_flow_committed(NULL) AS committed,
      (SELECT limit_micros FROM sophia.creative_flow_budget WHERE singleton)-sophia.creative_flow_committed(NULL) AS free,
      (SELECT external_limit_micros FROM sophia.creative_flow_live_payer WHERE resource_id=o.resource_id)
        -sophia.creative_flow_committed($3) AS payer_free,
      (SELECT count(*)::int FROM sophia.creative_flow_operations WHERE project_id=$1) AS operations,
      (SELECT count(*)::int FROM sophia.work_attempts WHERE project_id=$1) AS attempts,
      (SELECT count(*)::int FROM sophia.outbox WHERE project_id=$1) AS outbox
     FROM sophia.creative_flow_live_ask_dispatches d
     JOIN sophia.creative_flow_operations o ON (o.project_id,o.id)=(d.project_id,d.operation_id)
     JOIN sophia.conversation_reservations r ON (r.project_id,r.reply_id)=(o.project_id,o.reply_id)
     WHERE (d.project_id,d.operation_id)=($1,$2)`,
    [address.projectId, address.operationId, payer.payerAccountId],
  )
  const row: unknown = rows[0]
  return row
}

const usage = {
  input_tokens: 4608,
  output_tokens: 80,
  input_tokens_details: { cached_tokens: 0, cache_write_tokens: 4096 },
  total_tokens: 4688,
}

function providerReply(responseUsage: unknown = usage) {
  return {
    id: 'resp_finch_fixture',
    status: 'completed',
    model: ASK_MODEL,
    service_tier: 'default',
    output: [
      {
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text: JSON.stringify({ answer, evidenceQuote }) }],
      },
    ],
    usage: responseUsage,
  }
}

function mockSender(t: TestContext, f: SignedWork, responseUsage: unknown = usage) {
  const transport = t.mock.fn<typeof fetch>(async (url, init) => {
    assert.equal(url, ASK_URL)
    assert.equal(init?.body, responsesBody(question, source))
    const headers = new Headers(init?.headers)
    assert.equal(headers.get('Authorization'), 'Bearer ' + fixtureKey)
    assert.equal(headers.get('OpenAI-Organization'), providerOrg)
    assert.equal(headers.get('OpenAI-Project'), providerProject)
    assert.partialDeepStrictEqual(await accounting(f), {
      authorized: true,
      state: 'claimed',
      result: null,
      held: '4048',
      free: '952',
      payer_free: '452',
    })
    return Response.json(providerReply(responseUsage))
  })
  const resolveCredential = t.mock.fn<SenderOptions['resolveCredential']>((locator) => {
    assert.deepEqual(locator, { ...f.payer, secretRef: f.secretRef })
    return Promise.resolve({ ...locator, apiKey: fixtureKey })
  })
  const options: SenderOptions = {
    enabled: true,
    payer: f.payer,
    executorArtifactDigest,
    privateSender: f.sender,
    senderLogin: f.senderLogin,
    transport,
    resolveCredential,
    // Offline provider fixture. The exact serialized body carries the only authorized source and draft.
    measureRequest: (binding, body) => {
      assert.equal(binding.projectId, f.address.projectId)
      assert.equal(binding.replyId, f.sent.reply?.id)
      assert.equal(body, responsesBody(question, source))
      return Promise.resolve({
        requestSha256: sha256(body),
        inputTokensUpperBound: 16000,
        expiresAt: binding.expiresAt,
      })
    },
  }
  return {
    transport,
    resolveCredential,
    run: (overrides?: Partial<SenderOptions>) =>
      dispatchPrivateCreativeFlowAsk(f.address, { ...options, ...overrides }),
  }
}

async function assertReplay(f: SignedWork) {
  const replay = await f.post()
  assert.equal(replay.statusCode, 202)
  const replayed = parseConversationMessageSent(replay.json())
  assert.equal(replayed.message.id, f.sent.message.id)
  assert.equal(replayed.reply?.id, f.sent.reply?.id)
}

test(
  'signed Work is eligible only with private approval and publishes one mocked answer with recorded usage',
  { timeout: 60_000 },
  async (t) => {
    const f = await signedWork(t)
    const sender = mockSender(t, f)
    assert.deepEqual(await sender.run(), { state: 'blocked', reason: 'authority_unavailable' })
    await f.approve()
    for (const privateSender of [f.api, f.worker, f.store]) {
      assert.deepEqual(await sender.run({ privateSender }), { state: 'blocked', reason: 'authority_unavailable' })
    }
    assert.equal(sender.resolveCredential.mock.callCount(), 0)
    assert.equal(await accounting(f), undefined)

    assert.deepEqual(await sender.run(), { state: 'settled', disposition: 'published', requestSha256 })
    assert.deepEqual(await sender.run(), { state: 'blocked', reason: 'authority_unavailable' })
    await assertReplay(f)
    assert.equal((await f.newAsk()).statusCode, 409)
    assert.equal(sender.transport.mock.callCount(), 1)
    assert.equal(sender.resolveCredential.mock.callCount(), 1)
    const messages = await f.messages()
    const original = messages.find(({ id }) => id === f.sent.message.id)
    assert.ok(original?.ask)
    assert.equal(original.ask.state, 'answered')
    assert.equal(original.text, question)
    const answers = messages.filter(({ author }) => author === 'sophia')
    assert.equal(answers.length, 1)
    const published = answers[0]
    assert.ok(published)
    assert.equal(published.id, original.ask.answerId)
    assert.equal(published.text, answer)
    assert.deepEqual(published.replyTo, { messageId: original.id, replyId: original.ask.id })
    assert.deepEqual(await accounting(f), {
      result: 'published',
      response_id: 'resp_finch_fixture',
      input_tokens: 4608,
      output_tokens: 80,
      cached_input_tokens: 0,
      cache_write_input_tokens: 4096,
      used: '604',
      held: '4048',
      committed: '604',
      free: '4396',
      payer_free: '3896',
      state: 'settled',
      authorized: true,
      operations: 1,
      attempts: 0,
      outbox: 0,
    })
  },
)

for (const timing of ['before send', 'in flight'] as const) {
  test(`signed revocation ${timing} prevents publication and replay`, { timeout: 60_000 }, async (t) => {
    const f = await signedWork(t)
    await f.approve()
    const sender = mockSender(t, f)
    const revoke = async () => assert.equal((await f.revoke()).statusCode, 200)
    const result = await sender.run(
      timing === 'before send'
        ? {
            resolveCredential: async (locator, control) => {
              await revoke()
              return sender.resolveCredential(locator, control)
            },
          }
        : {
            transport: async (...args) => {
              const response = await sender.transport(...args)
              await revoke()
              return response
            },
          },
    )
    assert.deepEqual(
      result,
      timing === 'before send'
        ? { state: 'refused', requestSha256 }
        : { state: 'settled', disposition: 'withheld', requestSha256 },
    )
    assert.deepEqual(await sender.run(), { state: 'blocked', reason: 'authority_unavailable' })
    await assertReplay(f)
    assert.equal(sender.transport.mock.callCount(), timing === 'before send' ? 0 : 1)
    assert.equal((await f.messages()).filter(({ author }) => author === 'sophia').length, 0)
    assert.partialDeepStrictEqual(
      await accounting(f),
      timing === 'before send'
        ? { result: 'refused', authorized: false, committed: '0' }
        : { result: 'withheld', authorized: true, committed: '604', response_id: 'resp_finch_fixture' },
    )
  })
}

test(
  'partial provider counters retain the full Ask bound without publishing or sending again',
  { timeout: 60_000 },
  async (t) => {
    const f = await signedWork(t)
    await f.approve()
    const sender = mockSender(t, f, { ...usage, input_tokens_details: { cached_tokens: 0 } })
    assert.deepEqual(await sender.run(), { state: 'uncertain', requestSha256 })
    assert.deepEqual(await sender.run(), { state: 'blocked', reason: 'authority_unavailable' })
    await assertReplay(f)
    const messages = await f.messages()
    assert.equal(messages.find(({ id }) => id === f.sent.message.id)?.ask?.state, 'outcome_unknown')
    assert.equal(messages.filter(({ author }) => author === 'sophia').length, 0)
    assert.equal(sender.transport.mock.callCount(), 1)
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
      free: '952',
      payer_free: '452',
      state: 'uncertain',
      authorized: true,
      operations: 1,
      attempts: 0,
      outbox: 0,
    })
  },
)

function leaseFixture(f: SignedWork, stop: AbortSignal) {
  return {
    id: randomUUID(),
    operationId: f.address.operationId,
    payer: f.payer,
    vaultSource: 'finch-fixture-vault',
    secretRef: f.secretRef,
    executorArtifactDigest,
    routeId: ASK_ROUTE,
    model: ASK_MODEL,
    url: ASK_URL,
    claimMicrosCeiling: 4048,
    stop,
    quote: {
      requestSha256,
      expiresAt: expiry(),
      inputTokensUpperBound: 16000,
      inputMicrosPerMillion: 100000,
      cachedMicrosPerMillion: 10000,
      cacheWriteMicrosPerMillion: 125000,
      outputMicrosPerMillion: 500000,
    },
  }
}

function composedFixture(t: TestContext, f: SignedWork) {
  const mock = mockSender(t, f)
  const leaseStop = new AbortController()
  const lease = leaseFixture(f, leaseStop.signal)
  const vault = t.mock.fn<PrivateAskSenderSession['vault']['read']>((request) => {
    assert.deepEqual(request, {
      ...f.payer,
      secretRef: f.secretRef,
      leaseId: lease.id,
      operationId: lease.operationId,
      routeId: ASK_ROUTE,
      expiresAt: lease.quote.expiresAt,
    })
    return Promise.resolve({ ...request, apiKey: fixtureKey, sourceName: lease.vaultSource })
  })
  const session: PrivateAskSenderSession = {
    pool: f.sender,
    senderLogin: f.senderLogin,
    lease,
    vault: { name: lease.vaultSource, read: vault },
    transport: mock.transport,
  }
  return { session, leaseStop, vault, transport: mock.transport }
}

test(
  'private composition rejects wrong operation, vault name, route, proof, and SQL principal before reservation',
  { timeout: 60_000 },
  async (t) => {
    const f = await signedWork(t)
    await f.approve()
    const { session, vault, transport } = composedFixture(t, f)
    const { lease } = session
    const stop = new AbortController().signal
    assert.deepEqual(await executePrivateAsk(randomUUID(), session, stop), {
      state: 'blocked',
      reason: 'lease_unavailable',
    })
    for (const rejected of [
      { ...session, lease: { ...lease, routeId: 'ordinary-work' } },
      { ...session, lease: { ...lease, quote: { ...lease.quote, expiresAt: '2020-01-01T00:00:00.000Z' } } },
      { ...session, vault: { ...session.vault, name: 'another-vault' } },
    ]) {
      assert.deepEqual(await executePrivateAsk(lease.operationId, rejected, stop), {
        state: 'blocked',
        reason: 'lease_unavailable',
      })
    }
    for (const rejected of [
      { ...session, lease: { ...lease, quote: { ...lease.quote, requestSha256: sha256('unapproved body') } } },
      { ...session, lease: { ...lease, quote: { ...lease.quote, outputMicrosPerMillion: 499999 } } },
      { ...session, lease: { ...lease, secretRef: randomUUID() } },
    ]) {
      assert.deepEqual(await executePrivateAsk(lease.operationId, rejected, stop), {
        state: 'blocked',
        reason: 'call_bound_unavailable',
      })
    }
    for (const pool of [f.api, f.worker, f.store]) {
      assert.deepEqual(await executePrivateAsk(lease.operationId, { ...session, pool }, stop), {
        state: 'blocked',
        reason: 'authority_unavailable',
      })
    }
    assert.equal(await accounting(f), undefined)
    assert.equal(vault.mock.callCount(), 0)
    assert.equal(transport.mock.callCount(), 0)
  },
)

for (const mode of ['unavailable vault', 'closed lease', 'stop in flight'] as const) {
  test(`private composition respects ${mode} with no fallback`, { timeout: 60_000 }, async (t) => {
    const f = await signedWork(t)
    await f.approve()
    const { session, leaseStop, vault, transport } = composedFixture(t, f)
    const stop = new AbortController().signal
    const run = (runtime = session) => executePrivateAsk(f.address.operationId, runtime, stop)
    if (mode === 'closed lease') {
      leaseStop.abort()
      assert.deepEqual(await run(), { state: 'blocked', reason: 'stopped' })
      assert.equal(await accounting(f), undefined)
      assert.equal(vault.mock.callCount(), 0)
      assert.equal(transport.mock.callCount(), 0)
      return
    }
    const result =
      mode === 'unavailable vault'
        ? await run({ ...session, vault: { ...session.vault, read: () => Promise.resolve(null) } })
        : await run({
            ...session,
            transport: async (...args) => {
              const response = await transport(...args)
              leaseStop.abort()
              return response
            },
          })
    assert.deepEqual(result, { state: mode === 'unavailable vault' ? 'refused' : 'uncertain', requestSha256 })
    assert.deepEqual(await run(), {
      state: 'blocked',
      reason: mode === 'unavailable vault' ? 'authority_unavailable' : 'stopped',
    })
    assert.equal(transport.mock.callCount(), mode === 'unavailable vault' ? 0 : 1)
    assert.partialDeepStrictEqual(
      await accounting(f),
      mode === 'unavailable vault'
        ? { authorized: false, result: 'refused', committed: '0' }
        : { authorized: true, result: 'uncertain', committed: '4048' },
    )
  })
}

test(
  'a reservation above the executable lease ceiling is refused before vault access',
  { timeout: 60_000 },
  async (t) => {
    const f = await signedWork(t)
    await f.approve()
    const { session, vault, transport } = composedFixture(t, f)
    const narrower = {
      ...session,
      lease: {
        ...session.lease,
        claimMicrosCeiling: 4047,
        quote: { ...session.lease.quote, inputTokensUpperBound: 15500 },
      },
    }
    assert.deepEqual(await executePrivateAsk(f.address.operationId, narrower, new AbortController().signal), {
      state: 'refused',
      requestSha256,
    })
    assert.equal(vault.mock.callCount(), 0)
    assert.equal(transport.mock.callCount(), 0)
    assert.partialDeepStrictEqual(await accounting(f), {
      authorized: false,
      result: 'refused',
      held: '4048',
      committed: '0',
    })
  },
)

test(
  'the one-shot executable settles exact serialized Ask through a named fixture vault',
  { timeout: 60_000 },
  async (t) => {
    const f = await signedWork(t)
    await f.approve()
    const dir = await mkdtemp(join(tmpdir(), 'finch-ask-bootstrap-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const file = join(dir, 'bootstrap.mjs')
    const lease = { ...leaseFixture(f, new AbortController().signal), stop: undefined }
    const persistence = import.meta.resolve('@sophia/persistence')
    await writeFile(
      file,
      `
    import assert from 'node:assert/strict'
    import { createPool } from ${JSON.stringify(persistence)}
    const lease = { ...${JSON.stringify(lease)}, stop: new AbortController().signal }
    export function openPrivateAskSender(operationId) {
      if (operationId !== lease.operationId) return null
      return {
        pool: createPool(process.env.FINCH_FIXTURE_SENDER_DATABASE),
        senderLogin: ${JSON.stringify(f.senderLogin)},
        lease,
        vault: { name: lease.vaultSource, read: (request) => {
          assert.equal(request.leaseId, lease.id)
          assert.equal(request.operationId, lease.operationId)
          assert.equal(request.secretRef, lease.secretRef)
          return Promise.resolve({ ...request, sourceName: lease.vaultSource, apiKey: ${JSON.stringify(fixtureKey)} })
        } },
        transport: (url, init) => {
          assert.equal(url, lease.url)
          assert.equal(init.body, ${JSON.stringify(responsesBody(question, source))})
          assert.equal(new Headers(init.headers).get('Authorization'), ${JSON.stringify('Bearer ' + fixtureKey)})
          return Promise.resolve(Response.json(${JSON.stringify(providerReply())}))
        },
      }
    }
  `,
      { mode: 0o600 },
    )
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['apps/worker/src/creative-flow-ask-run.ts', file, f.address.operationId],
      { timeout: 25_000, env: { FINCH_FIXTURE_SENDER_DATABASE: f.senderUrl } },
    )
    const receipt: unknown = JSON.parse(stdout)
    assert.deepEqual(receipt, {
      operationId: f.address.operationId,
      state: 'settled',
      disposition: 'published',
      requestSha256,
    })
    await assertReplay(f)
    assert.deepEqual(
      (await f.messages()).filter(({ author }) => author === 'sophia').map(({ text }) => text),
      [answer],
    )
    assert.partialDeepStrictEqual(await accounting(f), {
      authorized: true,
      result: 'published',
      response_id: 'resp_finch_fixture',
      input_tokens: 4608,
      output_tokens: 80,
      cached_input_tokens: 0,
      cache_write_input_tokens: 4096,
      committed: '604',
    })
  },
)

async function queuedAskLauncher(
  t: TestContext,
  f: SignedWork,
  approvalRef: string,
  providerOutcome: 'published' | 'ambiguous',
  additionalDeliveries: readonly string[] = [],
) {
  const dir = await mkdtemp(join(tmpdir(), 'finch-ask-launch-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'bootstrap.mjs')
  const eventsFile = join(dir, 'events')
  await writeFile(eventsFile, '', { mode: 0o600 })
  const [deliveryId, redeliveryId, wrongReplyId, lostDeliveryId, excessGrantDelivery] = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ]
  const lease = { ...leaseFixture(f, new AbortController().signal), stop: undefined }
  const replyId = f.sent.reply?.id
  assert.ok(replyId)
  const delivery = {
    projectId: f.address.projectId,
    actorId: f.actorId,
    conversationId: f.conversationId,
    replyId,
    requestKey: f.key,
    approvalRef,
    executorArtifactDigest,
  }
  await writeFile(
    file,
    `
    import assert from 'node:assert/strict'
    import { appendFileSync, writeFileSync } from 'node:fs'
    import { join } from 'node:path'
    import { createPool } from ${JSON.stringify(import.meta.resolve('@sophia/persistence'))}
    const lease = { ...${JSON.stringify(lease)}, stop: new AbortController().signal }
    const event = (name) => appendFileSync(${JSON.stringify(eventsFile)}, name + '\\n')
    const deliveries = ${JSON.stringify([deliveryId, redeliveryId, wrongReplyId, lostDeliveryId, excessGrantDelivery, ...additionalDeliveries])}
    export function takePrivateAskDelivery(deliveryId, stop) {
      stop.throwIfAborted()
      if (!deliveries.includes(deliveryId)) return null
      try {
        writeFileSync(join(${JSON.stringify(dir)}, deliveryId), '', { flag: 'wx', mode: 0o600 })
      } catch (error) {
        if (error.code === 'EEXIST') return null
        throw error
      }
      if (deliveryId === ${JSON.stringify(lostDeliveryId)}) throw new Error('fictional delivery response was lost')
      const delivery = ${JSON.stringify(delivery)}
      if (deliveryId === ${JSON.stringify(wrongReplyId)}) delivery.replyId = deliveryId
      return {
        delivery: { ...delivery, deliveryId },
        pool: createPool(process.env.FINCH_FIXTURE_SENDER_DATABASE),
        senderLogin: ${JSON.stringify(f.senderLogin)},
      }
    }
    export function openPrivateAskLease(deliveryId, operationId, stop) {
      event('lease')
      stop.throwIfAborted()
      assert.equal(deliveryId, ${JSON.stringify(deliveryId)})
      assert.equal(operationId, lease.operationId)
      return {
        lease,
        vault: { name: lease.vaultSource, read: (request, control) => {
          control.signal.throwIfAborted()
          assert.equal(request.leaseId, lease.id)
          assert.equal(request.operationId, operationId)
          assert.equal(request.secretRef, lease.secretRef)
          event('vault')
          return Promise.resolve({ ...request, sourceName: lease.vaultSource, apiKey: ${JSON.stringify(fixtureKey)} })
        } },
        transport: (url, init) => {
          assert.equal(url, lease.url)
          assert.equal(init.redirect, 'error')
          assert.equal(init.method, 'POST')
          assert.equal(init.body, ${JSON.stringify(responsesBody(question, source))})
          assert.equal(new Headers(init.headers).get('Authorization'), ${JSON.stringify('Bearer ' + fixtureKey)})
          event('provider')
          if (${JSON.stringify(providerOutcome)} === 'ambiguous') throw new Error('fictional provider response was lost')
          return Promise.resolve(Response.json(${JSON.stringify(providerReply())}))
        },
      }
    }
  `,
    { mode: 0o600 },
  )
  const launch = (id: string) =>
    new Promise<{ exit: number; receipt: unknown }>((resolve, reject) => {
      execFile(
        process.execPath,
        ['apps/worker/src/creative-flow-ask-launch.ts', file, id],
        { timeout: 25_000, env: { FINCH_FIXTURE_SENDER_DATABASE: f.senderUrl } },
        (error, stdout) => {
          if (error && typeof error.code !== 'number')
            return reject(new Error('Ask launcher process failed', { cause: error }))
          try {
            const receipt: unknown = JSON.parse(stdout)
            resolve({ exit: Number(error?.code ?? 0), receipt })
          } catch (parseError) {
            reject(new Error('Ask launcher receipt was invalid', { cause: parseError }))
          }
        },
      )
    })
  return {
    launch,
    delivery,
    deliveryId,
    redeliveryId,
    wrongReplyId,
    lostDeliveryId,
    excessGrantDelivery,
    events: () => readFile(eventsFile, 'utf8'),
  }
}

for (const providerOutcome of ['published', 'ambiguous'] as const) {
  test(
    `signed loopback Work Ask through the operator delivery launcher stays single-send (${providerOutcome})`,
    { timeout: 60_000 },
    async (t) => {
      const f = await signedWork(t, 4048, true)
      const approvalRef = await f.approve()
      const { launch, delivery, deliveryId, redeliveryId, wrongReplyId, lostDeliveryId, excessGrantDelivery, events } =
        await queuedAskLauncher(t, f, approvalRef, providerOutcome)
      const { operationId } = f.address
      const sql = 'SELECT sophia.resolve_creative_flow_ask_delivery($1,$2,$3,$4,$5,$6,$7) AS id'
      const params = [
        delivery.projectId,
        delivery.actorId,
        delivery.conversationId,
        delivery.replyId,
        delivery.requestKey,
        delivery.approvalRef,
        delivery.executorArtifactDigest,
      ]
      for (const pool of [f.api, f.worker, f.sender]) await assert.rejects(pool.query(sql, params), { code: '42501' })
      await f.store.query(`GRANT EXECUTE ON FUNCTION ${ASK_DELIVERY_ROUTINE} TO ${f.senderLogin}`)
      for (const pool of [f.api, f.worker]) await assert.rejects(pool.query(sql, params), { code: '42501' })
      assert.equal((await f.sender.query<{ id: string | null }>(sql, params)).rows[0]?.id, operationId)
      for (const [position, substitute] of [
        randomUUID(),
        randomUUID(),
        randomUUID(),
        randomUUID(),
        randomUUID(),
        randomUUID(),
        sha256('wrong executor'),
      ].entries()) {
        const changed = params.with(position, substitute)
        assert.equal((await f.sender.query<{ id: string | null }>(sql, changed)).rows[0]?.id, null)
      }
      const actorSession = await f.sender.connect()
      try {
        await actorSession.query('BEGIN')
        await actorSession.query("SELECT set_config('sophia.actor_id',$1,true)", [f.actorId])
        await assert.rejects(actorSession.query(sql, params), { code: '42501' })
      } finally {
        await actorSession.query('ROLLBACK')
        actorSession.release()
      }
      const absent = randomUUID()
      assert.deepEqual(await launch(absent), {
        exit: 2,
        receipt: { state: 'blocked', reason: 'delivery_unavailable', deliveryId: absent },
      })
      assert.deepEqual(await launch(lostDeliveryId), {
        exit: 3,
        receipt: { state: 'held', reason: 'delivery_unconfirmed', deliveryId: lostDeliveryId },
      })
      assert.equal(await events(), '')
      assert.deepEqual(await launch(wrongReplyId), {
        exit: 2,
        receipt: { state: 'blocked', reason: 'delivery_unavailable', deliveryId: wrongReplyId },
      })
      assert.equal(await events(), '')
      assert.equal(await accounting(f), undefined)

      await f.store.query(`GRANT EXECUTE ON FUNCTION sophia.actor_id() TO ${f.senderLogin}`)
      try {
        assert.deepEqual(await launch(excessGrantDelivery), {
          exit: 3,
          receipt: { state: 'held', reason: 'delivery_unconfirmed', deliveryId: excessGrantDelivery },
        })
      } finally {
        await f.store.query(`REVOKE EXECUTE ON FUNCTION sophia.actor_id() FROM ${f.senderLogin} RESTRICT`)
      }
      assert.equal(await events(), '')
      assert.equal(await accounting(f), undefined)

      const first = await launch(deliveryId)
      // Recover exclusively through the original signed request key and a new signed read of its thread.
      await assertReplay(f)
      const messages = await f.messages()
      assert.equal(messages.filter(({ id }) => id === f.sent.message.id).length, 1)
      const published = providerOutcome === 'published'
      assert.deepEqual(
        messages.filter(({ author }) => author === 'sophia').map(({ text }) => text),
        published ? [answer] : [],
      )
      assert.deepEqual(await launch(deliveryId), {
        exit: 2,
        receipt: { state: 'blocked', reason: 'delivery_unavailable', deliveryId },
      })
      assert.deepEqual(await launch(redeliveryId), {
        exit: 2,
        receipt: { state: 'blocked', reason: 'delivery_unavailable', deliveryId: redeliveryId },
      })
      assert.deepEqual(
        first,
        published
          ? { exit: 0, receipt: { operationId, state: 'settled', disposition: 'published', requestSha256 } }
          : { exit: 3, receipt: { operationId, state: 'uncertain', requestSha256 } },
      )
      assert.equal(await events(), 'lease\nvault\nprovider\n')
      assert.partialDeepStrictEqual(
        await accounting(f),
        published
          ? {
              authorized: true,
              result: 'published',
              state: 'settled',
              response_id: 'resp_finch_fixture',
              committed: '604',
            }
          : { authorized: true, result: 'uncertain', state: 'uncertain', response_id: null, committed: '4048' },
      )
      assert.deepEqual(await f.messages(), messages)
    },
  )
}

for (const mode of ['legacy three-rate approval', 'under-reserved at the old rate'] as const) {
  test(`metered Ask holds ${mode} before vault access`, { timeout: 60_000 }, async (t) => {
    const f = await signedWork(t, mode === 'legacy three-rate approval' ? 4048 : 3648)
    await f.approve(mode === 'legacy three-rate approval' ? null : 125000)
    const { session, vault, transport } = composedFixture(t, f)
    assert.deepEqual(await executePrivateAsk(f.address.operationId, session, new AbortController().signal), {
      state: 'blocked',
      reason: 'authority_unavailable',
    })
    assert.equal(await accounting(f), undefined)
    assert.equal(vault.mock.callCount(), 0)
    assert.equal(transport.mock.callCount(), 0)
  })
}

test(
  'signed revocation holds queued operator delivery before lease or vault access',
  { timeout: 60_000 },
  async (t) => {
    const f = await signedWork(t, 4048, true)
    const approvalRef = await f.approve()
    await f.store.query(`GRANT EXECUTE ON FUNCTION ${ASK_DELIVERY_ROUTINE} TO ${f.senderLogin}`)
    const { launch, deliveryId, events } = await queuedAskLauncher(t, f, approvalRef, 'published')
    assert.equal((await f.revoke()).statusCode, 200)
    assert.deepEqual(await launch(deliveryId), {
      exit: 2,
      receipt: { state: 'blocked', reason: 'delivery_unavailable', deliveryId },
    })
    assert.equal(await events(), '')
    await assertReplay(f)
    assert.equal(await accounting(f), undefined)
    assert.equal((await f.messages()).filter(({ author }) => author === 'sophia').length, 0)
  },
)

test(
  'queued Ask holds resolver definition, search-path and owner drift and recovers after exact restoration',
  { timeout: 60_000 },
  async (t) => {
    const f = await signedWork(t, 4048, true)
    const approvalRef = await f.approve()
    await f.store.query(`GRANT EXECUTE ON FUNCTION ${ASK_DELIVERY_ROUTINE} TO ${f.senderLogin}`)
    const catalog = await f.store.query<{ definition: string; owner: string }>(
      'SELECT pg_get_functiondef(oid) AS definition, pg_get_userbyid(proowner) AS owner FROM pg_proc WHERE oid=$1::regprocedure',
      [ASK_DELIVERY_ROUTINE],
    )
    const original = catalog.rows[0]
    assert.ok(original)
    assert.equal(original.owner, 'postgres')
    assert.equal(sha256(original.definition), 'ddf203136f1abd66a52ff2da41c0ba1667576aa2656fb6c04ae95151cf020582')
    const changed = original.definition.replace('DECLARE operation uuid;', 'DECLARE operation uuid; -- fixture drift')
    assert.notEqual(changed, original.definition)
    const [bodyDelivery, searchPathDelivery, ownerDelivery] = [randomUUID(), randomUUID(), randomUUID()]
    const { launch, deliveryId, events } = await queuedAskLauncher(t, f, approvalRef, 'published', [
      bodyDelivery,
      searchPathDelivery,
      ownerDelivery,
    ])
    const expectHold = async (id: string) => {
      assert.deepEqual(await launch(id), {
        exit: 3,
        receipt: { state: 'held', reason: 'delivery_unconfirmed', deliveryId: id },
      })
      assert.equal(await events(), '')
      assert.equal(await accounting(f), undefined)
    }
    await f.store.query(changed)
    try {
      await expectHold(bodyDelivery)
    } finally {
      await f.store.query(original.definition)
    }
    await f.store.query(`ALTER FUNCTION ${ASK_DELIVERY_ROUTINE} SET search_path TO pg_catalog, sophia`)
    try {
      await expectHold(searchPathDelivery)
    } finally {
      await f.store.query(original.definition)
    }
    const changedOwner = 'finch_ask_owner_' + randomBytes(6).toString('hex')
    await f.store.query(`CREATE ROLE ${changedOwner} NOLOGIN`)
    try {
      await f.store.query(`ALTER FUNCTION ${ASK_DELIVERY_ROUTINE} OWNER TO ${changedOwner}`)
      await expectHold(ownerDelivery)
    } finally {
      await f.store.query(`ALTER FUNCTION ${ASK_DELIVERY_ROUTINE} OWNER TO postgres`)
      await f.store.query(`DROP ROLE ${changedOwner}`)
    }

    assert.deepEqual(await launch(deliveryId), {
      exit: 0,
      receipt: { state: 'settled', disposition: 'published', operationId: f.address.operationId, requestSha256 },
    })
    await assertReplay(f)
    assert.equal(await events(), 'lease\nvault\nprovider\n')
    assert.deepEqual(
      (await f.messages()).filter(({ author }) => author === 'sophia').map(({ text }) => text),
      [answer],
    )
  },
)
