import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { it } from 'node:test'
import type {
  ManagedExplorePreviewPermit,
  ManagedExploreSession,
  ManagedExploreSourcePackage,
  ManagedExploreSourcePackageContent,
  ManagedExploreStartReceipt,
  ManagedExploreTurnReceipt,
} from '@sophia/contracts'
import { prototypeManifestSha256 } from '@sophia/design'
import {
  claimManagedExploreDispatch,
  createPool,
  prepareManagedExploreDispatch,
  readManagedExploreDispatch,
  recordManagedExploreDispatch,
  recordManagedExploreWorkerReadiness,
  recordMissionEntry,
  retainManagedExploreOutput,
  type ManagedExploreDispatchLease,
  type ManagedExploreRetentionOutput,
  withActor,
} from '@sophia/persistence'
import { createTestDatabase, seedProject } from '@sophia/test-support'
import { SignJWT } from 'jose'
import { managedExploreRetention } from '../../worker/src/managed-explore-output.ts'
import { createManagedExploreProvider } from '../../worker/src/managed-explore-provider.ts'
import { buildApp } from './app.ts'
import { createActorVerifier } from './auth.ts'
import {
  approveTransferPrototype,
  exerciseFounderBuildTransfer,
} from './fixtures/finch-explore-source/founder-transfer-checks.ts'
import { assertBuildPilotReviewSnapshot } from './fixtures/finch-explore-source/build-pilot-review-read.ts'
import { managedExplorePreviewReader } from './routes/managed-explore.ts'

const scope = {
  workerId: 'local-source-package-worker',
  routeId: 'local-source-package-route',
  providerOrg: 'fixture-org',
  providerProject: 'fixture-project',
  credentialGeneration: 1,
  leaseSeconds: 60,
  allowSend: true,
}
const issuer = 'https://synthetic.supabase.test/auth/v1'
const secret = 'disposable-source-package-test-key-32-bytes'
const previewOrigin = 'https://explore-content.example.test'
const environmentId = 'local-fixture-environment'
const styleSlot = '<!-- sophia:styles -->'
const fixture = (name: string) =>
  readFile(new URL(`./fixtures/finch-explore-source/${name}.fixture`, import.meta.url), 'utf8')
const sha256 = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex')

function direction(wait: boolean) {
  return {
    label: wait ? 'Vessel response first' : 'Shore queue first',
    firstActor: wait ? 'Vessel team member' : 'Shore analyst',
    nextStep: wait ? 'Acknowledge the finding' : 'Assign a follow-up',
    rationale: 'Compare where the first action belongs.',
    tradeoff: 'Shore can assign sooner when it acts first.',
    steps: [
      { id: 'first', label: 'Act first', lane: wait ? 'vessel' : 'shore' },
      { id: 'handoff', label: 'See the handoff', lane: wait ? 'shore' : 'vessel' },
    ],
    edges: [{ from: 'first', to: 'handoff' }],
  }
}

function json(data: unknown) {
  return new Response(JSON.stringify(data), {
    headers: { 'content-type': 'application/json', 'x-request-id': 'req_finch' },
  })
}
function page(data: unknown[]) {
  return json({ data, has_more: false, last_id: null })
}

function sourceInstruction(prompt: string, evidence: object) {
  return JSON.stringify({ request: prompt, sourcePackageEvidence: evidence })
}

it('retains and reopens private Finch authored packages through the producer and signed Explore routes', async (t) => {
  // 0147 permits the maintained synthetic legacy admission. Install and exercise 0163 with that fixture,
  // then close admissions with the unchanged 0151 spend policy before reopening the retained packages.
  const db = await createTestDatabase(undefined, { throughMigration: '0147' })
  const owner = createPool(db.ownerUrl)
  const pool = createPool(db.apiUrl)
  const worker = createPool(db.workerUrl)
  const verifyActor = createActorVerifier({ issuer, audience: 'authenticated', secret })
  const app = buildApp({
    pool,
    verifyActor,
    managedExplore: true,
    managedExplorePreviewOrigin: previewOrigin,
    founderBuildHandoff: true,
  })
  t.after(async () => {
    await app.close()
    await Promise.all([owner.end(), pool.end(), worker.end()])
    await db.drop()
  })

  const [behaviorContract, testVectors, b1Fixture, b2Fixture] = await Promise.all([
    fixture('behavior-contract.json'),
    fixture('test-vectors.json'),
    fixture('B1.html'),
    fixture('B2.html'),
  ])
  const contractDigest = '1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506'
  const vectorsDigest = '2e832f542ff102f43615fa60dce862b22caddc29070e0e32c85340558747de86'
  assert.equal(sha256(behaviorContract), contractDigest)
  assert.equal(sha256(testVectors), vectorsDigest)
  const { brief, revisionRequest } = JSON.parse(behaviorContract) as { brief: string; revisionRequest: string }
  const b1 = b1Fixture.replace('id="ack"', 'id="ack" data-component-id="vessel_response"')
  assert.notEqual(b1, b1Fixture)
  const b2Html = b2Fixture
    .replace('<style>', styleSlot + '<style>')
    .replace('<p>Role simulation · disposable page state</p>', '<p>Simulation · no real assignments</p>')
    .replace('<label for="explanation">', '<label for="explanation" data-component-id="explanation_label">')
  const b2Css = '[data-component-id="explanation_label"]{margin-block-end:24px}\n'
  const b2Source = JSON.stringify({ html: b2Html, css: b2Css }, null, 2) + '\n'
  const b2 = b2Html.replace(styleSlot, `<style>${b2Css}</style>`)
  assert.notEqual(sha256(b2Source), sha256(b2))

  const founder = randomUUID()
  const editor = randomUUID()
  const tester = randomUUID()
  const author = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { admin: founder, editors: [editor], viewers: [tester, author] })
  const workerId = randomUUID()
  await owner.query('UPDATE sophia.managed_explore_pilot_budget SET cap_micros=100000000 WHERE singleton')
  await owner.query(
    `INSERT INTO sophia.managed_explore_grants(project_id,founder_id,route_id,provider_org,provider_project,
      credential_generation,model,currency,per_turn_micros,per_session_micros,environment_micros,funding_evidence_ref,
      grant_only_verified,enabled,expires_at,credential_expires_at)
     VALUES($1,$2,$3,$4,$5,$6,'fixture-model','USD',10,10000,20,'fixture-proof',
       true,true,now()+interval '1 hour',now()+interval '1 hour')`,
    [projectId, founder, scope.routeId, scope.providerOrg, scope.providerProject, scope.credentialGeneration],
  )
  await app.ready()
  await recordManagedExploreWorkerReadiness(worker, scope, workerId, true)
  const note = await withActor(pool, founder, 'write', (c) =>
    recordMissionEntry(c, projectId, randomUUID(), {
      kind: 'expectation',
      epistemic: 'reported',
      text: brief,
    }),
  )
  assert.ok(note.entryId)
  const root = `/api/v1/projects/${projectId}/explore/sessions`
  async function request(
    url: string,
    payload?: object,
    actor: string = founder,
    key: string = randomUUID(),
    extraHeaders?: Record<string, string>,
  ) {
    const bearer = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(actor)
      .setIssuer(issuer)
      .setAudience('authenticated')
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode(secret))
    return app.inject({
      method: payload ? 'POST' : 'GET',
      url,
      headers: { authorization: `Bearer ${bearer}`, 'idempotency-key': key, ...extraHeaders },
      ...(payload ? { payload } : {}),
    })
  }
  async function freshRead(url: string, actor: string = founder) {
    const bearer = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(actor)
      .setIssuer(issuer)
      .setAudience('authenticated')
      .setJti(randomUUID())
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode(secret))
    return app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${bearer}` } })
  }
  const start = await request(root, {
    seedEntryId: note.entryId,
    expectedSeedRevision: note.ledgerRevision,
    routeId: scope.routeId,
  })
  assert.equal(start.statusCode, 202, start.body)
  const { sessionId } = start.json<ManagedExploreStartReceipt>()
  const sessionPath = `${root}/${sessionId}`
  const packagePath = (version: string) => `${sessionPath}/versions/${version}/source-package`
  async function session() {
    const response = await request(sessionPath)
    assert.equal(response.statusCode, 200, response.body)
    return response.json<ManagedExploreSession>()
  }
  async function enqueue(input: object) {
    await recordManagedExploreWorkerReadiness(worker, scope, workerId, true)
    const response = await request(`${sessionPath}/turns`, {
      ...input,
      expectedSessionRevision: (await session()).revision,
    })
    assert.equal(response.statusCode, 202, response.body)
    return response.json<ManagedExploreTurnReceipt>().turnId
  }
  async function completeRoot(lease: ManagedExploreDispatchLease) {
    const prepared = await prepareManagedExploreDispatch(worker, lease, {
      kind: 'event',
      predecessorRootId: lease.previousRootId,
    })
    assert.equal(prepared.kind, 'event')
    const { providerSessionId, submissionId, payloadSha256, previousRootId, instruction } = prepared
    const event = { providerSessionId, submissionId, payloadSha256, previousRootId, rootId: randomUUID() }
    await recordManagedExploreDispatch(worker, lease, { ...event, kind: 'root', status: 'completed' })
    return { event, instruction, lease }
  }
  async function completeTurn(input: object) {
    const turnId = await enqueue(input)
    const lease = await claimManagedExploreDispatch(worker, scope)
    assert.ok(lease)
    assert.equal(lease.turnId, turnId)
    return completeRoot(lease)
  }
  const first = await claimManagedExploreDispatch(worker, scope)
  assert.ok(first)
  const create = await prepareManagedExploreDispatch(worker, first, { kind: 'create' })
  assert.equal(create.kind, 'create')
  const providerSessionId = 'local-fixture-session'
  await recordManagedExploreDispatch(worker, first, {
    kind: 'created',
    operationId: create.operationId,
    providerSessionId,
    environmentId,
    model: create.model,
    sessionLimitCents: create.sessionLimitCents,
    networkAccess: 'disabled',
  })
  await recordManagedExploreDispatch(worker, first, {
    kind: 'environment',
    providerSessionId,
    environmentId,
    status: 'ready',
  })
  const greeting = await completeRoot(await readManagedExploreDispatch(worker, first))
  assert.equal(greeting.instruction, brief)
  await recordManagedExploreDispatch(worker, first, {
    ...greeting.event,
    kind: 'settle',
    status: 'completed',
    reply: 'Compare the two workflows.',
  })
  const directions = await completeTurn({ kind: 'directions', instruction: 'Show both Finch directions.' })
  assert.deepEqual(
    await retainManagedExploreOutput(worker, directions.lease, {
      ...directions.event,
      environmentId,
      kind: 'directions',
      directions: [direction(false), direction(true)] as Extract<
        ManagedExploreRetentionOutput,
        { kind: 'directions' }
      >['directions'],
    }),
    { kind: 'completed' },
  )
  const view = await session()
  const selected = view.directions.find((card) => card.label === 'Vessel response first')
  assert.ok(selected)
  assert.equal(
    (
      await request(`${sessionPath}/direction-selection`, {
        directionId: selected.id,
        expectedDirectionRevision: selected.revision,
        expectedSessionRevision: view.revision,
      })
    ).statusCode,
    200,
  )

  // Keep the wire transport entirely synthetic. The real adapter lists and fetches exact finalized artifacts,
  // and the production retention callback forwards validated bytes to the leased PostgreSQL operation.
  type Work = Awaited<ReturnType<typeof completeTurn>>
  type Artifact = { id: string; path: string; text: string }
  let delivered: Extract<ManagedExploreRetentionOutput, { kind: 'prototype' }> | undefined
  function producer(work: Work, entry: string, distinct: string | undefined, declaration?: object) {
    const { event, lease } = work
    const artifacts: Artifact[] = [{ id: `html-${event.rootId}`, path: '/workspace/outputs/index.html', text: entry }]
    if (distinct !== undefined)
      artifacts.push({ id: `source-${event.rootId}`, path: '/workspace/outputs/source.json', text: distinct })
    const requests: string[] = []
    const notes = JSON.stringify({
      changeSummary: 'Checked the fictional Finch workflow',
      acceptanceCriteria: ['Preserve the expected role gates.'],
      mockReplacements: [],
      limitations: ['Simulation uses disposable state.'],
      ...(declaration ? { sourcePackage: declaration } : {}),
    })
    const client = createManagedExploreProvider({
      apiKey: 'fixture-only',
      allowSourcePackages: true,
      fetch: (req, init) => {
        assert.equal(init?.method, 'GET')
        const pathname = new URL(req instanceof Request ? req.url : req).pathname
        requests.push(pathname)
        if (pathname.endsWith(`/turns/${event.rootId}`)) {
          return Promise.resolve(
            json({
              id: event.rootId,
              session_id: providerSessionId,
              status: 'completed',
              created_at: 1,
              started_at: 2,
              completed_at: 3,
              subagent_id: null,
              usage: null,
            }),
          )
        }
        if (pathname.endsWith('/items')) {
          return Promise.resolve(
            page([
              {
                type: 'message',
                role: 'assistant',
                status: 'completed',
                phase: 'final_answer',
                turn_id: event.rootId,
                content: [{ type: 'output_text', text: notes }],
              },
            ]),
          )
        }
        if (pathname.endsWith('/artifacts')) {
          return Promise.resolve(
            page(
              artifacts.map(({ id, path, text }) => ({
                id,
                path,
                size_bytes: Buffer.byteLength(text),
                session_id: providerSessionId,
                environment_id: environmentId,
                turn_id: event.rootId,
              })),
            ),
          )
        }
        const file = artifacts.find(({ id }) => pathname.endsWith(`/artifacts/${id}/content`))
        assert.ok(file, pathname)
        return Promise.resolve(
          new Response(file.text, {
            headers: { 'content-type': 'application/octet-stream', 'x-request-id': file.id },
          }),
        )
      },
    })
    return {
      requests,
      async keep(kind: 'prototype' | 'revision') {
        const rootReceipt = await client.readRootTurn(providerSessionId, event.rootId)
        const output = await client.downloadPrototype(providerSessionId, event.rootId, environmentId)
        const retain = managedExploreRetention({
          allowSourcePackages: true,
          readTurnText: (ses, turn) => client.readTurnText(ses, turn),
          write: async (who, value) => {
            assert.equal(value.kind, 'prototype')
            delivered = value
            assert.deepEqual(await retainManagedExploreOutput(worker, who, value), { kind: 'completed' })
          },
        })
        return retain(lease, {
          event,
          kind,
          environmentId,
          root: rootReceipt.value,
          rootRequestId: rootReceipt.requestId,
          outputRequestId: output.requestId,
          artifact: output.value,
        })
      },
    }
  }

  const baselineEvidence = { behaviorContract, testVectors }
  const optIn = sourceInstruction('Retain the Finch artifact.', baselineEvidence)
  const createPrototype = (instruction = 'Retain the Finch artifact.') =>
    completeTurn({ kind: 'prototype', instruction, directionId: selected.id })
  const legacy = await createPrototype()
  assert.equal(await producer(legacy, b1Fixture, undefined).keep('prototype'), 'settled')
  const [legacyVersion] = (await session()).versions
  assert.ok(legacyVersion)
  assert.equal((await request(packagePath(legacyVersion.id))).statusCode, 404)
  const migrations = (await readdir('db/migrations')).filter((name) => name.startsWith('0163_'))
  assert.equal(migrations.length, 1)
  await owner.query(await readFile(join('db/migrations', migrations[0]!), 'utf8'))
  assert.equal((await request(packagePath(legacyVersion.id))).statusCode, 404)
  assert.deepEqual((await session()).versions, [legacyVersion])

  async function expectEvidenceDenied(input: object) {
    const turnId = await enqueue(input)
    const lease = await claimManagedExploreDispatch(worker, scope)
    assert.ok(lease)
    assert.equal(lease.turnId, turnId)
    assert.deepEqual(
      await prepareManagedExploreDispatch(worker, lease, { kind: 'event', predecessorRootId: lease.previousRootId }),
      { kind: 'denied', reason: 'source_unavailable' },
    )
    const { rows } = await owner.query<{ event_possible_at: Date | null; payload_sha256: string | null }>(
      'SELECT event_possible_at,payload_sha256 FROM sophia.managed_explore_dispatch_turns WHERE project_id=$1 AND turn_id=$2',
      [projectId, turnId],
    )
    assert.deepEqual(rows, [{ event_possible_at: null, payload_sha256: null }])
  }

  await expectEvidenceDenied({
    kind: 'prototype',
    instruction: sourceInstruction('No parent evidence yet', { testVectors }),
    directionId: selected.id,
  })
  const identity = await createPrototype(optIn)
  assert.equal(JSON.parse(identity.instruction).request, optIn)
  assert.deepEqual(JSON.parse(identity.instruction).sourcePackageEvidence, baselineEvidence)
  assert.equal(await producer(identity, b1, undefined).keep('prototype'), 'invalid')
  const b1Declaration = {
    profile: 'standalone-html-v1',
    componentIds: ['vessel_response'],
    behaviorContract,
    testVectors,
  }
  const invalidMarkers = producer(identity, b1, undefined, { ...b1Declaration, componentIds: ['unmapped'] })
  assert.equal(await invalidMarkers.keep('prototype'), 'invalid')
  assert.deepEqual((await session()).versions, [legacyVersion])
  const substitutedEvidence = producer(identity, b1, undefined, { ...b1Declaration, testVectors: '{}' })
  assert.equal(await substitutedEvidence.keep('prototype'), 'invalid')
  assert.deepEqual((await session()).versions, [legacyVersion])
  assert.equal(await producer(identity, b1, undefined, b1Declaration).keep('prototype'), 'settled')
  const currentB1 = (await session()).versions[1]
  assert.ok(currentB1)

  const revise = (instruction = revisionRequest) =>
    completeTurn({
      kind: 'revision',
      instruction,
      directionId: selected.id,
      parentVersionId: currentB1.id,
      componentId: 'vessel_response',
    })
  const failedRendition = await revise()
  const parentPackage = await request(packagePath(currentB1.id))
  assert.equal(parentPackage.statusCode, 200, parentPackage.body)
  const initialB1 = parentPackage.json<ManagedExploreSourcePackage>()
  assert.deepEqual(JSON.parse(failedRendition.instruction).parent.sourcePackage, {
    profile: 'standalone-html-v1',
    manifestSha256: initialB1.sha256,
    componentIds: ['vessel_response'],
    sourceSha256: sha256(b1),
    text: b1,
    behaviorContract,
    testVectors,
  })
  assert.equal(sha256(failedRendition.instruction), failedRendition.event.payloadSha256)
  const b2Declaration = { profile: 'html-css-v1', componentIds: ['explanation_label'], behaviorContract, testVectors }
  assert.deepEqual(JSON.parse(failedRendition.instruction).sourcePackageEvidence, baselineEvidence)
  async function checkInertMarkers() {
    const marker = '<label for="explanation" data-component-id="explanation_label">'
    const inert = '<template><label data-component-id="explanation_label">Archived label</label></template>'
    assert.ok(b2Html.includes(marker))
    for (const replacement of [inert + '<label for="explanation">', inert + marker]) {
      const html = b2Html.replace(marker, replacement)
      const source = JSON.stringify({ html, css: b2Css })
      const exportText = html.replace(styleSlot, `<style>${b2Css}</style>`)
      assert.equal(await producer(failedRendition, exportText, source, b2Declaration).keep('revision'), 'invalid')
    }
  }
  await checkInertMarkers()
  const wrongRender = producer(failedRendition, b2 + '<!-- different rendition -->', b2Source, b2Declaration)
  assert.equal(await wrongRender.keep('revision'), 'invalid')
  assert.equal(wrongRender.requests.filter((p) => p.endsWith('/content')).length, 2)
  assert.equal(await producer(failedRendition, b2, undefined).keep('revision'), 'invalid')
  await recordManagedExploreDispatch(worker, failedRendition.lease, {
    ...failedRendition.event,
    kind: 'outputRejected',
    reason: 'output_invalid',
  })
  assert.equal((await session()).turns.at(-1)?.error, 'output_invalid')
  assert.equal((await session()).versions.length, 2)
  const currentB2Work = await revise(sourceInstruction(revisionRequest, { testVectors }))
  assert.deepEqual(JSON.parse(currentB2Work.instruction).sourcePackageEvidence, baselineEvidence)
  const retainedB2 = producer(currentB2Work, b2, b2Source, b2Declaration)

  // Force a failure after the rendition and its receipt were inserted, inside the same transaction.
  await owner.query(`CREATE FUNCTION sophia.fail_fixture_package_write() RETURNS trigger LANGUAGE plpgsql AS
    $$ BEGIN RAISE EXCEPTION 'fixture fail after rendition'; END $$;
    CREATE TRIGGER fail_fixture_package_write BEFORE INSERT ON sophia.managed_explore_source_package_files
    FOR EACH ROW EXECUTE FUNCTION sophia.fail_fixture_package_write()`)
  const counts = () =>
    owner.query<{ versions: number; receipts: number; sources: number }>(
      `
    SELECT (SELECT count(*)::int FROM sophia.managed_explore_versions WHERE project_id=$1) AS versions,
      (SELECT count(*)::int FROM sophia.managed_explore_retention_receipts WHERE project_id=$1) AS receipts,
      (SELECT count(*)::int FROM sophia.source_objects WHERE project_id=$1) AS sources`,
      [projectId],
    )
  const before = (await counts()).rows
  await assert.rejects(retainedB2.keep('revision'))
  assert.deepEqual((await counts()).rows, before)
  assert.equal((await session()).turns.at(-1)?.status, 'retaining')
  await owner.query('DROP TRIGGER fail_fixture_package_write ON sophia.managed_explore_source_package_files')
  assert.ok(delivered?.sourcePackage)
  await assert.rejects(
    retainManagedExploreOutput(worker, currentB2Work.lease, {
      ...delivered,
      sourcePackage: { ...delivered.sourcePackage, bytes: Buffer.from('{}') },
    }),
    { code: 'invalid_request' },
  )
  assert.deepEqual((await counts()).rows, before)
  assert.equal(await retainedB2.keep('revision'), 'settled')
  assert.ok(delivered?.sourcePackage)
  assert.deepEqual(await retainManagedExploreOutput(worker, currentB2Work.lease, delivered), { kind: 'completed' })
  await assert.rejects(
    retainManagedExploreOutput(worker, currentB2Work.lease, {
      ...delivered,
      sourcePackage: {
        ...delivered.sourcePackage,
        declaration: { ...delivered.sourcePackage.declaration, testVectors: testVectors + '\n' },
      },
    }),
    { code: 'stale_revision' },
  )

  const beforeB3 = await session()
  const retainedB2Version = beforeB3.versions[2]
  assert.ok(retainedB2Version)
  const b2Approval = await approveTransferPrototype(
    { request, pool, sessionPath, previewOrigin },
    retainedB2Version,
    beforeB3.revision,
  )
  const b3Css = b2Css.replace('24px', '16px')
  const b3Html = b2Html.replace('>Vessel explanation</label>', '>Explain this handoff</label>')
  const b3Source = JSON.stringify({ html: b3Html, css: b3Css }, null, 2) + '\n'
  const b3Rendition = b3Html.replace(styleSlot, `<style>${b3Css}</style>`)
  const b3Work = await completeTurn({
    kind: 'revision',
    instruction: 'Stage a later label and spacing candidate.',
    directionId: selected.id,
    parentVersionId: retainedB2Version.id,
    componentId: 'explanation_label',
  })
  assert.equal(await producer(b3Work, b3Rendition, b3Source, b2Declaration).keep('revision'), 'settled')

  const selectedDirectionId = selected.id
  const baseVersionId = currentB1.id
  async function checkEvidenceSubstitutions() {
    const updatedBehavior = JSON.stringify({ fixture: 'Finch revised behavior', revision: 2 }) + '\n'
    const updatedVectors = JSON.stringify({ fixture: 'Finch revised vectors', revision: 2 }) + '\n'
    const replacementEvidence = { behaviorContract: updatedBehavior, testVectors: updatedVectors }
    const cases = [
      { name: 'both supplied', explicit: replacementEvidence },
      { name: 'behavior only', explicit: { behaviorContract: updatedBehavior } },
      { name: 'vectors only', explicit: { testVectors: updatedVectors } },
      { name: 'both omitted', explicit: {} },
    ]
    const evidenceRevisions = []
    for (const { name, explicit } of cases) {
      const instruction = sourceInstruction(name, explicit)
      const work = await revise(instruction)
      const expected = { ...baselineEvidence, ...explicit }
      const envelope = JSON.parse(work.instruction)
      assert.equal(envelope.request, instruction)
      assert.deepEqual(envelope.sourcePackageEvidence, expected)
      assert.equal(sha256(work.instruction), work.event.payloadSha256)
      const beforeNegative = (await counts()).rows

      // A provider can return the right rendition while substituting either evidence member.
      for (const key of ['behaviorContract', 'testVectors'] as const) {
        const wrong = expected[key] === baselineEvidence[key] ? replacementEvidence[key] : baselineEvidence[key]
        const stale = { ...b2Declaration, ...expected, [key]: wrong }
        assert.equal(await producer(work, b2, b2Source, stale).keep('revision'), 'invalid', `${name}, ${key}`)
        assert.deepEqual((await counts()).rows, beforeNegative)
        assert.equal((await session()).turns.at(-1)?.status, 'retaining')
      }
      assert.equal(await producer(work, b2, b2Source, { ...b2Declaration, ...expected }).keep('revision'), 'settled')
      const version = (await session()).versions.at(-1)
      assert.ok(version)
      evidenceRevisions.push({ name, version, expected, inputSha256: work.event.payloadSha256 })
    }

    for (const malformed of [{ testVectors: null }, { behaviorContract: 'not JSON' }, { unrelated: testVectors }]) {
      await expectEvidenceDenied({
        kind: 'revision',
        instruction: sourceInstruction('Malformed evidence', malformed),
        directionId: selectedDirectionId,
        parentVersionId: baseVersionId,
      })
    }
    return evidenceRevisions
  }
  const evidenceRevisions = await checkEvidenceSubstitutions()
  const ordinaryJson = await createPrototype(JSON.stringify({ request: 'Keep an ordinary rendition.' }))
  assert.equal(Object.hasOwn(JSON.parse(ordinaryJson.instruction), 'sourcePackageEvidence'), false)
  assert.equal(await producer(ordinaryJson, b1Fixture, undefined).keep('prototype'), 'settled')
  const laterLegacy = (await session()).versions.at(-1)
  assert.ok(laterLegacy)
  assert.equal((await request(packagePath(laterLegacy.id))).statusCode, 404)

  await recordManagedExploreWorkerReadiness(worker, scope, workerId, false)
  const laterMigrations = (await readdir('db/migrations'))
    .filter(
      (name) =>
        /^\d{4}_.+\.sql$/.test(name) &&
        name.slice(0, 4) > '0147' &&
        name.slice(0, 4) <= '0164' &&
        !name.startsWith('0163_'),
    )
    .toSorted()
  for (const migration of laterMigrations) await owner.query(await readFile(join('db/migrations', migration), 'utf8'))
  const after = await session()
  assert.equal(after.funding.paidWorkStatus, 'hard_spend_boundary_unverified')
  const fresh = await request(`${sessionPath}/turns`, {
    kind: 'revision',
    parentVersionId: after.versions[2]?.id,
    directionId: selected.id,
    expectedSessionRevision: after.revision,
    instruction: 'This fresh work must stay closed.',
  })
  assert.equal(fresh.statusCode, 503)
  assert.deepEqual(after.versions.slice(0, 2), [legacyVersion, currentB1])
  const currentB2 = after.versions[2]
  assert.ok(currentB2)
  assert.equal(currentB2.parentVersionId, currentB1.id)

  async function checkPackage(
    version: ManagedExploreSession['versions'][number],
    parent: string | null,
    source: string,
    exportText: string,
    expectedEvidence = baselineEvidence,
  ) {
    const packageResponse = await request(packagePath(version.id))
    assert.equal(packageResponse.statusCode, 200, packageResponse.body)
    assert.equal(packageResponse.headers['cache-control'], 'private, no-store')
    const receipt = packageResponse.json<ManagedExploreSourcePackage>()
    const { manifest } = receipt
    assert.equal(receipt.sha256, prototypeManifestSha256(manifest))
    assert.equal(manifest.projectId, projectId)
    assert.equal(manifest.sessionId, sessionId)
    assert.equal(manifest.versionId, version.id)
    assert.equal(manifest.parentVersionId, parent)
    assert.equal(manifest.directionId, selected?.id)
    assert.equal(manifest.previewManifestSha256, version.manifestSha256)
    assert.equal(manifest.producer.routeId, scope.routeId)
    assert.equal(manifest.producer.model, 'fixture-model')
    assert.notEqual(manifest.files.source.sourceId, manifest.files.export.sourceId)
    assert.equal(manifest.files.export.sha256, version.entrySha256)
    for (const [file, text] of [
      [manifest.files.source, source],
      [manifest.files.export, exportText],
      [manifest.files.behavior, expectedEvidence.behaviorContract],
      [manifest.files.vectors, expectedEvidence.testVectors],
    ] as const) {
      const filePath = `${packagePath(version.id)}/files/${file.sourceId}`
      const response = await request(filePath)
      assert.equal(response.statusCode, 200, response.body)
      assert.equal(response.headers['x-content-type-options'], 'nosniff')
      assert.match(response.headers['content-type'] ?? '', /^application\/json/)
      assert.deepEqual(response.json<ManagedExploreSourcePackageContent>(), { file, text })
      assert.equal(file.bytes, Buffer.byteLength(text))
      assert.equal(file.sha256, sha256(text))
      assert.equal((await request(filePath, undefined, editor)).statusCode, 404)
    }
    assert.equal((await request(packagePath(version.id), undefined, editor)).statusCode, 404)
    return receipt
  }
  const b2Package = await checkPackage(currentB2, currentB1.id, b2Source, b2)
  async function readEvidenceRevisions() {
    const evidenceReceipts = []
    for (const { name, version, expected, inputSha256 } of evidenceRevisions) {
      const receipt = await checkPackage(version, baseVersionId, b2Source, b2, expected)
      assert.equal(receipt.manifest.producer.inputSha256, inputSha256)
      assert.deepEqual(receipt.manifest.componentIds, ['explanation_label'])
      evidenceReceipts.push({ name, receipt })
    }
    return evidenceReceipts
  }
  const evidenceReceipts = await readEvidenceRevisions()
  const b1Package = await checkPackage(currentB1, null, b1, b1)
  const b3 = after.versions[3]
  assert.ok(b3)
  const b3Package = await checkPackage(b3, currentB2.id, b3Source, b3Rendition)
  assert.deepEqual(b1Package, initialB1)
  assert.equal(b1Package.manifest.profile, 'standalone-html-v1')
  assert.deepEqual(b1Package.manifest.componentIds, ['vessel_response'])
  assert.deepEqual(b2Package.manifest.componentIds, ['explanation_label'])
  assert.equal(b2Package.manifest.profile, 'html-css-v1')
  assert.equal(b1Package.manifest.producer.runId, identity.lease.turnId)
  assert.equal(b2Package.manifest.producer.runId, currentB2Work.lease.turnId)
  assert.equal(b2Package.manifest.producer.inputSha256, currentB2Work.event.payloadSha256)
  assert.equal(b2Package.manifest.producer.credentialGeneration, String(scope.credentialGeneration))
  assert.equal(b2Package.manifest.producer.grantId, b1Package.manifest.producer.grantId)
  assert.equal(
    (await request(`${packagePath(currentB2.id)}/files/${b1Package.manifest.files.source.sourceId}`)).statusCode,
    404,
  )
  assert.equal((await request(packagePath(legacyVersion.id))).statusCode, 404)

  // v1 preview continues to use the exact rendition, including after the producer is gone.
  const preview = managedExplorePreviewReader(pool, null)
  for (const [version, html] of [
    [legacyVersion, b1Fixture],
    [currentB2, b2],
    [currentB1, b1],
  ] as const) {
    const response = await request(`${sessionPath}/versions/${version.id}/preview-permits`, {
      manifestSha256: version.manifestSha256,
      entrySha256: version.entrySha256,
    })
    assert.equal(response.statusCode, 200, response.body)
    const token = new URL(response.json<ManagedExplorePreviewPermit>().url).pathname.split('/')[3]
    assert.ok(token)
    assert.deepEqual(Buffer.from((await preview(token))?.bytes ?? []), Buffer.from(html))
  }

  const b2Transfers = `${sessionPath}/handoff/${b2Approval.id}/transfers`
  const beforeLookupMigration = await freshRead(b2Transfers)
  assert.equal(beforeLookupMigration.statusCode, 503, beforeLookupMigration.body)
  assert.equal(beforeLookupMigration.json<{ code: string }>().code, 'unavailable')
  await owner.query(await readFile('db/migrations/0165_founder_build_current_transfer.sql', 'utf8'))

  const b3Approval = await approveTransferPrototype(
    { request, pool, sessionPath, previewOrigin },
    b3,
    (await session()).revision,
  )
  const transferPath = await exerciseFounderBuildTransfer({
    owner,
    request,
    freshRead,
    projectId,
    sessionId,
    sessionPath,
    founder,
    editor,
    tester,
    author,
    approval: b2Approval,
    checkSourceReviewer: (path, reviewer) =>
      assertBuildPilotReviewSnapshot({ owner, pool, projectId, founder, issuer, secret }, path, reviewer),
    otherApprovalId: b3Approval.id,
    source: b2Package,
    b3,
    b3PackageSha256: b3Package.sha256,
    original: { source: b2Source, export: b2, behavior: behaviorContract, vectors: testVectors, brief },
  })
  async function checkPublicationUpgrade(version: ManagedExploreSession['versions'][number]) {
    const originalNoteSession = await request(sessionPath)
    const originalPackage = await request(packagePath(version.id))
    const originalPermit = await request(`${sessionPath}/versions/${version.id}/preview-permits`, {
      manifestSha256: version.manifestSha256,
      entrySha256: version.entrySha256,
    })
    assert.equal(originalPermit.statusCode, 200, originalPermit.body)
    const originalToken = new URL(originalPermit.json<ManagedExplorePreviewPermit>().url).pathname.split('/')[3]
    assert.ok(originalToken)
    const handoff = `${sessionPath}/handoff/${b2Approval.id}`
    const legacyReads = [
      handoff,
      handoff + '/destination',
      handoff + '/destination/source-evidence',
      b2Transfers,
      transferPath,
      transferPath + '/bundle',
      transferPath + '/verification',
    ]
    const readLegacyBytes = () =>
      Promise.all(
        legacyReads.map(async (url) => {
          const response = await freshRead(url)
          assert.equal(response.statusCode, 200, response.body)
          return response.rawPayload
        }),
      )
    const beforeNativeUpgrade = await readLegacyBytes()
    const publicationMigrations = (await readdir('db/migrations'))
      .filter((name) => /^(016[7-9]|017[0-9]|018[0-5])_.+\.sql$/.test(name))
      .toSorted()
    for (const migration of publicationMigrations)
      await owner.query(await readFile(join('db/migrations', migration), 'utf8'))
    assert.deepEqual(await readLegacyBytes(), beforeNativeUpgrade)
    assert.equal((await request(sessionPath)).body, originalNoteSession.body)
    assert.equal((await request(packagePath(version.id))).body, originalPackage.body)
    assert.deepEqual(await checkPackage(version, null, b1, b1), b1Package)
    assert.deepEqual(Buffer.from((await preview(originalToken))?.bytes ?? []), Buffer.from(b1))
  }
  await checkPublicationUpgrade(currentB1)

  // Withdrawal of one private authored member invalidates the package as a whole.
  await owner.query('UPDATE sophia.source_objects SET eligible=false WHERE (project_id,id)=($1,$2)', [
    projectId,
    b2Package.manifest.files.source.sourceId,
  ])
  assert.equal((await request(packagePath(currentB2.id))).statusCode, 404)
  assert.equal((await request(packagePath(currentB1.id))).statusCode, 200)
  const revoked = await request(transferPath + '/bundle')
  assert.equal(revoked.statusCode, 409, revoked.body)
  assert.equal((await freshRead(b2Transfers)).statusCode, 409)
  await owner.query('UPDATE sophia.source_objects SET eligible=true WHERE (project_id,id)=($1,$2)', [
    projectId,
    b2Package.manifest.files.source.sourceId,
  ])
  assert.equal((await request(transferPath + '/bundle')).statusCode, 200)
  const corrected = await request(`/api/v1/projects/${projectId}/mission/entries/${note.entryId}/correction`, {
    kind: 'expectation',
    epistemic: 'reported',
    text: 'Subsequent correction of the exact previously approved Brief.',
  })
  assert.equal(corrected.statusCode, 202, corrected.body)
  assert.equal((await request(transferPath + '/bundle')).statusCode, 404)
  assert.equal((await freshRead(b2Transfers)).statusCode, 404)
  const evidence = process.env.SOPHIA_TEST_EXPLORE_SOURCE_EVIDENCE
  if (evidence) {
    await Promise.all([
      writeFile(
        join(evidence, 'finch-source-package-receipts.json'),
        JSON.stringify({ legacyVersion, b1Package, b2Package, evidenceReceipts }, null, 2),
      ),
      writeFile(join(evidence, 'finch-B1.checked.html'), b1),
      writeFile(join(evidence, 'finch-B2.checked.html'), b2),
    ])
  }
})
