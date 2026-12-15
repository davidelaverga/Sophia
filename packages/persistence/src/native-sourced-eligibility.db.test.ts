import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test, type TestContext } from 'node:test'
import type { RuntimeRole } from '@sophia/contracts'
import { createTestDatabase, registerRuntime, seedProject } from '@sophia/test-support'
import pg from 'pg'
import { claimRuntimeOutbox, dispatchRuntimeOutbox } from './dispatch.ts'
import { decideMissionChange, proposeMissionChange, recordMissionEntry } from './mission.ts'
import type { SourcedExploreInput } from './native-interactive.ts'
import { readNativeSourcedExploreEligibility } from './native-sourced-eligibility.ts'
import { admitResearchTask, runtimeResearchDraft, runtimeResearchSubmit } from './research.ts'
import { onlyRow } from './rows.ts'
import { recordRuntimeReady, runtimeHello, runtimePoll, runtimeTokenHash, type RuntimeCaller } from './runtime.ts'
import { withActor, withoutActor, withService } from './tx.ts'

const bundle = 'synthetic-finch'
const dshVersion = 'fixture'
const operation = 'sophia.read_native_sourced_explore_eligibility($1,$2,$3,$4,$5,$6,$7)'

function caller(registered: { token: string; runtimeUnitId: string }): RuntimeCaller {
  return {
    tokenSha256: runtimeTokenHash(registered.token),
    runtimeUnitId: registered.runtimeUnitId,
    bridgeInstanceId: randomUUID(),
  }
}

async function ready(api: pg.Pool, who: RuntimeCaller, role: RuntimeRole) {
  await withService(api, (c) => runtimeHello(c, who, { roles: [role], bundle, dshVersion, protocolVersion: 1 }))
  await withService(api, (c) => recordRuntimeReady(c, who, { state: 'ready', reason: null, unrecovered: [] }))
}

async function signedBrief(api: pg.Pool, admin: string, projectId: string, statement: string) {
  const proposed = await withActor(api, admin, 'write', (c) =>
    proposeMissionChange(c, projectId, randomUUID(), { kind: 'mission', statement, supportingEntryIds: [] }),
  )
  const { decisionId, decisionRevision } = proposed
  assert.ok(decisionId && decisionRevision)
  const accepted = await withActor(api, admin, 'write', (c) =>
    decideMissionChange(c, projectId, decisionId, randomUUID(), {
      decision: 'accept',
      expectedRevision: decisionRevision,
    }),
  )
  assert.ok(accepted.decision === 'accepted' && accepted.sourceId)
  return accepted.sourceId
}

async function publishResearch(api: pg.Pool, worker: pg.Pool, editor: string, projectId: string, who: RuntimeCaller) {
  const role = { id: 'sophia-research-md-v1', route: 'research-sol-medium-v1', presetDigest: 'sha256:fixture' }
  await ready(api, who, role)
  const note = (text: string) =>
    withActor(api, editor, 'write', (c) =>
      recordMissionEntry(c, projectId, randomUUID(), { kind: 'expectation', epistemic: 'reported', text }),
    )
  const shore = await note('In fictional Finch A, shore assigns an owner immediately.')
  const vessel = await note('In fictional Finch B, the vessel acknowledges before shore assigns an owner.')
  assert.ok(shore.sourceId && vessel.sourceId)
  const citationA = shore.sourceId
  const citationB = vessel.sourceId
  const citations = [citationA, citationB]
  const result = await withActor(api, editor, 'write', (c) =>
    admitResearchTask(c, projectId, {
      key: randomUUID(),
      exchangeId: null,
      request: {
        question: 'Who acts first in the two fictional Finch directions?',
        inputSourceIds: citations,
        outputs: ['markdown'],
      },
      specialist: { role: role.id, route: role.route },
    }),
  )
  assert.ok('admitted' in result)
  const delivery = onlyRow(await claimRuntimeOutbox(worker, 'finch-research-fixture'), 'Research delivery')
  assert.ok(delivery.lease_token)
  assert.equal((await dispatchRuntimeOutbox(worker, projectId, delivery.id, delivery.lease_token)).result, 'enqueued')
  const batch = await withService(api, (c) => runtimePoll(c, who, 0))
  const command = batch.commands[0]?.command
  assert.ok(command && typeof command === 'object' && 'kind' in command && command.kind === 'create')
  const { attemptId } = result.admitted
  const attempt = { attemptId, nativeSessionId: `sophia-${attemptId}` }
  const text = `# Fictional Finch\n\nShore assigns first in A [${citationA}]. The vessel acknowledges first in B [${citationB}].\n`
  const draft = await withService(api, (c) =>
    runtimeResearchDraft(c, who, { ...attempt, callId: 'draft', expectedSha256: null, text }),
  )
  const publication = await withService(api, (c) =>
    runtimeResearchSubmit(c, who, {
      ...attempt,
      callId: 'publish',
      result: {
        draftSha256: draft.sha256,
        title: 'Two fictional Finch workflows',
        summary: 'Responsibility starts with different actors.',
        resultSummary: 'Shore leads A and the vessel leads B.',
        limitations: ['Fictional data.'],
        citations,
      },
    }),
  )
  assert.ok(publication.outcome === 'published' && publication.versionId && publication.sourceId && publication.sha256)
  const { versionId, sourceId, sha256 } = publication
  return { versionId, sourceId, sha256, citationA, citationB } satisfies SourcedExploreInput
}

async function qualify(owner: pg.Pool, projectId: string, editor: string, runtimeId: string) {
  const budgetId = randomUUID()
  await owner.query(
    `INSERT INTO sophia.native_interactive_budgets(id,project_id,payer_ref,provider_budget_ref,hard_limit_evidence_ref,cap_usd)
     VALUES($1,$2,'fixture:payer','fixture:budget:'||($1::uuid)::text,'fixture:limit:'||($1::uuid)::text,0.6)`,
    [budgetId, projectId],
  )
  const id = randomUUID()
  const { rows } = await owner.query<{ role: RuntimeRole }>(
    `INSERT INTO sophia.native_interactive_grants AS q(id,project_id,budget_id,actor_id,resource_id,resource_revision,
      runtime_id,runtime_unit_id,project_grant_revision,project_approval_ref,payer_label,cap_usd,provider,model,
      bundle,dsh_version,executor_digest,preset_digest,route_digest,sandbox_digest,egress_digest,tool_digest,
      install_evidence_ref,egress_evidence_ref,expires_at)
     SELECT $1,r.project_id,$2,$3,e.id,e.revision,r.id,r.runtime_unit_id,g.revision,g.approval_ref,'Fictional Finch',
      0.4,'openai','fixture-model',$4,$5,repeat('a',64),'sha256:'||repeat('b',64),'sha256:'||repeat('c',64),
      'sha256:'||repeat('d',64),'sha256:'||repeat('e',64),
      'sha256:2f4268fde7a76fc0ddbff767d5487982f42a56760ac569b74a079bd750b412ce',
      'fixture:install:'||($1::uuid)::text,'fixture:egress:'||($1::uuid)::text,now()+interval '10 minutes'
     FROM sophia.runtime_instances r JOIN sophia.executor_resources e ON (e.project_id,e.id)=(r.project_id,r.resource_id)
     JOIN sophia.research_grants g ON g.project_id=r.project_id
     WHERE (r.project_id,r.id)=($6,$7) RETURNING sophia.native_interactive_role(q.*) AS role`,
    [id, budgetId, editor, bundle, dshVersion, projectId, runtimeId],
  )
  return { id, role: onlyRow(rows, 'synthetic native qualification').role }
}

async function fixture(t: TestContext) {
  const db = await createTestDatabase(undefined, { assembler: false, throughMigration: '0203' })
  const owner = new pg.Pool({ connectionString: db.ownerUrl })
  const api = new pg.Pool({ connectionString: db.apiUrl })
  const worker = new pg.Pool({ connectionString: db.workerUrl })
  t.after(async () => {
    await Promise.all([owner.end(), api.end(), worker.end()])
    await db.drop()
  })
  const [admin, editor, viewer] = [randomUUID(), randomUUID(), randomUUID()]
  const { projectId } = await seedProject(db.ownerUrl, { admin, editors: [editor], viewers: [viewer] })
  const brief = await signedBrief(api, admin, projectId, 'Compare two fictional Finch handoffs.')
  await owner.query("SELECT sophia.set_research_grant($1,'enabled',5,20,'web-pilot-v1','approval:synthetic-finch')", [
    projectId,
  ])
  const researchRuntime = await registerRuntime(db.ownerUrl, {
    projectId,
    admin,
    runtimeUnitId: 'finch-research-fixture',
  })
  const input = await publishResearch(api, worker, editor, projectId, caller(researchRuntime))
  const nativeRuntime = await registerRuntime(db.ownerUrl, { projectId, admin, runtimeUnitId: 'finch-explore-fixture' })
  const grant = await qualify(owner, projectId, editor, nativeRuntime.runtimeId)
  const nativeCaller = caller(nativeRuntime)
  await ready(api, nativeCaller, grant.role)
  const release = async (sourceId: string) => {
    const result = await owner.query(
      `INSERT INTO sophia.native_interactive_source_releases(project_id,grant_id,source_id,source_sha256,release_evidence_ref)
       SELECT project_id,$2,id,sha256,'fixture:release:'||gen_random_uuid()
       FROM sophia.source_objects WHERE (project_id,id)=($1,$3)`,
      [projectId, grant.id, sourceId],
    )
    assert.equal(result.rowCount, 1)
  }
  await release(brief)
  const eligible = (selection = input, actor = editor, project = projectId, grantId = grant.id) =>
    withActor(api, actor, 'read', (c) => readNativeSourcedExploreEligibility(c, project, grantId, selection))
  return {
    owner,
    api,
    worker,
    editor,
    admin,
    viewer,
    projectId,
    grant,
    input,
    release,
    eligible,
    nativeRuntime,
    ownerUrl: db.ownerUrl,
  }
}

test('requires the current actor, grant, and exact published and released Research selection', async (t) => {
  const w = await fixture(t)
  assert.equal(await w.eligible(), false, 'report release is separate from the Brief release')
  await w.release(w.input.sourceId)
  assert.equal(await w.eligible(), true)
  assert.equal(await w.eligible(), true, 'the read neither binds nor consumes the selection')

  const foreign = await seedProject(w.ownerUrl, { admin: w.admin, editors: [w.editor] })
  assert.equal(await w.eligible(w.input, w.editor, foreign.projectId), false)
  for (const actor of [w.admin, w.viewer, randomUUID()]) assert.equal(await w.eligible(w.input, actor), false)
  assert.equal(await w.eligible(w.input, w.editor, w.projectId, randomUUID()), false)
  for (const [field, value] of [
    ['versionId', randomUUID()],
    ['sourceId', randomUUID()],
    ['sha256', '0'.repeat(64)],
    ['citationA', foreign.sourceId],
    ['citationB', randomUUID()],
  ] as const)
    assert.equal(await w.eligible({ ...w.input, [field]: value }), false, field)

  const args = [
    w.projectId,
    w.grant.id,
    w.input.versionId,
    w.input.sourceId,
    w.input.sha256,
    w.input.citationA,
    w.input.citationB,
  ]
  const none = await withoutActor(w.api, (c) => c.query(`SELECT ${operation} AS eligible`, args))
  assert.deepEqual(none.rows, [{ eligible: false }])
  const invalid = await withActor(w.api, w.editor, 'read', (c) =>
    c.query(`SELECT ${operation} AS eligible`, [...args.slice(0, -1), null]),
  )
  assert.deepEqual(invalid.rows, [{ eligible: false }])
  await assert.rejects(() => w.worker.query(`SELECT ${operation}`, args), { code: '42501' })
  await assert.rejects(() => w.api.query('SELECT * FROM sophia.native_sourced_explore_inputs'), { code: '42501' })
  const effects = await w.owner.query(
    'SELECT (SELECT count(*)::int FROM sophia.native_interactive_runs) AS runs, (SELECT count(*)::int FROM sophia.native_sourced_explore_inputs) AS inputs',
  )
  assert.deepEqual(effects.rows, [{ runs: 0, inputs: 0 }])
})

test('holds stale Brief, stale installation, and withdrawn citation', async (t) => {
  const w = await fixture(t)
  await w.release(w.input.sourceId)
  assert.equal(await w.eligible(), true)
  const replacement = await signedBrief(w.api, w.admin, w.projectId, 'Compare the fictional Finch handoffs again.')
  assert.equal(await w.eligible(), false, 'the new accepted Brief has no release')
  await w.release(replacement)
  assert.equal(await w.eligible(), true)
  await w.owner.query("UPDATE sophia.runtime_instances SET seen_at=now()-interval '2 minutes' WHERE id=$1", [
    w.nativeRuntime.runtimeId,
  ])
  assert.equal(await w.eligible(), false, 'the reviewed installation stopped reporting')
  await w.owner.query('UPDATE sophia.runtime_instances SET seen_at=now() WHERE id=$1', [w.nativeRuntime.runtimeId])
  assert.equal(await w.eligible(), true)
  await w.owner.query('UPDATE sophia.source_objects SET eligible=false WHERE (project_id,id)=($1,$2)', [
    w.projectId,
    w.input.citationB,
  ])
  assert.equal(await w.eligible(), false, 'the report derives from a withdrawn citation')
})

test('holds a revoked exact Research release', async (t) => {
  const release = await fixture(t)
  await release.release(release.input.sourceId)
  assert.equal(await release.eligible(), true)
  await release.owner.query(
    'UPDATE sophia.native_interactive_source_releases SET revoked_at=now() WHERE (project_id,grant_id,source_id)=($1,$2,$3)',
    [release.projectId, release.grant.id, release.input.sourceId],
  )
  assert.equal(await release.eligible(), false)
})

test('holds revoked native grant egress authority', async (t) => {
  const grant = await fixture(t)
  await grant.release(grant.input.sourceId)
  assert.equal(await grant.eligible(), true)
  await grant.owner.query('UPDATE sophia.native_interactive_grants SET egress_revoked_at=now() WHERE id=$1', [
    grant.grant.id,
  ])
  assert.equal(await grant.eligible(), false)
})
