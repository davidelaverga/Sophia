import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { after, before, it } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { SignJWT } from 'jose'
import type pg from 'pg'
import type {
  ManagedExploreFeedbackRequest,
  ManagedExplorePreviewPermit,
  ManagedExploreSession,
  ManagedExploreStartReceipt,
  ManagedExploreTurnReceipt,
} from '@sophia/contracts'
import {
  parseManagedExploreFeedback,
  parseManagedExploreFeedbackList,
  parseManagedExploreFeedbackPreviewPermit,
} from '@sophia/contracts/validate'
import {
  createPool,
  markManagedExplorePreviewServed,
  recordManagedExploreWorkerReadiness,
  recordMissionEntry,
  withActor,
} from '@sophia/persistence'
import { createTestDatabase, seedProject, type TestDatabase } from '@sophia/test-support'
import { readMigrations } from '../../../packages/persistence/src/migrate.ts'
import { buildApp } from './app.ts'
import { createActorVerifier } from './auth.ts'
import { memoryByteStore, objectPath, storedKey } from './byte-store.ts'
import { managedExplorePreviewReader } from './routes/managed-explore.ts'
import { createPrototypePreviewContentHandler } from './routes/prototype-preview-content.ts'

const issuer = 'https://finch-auth.example.test'
const secret = 'disposable-only-finch-feedback-signing-secret'
const previewOrigin = 'https://finch-preview.example.test'
const studioOrigin = 'https://finch-studio.example.test'
const admin = randomUUID()
const founder = randomUUID()
const editor = randomUUID()
const workerRoute = {
  routeId: 'fixture-finch',
  providerOrg: 'fixture-org',
  providerProject: 'fixture-project',
  credentialGeneration: 1,
}
const b1Html = '<!doctype html><title>Finch B1</title><p id="response">Any vessel member can explain.</p>'
const b2Html = '<!doctype html><title>Finch B2</title><p id="response">Only the chief engineer can explain.</p>'
const sha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex')

let db: TestDatabase
let owner: pg.Pool
let pool: pg.Pool
let app: FastifyInstance
const byteStore = memoryByteStore()
const freshApp = (managedExplore: boolean) =>
  buildApp({
    pool,
    verifyActor: createActorVerifier({ issuer, audience: 'authenticated', secret }),
    managedExplore,
    managedExplorePreviewOrigin: previewOrigin,
    corsOrigins: [studioOrigin],
    byteStore,
  })

before(async () => {
  db = await createTestDatabase(undefined, { throughMigration: '0147' })
  owner = createPool(db.ownerUrl)
  await owner.query('UPDATE sophia.managed_explore_pilot_budget SET cap_micros=100000000 WHERE singleton')
  pool = createPool(db.apiUrl)
  app = freshApp(true)
})

after(async () => {
  await app?.close()
  await pool?.end()
  await owner?.end()
  await db?.drop()
})

async function request(
  url: string,
  expected: number | readonly [number, string],
  { payload, actor = founder, key = randomUUID() }: { payload?: object; actor?: string | null; key?: string } = {},
) {
  const headers: Record<string, string> = { 'idempotency-key': key }
  if (actor) {
    const jwt = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(actor)
      .setIssuer(issuer)
      .setAudience('authenticated')
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode(secret))
    headers.authorization = `Bearer ${jwt}`
  }
  const res = await app.inject({ method: payload ? 'POST' : 'GET', url, headers, ...(payload ? { payload } : {}) })
  assert.equal(res.statusCode, typeof expected === 'number' ? expected : expected[0], res.body)
  if (typeof expected !== 'number') assert.equal(res.json<{ code: string }>().code, expected[1], res.body)
  return res
}

async function startLegacySession() {
  const { projectId } = await seedProject(db.ownerUrl, { admin, editors: [founder, editor] })
  await owner.query(
    `INSERT INTO sophia.managed_explore_grants(project_id,founder_id,route_id,provider_org,provider_project,
       credential_generation,model,currency,per_turn_micros,per_session_micros,environment_micros,funding_evidence_ref,
       grant_only_verified,enabled,expires_at,credential_expires_at)
     VALUES($1,$2,$3,$4,$5,1,'fixture-model','USD',10,10000,20,'fixture-proof',
       true,true,clock_timestamp()+interval '1 hour',clock_timestamp()+interval '1 hour')`,
    [projectId, founder, workerRoute.routeId, workerRoute.providerOrg, workerRoute.providerProject],
  )
  const worker = createPool(db.workerUrl)
  try {
    await recordManagedExploreWorkerReadiness(worker, workerRoute, randomUUID(), true)
  } finally {
    await worker.end()
  }
  const note = await withActor(pool, founder, 'write', (c) =>
    recordMissionEntry(c, projectId, randomUUID(), {
      kind: 'expectation',
      epistemic: 'reported',
      text: 'Finch fictional fault response and port assignment.',
    }),
  )
  assert.ok(note.entryId)
  const root = `/api/v1/projects/${projectId}/explore/sessions`
  const admitted = await request(root, 202, {
    payload: { seedEntryId: note.entryId, expectedSeedRevision: note.ledgerRevision, routeId: workerRoute.routeId },
  })
  const { sessionId } = admitted.json<ManagedExploreStartReceipt>()
  const directionId = randomUUID()
  await owner.query(
    `INSERT INTO sophia.managed_explore_directions(project_id,session_id,id,revision,position,candidate)
      VALUES($1,$2,$3,1,1,'{"label":"Vessel responds first","firstActor":"Vessel","nextStep":"Reply",
        "rationale":"Act on vessel response","tradeoff":"Port waits","steps":[],"edges":[]}')`,
    [projectId, sessionId, directionId],
  )
  return { projectId, sessionId, directionId, path: `${root}/${sessionId}` }
}

type Session = Awaited<ReturnType<typeof startLegacySession>>
type CandidateSeed = { html: string; number: number; parentVersionId: string | null; stored?: true }

async function retainCandidate(session: Session, { html, number, parentVersionId, stored }: CandidateSeed) {
  const { projectId, sessionId, directionId, path } = session
  const versionId = randomUUID()
  const sourceId = randomUUID()
  const entrySha256 = sha256(html)
  const bytes = Buffer.byteLength(html)
  const object = objectPath(projectId, sourceId)
  const storageKey = stored ? storedKey(projectId, sourceId) : `inline/${object}`
  await owner.query(
    `INSERT INTO sophia.source_objects(project_id,id,owner_id,scope,sha256,mime,storage_key,byte_length,eligible,state)
      VALUES($1,$2,$3,'private',$4,'text/html',$5,$6,true,'ready')`,
    [projectId, sourceId, founder, entrySha256, storageKey, bytes],
  )
  if (stored) await byteStore.put(object, Buffer.from(html), 'text/html')
  else await owner.query('INSERT INTO sophia.source_texts VALUES($1,$2,$3)', [projectId, sourceId, html])

  const manifest = JSON.stringify({
    artifactId: sessionId,
    directionId,
    entry: 'index.html',
    files: [{ bytes, mime: 'text/html', path: 'index.html', sha256: entrySha256, sourceId }],
    format: 'sophia.prototype.v1',
    parentVersionId,
    versionId,
  })
  const manifestSha256 = sha256(manifest)
  await owner.query(
    `INSERT INTO sophia.managed_explore_versions(project_id,session_id,id,number,parent_version_id,direction_id,
      entry_source_id,entry_sha256,manifest_sha256,manifest,change_summary,acceptance_criteria,mock_replacements,limitations)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Finch fixture',ARRAY['Draft'],ARRAY['Mock API'],ARRAY['Test data'])`,
    [
      projectId,
      sessionId,
      versionId,
      number,
      parentVersionId,
      directionId,
      sourceId,
      entrySha256,
      manifestSha256,
      manifest,
    ],
  )
  const versionPath = `${path}/versions/${versionId}`
  return {
    versionId,
    object,
    versionPath,
    feedbackPath: `${versionPath}/feedback`,
    digests: { manifestSha256, entrySha256 },
  }
}

type Candidate = Awaited<ReturnType<typeof retainCandidate>>
async function openLegacyPermit({ versionPath, digests }: Candidate, key: string) {
  const response = await request(`${versionPath}/preview-permits`, 200, { payload: digests, key })
  const permit = response.json<ManagedExplorePreviewPermit>()
  assert.deepEqual(Object.keys(permit).toSorted(), ['entrySha256', 'expiresAt', 'manifestSha256', 'url', 'versionId'])
  return permit
}

async function openPermit({ versionPath, versionId, digests }: Candidate, key?: string) {
  const res = await request(`${versionPath}/feedback/preview-permits`, 200, {
    payload: digests,
    ...(key ? { key } : {}),
  })
  const permit = parseManagedExploreFeedbackPreviewPermit(res.json<unknown>())
  assert.equal(permit.versionId, versionId)
  assert.match(permit.viewId, /^[a-f0-9]{64}$/u)
  assert.equal(new URL(permit.url).origin, previewOrigin)
  return permit
}

function documentRequest(permit: ManagedExplorePreviewPermit) {
  return new Request(new URL('document.html', permit.url), {
    headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
  })
}

async function upgradeLegacy() {
  // The historical fixture starts at 0147. Follow the runner's file order so a combined checkout applies 0159 before 0160.
  const pending = readMigrations('db/migrations').filter(({ version }) => version > '0147')
  for (const { sql } of pending) await owner.query(sql)
  return pending.map(({ version }) => version)
}

const stateRelations = [
  'managed_explore_versions',
  'managed_explore_directions',
  'managed_explore_retention_receipts',
  'source_objects',
  'source_texts',
  'managed_explore_sessions',
  'managed_explore_requests',
  'managed_explore_turns',
  'managed_explore_pilot_budget',
  'managed_explore_dispatch_sessions',
  'managed_explore_dispatch_turns',
  'managed_explore_grants',
  'outbox',
  'usage_records',
  'managed_explore_approvals',
  'founder_build_grants',
  'founder_build_bindings',
  'founder_build_exports',
  'founder_build_returns',
  'founder_build_verifications',
  'founder_build_verification_grants',
] as const

async function effectState() {
  const results = await Promise.all(
    stateRelations.map(async (relation) => {
      const { rows } = await owner.query<{ count: number; hash: string }>(
        `SELECT count(*)::int AS count, encode(sha256(convert_to(
          coalesce(jsonb_agg(to_jsonb(r) ORDER BY to_jsonb(r)::text),'[]')::text,'UTF8')),'hex') AS hash
          FROM sophia.${relation} r`,
      )
      return [relation, rows[0]] as const
    }),
  )
  return Object.fromEntries(results)
}

it('records F10 on reopened B1 and recovers one durable receipt while paid admission is held', async (t) => {
  const session = await startLegacySession()
  const { projectId, sessionId, directionId, path } = session
  const paidKey = randomUUID()
  const b1 = await retainCandidate(session, { html: b1Html, number: 1, parentVersionId: null, stored: true })
  const selection = await request(`${path}/direction-selection`, 200, {
    payload: { directionId, expectedDirectionRevision: 1, expectedSessionRevision: 1 },
  })
  const paidPayload = {
    kind: 'revision',
    instruction: 'Historical fictional note',
    expectedSessionRevision: selection.json<{ revision: number }>().revision,
    directionId,
    parentVersionId: b1.versionId,
  }
  await owner.query("UPDATE sophia.managed_explore_turns SET status='completed' WHERE project_id=$1", [projectId])
  await owner.query("UPDATE sophia.outbox SET state='settled' WHERE project_id=$1", [projectId])
  const paidReceipt = (
    await request(`${path}/turns`, 202, { payload: paidPayload, key: paidKey })
  ).json<ManagedExploreTurnReceipt>()

  const preview = createPrototypePreviewContentHandler({
    previewOrigin,
    studioOrigin,
    readPermit: managedExplorePreviewReader(pool, byteStore),
    recordServed: (token) => markManagedExplorePreviewServed(pool, token),
  })
  const initialPermitKey = randomUUID()
  const initial = await openLegacyPermit(b1, initialPermitKey)
  assert.equal((await preview(documentRequest(initial))).status, 200)
  const draft = ' Finch F10: wait for a non-blank vessel explanation.\nKeep the original wording. '

  const b2 = await retainCandidate(session, { html: b2Html, number: 2, parentVersionId: b1.versionId })
  await owner.query('UPDATE sophia.managed_explore_sessions SET revision=revision+1 WHERE (project_id,id)=($1,$2)', [
    projectId,
    sessionId,
  ])
  const migrations = await upgradeLegacy()
  assert.ok(migrations.includes('0160'))
  t.diagnostic(`Upgrade order: ${migrations.join(', ')}`)

  await app.close()
  app = freshApp(false)
  const reloaded = (await request(path, 200)).json<ManagedExploreSession>()
  assert.deepEqual(
    reloaded.versions.map((v) => [v.id, v.parentVersionId, v.manifestSha256]),
    [
      [b1.versionId, null, b1.digests.manifestSha256],
      [b2.versionId, b1.versionId, b2.digests.manifestSha256],
    ],
  )
  assert.equal(reloaded.funding.paidWorkStatus, 'hard_spend_boundary_unverified')
  assert.deepEqual((await request(`${path}/turn-receipt`, 200, { key: paidKey })).json(), paidReceipt)

  await t.test('preserves the legacy mint shape and shares its historical replay with the opt-in', async () => {
    assert.deepEqual(await openLegacyPermit(b1, initialPermitKey), initial)
    assert.throws(() => parseManagedExploreFeedbackPreviewPermit(initial))
    const { viewId, ...permit } = await openPermit(b1, initialPermitKey)
    assert.match(viewId, /^[a-f0-9]{64}$/u)
    assert.deepEqual(permit, initial)
    assert.deepEqual(await openLegacyPermit(b1, initialPermitKey), initial)

    const preflight = await app.inject({
      method: 'OPTIONS',
      url: `${b1.feedbackPath}/preview-permits`,
      headers: {
        origin: studioOrigin,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization,content-type,idempotency-key',
      },
    })
    assert.equal(preflight.statusCode, 204)
    assert.equal(preflight.headers['access-control-allow-origin'], studioOrigin)
    assert.match(String(preflight.headers['access-control-allow-headers']), /idempotency-key/u)
  })
  const historicalView = await openPermit(b1, initialPermitKey)
  const reopened = await openPermit(b1)
  const latest = await openPermit(b2)
  assert.notEqual(reopened.viewId, historicalView.viewId)
  const payload: ManagedExploreFeedbackRequest = {
    target: { scope: 'version', viewId: reopened.viewId, ...b1.digests },
    text: draft,
  }
  const key = randomUUID()
  const outsider = randomUUID()
  const other = await seedProject(db.ownerUrl, { admin, editors: [founder, outsider] })
  const baseline = await effectState()

  await t.test('rejects a permit checked by HEAD, altered bytes, and unsupported addresses', async () => {
    const head = await preview(new Request(reopened.url, { method: 'HEAD', headers: { origin: studioOrigin } }))
    assert.equal(head.status, 200)
    assert.equal(head.headers.get('x-sophia-preview-entry-sha256'), b1.digests.entrySha256)
    await request(b1.feedbackPath, [409, 'stale_revision'], { payload, key })

    byteStore.objects.set(b1.object, Buffer.from(b1Html.replace('Finch B1', 'Finch XX')))
    assert.equal((await preview(documentRequest(reopened))).status, 404)
    await request(b1.feedbackPath, [409, 'stale_revision'], { payload, key })
    byteStore.objects.set(b1.object, Buffer.from(b1Html))
    const document = await preview(documentRequest(reopened))
    assert.equal(document.status, 200)
    const html = await document.text()
    assert.match(html, /Any vessel member can explain/)
    assert.doesNotMatch(html, /Only the chief engineer/)
    assert.equal((await preview(documentRequest(latest))).status, 200)

    const wrongTarget = { ...payload, target: { ...payload.target, viewId: latest.viewId } }
    await request(b1.feedbackPath, [409, 'stale_revision'], { payload: wrongTarget, key })
    for (const digest of ['manifestSha256', 'entrySha256'] as const) {
      await request(b1.feedbackPath, [409, 'stale_revision'], {
        payload: { ...payload, target: { ...payload.target, [digest]: b2.digests[digest] } },
        key,
      })
    }
    await request(b1.feedbackPath, [422, 'invalid_request'], {
      payload: { ...payload, target: { ...payload.target, componentId: 'response' } },
      key,
    })
    await request(b1.feedbackPath, [422, 'invalid_request'], {
      payload: { ...payload, target: { ...payload.target, interactionStateRevision: 1 } },
      key,
    })
    await request(b1.feedbackPath, [422, 'invalid_request'], { payload: { ...payload, text: ' \n ' }, key })
  })

  const [submitted, raced] = await Promise.all([
    request(b1.feedbackPath, 202, { payload, key }),
    request(b1.feedbackPath, 202, { payload, key }),
  ])
  assert.equal(submitted.headers['cache-control'], 'private, no-store')
  const receipt = parseManagedExploreFeedback(submitted.json<unknown>())
  assert.deepEqual(raced.json(), receipt)
  assert.deepEqual(receipt, {
    id: receipt.id,
    projectId,
    sessionId,
    artifactId: sessionId,
    versionId: b1.versionId,
    actorId: founder,
    target: payload.target,
    operation: 'comment',
    status: 'submitted',
    text: draft,
    servedAt: receipt.servedAt,
    createdAt: receipt.createdAt,
  })
  const served = await owner.query<{ served_at: Date }>(
    'SELECT served_at FROM sophia.managed_explore_preview_permits WHERE token_sha256=$1',
    [reopened.viewId],
  )
  assert.equal(Date.parse(receipt.servedAt), served.rows[0]?.served_at.getTime())
  assert.ok(Date.parse(receipt.createdAt) >= Date.parse(receipt.servedAt))

  await t.test(
    'reads and replays the original after reload and expiry, with current access and exact identity',
    async () => {
      await app.close()
      app = freshApp(false)
      await owner.query(
        `UPDATE sophia.managed_explore_preview_permits SET issued_at=clock_timestamp()-interval '11 minutes',
       expires_at=clock_timestamp()-interval '2 minutes',served_at=clock_timestamp()-interval '3 minutes' WHERE token_sha256=$1`,
        [reopened.viewId],
      )
      const history = await request(b1.feedbackPath, 200)
      assert.equal(history.headers['cache-control'], 'private, no-store')
      assert.deepEqual(parseManagedExploreFeedbackList(history.json<unknown>()), [receipt])
      assert.deepEqual((await request(`${b1.feedbackPath}?before=${receipt.id}`, 200)).json(), [])
      assert.deepEqual((await request(b2.feedbackPath, 200)).json(), [])
      await request(`${b2.feedbackPath}?before=${receipt.id}`, [404, 'not_found'])
      assert.deepEqual((await request(b1.feedbackPath, 202, { payload, key })).json(), receipt)
      await request(b1.feedbackPath, [409, 'stale_revision'], { payload })
      await request(b1.feedbackPath, [409, 'idempotency_conflict'], {
        payload: { ...payload, text: draft.trim() },
        key,
      })
      await request(b1.feedbackPath, [409, 'idempotency_conflict'], {
        payload: {
          ...payload,
          target: {
            ...payload.target,
            viewId: historicalView.viewId,
          },
        },
        key,
      })
      await request(b2.feedbackPath, [409, 'idempotency_conflict'], {
        payload: {
          ...payload,
          target: {
            scope: 'version',
            viewId: latest.viewId,
            ...b2.digests,
          },
        },
        key,
      })

      for (const denied of [
        b1.feedbackPath.replace(projectId, other.projectId),
        b1.feedbackPath.replace(sessionId, randomUUID()),
      ]) {
        await request(denied, [404, 'not_found'], { payload, key })
        await request(denied, [404, 'not_found'])
      }
      await request(b1.feedbackPath, [404, 'not_found'], { actor: editor, payload, key })
      await request(b1.feedbackPath, [404, 'not_found'], { actor: editor })
      await request(b1.feedbackPath, [404, 'not_found'], { actor: outsider, payload, key })
      await request(b1.feedbackPath, [404, 'not_found'], { actor: outsider })
      await request(b1.feedbackPath, 401, { actor: null, payload, key })
      await request(`${path}/turns`, [503, 'unavailable'], {
        payload: { ...paidPayload, expectedSessionRevision: reloaded.revision },
      })
      await request(`${path}/turn-receipt`, [404, 'not_found'], { key })

      await owner.query('UPDATE sophia.project_members SET active=false WHERE (project_id,actor_id)=($1,$2)', [
        projectId,
        founder,
      ])
      await request(b1.feedbackPath, [404, 'not_found'], { payload, key })
      await request(b1.feedbackPath, [404, 'not_found'], { payload })
      await request(b1.feedbackPath, [404, 'not_found'])
      await request(`${path}/turn-receipt`, [404, 'not_found'], { key: paidKey })
    },
  )

  const { rows } = await owner.query('SELECT id FROM sophia.managed_explore_feedback')
  assert.deepEqual(rows, [{ id: receipt.id }])
  await assert.rejects(pool.query('SELECT * FROM sophia.managed_explore_feedback'), { code: '42501' })
  assert.deepEqual(await effectState(), baseline)
  t.diagnostic(
    JSON.stringify({
      feedbackId: receipt.id,
      servedAt: receipt.servedAt,
      b1: { versionId: b1.versionId, ...b1.digests },
      b2: { versionId: b2.versionId, parentVersionId: b1.versionId, ...b2.digests },
      addedFeedback: rows.length,
      providerCalls: 0,
      unchangedRows: Object.fromEntries(Object.entries(baseline).map(([relation, state]) => [relation, state?.count])),
    }),
  )
})
