import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildSignedApp } from '../../apps/api/src/app.ts'
import { createActorVerifier } from '../../apps/api/src/auth.ts'
import { sha, runtimeReceipt, dispatchEpisodeCreate } from './creative-flow-sourced-episode-research.mjs'

const { SignJWT } = createRequire(new URL('../../apps/api/package.json', import.meta.url))('jose')

const role = 'sophia-native-interactive-v1'
const route = 'native-interactive-v1'
const provider = 'fixture-interactive-local'
const model = 'fixture-no-egress'
const bundle = '@sophia/dsh-bundle@0.1.0'
const dsh = '0.2.0-rc.2'
const digest = (text) => 'sha256:' + sha(text)
const fixture = (name) =>
  readFileSync(
    new URL('../../apps/api/src/fixtures/finch-explore-source/' + name + '.fixture', import.meta.url),
    'utf8',
  )
const behaviorContract = fixture('behavior-contract.json')
const testVectors = fixture('test-vectors.json')
const htmlB = fixture('B1.html').replace('id="ack"', 'id="ack" data-component-id="vessel_response"')
const htmlA = '<!doctype html><main><button type="button" id="assign">Shore assigns first</button></main>'
const tools = digest('sophia.native-interactive-inputs.v1\ninteractive_read_input\ninteractive_submit_finch_b1')
const executor = sha('fictional episode native installation')
const preset = digest('fictional episode native preset')
const egress = digest('fictional episode provider boundary')
const sandbox = digest('fictional episode runtime isolation')
const routeDigest = digest(
  JSON.stringify(['sophia.native-interactive-route.v1', route, provider, model, null, 1024, 1, 0, 0, 2]),
)
const fingerprint = digest(
  ['sophia.native-interactive-profile.v1', preset, executor, routeDigest, tools, egress, sandbox, provider, model].join(
    '\n',
  ),
)

export function prototypePins(directionId) {
  return [
    'Finch B1 direction B ' + directionId,
    'Finch B1 behavior SHA-256 ' + sha(behaviorContract),
    'Finch B1 vectors SHA-256 ' + sha(testVectors),
  ]
}

async function provisionPrototype(world, brief, runtimeId, nativeId) {
  const { projectId, ownerId } = world.policy
  const budgetId = randomUUID()
  const grantId = randomUUID()
  await world.owner.query(
    `
    INSERT INTO sophia.native_interactive_budgets(id,project_id,payer_ref,provider_budget_ref,hard_limit_evidence_ref,cap_usd)
    VALUES($1,$2,'fixture:finch-payer','fixture:budget:'||$1::uuid,'fixture:limit:'||$1::uuid,0.6)
  `,
    [budgetId, projectId],
  )
  const grant = await world.owner.query(
    `
    INSERT INTO sophia.native_interactive_grants(id,project_id,budget_id,actor_id,resource_id,resource_revision,
     runtime_id,runtime_unit_id,project_grant_revision,project_approval_ref,payer_label,cap_usd,provider,model,
     bundle,dsh_version,executor_digest,preset_digest,route_digest,sandbox_digest,egress_digest,tool_digest,
     install_evidence_ref,egress_evidence_ref,expires_at)
    SELECT $1,$2,$3,$4,e.id,e.revision,r.id,r.runtime_unit_id,g.revision,g.approval_ref,'Fictional Finch',0.4,
     $7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'fixture:install:'||$1::uuid,'fixture:egress:'||$1::uuid,now()+interval '10 minutes'
    FROM sophia.runtime_instances r JOIN sophia.executor_resources e ON (e.project_id,e.id)=(r.project_id,r.resource_id)
    JOIN sophia.research_grants g ON g.project_id=r.project_id WHERE (r.project_id,r.id,e.id)=($2,$5,$6)
  `,
    [
      grantId,
      projectId,
      budgetId,
      ownerId,
      runtimeId,
      nativeId,
      provider,
      model,
      bundle,
      dsh,
      executor,
      preset,
      routeDigest,
      sandbox,
      egress,
      tools,
    ],
  )
  assert.equal(grant.rowCount, 1)
  const released = await world.owner.query(
    `
    INSERT INTO sophia.native_interactive_source_releases(project_id,grant_id,source_id,source_sha256,release_evidence_ref)
    SELECT project_id,$2,id,sha256,'fixture:brief-release:'||gen_random_uuid()
    FROM sophia.source_objects WHERE project_id=$1 AND id=ANY($3::uuid[])
  `,
    [projectId, grantId, brief.sources],
  )
  assert.equal(released.rowCount, brief.sources.length)
  return grantId
}

export async function prepareSourcedPrototype(t, world, brief) {
  const { projectId, ownerId } = world.policy
  const issuer = 'http://127.0.0.1:4142/auth/v1'
  const secret = randomBytes(32).toString('hex')
  const sign = (actor) =>
    new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(actor)
      .setAudience('authenticated')
      .setIssuer(issuer)
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode(secret))
  const app = buildSignedApp(
    {
      pool: world.api,
      conversations: true,
      sourcedExplore: true,
      nativeInteractive: true,
      managedExplore: true,
      managedExplorePreviewOrigin: 'https://finch-fictional.invalid',
      verifyActor: createActorVerifier({ issuer, audience: 'authenticated', secret }),
    },
    { projectId, actorId: ownerId, conversationId: world.conversationId },
  )
  t.after(() => app.close())
  const token = await sign(ownerId)
  const outsiderToken = await sign(randomUUID())
  const request = (url, payload, key = randomUUID(), bearer = token) =>
    app.inject({
      method: payload ? 'POST' : 'GET',
      url,
      headers: { authorization: 'Bearer ' + bearer, 'idempotency-key': key },
      ...(payload ? { payload } : {}),
    })
  const runtimeId = randomUUID()
  const nativeId = randomUUID()
  const capability = randomBytes(32).toString('base64url')
  const bridge = randomUUID()
  const unitId = 'fictional-sourced-prototype'
  // Enrollment is disposable infrastructure. All task writes below use signed application and runtime routes.
  await world.owner.query(
    `
   INSERT INTO sophia.executor_resources(project_id,id,owner_id,harness,label,repository_root,state)
   VALUES($1,$2,$3,'dsh','Fictional sourced Prototype','project-workspace','active')
  `,
    [projectId, nativeId, ownerId],
  )
  await world.owner.query(
    `
    INSERT INTO sophia.runtime_instances(project_id,id,resource_id,runtime_unit_id,token_sha256)
    VALUES($1,$2,$3,$4,decode($5,'hex'))
  `,
    [projectId, runtimeId, nativeId, unitId, sha(capability)],
  )
  const runtime = (path, payload) =>
    app.inject({
      method: payload ? 'POST' : 'GET',
      url: '/v1/runtime/' + path,
      headers: {
        authorization: 'Bearer ' + capability,
        'x-sophia-runtime-unit': unitId,
        'x-sophia-bridge-instance': bridge,
        'x-sophia-bridge-protocol': '1',
      },
      ...(payload ? { payload } : {}),
    })
  const hello = await runtime('hello', {
    roles: [{ id: role, route, presetDigest: fingerprint }],
    bundle,
    protocolVersion: 1,
    dshVersion: dsh,
  })
  assert.equal(hello.statusCode, 200, hello.body)
  assert.equal((await runtime('ready', { state: 'ready', reason: null, unrecovered: [] })).statusCode, 204)
  return { request, outsiderToken, runtime, grantId: await provisionPrototype(world, brief, runtimeId, nativeId) }
}

function providerCandidate({ command, session, context, input, directionId, report }) {
  // Deterministic output over the already scoped inputs. The API still validates and retains the actual package.
  assert.match(report, /shore assigns first/)
  assert.match(report, /vessel acknowledgement precedes shore assignment/)
  function direction(id, label, lane, other, first, next) {
    return {
      id,
      label,
      firstActor: first,
      nextStep: first,
      rationale: label,
      tradeoff: 'The other role waits.',
      steps: [
        { id: 'first', label: first, lane },
        { id: 'next', label: next, lane: other },
      ],
      edges: [{ from: 'first', to: 'next' }],
    }
  }
  const bytes = { sha256: sha(htmlB), text: htmlB }
  return {
    a: {
      direction: direction(
        randomUUID(),
        'Shore assigns first',
        'shore',
        'vessel',
        'Assign immediately',
        'Read assignment',
      ),
      entry: { text: htmlA, sha256: sha(htmlA) },
      changeSummary: 'Shore assigns first.',
    },
    b: {
      ...session,
      commandId: command.commandId,
      authorityEpoch: command.binding.authorityEpoch,
      runId: context.runId,
      submissionId: randomUUID(),
      briefSha256: context.brief.sha256,
      sourceDigest: context.brief.sourceDigest,
      selection: 'B',
      direction: direction(directionId, 'Vessel acknowledges first', 'vessel', 'shore', 'Acknowledge', 'Assign later'),
      profile: 'standalone-html-v1',
      componentIds: ['vessel_response'],
      source: bytes,
      export: bytes,
      behaviorContract,
      testVectors,
      changeSummary: 'Vessel acknowledgement comes before shore assignment.',
      acceptanceCriteria: ['Preserve the vessel acknowledgement gate.'],
      mockReplacements: [],
      limitations: ['Fictional simulation only.'],
    },
    research: input,
  }
}

export async function retainSourcedEpisodePair(world, native, run, input, publishedText, directionId) {
  await dispatchEpisodeCreate(world, 'fictional-sourced-prototype')
  const { session, command } = await runtimeReceipt(native.runtime, run.attemptId, route)
  const base = await native.runtime('native-interactive/context', session)
  assert.equal(base.statusCode, 200, base.body)
  const context = base.json()
  const sourced = await native.runtime('native-interactive/sourced-context', session)
  assert.equal(sourced.statusCode, 200, sourced.body)
  const { runId, briefSha256, sourceDigest, text: report, ...sources } = sourced.json()
  assert.deepEqual(sources, input)
  assert.deepEqual(
    [runId, briefSha256, sourceDigest, report],
    [run.id, context.brief.sha256, context.brief.sourceDigest, publishedText],
  )
  const payload = providerCandidate({ command, session, context, input, directionId, report })
  const saved = await native.runtime('native-interactive/sourced-result', payload)
  assert.equal(saved.statusCode, 200, saved.body)
  const replay = await native.runtime('native-interactive/sourced-result', payload)
  assert.equal(replay.statusCode, 200, replay.body)
  assert.deepEqual(replay.json(), saved.json())
  return saved.json().result
}
