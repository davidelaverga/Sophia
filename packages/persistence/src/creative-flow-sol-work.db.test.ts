import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { it } from 'node:test'
import { createTestDatabase, seedProject } from '@sophia/test-support'
import { CREATIVE_FLOW_SOL_CATALOG } from './creative-flow-sol-catalog.ts'
import { createPool, withActor } from './tx.ts'

const scopeName = 'sophia.creative_flow_sol_work'
const route = 'creative-flow-research-model-v1'

it('binds owner-metered Sol terms to an original Work without extending the API or sender permissions', async (t) => {
  const db = await createTestDatabase(undefined, { throughMigration: '0210', assembler: false })
  const owner = createPool(db.ownerUrl)
  const api = createPool(db.apiUrl)
  const worker = createPool(db.workerUrl)
  t.after(async () => {
    await Promise.all([owner.end(), api.end(), worker.end()])
    await db.drop()
  })

  const catalog = async () =>
    withActor(api, randomUUID(), 'read', async (client) => {
      await client.query(
        "SET LOCAL search_path=pg_catalog; SET LOCAL TIME ZONE 'UTC'; SET LOCAL DateStyle TO 'ISO, YMD'",
      )
      return (await client.query<{ ok: boolean }>(`SELECT ${CREATIVE_FLOW_SOL_CATALOG} AS ok`)).rows[0]?.ok
    })
  assert.equal(await catalog(), true)
  await owner.query('ALTER TABLE sophia.creative_flow_sol_work DISABLE TRIGGER creative_flow_sol_work_enroll')
  assert.equal(await catalog(), false)
  await owner.query('ALTER TABLE sophia.creative_flow_sol_work ENABLE TRIGGER creative_flow_sol_work_enroll')
  assert.equal(await catalog(), true)

  const actor = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { admin: actor })
  const [work, other, resource, account] = Array.from({ length: 4 }, () => randomUUID()) as [
    string,
    string,
    string,
    string,
  ]
  const expiry = new Date(Date.now() + 300_000).toISOString()
  await owner.query("SELECT sophia.set_conversation_settings($1,'enabled','Fictional Finch Work')", [projectId])
  await owner.query(
    `INSERT INTO sophia.conversations(project_id,id,title,policy,created_by)
     VALUES($1,$2,'Original Work','conversation-text-v1',$4),($1,$3,'Another Work','conversation-text-v1',$4)`,
    [projectId, work, other, actor],
  )
  await owner.query(
    "INSERT INTO sophia.api_accounts(id,owner_id,provider,label,total_cap_usd) VALUES($1,$2,'openai','Fictional Finch',3)",
    [account, actor],
  )
  await owner.query(
    `INSERT INTO sophia.creative_flow_resources(id,project_id,owner_id,account_id,provider_org,provider_project,
      secret_ref,qualification_ref,expiry_evidence,funding_limit_micros)
     VALUES($1,$2,$3,$4,'org-fictional','proj-fictional',$5,$6,$7,3000000)`,
    [resource, projectId, actor, account, randomUUID(), randomUUID(), expiry],
  )
  await owner.query('INSERT INTO sophia.creative_flow_budget(singleton,limit_micros) VALUES(true,3000000)')

  const enroll = (scopeActor: string, scopeWork: string, limit: number, until: string) =>
    owner.query(
      `INSERT INTO sophia.creative_flow_sol_work(resource_id,project_id,actor_id,conversation_id,
        membership_revision,settings_revision,approval_ref,cap_micros,expires_at)
       SELECT $1,$2,$3,$4,m.revision,s.revision,$5,$6,$7
       FROM sophia.project_members m JOIN sophia.conversation_settings s ON s.project_id=m.project_id
       WHERE (m.project_id,m.actor_id)=($2,$8)`,
      [resource, projectId, scopeActor, scopeWork, randomUUID(), limit, until, actor],
    )
  const stage = (phase: string, selected: string, limit: number) =>
    owner.query(
      `INSERT INTO sophia.creative_flow_live_stage_grants
       (resource_id,stage,route_id,executor_digest,grant_limit_micros,operation_limit_micros,expiry)
       VALUES($1,$2,$3,repeat('a',64),$4,1000000,$5)`,
      [resource, phase, selected, limit, expiry],
    )
  await assert.rejects(stage('research', route, 3_000_000), { code: '23503' })
  await assert.rejects(enroll(randomUUID(), work, 3_000_000, expiry), { code: '42501' })
  await assert.rejects(enroll(actor, work, 3_000_001, expiry), { code: '42501' })
  await assert.rejects(enroll(actor, work, 3_000_000, '2000-01-01T00:00:00Z'), { code: '42501' })
  assert.equal((await enroll(actor, work, 3_000_000, expiry)).rowCount, 1)
  await assert.rejects(stage('design', 'design-unrelated-v1', 3_000_000), { code: '42501' })
  await assert.rejects(stage('research', route, 3_000_001), { code: '42501' })
  await stage('research', route, 3_000_000)
  await stage('prototype', 'creative-flow-finch-prototype-v1', 3_000_000)
  await owner.query("SELECT sophia.set_research_grant($1,'enabled',1,3,'web-pilot-v1','fictional-finch')", [projectId])
  const [budgetId, runtimeId, nativeId, bridge, b1, b2] = Array.from({ length: 6 }, () => randomUUID()) as [
    string,
    string,
    string,
    string,
    string,
    string,
  ]
  const login = 'sophia_creative_flow_finch_sender'
  const unitId = 'fictional-owner-metered-prototype'
  const tokenHash = Buffer.from('32'.repeat(32), 'hex')
  await owner.query(`CREATE ROLE ${login} LOGIN NOINHERIT`)
  t.after(async () => {
    const cleanup = createPool(process.env.SOPHIA_DISPOSABLE_DATABASE_URL!)
    try {
      await cleanup.query(`DROP ROLE ${login}`)
    } finally {
      await cleanup.end()
    }
  })
  await owner.query(
    `INSERT INTO sophia.native_interactive_budgets
      (id,project_id,payer_ref,provider_budget_ref,hard_limit_evidence_ref,cap_usd)
     VALUES($1,$2,'fictional owner terms',$3,$4,3)`,
    [budgetId, projectId, randomUUID(), randomUUID()],
  )
  await owner.query(
    `INSERT INTO sophia.executor_resources(project_id,id,owner_id,harness,label,repository_root,state)
     VALUES($1,$2,$3,'dsh','Fictional owner-metered prototype','project-workspace','active')`,
    [projectId, nativeId, actor],
  )
  await owner.query(
    `INSERT INTO sophia.runtime_instances(project_id,id,resource_id,runtime_unit_id,token_sha256)
     VALUES($1,$2,$3,$4,$5)`,
    [projectId, runtimeId, nativeId, unitId, tokenHash],
  )
  for (const [phase, grantId] of [
    ['b1', b1],
    ['b2', b2],
  ] as const) {
    await owner.query(
      `INSERT INTO sophia.native_interactive_grants(project_id,id,budget_id,actor_id,resource_id,resource_revision,
        runtime_id,runtime_unit_id,project_grant_revision,project_approval_ref,payer_label,cap_usd,provider,model,
        bundle,dsh_version,executor_digest,preset_digest,route_digest,sandbox_digest,egress_digest,tool_digest,
        install_evidence_ref,egress_evidence_ref,expires_at)
       SELECT r.project_id,$2,$3,$4,r.resource_id,1,r.id,r.runtime_unit_id,g.revision,g.approval_ref,'Fictional Finch',1,
         'openai-creative-flow-finch','gpt-6.2-sol','@sophia/dsh-bundle@0.1.0','0.2.0-rc.2',repeat('c',64),
         'sha256:'||repeat('d',64),'sha256:'||repeat('e',64),'sha256:'||repeat('f',64),'sha256:'||repeat('a',64),
         CASE WHEN $5='b1' THEN 'sha256:2f4268fde7a76fc0ddbff767d5487982f42a56760ac569b74a079bd750b412ce'
            ELSE sophia.native_interactive_revision_tool_digest() END, $6,$7,$8
       FROM sophia.runtime_instances r JOIN sophia.research_grants g ON g.project_id=r.project_id WHERE r.id=$1`,
      [runtimeId, grantId, budgetId, actor, phase, randomUUID(), randomUUID(), expiry],
    )
    const insertPolicy = (model: string, terms: string, digest: string) =>
      owner.query(
        `INSERT INTO sophia.creative_flow_finch_policies(project_id,native_grant_id,payer_resource_id,phase,
          stage_executor_digest,sender_login,sender_role_oid,approval_ref,model,service_tier,pricing_region,
          cache_retention,input_rate,cache_read_rate,cache_write_rate,output_rate,max_input_bytes,framing_tokens,
          max_output_tokens,max_calls,run_bound_micros,dispatch_timeout_ms,expires_at)
         VALUES($1,$2,$3,$4,$5,$6::text::name,$6::text::regrole,$7,$8,'default','fictional','default',2,0.1,2.5,10,1024,64,256,2,20000,1000,$9)`,
        [projectId, grantId, terms, phase, digest, login, randomUUID(), model, expiry],
      )
    await assert.rejects(insertPolicy('gpt-6.1-sol', resource, 'a'.repeat(64)), { code: '42501' })
    await assert.rejects(insertPolicy('gpt-6.2-sol', resource, 'b'.repeat(64)), { code: '42501' })
    assert.equal((await insertPolicy('gpt-6.2-sol', resource, 'a'.repeat(64))).rowCount, 1)
  }
  const { rows: roleRows } = await owner.query<{ role: unknown }>(
    'SELECT sophia.native_interactive_role(g) AS role FROM sophia.native_interactive_grants g WHERE g.project_id=$1',
    [projectId],
  )
  await api.query('SELECT sophia.runtime_hello($1,$2,$3,$4)', [
    tokenHash,
    unitId,
    bridge,
    {
      roles: roleRows.map(({ role }) => role),
      protocolVersion: 1,
      bundle: '@sophia/dsh-bundle@0.1.0',
      dshVersion: '0.2.0-rc.2',
    },
  ])
  await api.query('SELECT sophia.runtime_record_ready($1,$2,$3,$4)', [
    tokenHash,
    unitId,
    bridge,
    { state: 'ready', reason: null, unrecovered: [] },
  ])
  const qualify = async () =>
    withActor(
      owner,
      actor,
      'read',
      async (client) =>
        (
          await client.query<{ valid: boolean }>(
            `SELECT sophia.native_interactive_qualified(g,r) AS valid
     FROM sophia.native_interactive_grants g JOIN sophia.runtime_instances r ON r.id=g.runtime_id
     WHERE g.project_id=$1`,
            [projectId],
          )
        ).rows,
    )
  assert.deepEqual(await qualify(), [{ valid: true }, { valid: true }])

  const lockSql = `SELECT sophia.creative_flow_sol_scope_current(s,r) AS valid
    FROM sophia.creative_flow_sol_work s JOIN sophia.creative_flow_resources r ON r.id=s.resource_id WHERE r.id=$1`
  assert.equal((await owner.query(lockSql, [resource])).rows[0]?.valid, true)
  const checks = [
    `SELECT FROM ${scopeName}`,
    'SELECT sophia.queue_creative_flow_live(null,null,null)',
    'SELECT sophia.claim_creative_flow_research_metered_send(null,null,null,null,null)',
    'SELECT sophia.authorize_creative_flow_finch_send(null,null,null,null,null)',
  ]
  for (const caller of [api, worker]) {
    for (const sql of checks) await assert.rejects(caller.query(sql), { code: '42501' })
  }

  const operationKey = randomUUID()
  const operation = {
    scope: 'project',
    stage: 'research',
    resourceId: resource,
    payerAccountId: account,
    workId: randomUUID(),
    deadline: expiry,
    routeId: route,
    modelMicros: 1_000_000,
    toolMicros: 0,
  }
  const queue = (key: string, input: typeof operation, as = actor) =>
    withActor(owner, as, 'write', async (client) => {
      const result = await client.query<{
        receipt: { operationId: string | null; state: string; reason: string | null }
      }>('SELECT sophia.queue_creative_flow_live($1,$2,$3) AS receipt', [projectId, key, input])
      const row = result.rows[0]
      assert.ok(row)
      return row.receipt
    })

  assert.equal((await queue(randomUUID(), operation, randomUUID())).state, 'denied')
  assert.equal(
    (await queue(randomUUID(), { ...operation, workId: randomUUID(), modelMicros: 1_000_001 })).reason,
    'live_operation_limit',
  )
  assert.equal((await queue(randomUUID(), { ...operation, toolMicros: 1 })).state, 'denied')
  const receipt = await queue(operationKey, operation)
  assert.equal(receipt.state, 'queued', JSON.stringify(receipt))
  assert.deepEqual(await queue(operationKey, operation), receipt)
  assert.equal((await queue(operationKey, { ...operation, modelMicros: 10 })).reason, 'key_conflict')
  assert.equal((await queue(randomUUID(), { ...operation, workId: randomUUID() })).reason, 'live_in_flight')

  await owner.query('UPDATE sophia.creative_flow_sol_work SET revoked_at=clock_timestamp() WHERE resource_id=$1', [
    resource,
  ])
  assert.equal((await owner.query(lockSql, [resource])).rows[0]?.valid, false)
  assert.deepEqual(await qualify(), [{ valid: false }, { valid: false }])
  const checkup = await owner.query(
    'SELECT x.reason FROM sophia.creative_flow_operations o CROSS JOIN LATERAL sophia.creative_flow_live_check(o) x WHERE o.id=$1',
    [receipt.operationId],
  )
  assert.equal(checkup.rows[0]?.reason, 'owner_metered_work_unavailable')
  assert.equal(
    (await owner.query('SELECT sophia.creative_flow_payer_isolated($1) AS isolated', [account])).rows[0]?.isolated,
    true,
  )
  await assert.rejects(
    owner.query('UPDATE sophia.creative_flow_sol_work SET revoked_at=NULL WHERE resource_id=$1', [resource]),
    { code: '55000' },
  )
  await assert.rejects(owner.query('DELETE FROM sophia.creative_flow_sol_work WHERE resource_id=$1', [resource]), {
    code: '55000',
  })
})
