import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { TestContext } from 'node:test'
import pg from 'pg'
import {
  createPool,
  claimRuntimeOutbox,
  dispatchRuntimeOutbox,
  startAddressedConversationInput,
  withActor,
} from '@sophia/persistence'
import { createTestDatabase, registerRuntime, seedProject, type TestDatabase } from '@sophia/test-support'
import { syntheticWorkAuth } from '../../api/scripts/synthetic-work-seed.ts'
import { buildApp } from '../../api/src/app.ts'
import { liveWorkResearchRoutes } from '../../api/src/routes/live-work-research.ts'
import { finchPilotResponses, maxFinchPilotResponsesMicros } from './creative-flow-finch-pilot-responses.ts'
import { RESEARCH_ROUTE } from './creative-flow-research-ledger.ts'
import type { CreativeFlowResearchPolicy } from './creative-flow-research-sender.ts'

type FixturePolicy = Omit<CreativeFlowResearchPolicy, 'policySha256' | 'approval'>

const prices = Object.freeze({ input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 })

const executor = createHash('sha256').update('fictional Finch private Research executor').digest('hex')

async function connectSender(db: TestDatabase, owner: pg.Pool, namedSender: boolean, senderTurn: boolean) {
  const role = namedSender
    ? 'sophia_creative_flow_research_sender'
    : 'fictional_research_sender_' + randomBytes(8).toString('hex')
  const password = randomBytes(32).toString('hex')
  await owner.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOINHERIT`)
  const dropRole = async () => {
    const clean = new pg.Client({ connectionString: process.env['SOPHIA_DISPOSABLE_DATABASE_URL'] })
    await clean.connect()
    try {
      await clean.query(`DROP ROLE IF EXISTS ${role}`)
    } finally {
      await clean.end()
    }
  }
  // These grants belong only to the independently created, disposable sender login.
  await owner.query(`GRANT USAGE ON SCHEMA sophia TO ${role}`)
  await owner.query(
    `GRANT EXECUTE ON FUNCTION sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb),
     sophia.record_creative_flow_research_metered_response(uuid,jsonb) TO ${role}`,
  )
  if (senderTurn) {
    await owner.query(
      `GRANT EXECUTE ON FUNCTION sophia.check_creative_flow_research_sender_turn(bytea,text,text,jsonb) TO ${role}`,
    )
  }
  const url = new URL(db.ownerUrl)
  url.username = role
  url.password = password
  return { pool: createPool(url.toString()), url: url.toString(), dropRole, role }
}

async function qualifyPayer(owner: pg.Pool, policy: FixturePolicy) {
  const { projectId, ownerId, resourceId, payerAccountId, vaultRef, providerOrg, providerProject, executorDigest } =
    policy
  const expiry = new Date(Date.now() + 60 * 60_000).toISOString()
  const assurance = randomUUID()
  await owner.query(
    "INSERT INTO sophia.api_accounts(id,owner_id,provider,label,total_cap_usd) VALUES($1,$2,'openai','Fictional Finch',5)",
    [payerAccountId, ownerId],
  )
  await owner.query(
    `INSERT INTO sophia.creative_flow_resources(id,project_id,owner_id,account_id,provider_org,provider_project,
      secret_ref,qualification_ref,no_cash_evidence_ref,expiry_evidence,funding_limit_micros)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,5000000)`,
    [
      resourceId,
      projectId,
      ownerId,
      payerAccountId,
      providerOrg,
      providerProject,
      vaultRef,
      randomUUID(),
      assurance,
      expiry,
    ],
  )
  await owner.query(
    `INSERT INTO sophia.creative_flow_live_payer(resource_id,no_cash_evidence_ref,isolation_evidence_ref,
       external_limit_micros,attested_at,assurance_expiry,promotional_expiry)
     VALUES($1,$2,$3,2000000,clock_timestamp(),$4,$4)`,
    [resourceId, assurance, randomUUID(), expiry],
  )
  await owner.query(
    `INSERT INTO sophia.creative_flow_live_stage_grants(resource_id,stage,route_id,executor_digest,
       grant_limit_micros,operation_limit_micros,expiry) VALUES($1,'research',$2,$3,2000000,1000000,$4)`,
    [resourceId, RESEARCH_ROUTE, executorDigest, expiry],
  )
  await owner.query('INSERT INTO sophia.creative_flow_budget(singleton,limit_micros) VALUES(true,3000000)')
}

async function qualifyOwnerPayer(owner: pg.Pool, policy: FixturePolicy, conversationId: string) {
  const { projectId, ownerId, resourceId, payerAccountId, vaultRef, providerOrg, providerProject, executorDigest } =
    policy
  const cap = 2_706_880
  const expiry = new Date(Date.now() + 60 * 60_000).toISOString()
  await owner.query(
    "INSERT INTO sophia.api_accounts(id,owner_id,provider,label,total_cap_usd) VALUES($1,$2,'openai','Fictional Finch',3)",
    [payerAccountId, ownerId],
  )
  await owner.query(
    `INSERT INTO sophia.creative_flow_resources(id,project_id,owner_id,account_id,provider_org,provider_project,
      secret_ref,qualification_ref,expiry_evidence,funding_limit_micros)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [resourceId, projectId, ownerId, payerAccountId, providerOrg, providerProject, vaultRef, randomUUID(), expiry, cap],
  )
  const scope = await owner.query(
    `INSERT INTO sophia.creative_flow_sol_work(resource_id,project_id,actor_id,conversation_id,
      membership_revision,settings_revision,approval_ref,cap_micros,expires_at)
     SELECT $1,$2,$3,$4,m.revision,s.revision,$5,$6,$7 FROM sophia.project_members m
     JOIN sophia.conversation_settings s ON s.project_id=m.project_id WHERE (m.project_id,m.actor_id)=($2,$3)`,
    [resourceId, projectId, ownerId, conversationId, randomUUID(), cap, expiry],
  )
  assert.equal(scope.rowCount, 1)
  await owner.query(
    `INSERT INTO sophia.creative_flow_live_stage_grants(resource_id,stage,route_id,executor_digest,
      grant_limit_micros,operation_limit_micros,expiry) VALUES($1,'research',$2,$3,$4,1000000,$5)`,
    [resourceId, RESEARCH_ROUTE, executorDigest, cap, expiry],
  )
  await owner.query('INSERT INTO sophia.creative_flow_budget(singleton,limit_micros) VALUES(true,3000000)')
}

async function openSignedFixture(t: TestContext, ownerMetered: boolean, senderTurn: boolean) {
  const throughMigration = senderTurn ? '0212' : ownerMetered ? '0210' : '0204'
  const db = await createTestDatabase(undefined, { throughMigration, assembler: false })
  const owner = createPool(db.ownerUrl)
  const api = createPool(db.apiUrl)
  const worker = createPool(db.workerUrl)
  const auth = await syntheticWorkAuth()
  const ownerId = auth.actors.admin
  const app = buildApp({ pool: api, verifyActor: auth.verifyActor })
  liveWorkResearchRoutes(app, { pool: api, enabled: true })
  const resources: { sender?: Awaited<ReturnType<typeof connectSender>> } = {}
  t.after(async () => {
    await app.close()
    await Promise.all([owner.end(), api.end(), worker.end(), resources.sender?.pool.end()])
    await db.drop()
    await resources.sender?.dropRole()
  })
  resources.sender = await connectSender(db, owner, ownerMetered || senderTurn, senderTurn)
  const { projectId } = await seedProject(db.ownerUrl, { admin: ownerId })
  const identity = auth.identities.find((item) => item.role === 'admin')
  assert.ok(identity)
  return { db, owner, api, worker, app, ownerId, projectId, identity, sender: resources.sender }
}

function fixturePolicy(
  projectId: string,
  ownerId: string,
  ownerMetered: boolean,
  limits: Partial<Pick<CreativeFlowResearchPolicy, 'model' | 'timeoutMs' | 'executorDigest'>>,
) {
  const maxInputBytes = 16_384
  const framingTokens = 512
  const maxOutputTokens = ownerMetered ? 1024 : 64
  return {
    projectId,
    ownerId,
    resourceId: randomUUID(),
    payerAccountId: randomUUID(),
    vaultRef: randomUUID(),
    providerOrg: 'org-fictional-finch',
    providerProject: 'proj-fictional-finch',
    executorDigest: executor,
    boundMicros: ownerMetered ? maxFinchPilotResponsesMicros(maxInputBytes + framingTokens, maxOutputTokens) : 42_880,
    framingTokens,
    prices,
    model: ownerMetered ? finchPilotResponses.model : 'finch-fixture',
    maxInputBytes,
    maxOutputTokens,
    timeoutMs: 5000,
    ...limits,
  } satisfies FixturePolicy
}

async function startFixtureConversation({
  owner,
  api,
  projectId,
  ownerId,
}: Awaited<ReturnType<typeof openSignedFixture>>) {
  await owner.query("SELECT sophia.set_conversation_settings($1,'enabled','Fictional Finch Work')", [projectId])
  await owner.query("SELECT sophia.set_research_grant($1,'enabled',5,40,'web-pilot-v1','approval:fictional-finch')", [
    projectId,
  ])
  return withActor(api, ownerId, 'write', (client) =>
    startAddressedConversationInput(
      client,
      projectId,
      randomUUID(),
      {
        title: 'Fictional Finch Work',
        text: 'Review the fictional Finch data.',
        interactionContract: 'automatic_v1',
        addressingVersion: 1,
        mentions: [],
      },
      'Fictional Finch editor',
    ),
  )
}

async function qualifyRuntime(owner: pg.Pool, runtimeId: string, resourceId: string, executorDigest: string) {
  const qualified = await owner.query<{ id: string }>(
    `INSERT INTO sophia.creative_flow_research_executors(project_id,resource_id,owner_id,native_resource_id,runtime_id,
     runtime_unit_id,lease_id,native_resource_revision,executor_digest,vault_ref,installation_evidence_ref,
     model_only_evidence_ref,expires_at)
   SELECT i.project_id,r.id,r.owner_id,i.resource_id,i.id,i.runtime_unit_id,i.lease_id,n.revision,$3,r.secret_ref,
    $4,$5,clock_timestamp()+interval '30 minutes'
   FROM sophia.runtime_instances i JOIN sophia.executor_resources n ON (n.project_id,n.id)=(i.project_id,i.resource_id)
   JOIN sophia.creative_flow_resources r ON (r.project_id,r.id)=(i.project_id,$2) WHERE i.id=$1 RETURNING id`,
    [runtimeId, resourceId, executorDigest, randomUUID(), randomUUID()],
  )
  assert.equal(qualified.rowCount, 1)
  assert.ok(qualified.rows[0])
  return qualified.rows[0].id
}

async function qualifyMeter(owner: pg.Pool, policy: FixturePolicy, executorId: string, senderLogin: string) {
  const approvalRef = randomUUID()
  const { rows } = await owner.query<{ sha: string; expiry: string }>(
    `INSERT INTO sophia.creative_flow_research_meter_policies(executor_id,resource_id,sender_login,approval_ref,
      expires_at,model,service_tier,pricing_region,cache_retention,max_input_bytes,framing_tokens,max_output_tokens,
      input_rate,cache_read_rate,cache_write_rate,output_rate)
     VALUES($1,$2,$3,$4,clock_timestamp()+interval '20 minutes',$5,'default','fictional-finch','default',
      $6,$7,$8,$9,$10,$11,$12)
     RETURNING policy_sha256 AS sha, to_char(expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS expiry`,
    [
      executorId,
      policy.resourceId,
      senderLogin,
      approvalRef,
      policy.model,
      policy.maxInputBytes,
      policy.framingTokens,
      policy.maxOutputTokens,
      prices.input,
      prices.cacheRead,
      prices.cacheWrite,
      prices.output,
    ],
  )
  assert.ok(rows[0]?.sha)
  return {
    policySha256: rows[0].sha,
    approval: {
      executorId,
      senderLogin,
      approvalRef,
      expiresAt: rows[0].expiry,
      serviceTier: 'default',
      pricingRegion: 'fictional-finch',
      cacheRetention: 'default',
    } satisfies CreativeFlowResearchPolicy['approval'],
  }
}

async function fixtureRuntime(
  { db, owner, app }: Awaited<ReturnType<typeof openSignedFixture>>,
  policy: FixturePolicy,
  runtimeUnitId: string,
  installed: boolean,
) {
  const { projectId, ownerId } = policy
  const instance = await registerRuntime(db.ownerUrl, {
    projectId,
    admin: ownerId,
    runtimeUnitId,
  })
  const { rows } = await owner.query<{ resource_id: string }>(
    'SELECT resource_id FROM sophia.runtime_instances WHERE id=$1',
    [instance.runtimeId],
  )
  const nativeResourceId = rows[0]?.resource_id
  assert.ok(nativeResourceId)
  const runtimeUnit = instance.runtimeUnitId
  const bridge = randomUUID()
  const runtime = (path: string, payload?: object) =>
    app.inject({
      method: payload ? 'POST' : 'GET',
      url: '/v1/runtime/' + path,
      headers: {
        authorization: `Bearer ${instance.token}`,
        'x-sophia-runtime-unit': runtimeUnit,
        'x-sophia-bridge-instance': bridge,
        'x-sophia-bridge-protocol': '1',
      },
      ...(payload ? { payload } : {}),
    })
  if (!installed) {
    const hello = await runtime('hello', {
      roles: [{ id: 'sophia-research-md-v1', route: RESEARCH_ROUTE, presetDigest: `sha256:${policy.executorDigest}` }],
      bundle: '@sophia/dsh-bundle@0.1.0',
      protocolVersion: 1,
      dshVersion: '0.2.0-rc.2',
    })
    assert.equal(hello.statusCode, 200, hello.body)
    assert.equal((await runtime('ready', { state: 'ready', reason: null, unrecovered: [] })).statusCode, 204)
  }
  const tokenSha256 = createHash('sha256').update(instance.token).digest()
  return {
    runtime,
    runtimeUnit,
    bridge,
    nativeResourceId,
    tokenSha256,
    token: instance.token,
    runtimeId: instance.runtimeId,
  }
}

export async function researchFixture(
  t: TestContext,
  {
    installed = false,
    ownerMetered = false,
    senderTurn = false,
    runtimeUnitId = 'fictional-private-research',
    limits = {},
  }: {
    installed?: boolean
    ownerMetered?: boolean
    senderTurn?: boolean
    runtimeUnitId?: string
    limits?: Partial<Pick<CreativeFlowResearchPolicy, 'model' | 'timeoutMs' | 'executorDigest'>>
  } = {},
) {
  const fixture = await openSignedFixture(t, ownerMetered, senderTurn)
  const { db, owner, api, worker, app, ownerId, projectId, identity, sender } = fixture
  const policy = fixturePolicy(projectId, ownerId, ownerMetered, limits)
  const { conversationId } = await startFixtureConversation(fixture)
  const signed = (url: string, payload: object, key = randomUUID()) =>
    app.inject({
      method: 'POST',
      url,
      payload,
      headers: { authorization: `Bearer ${identity.token}`, 'idempotency-key': key },
    })
  if (ownerMetered) await qualifyOwnerPayer(owner, policy, conversationId)
  else await qualifyPayer(owner, policy)

  const native = await fixtureRuntime(fixture, policy, runtimeUnitId, installed)
  const qualify = async () => {
    const executorId = await qualifyRuntime(owner, native.runtimeId, policy.resourceId, policy.executorDigest)
    return qualifyMeter(owner, policy, executorId, sender.role)
  }
  const enrollment = installed ? null : await qualify()
  return {
    owner,
    api,
    worker,
    signed,
    policy: { ...policy, policySha256: enrollment?.policySha256 ?? '' },
    enrollment,
    qualify,
    conversationId,
    listen: () => app.listen({ host: '127.0.0.1', port: 0 }),
    read: (url: string) =>
      app.inject({
        method: 'GET',
        url,
        headers: { authorization: `Bearer ${identity.token}` },
      }),
    scopedApiUrl: db.apiUrl,
    privateSenderUrl: sender.url,
    privateSender: sender.pool,
    ...native,
  }
}

async function acceptResearchBrief({ owner, policy, signed }: Awaited<ReturnType<typeof researchFixture>>) {
  const { projectId, resourceId, ownerId, executorDigest } = policy
  const mission = `/api/v1/projects/${projectId}/mission`
  const note = await signed(mission + '/entries', {
    kind: 'observation',
    epistemic: 'observed',
    text: 'Fictional Finch shore team assigns first in option A.',
  })
  assert.equal(note.statusCode, 202, note.body)
  const proposal = await signed(mission + '/proposals', {
    kind: 'mission',
    statement: 'Review the fictional Finch handoff.',
    supportingEntryIds: [note.json<{ entryId: string }>().entryId],
  })
  assert.equal(proposal.statusCode, 202, proposal.body)
  const { decisionId, decisionRevision } = proposal.json<{ decisionId: string; decisionRevision: number }>()
  const accepted = await signed(mission + '/proposals/' + decisionId + '/decision', {
    decision: 'accept',
    expectedRevision: decisionRevision,
  })
  assert.equal(accepted.statusCode, 202, accepted.body)
  await owner.query(
    `INSERT INTO sophia.creative_flow_live_research_reviews(project_id,resource_id,owner_id,brief_decision_id,
       scope_sha256,executor_digest,review_ref)
     VALUES($1,$2,$3,$4,sophia.creative_flow_live_research_scope($1,$4),$5,$6)`,
    [projectId, resourceId, ownerId, decisionId, executorDigest, randomUUID()],
  )
  return decisionId
}

async function acknowledgeFixtureCommand(
  runtime: Awaited<ReturnType<typeof researchFixture>>['runtime'],
  session: { attemptId: string; nativeSessionId: string },
) {
  const poll = await runtime('commands?after=0&waitMs=0')
  assert.equal(poll.statusCode, 200, poll.body)
  const command = poll
    .json<{ commands: { command: { commandId: string; kind: string; binding: { attemptId: string } } }[] }>()
    .commands.find((row) => row.command.kind === 'create')?.command
  assert.ok(command)
  assert.equal(command.binding.attemptId, session.attemptId)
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
}

export async function admitResearch(
  fixture: Awaited<ReturnType<typeof researchFixture>>,
  installed = false,
  beforeDispatch?: (task: { taskId: string; attemptId: string }) => void,
) {
  const { worker, policy, conversationId, signed, runtime } = fixture
  const { projectId } = policy
  const decisionId = await acceptResearchBrief(fixture)
  const requestId = randomUUID()
  const replay = () =>
    signed(
      `/api/v1/conversations/${conversationId}/research/qualified`,
      {
        briefDecisionId: decisionId,
        question: 'Who acts first in the fictional Finch handoff?',
      },
      requestId,
    )
  const started = await replay()
  assert.equal(started.statusCode, 202, started.body)
  const { task } = started.json<{ task: { taskId: string; attemptId: string } }>()
  beforeDispatch?.(task)
  const outbox = await claimRuntimeOutbox(worker, 'fictional-private-research', 10, 30)
  const item = outbox.find((row) => row.project_id === projectId && row.destination === 'native.create')
  assert.ok(item?.lease_token)
  const dispatched = await dispatchRuntimeOutbox(worker, projectId, item.id, item.lease_token)
  assert.equal(dispatched.result, 'enqueued')
  const session = { attemptId: task.attemptId, nativeSessionId: `sophia-${task.attemptId}` }
  if (!installed) await acknowledgeFixtureCommand(runtime, session)
  return { ...session, taskId: task.taskId, replay }
}
