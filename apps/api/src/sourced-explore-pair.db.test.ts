import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { it } from 'node:test'
import type {
  ManagedExploreDirection,
  ManagedExplorePreviewPermit,
  ManagedExploreSession,
  ManagedExploreStartReceipt,
  ManagedExploreTurnReceipt,
  MissionReceipt,
  RuntimeCommand,
  SourceContent,
} from '@sophia/contracts'
import { parseConversationStarted } from '@sophia/contracts/validate'
import {
  admitResearchTask,
  claimManagedExploreDispatch,
  createPool,
  markManagedExplorePreviewServed,
  prepareManagedExploreDispatch,
  readManagedExploreDispatch,
  recordManagedExploreDispatch,
  recordManagedExploreWorkerReadiness,
  recordMissionEntry,
  retainManagedExploreOutput,
  type ManagedExploreDispatchLease,
  withActor,
} from '@sophia/persistence'
import { createTestDatabase, registerRuntime, seedProject } from '@sophia/test-support'
import { dispatchOnce } from '@sophia/worker'
import { SignJWT } from 'jose'
import type { SourcedExplorePair } from '../../../packages/persistence/src/sourced-explore-pair.ts'
import { buildApp } from './app.ts'
import { createActorVerifier } from './auth.ts'
import { managedExplorePreviewReader } from './routes/managed-explore.ts'
import { createPrototypePreviewContentHandler } from './routes/prototype-preview-content.ts'
import { stockRefuses, withStockServer } from './stock-server.testing.ts'

const issuer = 'https://synthetic.supabase.test/auth/v1'
const secret = 'disposable-sourced-pair-test-key-32-bytes'
const previewOrigin = 'https://explore-content.example.test'
const studioOrigin = 'https://studio.example.test'
const environmentId = 'local-sourced-pair-environment'
const providerSessionId = 'local-sourced-pair-session'
const scope = {
  workerId: 'local-sourced-explore-worker',
  routeId: 'local-sourced-explore-route',
  providerOrg: 'fixture-org',
  providerProject: 'fixture-project',
  credentialGeneration: 1,
  leaseSeconds: 60,
  allowSend: true,
}
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')
const apiRead = (base: string, route: string, headers: Record<string, string> = {}) =>
  fetch(base + route, { headers, signal: AbortSignal.timeout(5000) })

function signMember(actor: string) {
  return new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(actor)
    .setIssuer(issuer)
    .setAudience('authenticated')
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(secret))
}

async function assertStockSourcedPair(
  env: Record<string, string>,
  pairUrl: string,
  founderHeaders: Record<string, string>,
  editor: string,
  pair: SourcedExplorePair,
) {
  await withStockServer(env, async (base) => {
    assert.equal((await apiRead(base, '/ready')).status, 200)
    assert.equal((await apiRead(base, pairUrl)).status, 401)
    const result = await apiRead(base, pairUrl, founderHeaders)
    assert.equal(result.status, 200)
    assert.equal(result.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await result.json(), pair)
    const denied = await apiRead(base, pairUrl, { authorization: `Bearer ${await signMember(editor)}` })
    assert.equal(denied.status, 403)
  })
}

function documentRequest(url: string): Request {
  return new Request(url.replace('index.html', 'document.html'), {
    headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
  })
}

function direction(wait: boolean) {
  return {
    label: wait ? 'Vessel response first' : 'Shore queue first',
    firstActor: wait ? 'Vessel team member' : 'Shore analyst',
    nextStep: wait ? 'Acknowledge the finding' : 'Assign a follow-up',
    rationale: 'Compare where the first action belongs.',
    tradeoff: 'Shore can assign sooner when it acts first.',
    steps: [
      { id: 'first', label: 'Act first', lane: wait ? ('vessel' as const) : ('shore' as const) },
      { id: 'handoff', label: 'See the handoff', lane: wait ? ('shore' as const) : ('vessel' as const) },
    ],
    edges: [{ from: 'first', to: 'handoff' }],
  }
}

it('reads a sourced pair through signed Studio API and holds on stale or lost scope', async (t) => {
  // Retain genuine legacy results before the production spend hold, then exercise readback through the sourced catalog
  // upgrades. The only test-only custody is the new per-direction provenance record.
  const db = await createTestDatabase(undefined, { throughMigration: '0147' })
  const owner = createPool(db.ownerUrl)
  const pool = createPool(db.apiUrl)
  const worker = createPool(db.workerUrl)
  const verifyActor = createActorVerifier({ issuer, audience: 'authenticated', secret })
  const app = buildApp({
    pool,
    verifyActor,
    managedExplore: true,
    sourcedExplore: true,
    managedExplorePreviewOrigin: previewOrigin,
  })
  const off = buildApp({ pool, verifyActor, conversations: true, managedExplorePreviewOrigin: previewOrigin })
  t.after(async () => {
    await Promise.all([app.close(), off.close()])
    await Promise.all([owner.end(), pool.end(), worker.end()])
    await db.drop()
  })

  const founder = randomUUID()
  const editor = randomUUID()
  const viewer = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { admin: founder, editors: [editor], viewers: [viewer] })
  async function signed(
    url: string,
    payload?: object,
    {
      actor = founder,
      key = randomUUID(),
      server = app,
    }: {
      actor?: string
      key?: string
      server?: typeof app
    } = {},
  ) {
    const bearer = await signMember(actor)
    return server.inject({
      method: payload ? 'POST' : 'GET',
      url,
      headers: { authorization: `Bearer ${bearer}`, 'idempotency-key': key },
      ...(payload ? { payload } : {}),
    })
  }
  await owner.query("SELECT sophia.set_conversation_settings($1, 'enabled', 'Fictional Finch Work')", [projectId])
  const openedWork = await signed(
    `/api/v1/projects/${projectId}/conversations`,
    {
      title: 'Fictional Finch Work',
      text: 'Keep the two fictional alternatives.',
      askSophia: false,
    },
    { server: off },
  )
  assert.equal(openedWork.statusCode, 202)
  const { conversation } = parseConversationStarted(openedWork.json<unknown>())
  const mission = `/api/v1/projects/${projectId}/mission`
  const noteText = 'Fictional Finch teams compare immediate shore assignment and vessel acknowledgement.'
  const note = await withActor(pool, founder, 'write', (client) =>
    recordMissionEntry(client, projectId, randomUUID(), { kind: 'expectation', epistemic: 'reported', text: noteText }),
  )
  assert.ok(note.entryId && note.sourceId)
  const noteSourceId = note.sourceId
  async function acceptBrief(statement: string) {
    const proposed = await signed(`${mission}/proposals`, {
      kind: 'mission',
      statement,
      supportingEntryIds: [note.entryId],
    })
    assert.equal(proposed.statusCode, 202, proposed.body)
    const proposal = proposed.json<MissionReceipt>()
    const accepted = await signed(`${mission}/proposals/${proposal.decisionId}/decision`, {
      decision: 'accept',
      expectedRevision: proposal.decisionRevision,
    })
    assert.equal(accepted.statusCode, 202, accepted.body)
    return accepted.json<MissionReceipt>()
  }
  const accepted = await acceptBrief('Compare two fictional Finch incident handoffs.')
  assert.equal(accepted.decision, 'accepted')

  await owner.query("SELECT sophia.set_research_grant($1,'enabled',5,40,'web-pilot-v1','approval:fixture')", [
    projectId,
  ])
  const runtime = await registerRuntime(db.ownerUrl, { projectId, admin: founder })
  function call(url: string, payload?: object) {
    return app.inject({
      method: payload ? 'POST' : 'GET',
      url,
      headers: {
        authorization: `Bearer ${runtime.token}`,
        'x-sophia-runtime-unit': runtime.runtimeUnitId,
        'x-sophia-bridge-instance': scope.workerId,
        'x-sophia-bridge-protocol': '1',
      },
      ...(payload ? { payload } : {}),
    })
  }
  const role = { id: 'sophia-research-md-v1', route: 'research-sol-medium-v1', presetDigest: 'sha256:md' }
  const hello = await call('/v1/runtime/hello', { bundle: 'test', protocolVersion: 1, dshVersion: 'x', roles: [role] })
  assert.equal(hello.statusCode, 200, hello.body)
  const ready = await call('/v1/runtime/ready', { state: 'ready', reason: null, unrecovered: [] })
  assert.equal(ready.statusCode, 204, ready.body)
  const admission = await withActor(pool, founder, 'write', (client) =>
    admitResearchTask(client, projectId, {
      key: randomUUID(),
      exchangeId: null,
      request: {
        question: 'How do the two fictional Finch handoffs differ?',
        inputSourceIds: [noteSourceId],
        outputs: ['markdown'],
      },
      specialist: { role: role.id, route: role.route },
    }),
  )
  assert.ok('admitted' in admission)
  const dispatch = await dispatchOnce(worker, { workerId: 'sourced-pair-research-fixture' })
  const batch = await call('/v1/runtime/commands?after=0&waitMs=0')
  assert.equal(batch.statusCode, 200, batch.body)
  const create = batch.json<{ commands: Array<{ command: RuntimeCommand }> }>().commands[0]?.command
  assert.ok(create && create.kind === 'create', JSON.stringify({ dispatch, batch: batch.json() }))
  const attempt = { attemptId: create.binding.attemptId, nativeSessionId: `sophia-${create.binding.attemptId}` }
  const draft = await call('/v1/runtime/research/draft', {
    ...attempt,
    callId: 'draft',
    expectedSha256: null,
    text: `# Fictional Finch handoffs\n\nShore can assign immediately. The vessel-led alternative starts with acknowledgement [${note.sourceId}].\n`,
  })
  assert.equal(draft.statusCode, 200, draft.body)
  const published = await call('/v1/runtime/research/submit', {
    ...attempt,
    callId: 'submit',
    result: {
      draftSha256: draft.json<{ sha256: string }>().sha256,
      title: 'Fictional Finch handoffs',
      summary: 'Two handoffs.',
      resultSummary: 'The actors differ.',
      limitations: ['Fictional data.'],
      citations: [note.sourceId],
    },
  })
  assert.equal(published.statusCode, 200, published.body)
  const {
    taskId,
    artifactId,
    versionId,
    sourceId,
    sha256: reportSha,
    outcome,
  } = published.json<SourcedExplorePair['directions'][0]['research'] & { outcome: string }>()
  assert.equal(outcome, 'published')

  await owner.query('UPDATE sophia.managed_explore_pilot_budget SET cap_micros=100000000 WHERE singleton')
  await owner.query(
    `INSERT INTO sophia.managed_explore_grants(project_id,founder_id,route_id,provider_org,provider_project,
      credential_generation,model,currency,per_turn_micros,per_session_micros,environment_micros,funding_evidence_ref,
      grant_only_verified,enabled,expires_at,credential_expires_at)
     VALUES($1,$2,$3,$4,$5,$6,'fixture-model','USD',10,10000,20,'fixture-proof',
       true,true,now()+interval '1 hour',now()+interval '1 hour')`,
    [projectId, founder, scope.routeId, scope.providerOrg, scope.providerProject, scope.credentialGeneration],
  )
  const workerInstance = randomUUID()
  await recordManagedExploreWorkerReadiness(worker, scope, workerInstance, true)
  const root = `/api/v1/projects/${projectId}/explore/sessions`
  const opened = await signed(root, {
    seedEntryId: note.entryId,
    expectedSeedRevision: note.ledgerRevision,
    routeId: scope.routeId,
  })
  assert.equal(opened.statusCode, 202, opened.body)
  const { sessionId } = opened.json<ManagedExploreStartReceipt>()
  const sessionUrl = `${root}/${sessionId}`
  const pairUrl = `${sessionUrl}/sourced-pair`
  async function session() {
    const response = await signed(sessionUrl)
    assert.equal(response.statusCode, 200, response.body)
    return response.json<ManagedExploreSession>()
  }
  async function completeRoot(lease: ManagedExploreDispatchLease) {
    const prepared = await prepareManagedExploreDispatch(worker, lease, {
      kind: 'event',
      predecessorRootId: lease.previousRootId,
    })
    assert.equal(prepared.kind, 'event')
    const { providerSessionId: observedProviderSession, submissionId, payloadSha256, previousRootId } = prepared
    const event = {
      providerSessionId: observedProviderSession,
      submissionId,
      payloadSha256,
      previousRootId,
      rootId: randomUUID(),
    }
    await recordManagedExploreDispatch(worker, lease, { ...event, kind: 'root', status: 'completed' })
    return { event, lease }
  }
  async function completeTurn(input: object) {
    const response = await signed(`${sessionUrl}/turns`, {
      ...input,
      expectedSessionRevision: (await session()).revision,
    })
    assert.equal(response.statusCode, 202, response.body)
    const lease = await claimManagedExploreDispatch(worker, scope)
    assert.ok(lease)
    assert.equal(lease.turnId, response.json<ManagedExploreTurnReceipt>().turnId)
    return completeRoot(lease)
  }
  const first = await claimManagedExploreDispatch(worker, scope)
  assert.ok(first)
  const inFlight = await prepareManagedExploreDispatch(worker, first, { kind: 'create' })
  assert.equal(inFlight.kind, 'create')
  await recordManagedExploreDispatch(worker, first, {
    kind: 'created',
    operationId: inFlight.operationId,
    providerSessionId,
    environmentId,
    model: inFlight.model,
    sessionLimitCents: inFlight.sessionLimitCents,
    networkAccess: 'disabled',
  })
  await recordManagedExploreDispatch(worker, first, {
    kind: 'environment',
    providerSessionId,
    environmentId,
    status: 'ready',
  })
  const greeting = await completeRoot(await readManagedExploreDispatch(worker, first))
  await recordManagedExploreDispatch(worker, first, {
    ...greeting.event,
    kind: 'settle',
    status: 'completed',
    reply: noteText,
  })
  const compared = await completeTurn({
    kind: 'directions',
    instruction: `Compare the Finch handoffs using Research report version ${versionId} and exact source ${sourceId}.`,
  })
  assert.deepEqual(
    await retainManagedExploreOutput(worker, compared.lease, {
      ...compared.event,
      environmentId,
      kind: 'directions',
      directions: [direction(false), direction(true)],
    }),
    { kind: 'completed' },
  )
  const [a, b] = (await session()).directions
  assert.ok(a && b)
  async function select(card: ManagedExploreDirection) {
    const response = await signed(`${sessionUrl}/direction-selection`, {
      directionId: card.id,
      expectedDirectionRevision: card.revision,
      expectedSessionRevision: (await session()).revision,
    })
    assert.equal(response.statusCode, 200, response.body)
  }
  async function retain(card: ManagedExploreDirection, html: string, parentVersionId?: string) {
    const work = await completeTurn({
      kind: parentVersionId ? 'revision' : 'prototype',
      instruction: 'Show the fictional handoff.',
      directionId: card.id,
      ...(parentVersionId ? { parentVersionId } : {}),
    })
    assert.deepEqual(
      await retainManagedExploreOutput(worker, work.lease, {
        ...work.event,
        environmentId,
        kind: 'prototype',
        artifactId: randomUUID(),
        path: '/workspace/outputs/index.html',
        byteLength: Buffer.byteLength(html),
        bytes: Buffer.from(html),
        sha256: sha256(html),
        changeSummary: 'Show the fictional handoff.',
        acceptanceCriteria: ['Preserve the expected first actor.'],
        mockReplacements: [],
        limitations: ['Fictional data.'],
      }),
      { kind: 'completed' },
    )
    const version = (await session()).versions.at(-1)
    assert.ok(version)
    return version
  }
  const htmlA = '<!doctype html><main><button>Assign</button></main>'
  const htmlB = '<!doctype html><main><button>Acknowledge</button></main>'
  const htmlB2 = '<!doctype html><main><button>Confirm vessel response</button></main>'
  await select(a)
  const va = await retain(a, htmlA)
  await select(b)
  const vb1 = await retain(b, htmlB)
  const vb2 = await retain(b, htmlB2, vb1.id)

  const previewContent = createPrototypePreviewContentHandler({
    previewOrigin,
    studioOrigin,
    readPermit: managedExplorePreviewReader(pool, null),
    recordServed: (token) => markManagedExplorePreviewServed(pool, token),
  })
  const document = (url: string) => previewContent(documentRequest(url))
  const check = (url: string) => previewContent(new Request(url, { method: 'HEAD', headers: { origin: studioOrigin } }))
  const basePermit = (version: { id: string; entrySha256: string; manifestSha256: string }) => ({
    url: `${sessionUrl}/versions/${version.id}/preview-permits`,
    payload: { entrySha256: version.entrySha256, manifestSha256: version.manifestSha256 },
  })
  const historical = basePermit(vb1)
  const before = await signed(historical.url, historical.payload)
  assert.equal(before.statusCode, 200, before.body)
  const oldUrl = before.json<ManagedExplorePreviewPermit>().url
  assert.equal((await document(oldUrl)).status, 200)

  const migrations = (await readdir('db/migrations')).filter((name) => name.endsWith('.sql')).toSorted()
  async function apply(version: string) {
    const name = migrations.find((migration) => migration.startsWith(version + '_'))
    assert.ok(name)
    await owner.query(await readFile(`db/migrations/${name}`, 'utf8'))
  }
  for (const migration of migrations.filter((name) => name.slice(0, 4) > '0147' && name.slice(0, 4) < '0199')) {
    await owner.query(await readFile(`db/migrations/${migration}`, 'utf8'))
  }
  const stock = {
    SOPHIA_API_DATABASE_URL: db.apiUrl,
    SOPHIA_CONVERSATIONS: 'on',
    SUPABASE_JWT_ISSUER: issuer,
    SUPABASE_JWT_SECRET: secret,
  }
  const sourcedStock = {
    ...stock,
    SOPHIA_SOURCED_EXPLORE: 'on',
    SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID: founder,
    SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID: projectId,
    SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID: conversation.id,
  }
  await stockRefuses(sourcedStock, /SOPHIA_SOURCED_EXPLORE requires the sourced Explore catalog/)
  await stockRefuses(
    { ...stock, SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH: 'on' },
    /SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH requires the funded Research catalog/,
  )
  assert.equal((await signed(pairUrl)).statusCode, 503)
  assert.equal((await signed('/ready')).statusCode, 503)
  assert.equal((await signed(pairUrl, undefined, { server: off })).statusCode, 404)
  const insertEvidence = (directionId: string) =>
    owner.query(
      `INSERT INTO sophia.managed_explore_direction_evidence(
      project_id,session_id,direction_id,turn_id,mission_revision,decision_id,decision_revision,brief_source_digest,
      direction_sha256,research_version_id,research_source_id,research_sha256)
     SELECT d.project_id,d.session_id,d.id,$4,p.mission_revision,$5,(b->>'decisionRevision')::bigint,b->>'sourceDigest',
      encode(sha256(convert_to(d.candidate::text,'UTF8')),'hex'),$6,$7,$8
     FROM sophia.managed_explore_directions d JOIN sophia.projects p ON p.id=d.project_id
     CROSS JOIN LATERAL sophia.native_interactive_brief(p.id,p.mission_revision,$5) b
     WHERE (d.project_id,d.session_id,d.id)=($1,$2,$3)`,
      [projectId, sessionId, directionId, compared.lease.turnId, accepted.decisionId, versionId, sourceId, reportSha],
    )
  assert.equal((await insertEvidence(a.id)).rowCount, 1)
  await apply('0199')
  assert.equal((await signed('/ready')).statusCode, 200)
  assert.equal((await signed(pairUrl)).statusCode, 404, 'never expose just one direction')
  assert.equal((await document(oldUrl)).status, 404, 'backfill fences an already served legacy permit')
  assert.equal((await signed(historical.url, historical.payload, { server: off })).statusCode, 404)
  assert.equal((await insertEvidence(b.id)).rowCount, 1)
  await assert.rejects(pool.query('SELECT * FROM sophia.managed_explore_direction_evidence'), { code: '42501' })
  await assert.rejects(
    pool.query('SELECT sophia.sourced_explore_preview_digest($1,$2,$3,$4)', [projectId, sessionId, vb2.id, founder]),
    { code: '42501' },
  )
  await assert.rejects(worker.query('SELECT sophia.read_sourced_explore_pair($1,$2)', [projectId, sessionId]), {
    code: '42501',
  })

  async function readPair() {
    const response = await signed(pairUrl)
    assert.equal(response.statusCode, 200, response.body)
    assert.equal(response.headers['cache-control'], 'private, no-store')
    return response.json<SourcedExplorePair>()
  }
  const workCounts = async () =>
    (
      await owner.query<{ explore_turns: string; research_tasks: string; approvals: string }>(
        `SELECT (SELECT count(*) FROM sophia.managed_explore_turns WHERE project_id=$1) AS explore_turns,
        (SELECT count(*) FROM sophia.research_tasks WHERE project_id=$1) AS research_tasks,
        (SELECT count(*) FROM sophia.managed_explore_approvals WHERE project_id=$1) AS approvals`,
        [projectId],
      )
    ).rows
  const workBeforeRead = await workCounts()
  const pair = await readPair()
  const founderHeaders = { authorization: `Bearer ${await signMember(founder)}` }
  const checkStockPair = () => assertStockSourcedPair(sourcedStock, pairUrl, founderHeaders, editor, pair)
  const catalogRefusal = /SOPHIA_SOURCED_EXPLORE requires the sourced Explore catalog/
  await withStockServer(stock, async (base) => assert.equal((await apiRead(base, pairUrl, founderHeaders)).status, 404))
  await checkStockPair()
  await apply('0200')
  await checkStockPair()
  await owner.query('ALTER TABLE sophia.managed_explore_direction_evidence ADD COLUMN citation_source_id uuid')
  await stockRefuses(sourcedStock, catalogRefusal)
  await owner.query('ALTER TABLE sophia.managed_explore_direction_evidence DROP COLUMN citation_source_id')
  await apply('0201')
  await checkStockPair()

  const publisher = 'sophia.runtime_native_sourced_explore_result(bytea,text,text,jsonb,bytea,bytea,jsonb,bytea,jsonb)'
  await owner.query(`REVOKE EXECUTE ON FUNCTION ${publisher} FROM sophia_api`)
  await stockRefuses(sourcedStock, catalogRefusal)
  await owner.query(`GRANT EXECUTE ON FUNCTION ${publisher} TO sophia_api`)
  await owner.query(`ALTER FUNCTION ${publisher} RENAME TO displaced_sourced_result`)
  await stockRefuses(sourcedStock, catalogRefusal)
  await owner.query(`ALTER FUNCTION ${publisher.replace('runtime_native_sourced_explore_result', 'displaced_sourced_result')}
    RENAME TO runtime_native_sourced_explore_result`)
  const helper = 'sophia.native_sourced_explore_visible(uuid,uuid)'
  const definition = await owner.query<{ body: string }>('SELECT pg_get_functiondef($1::regprocedure) AS body', [
    helper,
  ])
  const original = definition.rows[0]?.body
  assert.ok(original)
  const drift = original.replace('SELECT EXISTS(', 'SELECT /* changed producer authority */ EXISTS(')
  assert.notEqual(drift, original)
  await owner.query(drift)
  await stockRefuses(sourcedStock, catalogRefusal)
  await owner.query(original)

  await owner.query('ALTER TABLE sophia.native_sourced_explore_inputs RENAME COLUMN read_at TO displaced_read_at')
  await stockRefuses(sourcedStock, catalogRefusal)
  await owner.query('ALTER TABLE sophia.native_sourced_explore_inputs RENAME COLUMN displaced_read_at TO read_at')

  await owner.query('GRANT EXECUTE ON FUNCTION sophia.read_sourced_explore_pair(uuid,uuid) TO PUBLIC')
  try {
    await stockRefuses(sourcedStock, catalogRefusal)
  } finally {
    await owner.query('REVOKE EXECUTE ON FUNCTION sophia.read_sourced_explore_pair(uuid,uuid) FROM PUBLIC')
  }
  await checkStockPair()
  const view = await session()
  assert.deepEqual(
    [pair.projectId, pair.sessionId, pair.sessionRevision, pair.brief.decisionId, pair.selectedDirectionId],
    [projectId, sessionId, view.revision, accepted.decisionId, b.id],
  )
  assert.deepEqual(
    pair.directions.map((d) => [d.id, d.label, d.research]),
    [
      [a.id, a.label, { taskId, artifactId, versionId, sourceId, sha256: reportSha }],
      [b.id, b.label, { taskId, artifactId, versionId, sourceId, sha256: reportSha }],
    ],
  )
  const report = await signed(`/api/v1/sources/${pair.directions[0].research.sourceId}/content`)
  assert.equal(report.statusCode, 200, report.body)
  const exactReport = report.json<SourceContent>()
  assert.ok(exactReport.text)
  assert.equal(exactReport.sha256, reportSha)
  assert.equal(sha256(exactReport.text), reportSha)
  assert.match(exactReport.text, /Shore can assign immediately/)
  assert.match(exactReport.text, /vessel-led alternative starts with acknowledgement/)
  const citedInput = await signed(
    `/api/v1/artifacts/${artifactId}/versions/${versionId}/sources/${noteSourceId}/content`,
  )
  assert.equal(citedInput.statusCode, 200, citedInput.body)
  assert.equal(citedInput.json<SourceContent>().text, noteText)

  const forRevocation = basePermit(vb2)
  await withStockServer(
    {
      ...sourcedStock,
      STUDIO_ORIGINS: studioOrigin,
      SOPHIA_MANAGED_EXPLORE_PREVIEW_ORIGIN: previewOrigin,
      SOPHIA_MANAGED_EXPLORE_PREVIEW_TRANSPORT: 'fixed-v1',
    },
    async (base) => {
      for (const forFeedback of [false, true]) {
        const path = forFeedback
          ? forRevocation.url.replace('/preview-permits', '/feedback/preview-permits')
          : forRevocation.url
        const headers = { ...founderHeaders, 'content-type': 'application/json', 'idempotency-key': randomUUID() }
        const mint = () =>
          fetch(base + path, {
            method: 'POST',
            headers,
            body: JSON.stringify(forRevocation.payload),
            signal: AbortSignal.timeout(5000),
          })
        const response = await mint()
        assert.equal(response.status, 200)
        assert.equal(response.headers.get('cache-control'), 'private, no-store')
        const fixed = (await response.json()) as ManagedExplorePreviewPermit & { capability: string; viewId?: string }
        assert.equal(fixed.url, previewOrigin + '/preview/entry')
        assert.ok(/^[a-f0-9]{64}$/.test(fixed.capability))
        assert.ok(!fixed.url.includes(fixed.capability))
        assert.equal(fixed.versionId, vb2.id)
        assert.equal(fixed.entrySha256, vb2.entrySha256)
        assert.equal(fixed.manifestSha256, vb2.manifestSha256)
        assert.equal(fixed.viewId, forFeedback ? sha256(fixed.capability) : undefined)
        const replay = await mint()
        assert.equal(replay.status, 200)
        const same = (await replay.json()) as typeof fixed
        assert.ok(same.capability === fixed.capability && same.url === fixed.url && same.viewId === fixed.viewId)
      }
    },
  )
  const key = randomUUID()
  const pending = await signed(forRevocation.url, forRevocation.payload, { key })
  assert.equal(pending.statusCode, 200, pending.body)
  const pendingUrl = pending.json<ManagedExplorePreviewPermit>().url
  assert.equal(Object.hasOwn(pending.json<ManagedExplorePreviewPermit>(), 'capability'), false)
  assert.equal((await check(pendingUrl)).status, 200)
  assert.deepEqual((await signed(forRevocation.url, forRevocation.payload, { key })).json(), pending.json())
  const earlier = await signed(historical.url, historical.payload, { server: off })
  assert.equal(earlier.statusCode, 200, earlier.body)
  const earlierUrl = earlier.json<ManagedExplorePreviewPermit>().url
  assert.match(await (await document(earlierUrl)).text(), /<button>Acknowledge<\/button>/)
  assert.equal((await document(oldUrl)).status, 404)

  for (const [card, version, html] of [
    [pair.directions[0], va, htmlA],
    [pair.directions[1], vb2, htmlB2],
  ] as const) {
    assert.ok(card.preview)
    const { versionId: savedVersion, number, parentVersionId, entrySha256, manifestSha256 } = card.preview
    assert.deepEqual(
      [savedVersion, number, parentVersionId, entrySha256, manifestSha256],
      [version.id, version.number, version.parentVersionId, sha256(html), version.manifestSha256],
    )
    const permitUrl = `${sessionUrl}/versions/${savedVersion}/preview-permits`
    const permit = await signed(permitUrl, { entrySha256, manifestSha256 })
    assert.equal(permit.statusCode, 200, permit.body)
    const preview = new URL(permit.json<ManagedExplorePreviewPermit>().url)
    assert.equal(preview.origin, previewOrigin)
    const downloaded = await previewContent(new Request(preview))
    assert.equal(downloaded.status, 200)
    assert.equal(await downloaded.text(), html)
    assert.equal((await document(preview.href)).status, 200)
    assert.equal((await signed(permitUrl, { entrySha256, manifestSha256 }, { actor: editor })).statusCode, 404)
  }
  assert.equal(
    (
      await signed(`${sessionUrl}/turns`, {
        kind: 'revision',
        instruction: 'No spend is admitted.',
        directionId: b.id,
        expectedSessionRevision: pair.sessionRevision,
        parentVersionId: vb2.id,
      })
    ).statusCode,
    503,
  )

  for (const actor of [editor, viewer, randomUUID()]) {
    const denied = await signed(pairUrl, undefined, { actor })
    assert.equal(denied.statusCode, 404, denied.body)
    assert.equal(denied.json<{ code: string }>().code, 'not_found')
  }
  assert.equal((await app.inject(pairUrl)).statusCode, 401)
  const other = await seedProject(db.ownerUrl, { admin: founder })
  assert.equal((await signed(pairUrl.replace(projectId, other.projectId))).statusCode, 404)

  // A stale direction, Research or Brief claim holds both directions. A changed B2 never substitutes B1 or A.
  const progress = (sql: string, values: unknown[] = []) => owner.query(sql, [projectId, ...values])
  await progress(
    'UPDATE sophia.managed_explore_direction_evidence SET research_sha256=$2 WHERE project_id=$1 AND direction_id=$3',
    ['f'.repeat(64), b.id],
  )
  assert.equal((await signed(pairUrl)).statusCode, 404)
  await progress(
    'UPDATE sophia.managed_explore_direction_evidence SET research_sha256=$2 WHERE project_id=$1 AND direction_id=$3',
    [reportSha, b.id],
  )
  await progress(
    `UPDATE sophia.managed_explore_directions SET candidate=jsonb_set(candidate,'{label}','"Changed option"')
      WHERE project_id=$1 AND id=$2`,
    [b.id],
  )
  assert.equal((await signed(pairUrl)).statusCode, 404)
  await progress('UPDATE sophia.managed_explore_directions SET candidate=$2 WHERE project_id=$1 AND id=$3', [
    direction(true),
    b.id,
  ])
  let reachedServed = false
  const revokedBeforeRecord = createPrototypePreviewContentHandler({
    previewOrigin,
    studioOrigin,
    readPermit: managedExplorePreviewReader(pool, null),
    recordServed: async (token) => {
      reachedServed = true
      await progress(
        'UPDATE sophia.source_objects SET eligible=false,eligibility_revision=eligibility_revision+1 WHERE project_id=$1 AND id=$2',
        [sourceId],
      )
      return markManagedExplorePreviewServed(pool, token)
    },
  })
  assert.equal((await revokedBeforeRecord(documentRequest(pendingUrl))).status, 404)
  assert.ok(reachedServed, 'revocation lands after successful content lookup and before the durable served record')
  assert.equal((await signed(pairUrl)).statusCode, 404)
  assert.equal((await signed(forRevocation.url, forRevocation.payload, { key })).statusCode, 404)
  assert.equal((await signed(forRevocation.url, forRevocation.payload, { server: off })).statusCode, 404)
  assert.equal(
    (await signed(forRevocation.url.replace('/preview-permits', '/feedback/preview-permits'), forRevocation.payload))
      .statusCode,
    404,
  )
  assert.equal((await check(pendingUrl)).status, 404)
  assert.equal((await previewContent(new Request(pendingUrl))).status, 404)
  assert.equal((await document(pendingUrl)).status, 404)
  assert.equal((await document(earlierUrl)).status, 404)
  const {
    rows: [permitRecord],
  } = await owner.query<{ served_at: Date | null }>(
    'SELECT served_at FROM sophia.managed_explore_preview_permits WHERE token_sha256=$1',
    [sha256(new URL(pendingUrl).pathname.split('/')[3] ?? '')],
  )
  assert.deepEqual(permitRecord, { served_at: null })
  await progress(
    'UPDATE sophia.source_objects SET eligible=true,eligibility_revision=eligibility_revision+1 WHERE project_id=$1 AND id=$2',
    [sourceId],
  )
  assert.ok(await readPair())
  assert.equal((await document(pendingUrl)).status, 404, 'renewed source eligibility never revives an old permit')
  assert.equal((await signed(forRevocation.url, forRevocation.payload, { key })).statusCode, 409)
  const renewed = await signed(forRevocation.url, forRevocation.payload)
  assert.equal(renewed.statusCode, 200, renewed.body)
  assert.equal((await document(renewed.json<ManagedExplorePreviewPermit>().url)).status, 200)

  await progress(
    `UPDATE sophia.managed_explore_entry_bodies SET body=body||'!'
    WHERE project_id=$1 AND source_id=(SELECT entry_source_id FROM sophia.managed_explore_versions WHERE project_id=$1 AND id=$2)`,
    [vb2.id],
  )
  const withoutB2 = await readPair()
  assert.deepEqual(
    withoutB2.directions.map((d) => d.preview?.versionId ?? null),
    [va.id, null],
  )
  await progress(
    'UPDATE sophia.project_members SET active=false,revision=revision+1 WHERE project_id=$1 AND actor_id=$2',
    [founder],
  )
  assert.equal((await signed(pairUrl)).statusCode, 404)
  await progress(
    'UPDATE sophia.project_members SET active=true,revision=revision+1 WHERE project_id=$1 AND actor_id=$2',
    [founder],
  )
  assert.equal((await signed(pairUrl)).statusCode, 404, 'new membership never reopens an old binding')
  // Restore fixture membership revision only to test independent Brief invalidation.
  await progress('UPDATE sophia.project_members SET revision=revision-2 WHERE project_id=$1 AND actor_id=$2', [founder])
  assert.ok(await readPair())
  await acceptBrief('Revised Finch Brief after comparing both directions.')
  assert.equal((await signed(pairUrl)).statusCode, 404)
  await progress('DELETE FROM sophia.managed_explore_direction_evidence WHERE project_id=$1')
  assert.equal((await signed(historical.url, historical.payload, { server: off })).statusCode, 404)
  assert.equal((await document(oldUrl)).status, 404)
  assert.deepEqual(await workCounts(), workBeforeRead)
})
