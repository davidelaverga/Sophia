import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { chmodSync, cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { after, before, describe, test } from 'node:test'
import { buildApp } from '../../apps/api/src/app.ts'
import { stockRefuses, withStockServer } from '../../apps/api/src/stock-server.testing.ts'
import { createActorVerifier } from '../../apps/api/src/auth.ts'
import { managedExplorePreviewReader } from '../../apps/api/src/routes/managed-explore.ts'
import { createPrototypePreviewContentHandler } from '../../apps/api/src/routes/prototype-preview-content.ts'
import { dispatchOnce } from '../../apps/worker/src/index.ts'
import { createPool, markManagedExplorePreviewServed, runtimeTokenHash } from '../../packages/persistence/src/index.ts'
import { createTestDatabase, registerRuntime, seedProject } from '../../packages/test-support/src/index.ts'
import { RUNTIME_DIR, loadRuntimeUnit } from '../../scripts/lib/common.mjs'
import { assertRecordedArtifacts, homeLayout, installProfile } from '../../scripts/lib/profile.mjs'
import {
  behaviorContract, digest, egressDigest, evidence, prepareLocalFinchAuthoring, prepareSupervisedLocalFinchAuthoring, readInput, revisionRole,
  revisionRouteDigest, revisionRouteId, revisionSubmit, revisionToolDigest, role, route, routeDigest, sandboxDigest,
  sha, submit, testVectors, toolDigest,
} from '../support/local-finch-authoring.mjs'
import { provisionLocalFinchVerifier } from '../support/local-finch-verifier.mjs'
import { startMockLlm, startPrivateMockLlm } from '../support/mock-llm.mjs'
import { sessionEvents } from '../support/native-log.mjs'

const databaseUrl = process.env.SOPHIA_DISPOSABLE_DATABASE_URL
const skip = !databaseUrl && 'needs SOPHIA_DISPOSABLE_DATABASE_URL'
const unit = loadRuntimeUnit()
const signedPilot = process.env.SOPHIA_TEST_SIGNED_FINCH_PILOT === '1'
const supervised = process.env.SOPHIA_TEST_LOCAL_FINCH_SUPERVISOR === '1'
const confined = process.env.SOPHIA_TEST_LOCAL_FINCH_CONFINEMENT === '1'
if (confined && (!supervised || !databaseUrl || process.platform !== 'linux' || process.arch !== 'x64'))
  throw new Error('CF-I18 requires the signed supervisor on Linux x64 with disposable PG16.16')
if (supervised && !signedPilot) throw new Error('CF-S18 requires the stock signed pilot')
const issuer = signedPilot ? 'http://127.0.0.1:9982/auth/v1' : 'https://synthetic-installed-finch.invalid/auth/v1'
const fixtureSecret = 'synthetic-installed-finch-actor-signing-key'
const studioOrigin = signedPilot ? 'http://127.0.0.1:4173' : 'https://finch-studio.invalid'
const previewOrigin = signedPilot ? 'https://localhost:4174' : 'https://finch-preview.invalid'
const admin = randomUUID()
const author = randomUUID()
const resultPath = '/v1/runtime/native-interactive/result'
const revisionResultPath = '/v1/runtime/native-interactive/revision-result'
const originalRevisionClosure = 'ea231db6c9821f0a704f2f3a4a48f4d3358d1fab3cd81a1a00b222c4ab68836d'
const revisionMigrations = readdirSync('db/migrations').filter((name) => /^(0171|0172|0173|0174)_/.test(name)).sort()
const legacyDigest = digest(['sophia.native-interactive-inputs.v1', readInput].join('\n'))
const html = evidence('B1.html').replace('id="ack"', 'id="ack" data-component-id="vessel_response"')
const revisionHtml = evidence('B2.html').replace('id="vessel-response"', 'id="vessel-response" data-component-id="vessel_response"')
const lanternFeedback = 'Keep the approved role progression. Rename the shore queue to LANTERN-47.'
const direction = {
  label: 'Vessel response first',
  firstActor: 'Vessel team member',
  nextStep: 'Acknowledge the finding',
  rationale: 'Make the receiving role acknowledge the exception before the handoff.',
  tradeoff: 'Shore waits for vessel acknowledgement.',
  steps: [
    { id: 'acknowledge', label: 'Acknowledge the finding', lane: 'vessel' },
    { id: 'assign', label: 'Assign a shore follow-up', lane: 'shore' },
  ],
  edges: [{ from: 'acknowledge', to: 'assign' }],
}
const authorized = (sub) => {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const body = part({ alg: 'HS256' }) + '.' + part({
    sub, iss: issuer, aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600,
  })
  return 'Bearer ' + body + '.' + createHmac('sha256', fixtureSecret).update(body).digest('base64url')
}

async function until(read, label, timeout = 20_000) {
  const end = Date.now() + timeout
  for (;;) {
    const found = await read()
    if (found) return found
    assert.ok(Date.now() < end, label)
    await delay(30)
  }
}

/** Forward the installed runtime's exact request body. Test controls only perturb timing or the database. */
async function runtimeProxy(base, control) {
  const trace = []
  const server = createServer((incoming, downstream) => {
    void (async () => {
      const chunks = []
      for await (const chunk of incoming) chunks.push(chunk)
      const bytes = Buffer.concat(chunks)
      const path = new URL(incoming.url, base).pathname
      const isCall = incoming.method === 'POST'
      const entry = { path, bytes, payload: bytes.length ? JSON.parse(bytes.toString()) : null }
      if (isCall) trace.push(entry)
      const send = async (target, payload) => {
        const headers = { ...incoming.headers, host: new URL(base).host }
        const body = payload === undefined ? bytes : Buffer.from(JSON.stringify(payload))
        headers['content-length'] = String(body.length)
        return new Promise((resolve, reject) => {
          const upstream = request(new URL(target, base), { method: incoming.method, headers }, (response) => {
            const responseChunks = []
            response.on('data', (chunk) => responseChunks.push(chunk))
            response.on('error', reject)
            response.on('end', () => resolve({
              status: response.statusCode, headers: response.headers, body: Buffer.concat(responseChunks),
            }))
          })
          upstream.on('error', reject)
          upstream.end(body)
        })
      }
      const effect = await control?.(entry, send, trace)
      if (effect === 'unforwarded') {
        entry.status = 503
        downstream.writeHead(503, { 'content-type': 'application/json' }).end('{}')
        return
      }
      const response = await send(incoming.url)
      entry.status = response.status
      if (path === resultPath || path === revisionResultPath) entry.reply = JSON.parse(response.body.toString())
      if (effect === 'drop-ack') downstream.destroy()
      else downstream.writeHead(response.status, response.headers).end(response.body)
    })().catch((error) => {
      downstream.statusCode = 502
      downstream.end()
      server.emit('fixture-error', error)
    })
  }).listen(0, '127.0.0.1')
  const errors = []
  server.on('fixture-error', (error) => errors.push(error))
  await once(server, 'listening')
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    trace,
    errors,
    close: async () => {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    },
  }
}

async function verifyRestrictedLogin(verifierUrl) {
  const pool = createPool(verifierUrl, { max: 1 })
  try {
    const { rows } = await pool.query(`
      SELECT has_database_privilege(current_database(),'CONNECT') AS "canConnect",
             has_database_privilege(current_database(),'TEMP,CREATE') AS "canCreate",
             has_schema_privilege('sophia','USAGE,CREATE') AS "appSchema",
             has_schema_privilege('sophia_secrets','USAGE,CREATE') AS "secretSchema",
             (SELECT array_agg(p.proname::text ORDER BY p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
              WHERE n.nspname=current_user AND has_function_privilege(p.oid,'EXECUTE')) AS "verifierRoutines",
             EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
              WHERE n.nspname='sophia' AND c.relname='native_interactive_runs'
                AND has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE')) AS "runStorage",
             EXISTS (SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='sophia'
              AND p.proname IN ('native_interactive_runtime_scope','runtime_native_interactive_reserve',
                'runtime_native_interactive_result','runtime_native_interactive_revision_result')
              AND has_function_privilege(p.oid,'EXECUTE')) AS "runtimeOperations",
             EXISTS (SELECT FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member
              WHERE r.rolname=current_user) AS "roleMember"
    `)
    assert.deepEqual(rows, [{
      canConnect: true, canCreate: false, appSchema: false, secretSchema: false, verifierRoutines: ['fresh', 'observe'],
      runStorage: false, runtimeOperations: false, roleMember: false,
    }])
  } finally {
    await pool.end()
  }
}

describe('installed native Finch B1 crossing (signed API, restricted PostgreSQL, ordinary worker)', { skip }, () => {
  let db, owner, worker, apiPool, app, base, scratch, pristine
  let counter = 0
  let upgraded

  before(async () => {
    if (signedPilot) {
      const database = new URL(databaseUrl)
      assert.equal(database.hostname, '127.0.0.1', 'signed pilot test requires a disposable TCP loopback Postgres')
      assert.ok(database.port && (!database.search || database.search === '?sslmode=disable'))
    }
    db = await createTestDatabase(undefined, {
      assembler: false,
      ...(signedPilot ? {} : { throughMigration: '0169' }),
    })
    owner = createPool(db.ownerUrl)
    worker = createPool(db.workerUrl)
    apiPool = createPool(db.apiUrl)
    if (!signedPilot) {
      app = buildApp({
        pool: apiPool, verifyActor: createActorVerifier({ issuer, audience: 'authenticated', secret: fixtureSecret }),
        nativeInteractive: true, nativeInteractiveRevision: revisionMigrations.some((name) => name.startsWith('0173_')),
        managedExplorePreviewOrigin: previewOrigin, corsOrigins: [studioOrigin],
      })
      base = await app.listen({ host: '127.0.0.1', port: 0 })
    }
    scratch = mkdtempSync(join(tmpdir(), 'sophia-installed-finch-'))
    pristine = homeLayout(join(scratch, 'pristine'))
    assertRecordedArtifacts(unit, RUNTIME_DIR)
    installProfile({ unit, runtimeDir: RUNTIME_DIR, layout: pristine })
  })

  after(async () => {
    await app?.close()
    await Promise.all([owner?.end(), worker?.end(), apiPool?.end()])
    await db?.drop()
    if (scratch) rmSync(scratch, { recursive: true, force: true })
  })

  const applyA90 = () => upgraded ??= owner.query(readFileSync('db/migrations/0170_native_finch_result_tool.sql', 'utf8'))
  let revisionUpgrade
  const applyRevision = () => revisionUpgrade ??= (async () => {
    assert.equal(revisionMigrations.length, 4, 'integration requires the exact A92 and A93 migrations')
    await applyA90()
    for (const migration of revisionMigrations) await owner.query(readFileSync('db/migrations/' + migration, 'utf8'))
  })()
  const sql = async (query, values) => (await owner.query(query, values)).rows
  const send = async (path, { actor = author, payload, expected = 200, key = randomUUID(), authorization = authorized(actor), dropAck = false } = {}) => {
    const response = await fetch(new URL(path, base), {
      method: payload === undefined ? 'GET' : 'POST',
      headers: { authorization, 'idempotency-key': key, 'content-type': 'application/json' },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    })
    if (dropAck) {
      assert.equal(response.status, expected)
      await response.body?.cancel()
      return null
    }
    const body = await response.text()
    assert.equal(response.status, expected, body)
    if (signedPilot && /\/(?:native-interactive-runs|explore|creative-flow-pilot)(?:\/|$)/.test(path) && expected < 400) {
      assert.equal(response.headers.get('cache-control'), 'private, no-store')
    }
    return body ? JSON.parse(body) : null
  }

  async function briefFor(project, options) {
    const mission = project + '/mission'
    const note = await send(mission + '/entries', {
      actor: admin, expected: 202,
      payload: { kind: 'blocker', epistemic: 'reported', text: 'Fictional Finch evidence.' },
    })
    const directionId = randomUUID()
    const statement = [
      'Finch — design a weekly energy exception simulation for the vessel and shore.',
      ...(options.briefHint ? [options.briefHint] : []),
      'Finch B1 direction B ' + directionId,
      'Finch B1 behavior SHA-256 ' + (options.wrongBrief ? sha('different evidence') : sha(behaviorContract)),
      'Finch B1 vectors SHA-256 ' + sha(testVectors),
    ].filter((line) => !options.missingPin || !line.startsWith('Finch B1 ' + options.missingPin + ' ')).concat(
      options.conflictingPin ? ['Finch B1 ' + options.conflictingPin + ' SHA-256 ' + sha('conflicting evidence')] : [],
    ).join('\n')
    const proposal = await send(mission + '/proposals', {
      actor: admin, expected: 202,
      payload: { kind: 'mission', statement, supportingEntryIds: [note.entryId] },
    })
    const decision = await send(mission + '/proposals/' + proposal.decisionId + '/decision', {
      actor: admin, expected: 202, payload: { decision: 'accept', expectedRevision: proposal.decisionRevision },
    })
    const { mission: brief } = await send(mission)
    return { brief, note, directionId, decision }
  }

  async function qualify(w, {
    grantTool = toolDigest, grantClosure = w.closure, expiresAfter = 600,
    grantPreset = w.preset, pricedRoute = routeDigest, sourceIds = [w.brief.sourceId, w.note.sourceId],
  } = {}) {
    const id = randomUUID()
    const legacy = grantTool === legacyDigest
    await owner.query(
      `INSERT INTO sophia.native_interactive_grants(project_id,id,budget_id,actor_id,resource_id,resource_revision,
       runtime_id,runtime_unit_id,project_grant_revision,project_approval_ref,payer_label,cap_usd,provider,model,
       bundle,dsh_version,executor_digest,preset_digest,route_digest,sandbox_digest,egress_digest${legacy ? '' : ',tool_digest'},
       install_evidence_ref,egress_evidence_ref,expires_at)
       SELECT r.project_id,$2,$3,$4,e.id,e.revision,r.id,r.runtime_unit_id,g.revision,g.approval_ref,'Synthetic Finch payer',
        0.4,$5,$6,$7,$8,$9,$10,$11,$12,$13${legacy ? '' : ',$15'},'fixture:install:'||$2::uuid,'fixture:egress:'||$2::uuid,
        clock_timestamp()+$14::double precision*interval '1 second'
       FROM sophia.runtime_instances r
       JOIN sophia.executor_resources e ON (e.project_id,e.id)=(r.project_id,r.resource_id)
       JOIN sophia.research_grants g ON g.project_id=r.project_id WHERE r.id=$1`,
      [
        w.runtimeId, id, w.budget, author, route.provider, route.model,
        unit.sophia_bundle.name + '@' + unit.sophia_bundle.version, unit.dsh.package_version,
        grantClosure, grantPreset, pricedRoute, w.sandboxDigest, w.egressDigest, expiresAfter, ...(legacy ? [] : [grantTool]),
      ],
    )
    for (const sourceId of sourceIds) {
      await owner.query(
        `INSERT INTO sophia.native_interactive_source_releases(project_id,grant_id,source_id,source_sha256,release_evidence_ref)
         SELECT project_id,$2,id,sha256,'fixture:release:'||gen_random_uuid()
         FROM sophia.source_objects WHERE (project_id,id)=($1,$3)`,
        [w.projectId, id, sourceId],
      )
    }
    return id
  }

  async function fixturePublicTemporary() {
    const [acl] = await sql(`
      SELECT EXISTS (
        SELECT FROM pg_database target
        CROSS JOIN LATERAL aclexplode(coalesce(target.datacl,acldefault('d',target.datdba))) acl
        WHERE target.datname=current_database() AND acl.grantee=0 AND acl.privilege_type='TEMPORARY'
      ) AS "publicTemporary"
    `)
    return acl.publicTemporary
  }

  async function verifySetupAndExpiry(scope, token) {
    const installed = () => sql("SELECT nspname FROM pg_namespace WHERE nspname LIKE 'finch_verifier_%' ORDER BY nspname")
    const schemasBefore = await installed()
    const publicTemporary = await fixturePublicTemporary()
    await assert.rejects(provisionLocalFinchVerifier(db.apiUrl, scope), /fixture setup failed/)
    assert.deepEqual(await installed(), schemasBefore)
    const expiring = await provisionLocalFinchVerifier(db.ownerUrl, { ...scope, expiresAt: Date.now() + 2000 })
    const login = new URL(expiring.verifierUrl).username
    const pool = createPool(expiring.verifierUrl, { max: 1 })
    try {
      const client = await pool.connect()
      try {
        const inspect = async () => (await client.query(
          `SELECT pg_backend_pid() AS pid, ${login}.fresh($1) IS NOT NULL AS "available"`, [runtimeTokenHash(token)],
        )).rows[0]
        const first = await inspect()
        assert.equal(first.available, true)
        const expired = await until(async () => {
          const next = await inspect()
          return !next.available && next
        }, 'verifier function expires on its existing connection')
        assert.equal(expired.pid, first.pid)
      } finally {
        client.release()
      }
    } finally {
      await pool.end()
      await expiring.close()
    }
    await verifyVerifierRetired(login)
    assert.equal(await fixturePublicTemporary(), publicTemporary)
    assert.deepEqual(await installed(), schemasBefore)
  }

  async function verifyVerifierRetired(login) {
    assert.deepEqual(await sql(`
      SELECT EXISTS (SELECT FROM pg_roles WHERE rolname=$1) AS login,
             EXISTS (SELECT FROM pg_namespace WHERE nspname=$1) AS schema
    `, [login]), [{ login: false, schema: false }])
  }

  async function world(t, options = {}) {
    if (!signedPilot && !options.throughA89) await applyA90()
    const layout = homeLayout(join(scratch, 'case-' + counter++))
    cpSync(pristine.root, layout.root, { recursive: true, verbatimSymlinks: true })
    if (confined) chmodSync(layout.root, 0o700)
    const llm = await (supervised ? startPrivateMockLlm() : startMockLlm())
    t.after(() => llm.close())
    const projectId = options.projectId ?? (await seedProject(db.ownerUrl, { admin, editors: [author] })).projectId
    const { runtimeId, token } = await registerRuntime(db.ownerUrl, { projectId, admin, runtimeUnitId: unit.id })
    const project = '/api/v1/projects/' + projectId
    const sources = await briefFor(project, options)
    const budget = randomUUID()
    await owner.query("SELECT sophia.set_research_grant($1,'enabled',5,20,'web-pilot-v1','approval:synthetic-finch-installed')", [projectId])
    await owner.query(
      `INSERT INTO sophia.native_interactive_budgets(id,project_id,payer_ref,provider_budget_ref,hard_limit_evidence_ref,cap_usd)
       VALUES($1,$2,'fixture:installed-finch-payer','fixture:budget:'||$1::uuid,'fixture:hard-limit:'||$1::uuid,0.6)`,
      [budget, projectId],
    )
    const enabled = options.finch !== false
    const proxy = await runtimeProxy(base, (...args) => options.control?.(w, ...args))
    t.after(() => proxy.close())
    const preparation = { layout, bridgeUrl: proxy.url, modelUrl: llm.baseURL }
    let authoring
    let closeVerifier
    if (supervised) {
      const scope = {
        runtimeId, runtimeUnitId: unit.id, projectId, actorId: author,
        conversationId: options.conversationId, expiresAt: Date.now() + 300_000,
      }
      await verifySetupAndExpiry(scope, token)
      const publicTemporary = await fixturePublicTemporary()
      const setups = await Promise.allSettled([
        provisionLocalFinchVerifier(db.ownerUrl, scope),
        provisionLocalFinchVerifier(db.ownerUrl, scope),
      ])
      const active = setups.filter(({ status }) => status === 'fulfilled').map(({ value }) => value)
      if (active.length !== 1) {
        for (const fixture of active) await fixture.close()
        assert.equal(active.length, 1, 'overlapping setup must provision one verifier')
      }
      const [verifier] = active
      const login = new URL(verifier.verifierUrl).username
      closeVerifier = async () => {
        await verifier.close()
        await verifyVerifierRetired(login)
        assert.equal(await fixturePublicTemporary(), publicTemporary)
      }
      t.after(async () => {
        try {
          await authoring?.stop()
        } finally {
          await closeVerifier()
        }
      })
      assert.match(setups.find(({ status }) => status === 'rejected').reason.message, /fixture setup failed/)
      assert.equal(await fixturePublicTemporary(), false)
      await verifyRestrictedLogin(verifier.verifierUrl)
      const supervision = {
        ...scope, mode: confined ? 'local-confined-linux-v1' : 'local-deterministic-v1', layout, apiUrl: base, bridgeUrl: proxy.url,
        verifierUrl: verifier.verifierUrl, sender: llm, authorization: authorized(author),
      }
      await assert.rejects(prepareSupervisedLocalFinchAuthoring({
        ...supervision, authorization: authorized(admin),
      }), /authority unavailable/)
      const unqualified = await prepareSupervisedLocalFinchAuthoring({ ...supervision, runtimeId: randomUUID() })
      await assert.rejects(unqualified.launch(token), /verifier login or binding is not qualified/)
      assert.equal(unqualified.evidence().closed, true)
      assert.equal(unqualified.evidence().pid, undefined)

      const fixtureName = new URL(db.ownerUrl).pathname.slice(1)
      await owner.query(`GRANT TEMPORARY ON DATABASE ${fixtureName} TO ${login}`)
      try {
        const privileged = await prepareSupervisedLocalFinchAuthoring(supervision)
        await assert.rejects(privileged.launch(token), /verifier login or binding is not qualified/)
        assert.equal(privileged.evidence().closed, true)
        assert.equal(privileged.evidence().pid, undefined)
      } finally {
        await owner.query(`REVOKE TEMPORARY ON DATABASE ${fixtureName} FROM ${login}`)
      }
      authoring = await prepareSupervisedLocalFinchAuthoring(supervision)
    } else {
      authoring = await prepareLocalFinchAuthoring({ ...preparation, finch: enabled, revision: Boolean(options.revision) })
    }
    const { closure } = authoring
    const legacyClosure = options.compareClosure || options.wrongPin
      ? (await prepareLocalFinchAuthoring({ ...preparation, finch: false, revision: false })).closure
      : undefined
    // The identity-only DSH preset uses its resolved registry document as issued by the installed bundle.
    // Read the measured base from the deterministic policy and the document shape already pinned in the installer.
    const nativeTools = enabled ? [readInput, submit].sort() : [readInput]
    const policy = { nativeTools, goalContinuation: false, rawHostShell: false }
    const preset = digest(JSON.stringify({
      preset: role, definition: '[]\n', policy,
    }))
    const w = {
      ...sources, project, projectId, path: project + '/native-interactive-runs', runtimeId, budget,
      layout, llm, closure, legacyClosure, preset,
      sandboxDigest: authoring.sandboxDigest ?? sandboxDigest, egressDigest: authoring.egressDigest ?? egressDigest,
      revisionPreset: digest(JSON.stringify({
        preset: revisionRole, definition: '[]\n',
        policy: { nativeTools: [readInput, revisionSubmit], goalContinuation: false, rawHostShell: false },
      })),
    }
    await options.beforeLaunch?.(w)
    const runtime = await authoring.launch(token, {
      rootPin: options.wrongPin ? legacyClosure : closure,
      revisionPin: options.revisionClosure ?? closure,
    })
    t.after(() => runtime.stop())
    try {
      await until(() => {
        assert.equal(runtime.child.exitCode, null, runtime.stderr())
        return proxy.trace.find((item) => item.path === '/v1/runtime/ready' && item.status === 204)
      }, 'installed runtime ready', 60_000)
      await until(() => /readiness=ready/.test(runtime.stderr()), 'the bridge completed startup')
      if (supervised) await runtime.waitReady()
    } catch (error) {
      throw new Error(runtime.stderr(), { cause: error })
    }
    return Object.assign(w, { proxy, runtime, authoring, closeVerifier })
  }

  const quote = (w) => send(w.path + '/preflight')
  const confirm = (view) => ({
    missionRevision: view.brief.missionRevision, decisionRevision: view.brief.decisionRevision,
    decisionId: view.brief.decisionId, grantId: view.resource.grantId, termsId: view.termsId,
  })

  async function admit(w, options = {}) {
    const grantId = await qualify(w, options)
    const view = await quote(w)
    assert.equal(view.state, 'ready', JSON.stringify({
      view, role: w.proxy.trace.find((item) => item.path === '/v1/runtime/hello')?.payload.roles.find((entry) => entry.id === role),
      expected: { preset: w.preset, closure: w.closure },
    }))
    assert.equal(view.resource.toolDigest, options.grantTool ?? toolDigest)
    const key = randomUUID()
    const payload = confirm(view)
    if (supervised) await send(w.path, { payload, key, expected: 202, dropAck: true })
    const receipt = await send(w.path, { payload, key, expected: 202 })
    assert.deepEqual(receipt.resource, view.resource)
    assert.equal(receipt.resource.grantId, grantId)
    return { receipt, key, payload, view }
  }

  function script(w, htmlBytes = html) {
    w.llm.script(
      { toolCall: { name: readInput, arguments: { sourceId: w.brief.sourceId } } },
      { toolCall: { name: submit, arguments: {
        html: htmlBytes, direction, componentIds: ['vessel_response'],
        changeSummary: 'Finch B1 acknowledges on the vessel before shore assignment.',
        acceptanceCriteria: ['The vessel team acknowledges before the shore analyst assigns.'],
        mockReplacements: [], limitations: ['Simulation only. State resets on reload.'],
      } } },
    )
  }

  const progress = (w, id) => send(w.path + '/' + id + '/progress')
  async function run(w, admission) {
    const { receipt } = admission
    assert.equal((await dispatchOnce(worker, { workerId: 'native-finch-installed', batchSize: 50 }))
      .outcomes.filter((item) => item.result === 'enqueued').length, 1)
    await until(() => w.proxy.trace.find((entry) => entry.path === '/v1/runtime/observations' && entry.status === 204 &&
      entry.payload.observations.some(({ attemptId }) => attemptId === receipt.attemptId)),
      'installed terminal observation: ' + w.runtime.stderr())
    if (w.proxy.errors.length > 0) throw w.proxy.errors[0]
    return progress(w, receipt.id)
  }

  const previewContent = (contentOrigin = previewOrigin, parentOrigin = studioOrigin) =>
    createPrototypePreviewContentHandler({
      previewOrigin: contentOrigin, studioOrigin: parentOrigin, readPermit: managedExplorePreviewReader(apiPool, null),
      recordServed: (permitToken) => markManagedExplorePreviewServed(apiPool, permitToken),
    })
  const frameRequest = (url) => new Request(new URL('document.html', url), {
    headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
  })

  async function checkPreview(permit, entrySha256) {
    const handle = previewContent()
    const entry = await handle(new Request(permit.url, { method: 'HEAD', headers: { origin: studioOrigin } }))
    assert.equal(entry.status, 200)
    assert.equal(entry.headers.get('x-sophia-preview-entry-sha256'), entrySha256)
    const served = () => sql(
      `SELECT actor_id, version_id, manifest_sha256, entry_sha256, served_at IS NOT NULL AS served
       FROM sophia.managed_explore_preview_permits WHERE token_sha256=$1`,
      [sha(new URL(permit.url).pathname.split('/')[3])],
    )
    if (signedPilot) assert.deepEqual(await served(), [{
      actor_id: author, version_id: permit.versionId, manifest_sha256: permit.manifestSha256,
      entry_sha256: entrySha256, served: false,
    }])
    const frame = await handle(frameRequest(permit.url))
    assert.equal(frame.status, 200)
    assert.deepEqual(frame.headers.get('cache-control')?.split(',').map((token) => token.trim()).sort(), ['no-store', 'private'])
    assert.match(frame.headers.get('content-security-policy'), /connect-src 'none'.*sandbox allow-scripts$/u)
    assert.match(await frame.text(), /data-component-id="vessel_response"/u)
    if (signedPilot) assert.deepEqual(await served(), [{
      actor_id: author, version_id: permit.versionId, manifest_sha256: permit.manifestSha256,
      entry_sha256: entrySha256, served: true,
    }])
  }

  async function saveRevisionFeedback(w, result, text) {
    const { sessionId, versionId, manifestSha256, entrySha256 } = result
    const version = w.project + '/explore/sessions/' + sessionId + '/versions/' + versionId
    const permit = await send(version + '/feedback/preview-permits', { payload: { manifestSha256, entrySha256 } })
    await checkPreview(permit, entrySha256)
    const feedback = await send(version + '/feedback', {
      payload: { target: { scope: 'version', viewId: permit.viewId, manifestSha256, entrySha256 }, text }, expected: 202,
    })
    return { feedback, version }
  }

  function revisionInstallation(w) {
    const advertised = w.proxy.trace.find(({ path }) => path === '/v1/runtime/hello').payload.roles
    const expected = digest([
      'sophia.native-interactive-revision-profile.v1', w.revisionPreset, w.closure, revisionRouteDigest,
      revisionToolDigest, w.egressDigest, w.sandboxDigest, route.provider, route.model,
    ].join('\n'))
    const revision = advertised.find(({ id }) => id === revisionRole)
    assert.deepEqual(revision, { id: revisionRole, route: revisionRouteId, presetDigest: expected })
    return {
      role: revisionRole, route: revisionRouteId, archive: unit.sophia_bundle.archive_sha256,
      closure: w.closure, preset: w.revisionPreset, fingerprint: expected, routeDigest: revisionRouteDigest,
      toolDigest: revisionToolDigest, sandboxDigest: w.sandboxDigest, egressDigest: w.egressDigest, loopbackModelUrl: w.llm.baseURL,
    }
  }

  async function prepareRevision(w, root, b1, feedback, version, { expiresAfter, grantId } = {}) {
    const { missionRevision, decisionId, decisionRevision } = root.brief
    const target = {
      feedbackId: feedback.id, expectedLineageRevision: 1, missionRevision, decisionId, decisionRevision,
      manifestSha256: b1.manifestSha256, entrySha256: b1.entrySha256,
    }
    const preflight = await send(version + '/revision-preflight', { payload: target })
    assert.equal(preflight.state, 'target_ready')
    const { binding, bindingSha256 } = preflight
    const payload = { ...target, bindingSha256 }
    const parentFiles = Object.values(binding.parent.files)
    const sourceIds = [...binding.brief.sources, ...parentFiles].map(({ sourceId }) => sourceId)
    if (!grantId) {
      grantId = await qualify(w, {
        grantTool: revisionToolDigest, grantPreset: w.revisionPreset, pricedRoute: revisionRouteDigest, sourceIds, expiresAfter,
      })
      await owner.query(
        `INSERT INTO sophia.native_interactive_revision_releases(project_id,grant_id,binding_sha256,feedback_id,release_evidence_ref)
         VALUES($1,$2,$3,$4,'fixture:b2-feedback:'||($2::uuid)::text)`,
        [w.projectId, grantId, bindingSha256, feedback.id],
      )
    }
    const quote = await send(version + '/revision-quote', { payload })
    assert.equal(quote.state, 'ready', JSON.stringify(quote))
    assert.equal(quote.resource.grantId, grantId)
    assert.equal(quote.resource.toolDigest, revisionToolDigest)
    const key = randomUUID()
    const body = { ...payload, grantId, termsId: quote.termsId }
    return { body, binding, start: (expected = 202, dropAck = false) =>
      send(version + '/revisions', { payload: body, key, expected, dropAck }) }
  }

  async function admitRevision(w, root, b1, feedback, version, options) {
    const { body, binding, start } = await prepareRevision(w, root, b1, feedback, version, options)
    if (supervised) await start(202, true)
    const receipt = await start()
    assert.equal(receipt.bindingSha256, body.bindingSha256)
    assert.notEqual(receipt.attemptId, root.attemptId)
    return { receipt, binding, start }
  }

  function revisionSubmission(htmlBytes, changeSummary) {
    return { name: revisionSubmit, arguments: {
      html: htmlBytes,
      direction: {
        ...direction, firstActor: 'Chief engineer', nextStep: 'Submit a nonblank explanation', rationale: 'Give shore vessel context before assignment.',
      },
      componentIds: ['vessel_response'],
      changeSummary,
      acceptanceCriteria: ['Only the chief engineer can submit a nonblank explanation.', 'Shore assigns only after receiving an explanation.'],
      mockReplacements: [], limitations: ['Simulation only. State resets on reload.'],
    } }
  }

  function scriptRevision(w, binding, submission) {
    const { source, behavior, vectors } = binding.parent.files
    w.llm.script(
      { toolCall: { name: readInput, arguments: {} } },
      { toolCall: { name: readInput, arguments: { sourceId: source.sourceId, limit: 20 } } },
      { toolCalls: [
        { name: readInput, arguments: { sourceId: source.sourceId, offset: 20 } },
        ...[binding.brief.sourceId, behavior.sourceId, vectors.sourceId]
          .map((sourceId) => ({ name: readInput, arguments: { sourceId } })),
      ] },
      { toolCall: submission },
    )
  }

  async function verifyRevision(t, w, b1, feedback, child, result, modelStart, fixture) {
    const { runId, attemptId } = result
    const { revisionHtml: expectedHtml, parentHtml, briefHint, otherFeedback } = fixture
    assert.deepEqual(result.result, {
      ...result.result, parentVersionId: b1.versionId, sessionId: b1.sessionId, directionId: b1.directionId,
      lineageRevision: 2, entrySha256: sha(expectedHtml),
    })
    assert.notEqual(result.result.versionId, b1.versionId)
    assert.equal(result.accounting.state, 'unverified')
    assert.ok(Number(result.accounting.heldUsd) > 0)

    const requests = w.proxy.trace.filter(({ path, payload }) => path === revisionResultPath && payload.attemptId === attemptId)
    assert.equal(requests.length, 2)
    assert.deepEqual(requests[0].bytes, requests[1].bytes)
    assert.deepEqual(requests.map(({ status }) => status), [200, 200])
    assert.deepEqual(requests[0].reply, requests[1].reply)
    const request = requests[0].payload
    assert.equal(request.runId, runId)
    assert.equal(request.attemptId, attemptId)
    assert.equal(request.bindingSha256, child.bindingSha256)
    assert.equal(request.direction.id, b1.directionId)
    assert.equal(request.source.text, expectedHtml)
    assert.equal(request.export.text, expectedHtml)
    assert.equal(request.behaviorContract, behaviorContract)
    assert.equal(request.testVectors, testVectors)
    assert.ok(!('parentVersionId' in request) && !('sessionId' in request))

    const terminal = w.proxy.trace.find((entry) => entry.path === '/v1/runtime/observations' &&
      entry.payload.observations.some((observation) => observation.attemptId === attemptId))
    assert.ok(w.proxy.trace.indexOf(terminal) > w.proxy.trace.indexOf(requests[1]))
    const events = await until(() => {
      const current = sessionEvents(w.layout.dshHome, request.nativeSessionId)
      return current.some(({ type }) => type === 'turn/end') && current
    }, 'native B2 terminal event flushed')
    const nativeEnd = events.find(({ type }) => type === 'turn/end')
    const outputs = events.filter((event) => event.type === 'tool/result' && JSON.stringify(event).includes('draft_ready'))
    assert.equal(nativeEnd.data.reason.kind, 'completed')
    assert.equal(outputs.length, 1)
    assert.ok(outputs[0].seq < nativeEnd.seq)
    const calls = w.llm.requests.slice(modelStart)
    assert.equal(calls.length, 4)
    for (const call of calls) assert.deepEqual(call.tools.map(({ function: tool }) => tool.name).sort(), [readInput, revisionSubmit])
    assert.ok(!JSON.stringify(calls[0].messages).includes(feedback.text))
    assert.doesNotMatch(JSON.stringify(calls[0].messages), /chief engineer|nonblank|LANTERN-47/iu)
    const authoring = calls.at(-1).messages
    const toolResults = authoring.filter(({ role }) => role === 'tool').map(({ content }) => content)
    const includes = (expected) => toolResults.some((content) => typeof content === 'string' && content.includes(expected))
    const savedComment = (text) => 'title: Saved Finch feedback\n---\n' + text + '\n</sophia-source>'
    assert.ok(includes(savedComment(feedback.text)), 'the producing model request must carry the exact saved feedback')
    assert.ok(includes(briefHint), 'the producing model request must carry the admitted Brief')
    assert.ok(includes(behaviorContract) && includes(testVectors), 'the producing model request must carry both evidence files')
    assert.ok(!includes(savedComment(otherFeedback)), 'the other project’s feedback must be absent')
    const parentChars = [...parentHtml]
    assert.ok(includes('next_offset="20"') && includes(parentChars.slice(0, 20).join('')))
    assert.ok(includes('offset="20"') && includes(parentChars.slice(20).join('')), 'the author received both parent source pages')

    const run = await sql(
      `SELECT a.reserved_usd::text AS reserved,a.spent_usd::text AS spent,a.uncertain_usd::text AS held,
        (SELECT count(*)::int FROM sophia.research_reservations s
          WHERE s.project_id=r.project_id AND s.allowance_id=r.allowance_id AND s.state='uncertain' AND s.settled_usd IS NULL) AS closed,
        (SELECT count(*)::int FROM sophia.runtime_commands cmd WHERE cmd.attempt_id=r.attempt_id) AS commands
       FROM sophia.native_interactive_runs r JOIN sophia.research_allowances a ON (a.project_id,a.id)=(r.project_id,r.allowance_id)
       WHERE r.id=$1`, [runId],
    )
    assert.deepEqual(run, [{ reserved: '0.000000', spent: '0.000000', held: result.accounting.heldUsd, closed: 4, commands: 1 }])

    const session = w.project + '/explore/sessions/' + b1.sessionId
    const newer = session + '/versions/' + result.result.versionId
    const packagePath = newer + '/source-package'
    const retained = await send(packagePath)
    assert.equal(retained.sha256, result.result.packageSha256)
    assert.equal(retained.manifest.parentVersionId, b1.versionId)
    assert.equal(retained.manifest.producer.executorDigest, w.closure)
    assert.equal(retained.manifest.producer.toolDigest, revisionToolDigest)
    assert.equal(retained.manifest.revision.bindingSha256, request.bindingSha256)
    assert.equal(retained.manifest.revision.feedback.id, feedback.id)
    assert.equal(retained.manifest.revision.feedback.bodySha256, sha(feedback.text))
    const { source, export: rendition } = retained.manifest.files
    assert.notEqual(source.sourceId, rendition.sourceId)
    for (const file of [source, rendition]) {
      assert.equal(file.sha256, sha(expectedHtml))
      assert.deepEqual(await send(packagePath + '/files/' + file.sourceId), { file, text: expectedHtml })
    }
    const permit = await send(newer + '/preview-permits', {
      payload: { manifestSha256: result.result.manifestSha256, entrySha256: result.result.entrySha256 },
    })
    await checkPreview(permit, result.result.entrySha256)
    await send(packagePath + '/files/' + source.sourceId, {
      expected: 401, authorization: 'Bearer ' + new URL(permit.url).pathname.split('/')[3],
    })
    const older = await send(session + '/versions/' + b1.versionId + '/source-package')
    assert.equal(older.sha256, b1.packageSha256)
    assert.equal((await send(session)).versions.length, 2)
    t.diagnostic(JSON.stringify({ kind: 'signed installed B2 with verified model input', ...revisionInstallation(w), attemptId, runId,
      nativeSessionId: request.nativeSessionId, terminalSeq: nativeEnd.seq, toolSeq: outputs[0].seq,
      submissionId: request.submissionId, bindingSha256: request.bindingSha256, result: result.result, accounting: result.accounting,
      feedbackId: feedback.id, feedbackSha256: sha(feedback.text), modelRequests: calls.length }))
  }

  async function verifyResult(t, w, admission, result) {
    const { receipt } = admission
    const { sessionId, versionId, manifestSha256, entrySha256 } = result.result
    const nativeSessionId = 'sophia-' + receipt.attemptId
    const version = w.project + '/explore/sessions/' + sessionId + '/versions/' + versionId
    const packPath = version + '/source-package'
    const pack = await send(packPath)
    assert.equal(pack.sha256, result.result.packageSha256)
    const { manifest } = pack
    assert.equal(manifest.profile, 'standalone-html-v1')
    assert.deepEqual(manifest.componentIds, ['vessel_response'])
    assert.equal(manifest.directionId, w.directionId)
    assert.equal(manifest.producer.nativeSessionId, nativeSessionId)
    assert.equal(manifest.producer.attemptId, receipt.attemptId)
    assert.equal(manifest.producer.executorDigest, w.closure)
    assert.equal(manifest.producer.toolDigest, toolDigest)
    assert.equal(manifest.producer.resourceId, receipt.resource.resourceId)
    assert.equal(manifest.producer.termsId, admission.receipt.termsId)
    const { source, export: rendition, behavior, vectors } = manifest.files
    assert.notEqual(source.sourceId, rendition.sourceId)
    for (const [file, text] of [[source, html], [rendition, html], [behavior, behaviorContract], [vectors, testVectors]]) {
      assert.equal(file.sha256, sha(text))
      assert.deepEqual(await send(packPath + '/files/' + file.sourceId), { file, text })
    }
    const authoredPath = packPath + '/files/' + source.sourceId
    await send(authoredPath, { actor: admin, expected: signedPilot ? 403 : 404 })
    const permit = await send(version + '/preview-permits', { payload: { manifestSha256, entrySha256 } })
    const token = new URL(permit.url).pathname.split('/')[3]
    await send(authoredPath, { authorization: 'Bearer ' + token, expected: 401 })
    await checkPreview(permit, entrySha256)
    const executable = process.env.SOPHIA_TEST_FINCH_BROWSER
    if (executable) {
      const { exerciseNativeFinchPreview } = await import('../../apps/studio/e2e-managed-explore/native-finch-preview.ts')
      t.diagnostic(JSON.stringify(await exerciseNativeFinchPreview(executable, previewContent, permit.url, entrySha256)))
    }
    const events = await until(() => {
      const log = sessionEvents(w.layout.dshHome, nativeSessionId)
      return log.some((event) => event.type === 'turn/end') && log
    }, 'native turn/end flushed')
    const ends = events.filter((event) => event.type === 'turn/end')
    assert.equal(ends.length, 1)
    assert.equal(ends[0].data.reason.kind, 'completed')
    const toolResults = events.filter((event) => event.type === 'tool/result' && JSON.stringify(event).includes('draft_ready'))
    assert.equal(toolResults.length, 1)
    assert.ok(toolResults[0].seq < ends[0].seq)
    t.diagnostic(JSON.stringify({
      archive: unit.sophia_bundle.archive_sha256, unit: unit.id,
      issuer, role, routeDigest, preset: w.preset, closure: w.closure, toolDigest, nativeSessionId,
      producer: manifest.producer, versionId, source: source.sha256, rendition: rendition.sha256,
      manifestSha256, packageSha256: pack.sha256, toolSeq: toolResults[0].seq, terminalSeq: ends[0].seq,
    }))
  }

  if (signedPilot) {
    test('stock signed local pilot authors and retains an exact root and child with scoped retries and Stop', async (t) => {
      const { projectId } = await seedProject(db.ownerUrl, { title: 'Fictional Finch', admin, editors: [author] })
      await sql("SELECT sophia.set_conversation_settings($1,'enabled','Fictional Finch Work')", [projectId])
      const env = {
        NODE_ENV: 'test',
        SOPHIA_API_DATABASE_URL: db.apiUrl,
        SUPABASE_JWT_ISSUER: issuer,
        SUPABASE_JWT_SECRET: fixtureSecret,
        STUDIO_ORIGINS: studioOrigin,
        SOPHIA_CONVERSATIONS: 'on',
        SOPHIA_CONVERSATION_INPUT_ADDRESSING: 'on',
        SOPHIA_MANAGED_EXPLORE_PREVIEW_ORIGIN: previewOrigin,
      }
      let conversationId
      await withStockServer(env, async (origin) => {
        base = origin
        const work = await send('/api/v1/projects/' + projectId + '/conversations', { expected: 202, payload: {
          title: 'Fictional Finch Work', text: 'Design the weekly energy exception simulation.', askSophia: false,
        } })
        conversationId = work.conversation.id
      })
      const local = { ...env, SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-pilot-v1' }
      const scoped = {
        ...local,
        SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID: author,
        SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID: projectId,
        SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID: conversationId,
      }
      await stockRefuses(local, /requires the signed Creative Flow pilot scope/)
      await stockRefuses({ ...scoped, NODE_ENV: 'production' }, /requires a local development or test process/)
      await stockRefuses({ ...scoped, SOPHIA_CREATIVE_FLOW_LIVE_PROTOTYPE: 'on' }, /prototype_host_unqualified/)
      await withStockServer(scoped, async (origin) => {
        base = origin
        assert.equal((await fetch(base + '/ready')).status, 200)
        const workScope = '/api/v1/projects/' + projectId + '/creative-flow-pilot'
        assert.deepEqual(await send(workScope), { actorId: author, projectId, conversationId })
        const other = await seedProject(db.ownerUrl, { title: 'Fictional sibling', admin: author })
        let stopReceipt
        const dropped = new Set()
        const fixture = {
          revisionHtml,
          parentHtml: html,
          briefHint: 'Synthetic Brief input: priority is readable onboard workflow.',
          otherFeedback: lanternFeedback,
        }
        const w = await world(t, {
          projectId,
          conversationId,
          revision: true,
          briefHint: fixture.briefHint,
          beforeLaunch: async (target) => {
            const grantId = await qualify(target)
            assert.equal((await quote(target)).state, 'unavailable')
            await sql('UPDATE sophia.native_interactive_grants SET revoked_at=clock_timestamp() WHERE id=$1', [grantId])
            assert.equal(target.llm.requests.length, 0)
          },
          control: async (target, entry, _send, trace) => {
            if ([resultPath, revisionResultPath].includes(entry.path) && entry.payload.attemptId === stopReceipt?.attemptId) {
              if (trace.filter(({ path, payload }) => path === entry.path && payload.attemptId === stopReceipt.attemptId).length === 1) {
                await send(target.project + '/commands', { expected: 202, payload: {
                  kind: 'stop', goalId: stopReceipt.goalId, expectedGoalRevision: 1, expectedAuthorityEpoch: 1,
                  bodySourceId: null,
                } })
              }
              return
            }
            if ([resultPath, revisionResultPath].includes(entry.path) && !dropped.has(entry.path)) {
              dropped.add(entry.path)
              return 'drop-ack'
            }
          },
        })
        async function stopAndCheck(path) {
          const stopped = await run(w, { receipt: stopReceipt })
          assert.notEqual(stopped.stage, 'draft_ready')
          const late = w.proxy.trace.filter((entry) => entry.path === path && entry.payload.attemptId === stopReceipt.attemptId)
          assert.ok(late.length > 0)
          for (const entry of late) {
            await until(() => entry.status, 'late stopped result refused')
            assert.equal(entry.status, 409)
          }
          await dispatchOnce(worker, { workerId: 'native-finch-stop', batchSize: 50 })
          await until(async () => (await sql(
            "SELECT state='cancelled' AS stopped FROM sophia.jobs WHERE id=$1", [stopReceipt.taskId],
          ))[0].stopped, 'stopped task settled')
        }

        async function stopDuringCall(receipt) {
          const paused = Promise.withResolvers()
          w.llm.script({ text: 'Stopped before disclosure', waitFor: paused.promise })
          try {
            const dispatched = await dispatchOnce(worker, { workerId: 'native-finch-stop-in-flight', batchSize: 50 })
            assert.equal(dispatched.outcomes.filter(({ result }) => result === 'enqueued').length, 1)
            await until(() => w.llm.active === 1, 'private fixture model is waiting')
            await send(w.project + '/commands', { expected: 202, payload: {
              kind: 'stop', goalId: receipt.goalId, expectedGoalRevision: 1, expectedAuthorityEpoch: 1, bodySourceId: null,
            } })
            await dispatchOnce(worker, { workerId: 'native-finch-stop-in-flight', batchSize: 50 })
            await until(async () => (await progress(w, receipt.id)).stage === 'stopped', 'native Stop settled during the model call')
            await until(() => w.llm.active === 0, 'the private sender observed cancellation')
            await until(() => w.authoring.snapshot().find((event) =>
              event.attemptId === receipt.attemptId && event.kind === 'settled_uncertain'), 'the original reservation settled uncertain')
            assert.deepEqual(w.authoring.snapshot().filter(({ attemptId }) => attemptId === receipt.attemptId)
              .map(({ kind }) => kind), ['dispatch', 'settled_uncertain'])
            assert.equal(w.proxy.trace.filter(({ path, payload }) =>
              [resultPath, revisionResultPath].includes(path) && payload.attemptId === receipt.attemptId).length, 0)
          } finally {
            paused.resolve()
          }
        }

        const noGrant = await quote(w)
        assert.notEqual(noGrant.state, 'ready')
        const expired = await qualify(w, { expiresAfter: -1 })
        assert.equal((await quote(w)).state, 'unavailable')
        await send(w.path, { expected: 409, payload: {
          missionRevision: w.brief.revision, decisionRevision: w.decision.decisionRevision,
          decisionId: w.decision.decisionId, grantId: expired, termsId: sha('unavailable terms'),
        } })
        await sql('UPDATE sophia.native_interactive_grants SET revoked_at=clock_timestamp() WHERE id=$1', [expired])
        const root = await admit(w)
        await send(w.path, { payload: { ...root.payload, grantId: randomUUID() }, expected: 409 })
        await send(w.path, { actor: admin, payload: root.payload, expected: 403 })
        await send(w.path.replace(projectId, other.projectId), { payload: root.payload, expected: 403 })
        assert.equal(w.llm.requests.length, 0)
        script(w)
        const created = await run(w, root)
        assert.equal(created.stage, 'draft_ready')
        await verifyResult(t, w, root, created)
        assert.deepEqual(await send(w.path, { payload: root.payload, key: root.key, expected: 202 }), root.receipt)
        const rootResults = w.proxy.trace.filter(({ path }) => path === resultPath)
        assert.deepEqual(rootResults.map(({ status }) => status), [200, 200])
        assert.deepEqual(rootResults[0].bytes, rootResults[1].bytes)
        assert.deepEqual(rootResults[0].reply, rootResults[1].reply)

        const { feedback, version } = await saveRevisionFeedback(w, created.result, JSON.parse(behaviorContract).revisionRequest)
        const modelStart = w.llm.requests.length
        const short = await prepareRevision(w, root.receipt, created.result, feedback, version, { expiresAfter: 5 })
        await until(async () => (await sql(
          'SELECT expires_at<=clock_timestamp() AS expired FROM sophia.native_interactive_grants WHERE id=$1', [short.body.grantId],
        ))[0].expired, 'revision permission expired')
        await short.start(409)
        assert.equal(w.llm.requests.length, modelStart)
        await sql('UPDATE sophia.native_interactive_grants SET revoked_at=clock_timestamp() WHERE id=$1', [short.body.grantId])

        let revisionGrantId
        if (supervised) {
          const paused = await prepareRevision(w, root.receipt, created.result, feedback, version)
          revisionGrantId = paused.body.grantId
          await stopDuringCall(await paused.start())
        }
        const beforeRevision = w.llm.requests.length
        const prepared = await prepareRevision(w, root.receipt, created.result, feedback, version, { grantId: revisionGrantId })
        await send(version + '/revisions', { actor: admin, payload: prepared.body, expected: 403 })
        await send(version.replace(projectId, other.projectId) + '/revisions', { payload: prepared.body, expected: 403 })
        await send(version + '/revisions', { payload: { ...prepared.body, grantId: randomUUID() }, expected: 409 })
        assert.equal(w.llm.requests.length, beforeRevision)
        const revisionStep = revisionSubmission(revisionHtml, 'Require the chief engineer to explain before enabling shore assignment.')
        stopReceipt = await prepared.start()
        scriptRevision(w, prepared.binding, revisionStep)
        await stopAndCheck(revisionResultPath)
        assert.equal((await send(w.project + '/explore/sessions/' + created.result.sessionId)).versions.length, 1)
        const child = await admitRevision(w, root.receipt, created.result, feedback, version, { grantId: prepared.body.grantId })
        const childModelStart = w.llm.requests.length
        scriptRevision(w, child.binding, revisionStep)
        const revised = await run(w, child)
        assert.equal(revised.stage, 'draft_ready')
        await verifyRevision(t, w, created.result, feedback, child.receipt, revised, childModelStart, fixture)
        assert.deepEqual(await child.start(), child.receipt)
        assert.equal((await dispatchOnce(worker, { workerId: 'native-finch-exact-replay', batchSize: 50 }))
          .outcomes.filter(({ result }) => result === 'enqueued').length, 0)
        assert.equal(w.llm.requests.length, childModelStart + 4)

        if (supervised) {
          const ready = await quote(w)
          assert.equal(ready.state, 'ready')
          await stopDuringCall(await send(w.path, { payload: confirm(ready), expected: 202 }))
        }
        const next = await quote(w)
        assert.equal(next.state, 'ready')
        stopReceipt = await send(w.path, { payload: confirm(next), expected: 202 })
        script(w)
        await stopAndCheck(resultPath)
        const versions = await sql('SELECT count(*)::int AS count FROM sophia.managed_explore_versions WHERE project_id=$1', [projectId])
        assert.deepEqual(versions, [{ count: 2 }])
        if (supervised) {
          const events = w.authoring.snapshot()
          const calls = w.authoring.calls()
          assert.equal(calls.length, w.llm.requests.length)
          assert.equal(new Set(calls.map(({ reservationId }) => reservationId)).size, calls.length)
          const ids = [
            [root.receipt.attemptId, 'b1', 2], [child.receipt.attemptId, 'b2', 4],
          ]
          for (const [attemptId, phase, count] of ids) {
            const observed = calls.filter((entry) => entry.attemptId === attemptId)
            assert.deepEqual(observed.map((entry) => entry.ordinal), Array.from({ length: count }, (_, n) => n + 1))
            for (const entry of observed) {
              assert.equal(entry.phase, phase)
              assert.deepEqual(events.filter(({ callId }) => callId === entry.callId).map(({ kind }) => kind),
                ['dispatch', 'response', 'settled_uncertain'])
            }
          }
          await w.runtime.stop()
          await w.closeVerifier()
          assert.equal((await quote(w)).state, 'unavailable')
          const proof = w.authoring.evidence()
          assert.deepEqual([proof.helloStatus, proof.readyStatus, proof.closed, proof.childExited, proof.leaseNotReady], [200, 204, true, true, true])
          if (confined) {
            assert.equal(proof.authorExited, true)
            assert.deepEqual(proof.relayExit, { code: 0, signal: null })
            assert.equal(proof.authorTermination?.stopRequested, true)
            assert.equal(proof.authorTermination.termSent, true)
            assert.equal(proof.authorTermination.unexpectedListenerAccepts, 0)
            assert.equal(proof.authorTermination.relayFailure, null)
            assert.equal(proof.authorTermination.pid, proof.confinement.pid)
            assert.equal(proof.authorTermination.startTicks, proof.confinement.startTicks)
            assert.equal(proof.authorTermination.generation, proof.confinement.generation)
            assert.notEqual(w.sandboxDigest, sandboxDigest)
            assert.notEqual(w.egressDigest, egressDigest)
            assert.deepEqual(
              [proof.confinement.checksPassed, proof.confinement.descendantChecksPassed, proof.confinement.onlyLoopbackRoutes],
              [true, true, true],
            )
            assert.equal(proof.confinement.sameNamespaceControlAccepted, true)
            assert.equal(proof.confinement.unexpectedListenerAccepts, 0)
            for (const event of events) {
              assert.equal(event.processGeneration, proof.confinement.generation)
              assert.equal(event.confinementSha256, proof.confinement.scopeDigest)
            }
          }
          t.diagnostic(JSON.stringify({ kind: 'local Finch supervisor', proof, events }))
        }
      })
    })
    return
  }

  test('preserves the original A89 quote, admission key and installed read-only behavior through 0170', async (t) => {
    const w = await world(t, { finch: false, throughA89: true })
    const admission = await admit(w, { grantTool: legacyDigest })
    await applyA90()
    assert.deepEqual(await quote(w), admission.view)
    assert.deepEqual(await send(w.path, { payload: admission.payload, key: admission.key, expected: 202 }), admission.receipt)
    w.llm.script({ text: html })
    assert.equal((await run(w, admission)).stage, 'ended_without_result')
    assert.deepEqual(w.llm.requests[0].tools.map(({ function: tool }) => tool.name), [readInput])
    assert.ok(!w.proxy.trace.some(({ path }) => path === resultPath))
  })

  test('advertises a separately measured B2 route only through its qualified installed overlay', async (t) => {
    const w = await world(t, { revision: true, finch: false })
    t.diagnostic(JSON.stringify(revisionInstallation(w)))
    assert.equal(w.llm.requests.length, 0)
    const b1 = await world(t)
    const advertised = b1.proxy.trace.find(({ path }) => path === '/v1/runtime/hello').payload.roles
    assert.ok(!advertised.some(({ id }) => id === revisionRole))
    const stale = await world(t, { revision: true, revisionClosure: originalRevisionClosure })
    const staleRoles = stale.proxy.trace.find(({ path }) => path === '/v1/runtime/hello').payload.roles
    assert.ok(staleRoles.some(({ id }) => id === role))
    assert.ok(!staleRoles.some(({ id }) => id === revisionRole))
    assert.equal(stale.llm.requests.length, 0)
  })

  test('retains one signed B1 and recovers its original dropped acknowledgement in the same native tool call', async (t) => {
    const w = await world(t, { control: (_w, entry, _send, trace) => {
      if (entry.path === resultPath && trace.filter((item) => item.path === resultPath).length === 1) return 'drop-ack'
    } })
    const admission = await admit(w)
    await send(w.path, { payload: { ...admission.payload, termsId: sha('different quote') }, expected: 409 })
    script(w)
    const result = await run(w, admission)
    assert.equal(result.stage, 'draft_ready')
    const attempts = w.proxy.trace.filter((item) => item.path === resultPath)
    assert.equal(attempts.length, 2)
    assert.deepEqual(attempts.map(({ status }) => status), [200, 200])
    assert.deepEqual(attempts[0].bytes, attempts[1].bytes)
    assert.deepEqual(attempts[0].reply, attempts[1].reply)
    const delivered = w.proxy.trace.findIndex((entry) => entry.path === '/v1/runtime/receipts' &&
      entry.payload.receipts.some((receipt) => receipt.stage === 'delivered'))
    assert.ok(delivered >= 0 && delivered < w.proxy.trace.indexOf(attempts[0]))
    assert.ok(w.proxy.trace.indexOf(attempts[1]) < w.proxy.trace.findIndex((entry) => entry.path === '/v1/runtime/observations'))
    assert.deepEqual(w.llm.requests.map((req) => req.tools.map(({ function: tool }) => tool.name).sort()),
      [[readInput, submit], [readInput, submit]])
    assert.match(JSON.stringify(w.llm.requests[1].messages), /Finch B1 direction B/u)
    const reservations = await sql(
      `SELECT s.id,s.reserved_usd::text AS amount,s.state,s.settled_usd AS actual,a.cap_usd::text AS cap,budget.payer_ref
       FROM sophia.native_interactive_runs r JOIN sophia.research_allowances a ON (a.project_id,a.id)=(r.project_id,r.allowance_id)
       JOIN sophia.research_reservations s ON (s.project_id,s.allowance_id)=(a.project_id,a.id)
       JOIN sophia.native_interactive_grants q ON (q.project_id,q.id)=(r.project_id,r.grant_id)
       JOIN sophia.native_interactive_budgets budget ON (budget.project_id,budget.id)=(q.project_id,q.budget_id)
       WHERE r.id=$1`, [admission.receipt.id],
    )
    assert.equal(reservations.length, 2)
    for (const reservation of reservations) {
      assert.equal(reservation.state, 'uncertain')
      assert.equal(reservation.actual, null)
      assert.equal(reservation.cap, admission.receipt.resource.capUsd)
      assert.equal(reservation.payer_ref, 'fixture:installed-finch-payer')
    }
    assert.equal(result.accounting.state, 'unverified')
    assert.equal(Number(result.accounting.heldUsd), Number(reservations.reduce((sum, item) => sum + Number(item.amount), 0).toFixed(6)))
    assert.equal((await sql('SELECT count(*)::int AS count FROM sophia.native_interactive_results WHERE project_id=$1', [w.projectId]))[0].count, 1)
    assert.equal((await sql('SELECT count(*)::int AS count FROM sophia.managed_explore_versions WHERE project_id=$1', [w.projectId]))[0].count, 1)
    assert.equal((await sql('SELECT count(*)::int AS count FROM sophia.runtime_commands WHERE project_id=$1', [w.projectId]))[0].count, 1)
    await send(w.path, { payload: { ...admission.payload, termsId: sha('changed receipt') }, key: admission.key, expected: 409 })
    assert.deepEqual(await send(w.path, { payload: admission.payload, key: admission.key, expected: 202 }), admission.receipt)
    await verifyResult(t, w, admission, result)
  })

  test('refuses qualification across a different grant, tool policy or loaded closure', async (t) => {
    const upgraded = await world(t, { compareClosure: true })
    const oldGrant = await qualify(upgraded, { grantTool: legacyDigest, grantClosure: upgraded.legacyClosure })
    assert.deepEqual(await quote(upgraded), { state: 'unavailable' })
    await owner.query('UPDATE sophia.native_interactive_grants SET revoked_at=now() WHERE id=$1', [oldGrant])
    const wrongClosure = await qualify(upgraded, { grantClosure: upgraded.legacyClosure })
    assert.deepEqual(await quote(upgraded), { state: 'unavailable' })
    await owner.query('UPDATE sophia.native_interactive_grants SET revoked_at=now() WHERE id=$1', [wrongClosure])
    await qualify(upgraded)
    const ready = await quote(upgraded)
    assert.equal(ready.state, 'ready')
    await send(upgraded.path, { payload: { ...confirm(ready), grantId: oldGrant }, expected: 409 })
    const unpinned = await world(t, { wrongPin: true })
    const hello = unpinned.proxy.trace.find(({ path }) => path === '/v1/runtime/hello')
    assert.equal(hello?.status, 200, 'the runtime must connect even when the Finch pin is wrong')
    // RuntimeHello omits roles when the local overlay has no other qualified routes.
    assert.ok(!(hello.payload.roles ?? []).some(({ id }) => id === role), 'the wrong pin must suppress the Finch role')
    await qualify(unpinned)
    assert.deepEqual(await quote(unpinned), { state: 'unavailable' })
  })

  const control = {
    terminalFirst: async (w, entry, send) => {
      if (entry.path !== resultPath) return
      const { attemptId, nativeSessionId } = entry.payload
      const response = await send('/v1/runtime/observations', { observations: [{
        runtimeUnitId: unit.id, attemptId, nativeSessionId, nativeSeq: 900, type: 'turn/end', durable: true,
        data: { reason: { kind: 'completed' } },
      }] })
      assert.equal(response.status, 204, response.body.toString())
    },
    expired: async (w, entry) => {
      if (entry.path !== resultPath) return
      await until(async () => (await sql(
        'SELECT expires_at<=clock_timestamp() AS expired FROM sophia.native_interactive_grants WHERE project_id=$1', [w.projectId],
      ))[0].expired, 'synthetic grant expired')
    },
    openReservation: async (w, entry, _send, trace) => {
      if (entry.path.endsWith('/settle')) {
        const first = trace.find(({ path }) => path.endsWith('/settle'))
        if (entry.payload.reservationId !== first.payload.reservationId) return 'unforwarded'
      }
      if (entry.path === resultPath) {
        const [balance] = await sql('SELECT reserved_usd::float8 AS open FROM sophia.research_allowances WHERE project_id=$1', [w.projectId])
        assert.ok(balance.open > 0, 'real second-call reservation is durably open when A89 checks retention')
      }
    },
    overrun: async (w, entry) => {
      if (entry.path === resultPath) await owner.query('UPDATE sophia.research_allowances SET overrun_usd=0.01 WHERE project_id=$1', [w.projectId])
    },
  }
  for (const field of ['behavior', 'vectors']) {
    for (const kind of ['conflictingPin', 'missingPin']) {
      test('refuses a Brief with a ' + field + ' ' + (kind === 'conflictingPin' ? 'conflict' : 'omission') + ' before publication', async (t) => {
        const w = await world(t, { [kind]: field })
        const admission = await admit(w)
        script(w)
        assert.equal((await run(w, admission)).stage, 'ended_without_result')
        assert.equal(w.llm.requests.length, 2)
        assert.ok(!w.proxy.trace.some(({ path }) => path === resultPath))
        assert.equal((await sql('SELECT count(*)::int AS count FROM sophia.native_interactive_results WHERE project_id=$1', [w.projectId]))[0].count, 0)
      })
    }
  }

  for (const [name, expected] of [
    ['textOnly', null], ['wrongBrief', null], ['terminalFirst', 409], ['expired', 409],
    ['invalidRendition', 422], ['openReservation', 409], ['overrun', 409],
  ]) {
    test(name + ' cannot publish through the installed Finch producer', async (t) => {
      const w = await world(t, { control: control[name], wrongBrief: name === 'wrongBrief' })
      const admission = await admit(w, name === 'expired' ? { expiresAfter: 6 } : {})
      if (name === 'textOnly') w.llm.script({ text: html })
      else script(w, name === 'invalidRendition' ? html.replace('<main>', '<main><img src="https://blocked.invalid/probe">') : html)
      const final = await run(w, admission)
      assert.equal(final.stage, 'ended_without_result')
      const resultCalls = w.proxy.trace.filter(({ path }) => path === resultPath)
      if (name === 'expired') {
        assert.ok(resultCalls.length > 0)
        for (const call of resultCalls) {
          await until(() => call.status, 'expired result refused')
          assert.equal(call.status, expected)
          assert.deepEqual(call.bytes, resultCalls[0].bytes)
        }
      } else {
        assert.deepEqual(resultCalls.map(({ status }) => status), expected === null ? [] : [expected])
      }
      assert.equal(w.llm.requests.length, name === 'textOnly' ? 1 : 2)
      assert.equal((await sql('SELECT count(*)::int AS count FROM sophia.native_interactive_results WHERE project_id=$1', [w.projectId]))[0].count, 0)
      assert.equal((await sql('SELECT count(*)::int AS count FROM sophia.managed_explore_versions WHERE project_id=$1', [w.projectId]))[0].count, 0)
    })
  }

  async function revisionWorld(t, { feedbackText, parentHtml, briefHint }, control) {
    await applyRevision()
    const w = await world(t, { revision: true, control, briefHint })
    const root = await admit(w)
    script(w, parentHtml)
    const b1 = await run(w, root)
    assert.equal(b1.stage, 'draft_ready')
    const { feedback, version } = await saveRevisionFeedback(w, b1.result, feedbackText)
    const child = await admitRevision(w, root.receipt, b1.result, feedback, version)
    return { w, b1: b1.result, feedback, child, llmStart: w.llm.requests.length }
  }

  const knownFeedback = JSON.parse(behaviorContract).revisionRequest
  for (const fixture of [
    { name: 'known Finch feedback', feedbackText: knownFeedback, otherFeedback: lanternFeedback,
      briefHint: 'Synthetic Brief input: priority is readable onboard workflow.', parentHtml: html, revisionHtml,
      changeSummary: 'Require the chief engineer to explain before enabling shore assignment.' },
    { name: 'distinct LANTERN-47 feedback', feedbackText: lanternFeedback, otherFeedback: knownFeedback,
      briefHint: 'Synthetic Brief input: shore queue naming must use the operations label.',
      parentHtml: html.replace('MV Example Finch (fictional)', 'MV Harbor Finch (fictional)'),
      revisionHtml: revisionHtml.replace('MV Example Finch (fictional)', 'MV Harbor Finch (fictional)')
        .replace('<h2>Shore handover</h2>', '<h2>LANTERN-47</h2>'),
      changeSummary: 'Label the shore queue LANTERN-47 while retaining the approved role progression.' },
  ]) {
    test('publishes the installed Finch B2 from ' + fixture.name + ' and replays its lost acknowledgement', async (t) => {
      const { w, b1, feedback, child, llmStart } = await revisionWorld(t, fixture, (_w, entry, _send, trace) => {
        if (entry.path === revisionResultPath && trace.filter((item) => item.path === revisionResultPath).length === 1) return 'drop-ack'
      })
      scriptRevision(w, child.binding, revisionSubmission(fixture.revisionHtml, fixture.changeSummary))
      const b2 = await run(w, child)
      assert.equal(b2.stage, 'draft_ready', JSON.stringify({
        b2, runtime: w.runtime.stderr(), calls: w.llm.requests.length - llmStart,
        revision: w.proxy.trace.filter(({ path }) => path === revisionResultPath).map(({ status, reply }) => ({ status, reply })),
      }))
      await verifyRevision(t, w, b1, feedback, child.receipt, b2, llmStart, fixture)
      assert.deepEqual(await child.start(), child.receipt)
      assert.equal((await dispatchOnce(worker, { workerId: 'native-finch-exact-replay', batchSize: 50 }))
        .outcomes.filter(({ result }) => result === 'enqueued').length, 0)
      assert.equal(w.llm.requests.length, llmStart + 4)
      assert.equal(w.proxy.trace.filter(({ path }) => path === resultPath).length, 1)
    })
  }

  for (const sameResponseRead of [false, true]) {
    const scenario = sameResponseRead ? 'read and submit in the same response' : 'submit on the first response'
    test('refuses installed Finch B2 when the model would ' + scenario, async (t) => {
      const { w, b1, child, llmStart } = await revisionWorld(t, { feedbackText: lanternFeedback, parentHtml: html })
      const submit = revisionSubmission(revisionHtml, 'Premature scripted submission with the original fixture.')
      w.llm.script(sameResponseRead ? { toolCalls: [{ name: readInput, arguments: {} }, submit] } : { toolCall: submit })
      const b2 = await run(w, child)
      assert.equal(b2.stage, 'ended_without_result')
      assert.equal(w.proxy.trace.filter(({ path }) => path === revisionResultPath).length, 0)
      assert.equal(w.llm.requests.length, llmStart + 1)
      assert.ok(!JSON.stringify(w.llm.requests[llmStart].messages).includes(lanternFeedback))
      assert.deepEqual(await child.start(), child.receipt)
      assert.equal((await dispatchOnce(worker, { workerId: 'native-finch-refusal-exact-replay', batchSize: 50 }))
        .outcomes.filter(({ result }) => result === 'enqueued').length, 0)
      assert.equal(w.llm.requests.length, llmStart + 1)
      assert.equal((await send(w.project + '/explore/sessions/' + b1.sessionId)).versions.length, 1)
    })
  }

})
