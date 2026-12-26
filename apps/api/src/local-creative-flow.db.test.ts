import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { get } from 'node:http'
import { test } from 'node:test'
import { SignJWT } from 'jose'
import pg from 'pg'
import { parseConversationInputStarted, parseConversationStarted } from '@sophia/contracts/validate'
import { createTestDatabase, seedProject } from '@sophia/test-support'
import { viewerAuthority, viewerRole } from '../../../deploy/creative-flow-viewer/authority.ts'
import { assertLocalCreativeFlowDatabase } from './local-creative-flow.ts'
import { stockRefuses, withStockServer } from './stock-server.testing.ts'

const databaseUrl = process.env.SOPHIA_DISPOSABLE_DATABASE_URL
const endpoint = databaseUrl ? new URL(databaseUrl) : undefined
const tcpFixture =
  endpoint && !endpoint.searchParams.has('host') && ['127.0.0.1', 'localhost'].includes(endpoint.hostname)
const studio = 'http://127.0.0.1:4173'
const issuer = 'http://127.0.0.1:9999/auth/v1'
const secret = randomBytes(32).toString('base64url')
const disposable = { skip: tcpFixture ? false : 'needs disposable TCP loopback Postgres' }

const read = (url: string, headers?: Record<string, string>) =>
  fetch(url, { ...(headers ? { headers } : {}), signal: AbortSignal.timeout(5000) })

function statusWithHost(url: string, host: string): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    get(url, { headers: { host }, signal: AbortSignal.timeout(5000) }, (response) => {
      response.resume()
      resolve(response.statusCode)
    }).once('error', reject)
  })
}

function stockSettings(rawApiUrl: string) {
  const apiUrl = new URL(rawApiUrl)
  apiUrl.hostname = '127.0.0.1'
  if (!apiUrl.port) apiUrl.port = '5432'
  return {
    SOPHIA_API_DATABASE_URL: apiUrl.href,
    SOPHIA_CONVERSATIONS: 'on',
    SOPHIA_CONVERSATION_INPUT_ADDRESSING: 'on',
    SUPABASE_JWT_ISSUER: issuer,
    SUPABASE_JWT_SECRET: secret,
    STUDIO_ORIGINS: studio,
    SOPHIA_MANAGED_EXPLORE_PREVIEW_ORIGIN: 'https://localhost:4174',
  }
}

function finchSettings(rawApiUrl: string) {
  return {
    ...stockSettings(rawApiUrl),
    SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-v1',
    SOPHIA_MANAGED_EXPLORE: 'on',
    SOPHIA_FOUNDER_BUILD_HANDOFF: 'on',
  }
}

function token(actor: string, signer = issuer): Promise<string> {
  return new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(signer)
    .setAudience('authenticated')
    .setSubject(actor)
    .setExpirationTime('5m')
    .sign(Buffer.from(secret))
}

test(
  'the stock Finch server uses signed members, addressed SQL, and scoped simulation preflights',
  disposable,
  async (t) => {
    const database = await createTestDatabase(undefined, { assembler: false })
    t.after(() => database.drop())
    const admin = randomUUID()
    const { projectId } = await seedProject(database.ownerUrl, { title: 'Fictional Finch', admin })
    const owner = new pg.Client({ connectionString: database.ownerUrl })
    await owner.connect()
    try {
      await owner.query("SELECT sophia.set_conversation_settings($1, 'enabled', 'Fictional Finch')", [projectId])
    } finally {
      await owner.end()
    }
    const settings = stockSettings(database.apiUrl)
    const authorization = 'Bearer ' + (await token(admin))
    const resourcePath = '/api/v1/projects/' + projectId + '/creative-flow-resources'
    const nativePath = '/api/v1/projects/' + projectId + '/native-interactive-runs/preflight'
    const preflight = (base: string, origin = studio) =>
      fetch(base + resourcePath, {
        method: 'OPTIONS',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'authorization,x-sophia-simulation-selection',
        },
        signal: AbortSignal.timeout(5000),
      })

    await withStockServer(settings, async (base) => {
      assert.equal((await read(base + resourcePath, { authorization })).status, 404)
      assert.doesNotMatch(
        (await preflight(base)).headers.get('access-control-allow-headers') ?? '',
        /simulation-selection/,
      )
    })

    await withStockServer(finchSettings(database.apiUrl), async (base) => {
      assert.equal((await read(base + '/ready')).status, 200)
      assert.equal(await statusWithHost(base + '/health', 'nonlocal.invalid'), 403)

      const allowed = await preflight(base)
      assert.equal(allowed.status, 204)
      assert.equal(allowed.headers.get('access-control-allow-origin'), studio)
      assert.match(allowed.headers.get('access-control-allow-headers') ?? '', /x-sophia-simulation-selection/)
      assert.equal((await preflight(base, 'https://outsider.invalid')).headers.get('access-control-allow-origin'), null)

      assert.equal((await read(base + resourcePath)).status, 401)
      const wrongIssuer = 'Bearer ' + (await token(admin, 'http://127.0.0.1:9998/auth/v1'))
      assert.equal((await read(base + resourcePath, { authorization: wrongIssuer })).status, 401)
      const outsider = 'Bearer ' + (await token(randomUUID()))
      assert.equal((await read(base + resourcePath, { authorization: outsider })).status, 404)
      const resources = await read(base + resourcePath, { authorization })
      assert.equal(resources.status, 200)
      const view = (await resources.json()) as Record<string, unknown>
      assert.deepEqual(
        [view.mode, view.projectId, view.connectedResourceId, view.resources],
        ['simulation', projectId, null, []],
      )

      const addressed = await fetch(base + '/api/v1/projects/' + projectId + '/conversation-inputs/addressed', {
        method: 'POST',
        headers: { authorization, 'content-type': 'application/json', 'idempotency-key': randomUUID() },
        body: JSON.stringify({
          interactionContract: 'automatic_v1',
          addressingVersion: 1,
          title: 'Fictional Finch Work',
          text: 'Keep the Finch scope for the team.',
          mentions: [],
        }),
        signal: AbortSignal.timeout(5000),
      })
      assert.equal(addressed.status, 202)
      const started = parseConversationInputStarted(await addressed.json())
      const asked = await fetch(base + '/api/v1/conversations/' + started.conversation.id + '/messages', {
        method: 'POST',
        headers: { authorization, 'content-type': 'application/json', 'idempotency-key': randomUUID() },
        body: JSON.stringify({ text: 'What follows the Finch acknowledgment?', askSophia: true }),
        signal: AbortSignal.timeout(5000),
      })
      assert.equal(asked.status, 409)
      assert.match(await asked.text(), /Check the simulated binding before sending/)
      const reopened = await read(base + '/api/v1/conversations/' + started.conversation.id + '/messages', {
        authorization,
      })
      assert.equal(reopened.status, 200)
      assert.match(await reopened.text(), /Keep the Finch scope for the team/)
      const nativePreflight = await read(base + nativePath, { authorization })
      assert.equal(nativePreflight.status, 200)
      assert.deepEqual(await nativePreflight.json(), { state: 'unavailable' })
    })
  },
)

test('native-only Finch composes signed Research and sourced Explore on exact 0203', disposable, async (t) => {
  const db = await createTestDatabase(undefined, { throughMigration: '0203', assembler: false })
  const owner = new pg.Client(db.ownerUrl)
  t.after(async () => {
    await owner.end()
    await db.drop()
  })
  await owner.connect()
  const admin = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { title: 'Fictional Finch', admin })
  const authorization = 'Bearer ' + (await token(admin))
  const root = '/api/v1/projects/' + projectId
  const resourcePath = root + '/creative-flow-resources'
  const eligibilityPath = root + '/native-interactive-runs/sourced-eligibility'
  const researchPath = '/api/v1/conversations/' + randomUUID() + '/research'
  const flags = {
    SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH: 'on',
    SOPHIA_SOURCED_EXPLORE: 'on',
    SOPHIA_MANAGED_EXPLORE: 'on',
  }
  const post = (base: string, path: string, body: object) =>
    fetch(base + path, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json', 'idempotency-key': randomUUID() },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    })

  await stockRefuses(
    { ...finchSettings(db.apiUrl), ...flags },
    /Live Creative Flow Research requires conversations and a separate composition from simulation/,
  )

  await withStockServer(
    { ...stockSettings(db.apiUrl), ...flags, SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-native-v1' },
    async (base) => {
      assert.equal((await read(base + '/ready')).status, 200)
      assert.equal(await statusWithHost(base + '/health', 'nonlocal.invalid'), 403)
      assert.equal((await read(base + resourcePath, { authorization })).status, 404)
      assert.equal((await post(base, researchPath, {})).status, 404)
      const qualifiedResearch = await post(base, researchPath + '/qualified', {
        briefDecisionId: randomUUID(),
        question: 'Where can fictional Finch shore staff assign first?',
      })
      assert.equal(qualifiedResearch.status, 403)
      const eligibility = await post(base, eligibilityPath, {
        grantId: randomUUID(),
        sourcedInput: {
          versionId: randomUUID(),
          sourceId: randomUUID(),
          sha256: 'a'.repeat(64),
          citationA: randomUUID(),
          citationB: randomUUID(),
        },
      })
      assert.equal(eligibility.status, 200)
      assert.deepEqual(await eligibility.json(), { eligible: false })

      const preflight = await fetch(base + resourcePath, {
        method: 'OPTIONS',
        headers: {
          origin: studio,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'authorization,x-sophia-simulation-selection',
        },
        signal: AbortSignal.timeout(5000),
      })
      assert.equal(preflight.status, 204)
      assert.equal(preflight.headers.get('access-control-allow-origin'), studio)
      assert.doesNotMatch(preflight.headers.get('access-control-allow-headers') ?? '', /simulation-selection/)

      await readinessHolds(
        base,
        owner,
        'ALTER FUNCTION sophia.read_native_interactive_preflight(uuid,boolean) STABLE',
        'ALTER FUNCTION sophia.read_native_interactive_preflight(uuid,boolean) VOLATILE',
      )
    },
  )
})

test('hosted Prototype cannot activate on 0204 and default signed starts remain held', disposable, async (t) => {
  const db = await createTestDatabase(undefined, { throughMigration: '0204', assembler: false })
  const owner = new pg.Client(db.ownerUrl)
  t.after(async () => {
    await owner.end()
    await db.drop()
  })
  await owner.connect()
  const admin = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { title: 'Fictional Finch', admin })
  const root = '/api/v1/projects/' + projectId
  const b1 = root + '/native-interactive-runs'
  const b2 = root + '/explore/sessions/' + randomUUID() + '/versions/' + randomUUID() + '/revisions'
  const env = {
    ...stockSettings(db.apiUrl),
    NODE_ENV: 'production',
    SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH: 'on',
    SOPHIA_SOURCED_EXPLORE: 'on',
    SOPHIA_MANAGED_EXPLORE: 'on',
    SOPHIA_MANAGED_EXPLORE_PREVIEW_TRANSPORT: 'fixed-v1',
  }
  const held = /SOPHIA_CREATIVE_FLOW_LIVE_PROTOTYPE: prototype_host_unqualified/
  await stockRefuses({ SOPHIA_CREATIVE_FLOW_LIVE_PROTOTYPE: 'on' }, held)
  await stockRefuses({ ...env, SOPHIA_CREATIVE_FLOW_LIVE_PROTOTYPE: 'on' }, held)
  await stockRefuses(
    { ...env, SOPHIA_CREATIVE_FLOW_LIVE_PROTOTYPE: '1' },
    /SOPHIA_CREATIVE_FLOW_LIVE_PROTOTYPE is on, off or unset/,
  )

  const authorization = 'Bearer ' + (await token(admin))
  await owner.query("SELECT sophia.set_conversation_settings($1, 'enabled', 'Fictional Finch Work')", [projectId])
  let conversationId: string | undefined
  await withStockServer(stockSettings(db.apiUrl), async (base) => {
    const opened = await fetch(base + root + '/conversations', {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json', 'idempotency-key': randomUUID() },
      body: JSON.stringify({ title: 'Fictional Finch Work', text: 'Keep an ordinary Team note.', askSophia: false }),
      signal: AbortSignal.timeout(5000),
    })
    assert.equal(opened.status, 202)
    conversationId = parseConversationStarted(await opened.json()).conversation.id
  })
  assert.ok(conversationId)
  const pilot = {
    ...env,
    SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID: admin,
    SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID: projectId,
    SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID: conversationId,
  }
  const binding = {
    missionRevision: 1,
    decisionId: randomUUID(),
    decisionRevision: 1,
    grantId: randomUUID(),
    termsId: 'a'.repeat(64),
  }
  const sourcedInput = {
    versionId: randomUUID(),
    sourceId: randomUUID(),
    sha256: 'b'.repeat(64),
    citationA: randomUUID(),
    citationB: randomUUID(),
  }
  const counts = async () =>
    (
      await owner.query<{ runs: string; commands: string; outbox: string }>(
        `SELECT (SELECT count(*) FROM sophia.native_interactive_runs WHERE project_id=$1) AS runs,
      (SELECT count(*) FROM sophia.runtime_commands WHERE project_id=$1) AS commands,
      (SELECT count(*) FROM sophia.outbox WHERE project_id=$1) AS outbox`,
        [projectId],
      )
    ).rows
  const before = await counts()

  await withStockServer({ ...pilot, SOPHIA_CREATIVE_FLOW_LIVE_PROTOTYPE: 'off' }, async (base) => {
    const post = (path: string, body: object) =>
      fetch(base + path, {
        method: 'POST',
        headers: { authorization, 'content-type': 'application/json', 'idempotency-key': randomUUID() },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      })
    assert.equal((await read(base + '/ready')).status, 200)
    assert.equal((await read(base + b1 + '/preflight')).status, 401)
    const preflight = await read(base + b1 + '/preflight', { authorization })
    assert.equal(preflight.status, 200)
    assert.deepEqual(await preflight.json(), { state: 'unavailable' })
    assert.equal((await post(b1 + '/sourced-eligibility', { grantId: binding.grantId, sourcedInput })).status, 404)

    const starts = [
      [b1, binding, 'Native interactive admission is unavailable'],
      [b1, { ...binding, sourcedInput }, 'Sourced Explore admission is unavailable.'],
      [
        b2,
        {
          ...binding,
          feedbackId: randomUUID(),
          expectedLineageRevision: 1,
          manifestSha256: 'c'.repeat(64),
          entrySha256: 'd'.repeat(64),
          bindingSha256: 'e'.repeat(64),
        },
        'Native revision admission is unavailable',
      ],
    ] as const
    for (const [path, body, message] of starts) {
      const response = await post(path, body)
      assert.equal(response.status, 503)
      const refusal = (await response.json()) as { code: string; message: string }
      assert.deepEqual([refusal.code, refusal.message], ['unavailable', message])
    }
  })
  assert.deepEqual(await counts(), before)
})

const before0193 = [
  '0190_creative_flow_simulated_work_ask.sql',
  '0191_creative_flow_combined_work.sql',
  '0192_creative_flow_authority_after_wait.sql',
]

const after0193 = [
  '0194_creative_flow_live_funding.sql',
  '0195_creative_flow_live_work.sql',
  '0196_sourced_explore_pair.sql',
  '0197_creative_flow_live_research_preflight.sql',
  '0198_creative_flow_live_ask_completion.sql',
  '0199_sourced_explore_preview.sql',
] as const
const fundedResearch = '0200_creative_flow_funded_research.sql'
const catalogRefusal = /complete 0193 or 0200 Creative Flow catalog/

async function applyFinchMigration(owner: pg.Client, name: string) {
  await owner.query(await readFile(new URL('../../../db/migrations/' + name, import.meta.url), 'utf8'))
}

async function routineDefinition(owner: pg.Client, signature: string) {
  const { rows } = await owner.query<{ definition: string }>(
    'SELECT pg_get_functiondef($1::regprocedure) AS definition',
    [signature],
  )
  assert.ok(rows[0]?.definition)
  return rows[0].definition
}

async function readinessHolds(base: string, owner: pg.Client, change: string, restore: string): Promise<void> {
  await owner.query(change)
  try {
    assert.equal((await read(base + '/ready')).status, 503)
  } finally {
    await owner.query(restore)
  }
  assert.equal((await read(base + '/ready')).status, 200)
}

test('only signed native Finch stays ready with the dedicated 0204 Research sender pair', disposable, async (t) => {
  const db = await createTestDatabase(undefined, { throughMigration: '0204', assembler: false })
  const owner = new pg.Client(db.ownerUrl)
  t.after(async () => {
    await owner.end()
    await db.drop()
  })
  await owner.connect()

  const sender = 'finch_native_sender_' + randomBytes(6).toString('hex')
  const claim = 'sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)'
  const receipt = 'sophia.record_creative_flow_research_metered_response(uuid,jsonb)'
  const otherRoutine = 'sophia.conversation_delivery_ineligible(sophia.outbox)'
  const grant = (routine: string) => `GRANT EXECUTE ON FUNCTION ${routine} TO ${sender}`
  const revoke = (routine: string) => `REVOKE EXECUTE ON FUNCTION ${routine} FROM ${sender}`
  const env = {
    ...stockSettings(db.apiUrl),
    SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-native-v1',
    SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH: 'on',
    SOPHIA_SOURCED_EXPLORE: 'on',
    SOPHIA_MANAGED_EXPLORE: 'on',
  }

  await owner.query(`CREATE ROLE ${sender} LOGIN`)
  try {
    await owner.query(`GRANT USAGE ON SCHEMA sophia TO ${sender}`)
    await owner.query(grant(claim))
    await stockRefuses(env, /requires the exact metered Research catalog/)
    await owner.query(grant(receipt))
    await stockRefuses(finchSettings(db.apiUrl), catalogRefusal)
    await stockRefuses({ ...env, SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH: 'off' }, catalogRefusal)
    await stockRefuses({ ...env, SOPHIA_SOURCED_EXPLORE: 'off' }, catalogRefusal)

    await withStockServer(env, async (base) => {
      assert.equal((await read(base + '/ready')).status, 200)
      for (const [change, restore] of [
        [revoke(receipt), grant(receipt)],
        [`ALTER FUNCTION ${receipt} SET statement_timeout=1000`, `ALTER FUNCTION ${receipt} RESET statement_timeout`],
        [
          grant(receipt) + ' WITH GRANT OPTION',
          `REVOKE GRANT OPTION FOR EXECUTE ON FUNCTION ${receipt} FROM ${sender}`,
        ],
        [grant(otherRoutine), revoke(otherRoutine)],
        [`GRANT ${sender} TO sophia_api WITH INHERIT FALSE`, `REVOKE ${sender} FROM sophia_api`],
      ] as const) {
        await readinessHolds(base, owner, change, restore)
      }
      await owner.query(revoke(claim + ', ' + receipt))
      assert.equal((await read(base + '/ready')).status, 200)
    })
  } finally {
    await owner.query(`DROP OWNED BY ${sender}`)
    await owner.query(`DROP ROLE ${sender}`)
  }
})

const grantExecute = (routines: string, role: string) => `GRANT EXECUTE ON FUNCTION ${routines} TO ${role}`
const revokeExecute = (routines: string, role: string) => `REVOKE EXECUTE ON FUNCTION ${routines} FROM ${role}`

test('signed native Finch qualifies exact 0205 with the four restricted operator logins', disposable, async (t) => {
  const db = await createTestDatabase(undefined, { throughMigration: '0205', assembler: false })
  const owner = new pg.Client(db.ownerUrl)
  const logins: { role: string; pool: pg.Pool }[] = []
  t.after(async () => {
    for (const { role, pool } of logins) {
      await pool.end()
      await owner.query(`DROP OWNED BY ${role}`)
      await owner.query(`DROP ROLE ${role}`)
    }
    await owner.end()
    await db.drop()
  })
  await owner.connect()

  const sender = 'sophia_creative_flow_finch_sender'
  const research = 'sophia_creative_flow_research_sender'
  const ask = 'sophia_creative_flow_ask_sender'
  const resolver = 'sophia.resolve_managed_explore_preview(text)'
  const served = 'sophia.mark_managed_explore_preview_served(text)'
  const claim = 'sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb)'
  const authorize = 'sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)'
  const receipt = 'sophia.record_creative_flow_finch_outcome(uuid,jsonb)'
  const researchPair =
    'sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb), sophia.record_creative_flow_research_metered_response(uuid,jsonb)'
  const askRoutines = [
    'sophia.read_creative_flow_live_ask_authorization(uuid,uuid,text)',
    'sophia.claim_creative_flow_live_ask(uuid,uuid,text)',
    'sophia.authorize_creative_flow_live_ask_send(uuid,uuid,text,uuid)',
    'sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)',
  ].join(', ')
  const env = {
    ...stockSettings(db.apiUrl),
    SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-native-v1',
    SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH: 'on',
    SOPHIA_SOURCED_EXPLORE: 'on',
    SOPHIA_MANAGED_EXPLORE: 'on',
  }
  const denied = /exact 0205 Finch metering profile/

  for (const role of [viewerRole, sender, research, ask]) {
    const password = randomBytes(24).toString('hex')
    await owner.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOINHERIT`)
    const url = new URL(db.ownerUrl)
    url.username = role
    url.password = password
    logins.push({ role, pool: new pg.Pool({ connectionString: url.href }) })
    await owner.query(`GRANT USAGE ON SCHEMA sophia TO ${role}`)
  }
  await owner.query(grantExecute(researchPair, research))
  await owner.query(grantExecute(askRoutines, ask))
  await owner.query(grantExecute(resolver, viewerRole))
  await stockRefuses(env, denied)
  await owner.query(grantExecute(served, viewerRole))
  const viewer = logins[0]?.pool
  assert.ok(viewer)
  await viewerAuthority(viewer).check()

  await owner.query(grantExecute(claim + ', ' + authorize, sender))
  await stockRefuses(env, denied)
  await owner.query(grantExecute(receipt, sender))
  const privateSender = logins[1]?.pool
  assert.ok(privateSender)
  const { rows } = await privateSender.query<{ granted: boolean }>(
    "SELECT bool_and(has_function_privilege(signature, 'EXECUTE') AND NOT has_function_privilege(signature, 'EXECUTE WITH GRANT OPTION')) AS granted FROM unnest($1::text[]) signature",
    [[claim, authorize, receipt]],
  )
  assert.equal(rows[0]?.granted, true)
  await stockRefuses(finchSettings(db.apiUrl), denied)
  await stockRefuses({ ...env, SOPHIA_SOURCED_EXPLORE: 'off' }, denied)
  await stockRefuses({ ...env, SOPHIA_CREATIVE_FLOW_LIVE_PROTOTYPE: 'on' }, /prototype_host_unqualified/)

  await owner.query('CREATE TABLE sophia.finch_acl_fixture (id uuid)')
  await withStockServer(env, async (base) => {
    assert.equal((await read(base + '/ready')).status, 200)
    if ((await owner.query("SELECT current_setting('server_version_num') AS version")).rows[0]?.version === '170006') {
      await readinessHolds(
        base,
        owner,
        `GRANT pg_maintain TO ${sender} WITH INHERIT TRUE`,
        `REVOKE pg_maintain FROM ${sender}`,
      )
    }
    for (const [change, restore] of [
      [revokeExecute(served, viewerRole), grantExecute(served, viewerRole)],
      [revokeExecute(receipt, sender), grantExecute(receipt, sender)],
      [
        grantExecute(receipt, sender) + ' WITH GRANT OPTION',
        `REVOKE GRANT OPTION FOR EXECUTE ON FUNCTION ${receipt} FROM ${sender}`,
      ],
      [grantExecute(claim, 'sophia_api'), revokeExecute(claim, 'sophia_api')],
      [grantExecute(receipt, 'sophia_worker'), revokeExecute(receipt, 'sophia_worker')],
      [grantExecute(resolver, 'PUBLIC'), revokeExecute(resolver, 'PUBLIC')],
      [
        `GRANT SELECT ON sophia.finch_acl_fixture TO ${viewerRole}`,
        `REVOKE SELECT ON sophia.finch_acl_fixture FROM ${viewerRole}`,
      ],
      [`GRANT ${sender} TO sophia_api WITH INHERIT FALSE`, `REVOKE ${sender} FROM sophia_api`],
      [
        `ALTER ROLE ${sender} RENAME TO unauthorized_finch_0205_sender`,
        `ALTER ROLE unauthorized_finch_0205_sender RENAME TO ${sender}`,
      ],
      [`ALTER ROLE ${ask} CONNECTION LIMIT 0`, `ALTER ROLE ${ask} CONNECTION LIMIT -1`],
      [`ALTER ROLE ${research} SET sophia.actor_id='fictional'`, `ALTER ROLE ${research} RESET sophia.actor_id`],
      [`ALTER FUNCTION ${receipt} SET statement_timeout=1000`, `ALTER FUNCTION ${receipt} RESET statement_timeout`],
    ] as const)
      await readinessHolds(base, owner, change, restore)

    await owner.query(revokeExecute(resolver + ', ' + served, viewerRole))
    await owner.query(revokeExecute([claim, authorize, receipt].join(', '), sender))
    await owner.query(revokeExecute(researchPair, research))
    await owner.query(revokeExecute(askRoutines, ask))
    assert.equal((await read(base + '/ready')).status, 200)
  })
})

test('signed local Finch on 17.6 rejects catalog drift and maintenance authority', disposable, async (t) => {
  const db = await createTestDatabase(undefined, { throughMigration: '0193', assembler: false })
  const owner = new pg.Client(db.ownerUrl)
  const api = new pg.Pool({ connectionString: db.apiUrl })
  t.after(async () => {
    await api.end()
    await owner.end()
    await db.drop()
  })
  await owner.connect()
  if ((await owner.query("SELECT current_setting('server_version_num') AS version")).rows[0]?.version !== '170006') {
    return t.skip('requires PostgreSQL 17.6')
  }
  const env = {
    ...stockSettings(db.apiUrl),
    SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-pilot-v1',
    SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID: randomUUID(),
    SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID: randomUUID(),
    SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID: randomUUID(),
  }
  const relation = 'sophia.creative_flow_operations'
  const maintains = async () => {
    const { rows } = await api.query<{ allowed: boolean }>("SELECT has_table_privilege($1, 'MAINTAIN') AS allowed", [
      relation,
    ])
    return rows[0]?.allowed
  }
  const intermediary = 'finch_maintenance_fixture_' + randomBytes(6).toString('hex')
  await owner.query(`CREATE ROLE ${intermediary} NOLOGIN`)
  try {
    await withStockServer(env, async (base) => {
      assert.equal((await read(base + '/ready')).status, 200)
      assert.equal(await maintains(), false)
      for (const [change, restore] of [
        [`GRANT MAINTAIN ON ${relation} TO sophia_api`, `REVOKE MAINTAIN ON ${relation} FROM sophia_api`],
        ['GRANT pg_maintain TO sophia_api WITH INHERIT TRUE', 'REVOKE pg_maintain FROM sophia_api'],
        [
          `GRANT pg_maintain TO ${intermediary} WITH INHERIT TRUE; GRANT ${intermediary} TO sophia_api WITH INHERIT TRUE`,
          `REVOKE ${intermediary} FROM sophia_api; REVOKE pg_maintain FROM ${intermediary}`,
        ],
      ] as const) {
        await owner.query(change)
        try {
          assert.equal(await maintains(), true)
          assert.equal((await read(base + '/ready')).status, 503)
        } finally {
          await owner.query(restore)
        }
        assert.equal(await maintains(), false)
        assert.equal((await read(base + '/ready')).status, 200)
      }
      for (const migration of after0193) {
        await applyFinchMigration(owner, migration)
        assert.equal((await read(base + '/ready')).status, 503, migration)
      }
      const profiles = (await readdir(new URL('../../../db/migrations/', import.meta.url)))
        .filter((name) => /^020[0-5]_.*\.sql$/.test(name))
        .toSorted()
      assert.equal(profiles.length, 6)
      for (const migration of profiles) {
        await applyFinchMigration(owner, migration)
        assert.equal((await read(base + '/ready')).status, 200, migration)
      }
      // A dropped column retains its slot, which would shift attnum for later migrations.
      await readinessHolds(
        base,
        owner,
        `ALTER TABLE ${relation} ADD COLUMN unexpected_finch_column boolean`,
        `ALTER TABLE ${relation} DROP COLUMN unexpected_finch_column`,
      )
    })
  } finally {
    await owner.query(`DROP ROLE ${intermediary}`)
  }
})

test('Finch listens on exact 0193 and 0200 catalogs and holds every intermediate', disposable, async (t) => {
  const db = await createTestDatabase(undefined, { throughMigration: '0189', assembler: false })
  const env = finchSettings(db.apiUrl)
  const apiPool = new pg.Pool({ connectionString: env.SOPHIA_API_DATABASE_URL })
  const owner = new pg.Client({ connectionString: db.ownerUrl })
  t.after(async () => {
    await apiPool.end()
    await owner.end()
    await db.drop()
  })
  await owner.connect()

  await withStockServer(stockSettings(db.apiUrl), async (base) => {
    assert.equal((await read(base + '/ready')).status, 200)
  })
  await assert.rejects(assertLocalCreativeFlowDatabase(apiPool), catalogRefusal)
  for (const migration of before0193) {
    await applyFinchMigration(owner, migration)
    await assert.rejects(assertLocalCreativeFlowDatabase(apiPool), catalogRefusal, migration)
  }
  await stockRefuses(env, catalogRefusal)
  await applyFinchMigration(owner, '0193_creative_flow_execution_postwrite_fence.sql')
  const claim = 'sophia.claim_creative_flow(uuid,uuid,text)'
  const historicClaim = await routineDefinition(owner, claim)
  await withStockServer(env, async (base) => {
    assert.equal((await read(base + '/ready')).status, 200)
    const trigger = 'TRIGGER creative_flow_simulation_dispatch'
    const relation = 'ALTER TABLE sophia.conversation_dispatch_provenance'
    await readinessHolds(base, owner, relation + ' DISABLE ' + trigger, relation + ' ENABLE ' + trigger)
    const overload = 'ALTER FUNCTION sophia.prepare_knowledge_only_work(uuid,text) RENAME TO '
    await readinessHolds(
      base,
      owner,
      overload + 'hidden_combined_work',
      'ALTER FUNCTION sophia.hidden_combined_work(uuid,text) RENAME TO prepare_knowledge_only_work',
    )
    const ask = 'EXECUTE ON FUNCTION sophia.send_creative_flow_simulated_ask(uuid,text,text,text,text)'
    await readinessHolds(base, owner, 'REVOKE ' + ask + ' FROM sophia_api', 'GRANT ' + ask + ' TO sophia_api')
    await readinessHolds(
      base,
      owner,
      'CREATE TABLE sophia.creative_flow_live_payer (id uuid)',
      'DROP TABLE sophia.creative_flow_live_payer',
    )
  })

  for (const migration of after0193) {
    await applyFinchMigration(owner, migration)
    await assert.rejects(assertLocalCreativeFlowDatabase(apiPool), catalogRefusal, migration)
  }
  await stockRefuses(env, catalogRefusal)
  await applyFinchMigration(owner, fundedResearch)
  await stockRefuses({ ...env, SOPHIA_CREATIVE_FLOW_LIVE_WORK: 'on' }, /separate composition from simulation/)
  const fundedClaim = await routineDefinition(owner, claim)
  assert.notEqual(fundedClaim, historicClaim)
  await withStockServer(env, async (base) => {
    assert.equal((await read(base + '/ready')).status, 200)
    await readinessHolds(base, owner, historicClaim, fundedClaim)
    const privateCore = 'EXECUTE ON FUNCTION sophia.creative_flow_claim_core(uuid,uuid,text,boolean)'
    await readinessHolds(base, owner, 'GRANT ' + privateCore + ' TO PUBLIC', 'REVOKE ' + privateCore + ' FROM PUBLIC')
    const liveSelection = 'EXECUTE ON FUNCTION sophia.read_creative_flow_live_resource_selection(uuid)'
    await readinessHolds(
      base,
      owner,
      'REVOKE ' + liveSelection + ' FROM sophia_api',
      'GRANT ' + liveSelection + ' TO sophia_api',
    )
    const researchScope = 'ALTER FUNCTION sophia.creative_flow_live_research_scope(uuid,uuid)'
    await readinessHolds(base, owner, researchScope + ' STABLE', researchScope + ' VOLATILE')
    const operations = 'ALTER TABLE sophia.creative_flow_operations'
    await readinessHolds(
      base,
      owner,
      operations + ' ADD COLUMN unreviewed boolean',
      operations + ' DROP COLUMN unreviewed',
    )
    const reviews = 'ALTER TABLE sophia.creative_flow_live_research_reviews'
    const immutable = ' TRIGGER creative_flow_live_research_review_immutable'
    await readinessHolds(base, owner, reviews + ' DISABLE' + immutable, reviews + ' ENABLE' + immutable)
    const reviewColumn = 'SELECT (project_id) ON sophia.creative_flow_live_research_reviews'
    await readinessHolds(
      base,
      owner,
      'GRANT ' + reviewColumn + ' TO sophia_api',
      'REVOKE ' + reviewColumn + ' FROM sophia_api',
    )
    await readinessHolds(base, owner, reviews + ' DISABLE ROW LEVEL SECURITY', reviews + ' ENABLE ROW LEVEL SECURITY')
  })
})

test('Finch rejects mixed database authority and the ambient media bridge hash', disposable, async (t) => {
  const db = await createTestDatabase(undefined, { assembler: false })
  const env = finchSettings(db.apiUrl)
  const owner = new pg.Client({ connectionString: db.ownerUrl })
  const intermediary = 'finch_api_test_' + randomBytes(6).toString('hex')
  t.after(async () => {
    await owner.query('DROP ROLE IF EXISTS ' + intermediary)
    await owner.end()
    await db.drop()
  })
  await owner.connect()
  assert.match(db.apiRole, /^sophia_api_t_[a-z0-9]+$/)

  await stockRefuses({ ...env, SOPHIA_MEDIA_BRIDGE_TOKEN_SHA256: 'f'.repeat(64) }, /MEDIA_BRIDGE_TOKEN_SHA256/)
  await owner.query('GRANT sophia_worker TO ' + db.apiRole)
  try {
    await stockRefuses(env, /API-only database login/)
  } finally {
    await owner.query('REVOKE sophia_worker FROM ' + db.apiRole)
  }
  await owner.query('CREATE ROLE ' + intermediary + ' NOLOGIN')
  await owner.query('GRANT sophia_conversation_assembler TO ' + intermediary)
  await withStockServer(env, async (base) => {
    assert.equal((await read(base + '/ready')).status, 200)
    await readinessHolds(
      base,
      owner,
      'GRANT ' + intermediary + ' TO ' + db.apiRole,
      'REVOKE ' + intermediary + ' FROM ' + db.apiRole,
    )
    const workerCall = 'EXECUTE ON FUNCTION sophia.dispatch_runtime_outbox(uuid,uuid,uuid)'
    await readinessHolds(
      base,
      owner,
      'GRANT ' + workerCall + ' TO ' + db.apiRole,
      'REVOKE ' + workerCall + ' FROM ' + db.apiRole,
    )
  })
})

test('stock signed Finch startup and readiness require the complete 0208 Research successor', disposable, async (t) => {
  const db = await createTestDatabase(undefined, { throughMigration: '0206', assembler: false })
  const owner = new pg.Client(db.ownerUrl)
  t.after(async () => {
    await owner.end()
    await db.drop()
  })
  await owner.connect()
  await owner.query('SET search_path=pg_catalog')
  const actorId = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { title: 'Fictional Finch', admin: actorId })
  await owner.query("SELECT sophia.set_conversation_settings($1, 'enabled', 'Fictional Finch Work')", [projectId])
  const authorization = 'Bearer ' + (await token(actorId))
  const projectPath = '/api/v1/projects/' + projectId
  let conversationId: string | undefined
  await withStockServer(stockSettings(db.apiUrl), async (base) => {
    const opened = await fetch(base + projectPath + '/conversations', {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json', 'idempotency-key': randomUUID() },
      body: JSON.stringify({ title: 'Fictional Finch Work', text: 'Keep an ordinary Team note.', askSophia: false }),
      signal: AbortSignal.timeout(5000),
    })
    assert.equal(opened.status, 202)
    conversationId = parseConversationStarted(await opened.json()).conversation.id
  })
  assert.ok(conversationId)
  const env = {
    ...stockSettings(db.apiUrl),
    SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH: 'on',
    SOPHIA_SOURCED_EXPLORE: 'on',
    SOPHIA_MANAGED_EXPLORE: 'on',
  }
  const local = { ...env, SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-native-v1' }
  const pilot = {
    ...env,
    SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID: actorId,
    SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID: projectId,
    SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID: conversationId,
  }
  const poll = 'sophia.runtime_poll(bytea,text,text,bigint,integer)'
  const recover = 'sophia.creative_flow_research_authorized(sophia.creative_flow_research_runs,boolean)'
  const writer = 'sophia.start_qualified_work_research(uuid,uuid,text,text)'
  async function definition(signature: string): Promise<string> {
    const { rows } = await owner.query<{ body: string }>('SELECT pg_get_functiondef($1::regprocedure) AS body', [
      signature,
    ])
    assert.ok(rows[0]?.body)
    return rows[0].body
  }

  const legacyPoll = await definition(poll)
  const legacyWriter = await definition(writer)
  await withStockServer(local, async (base) => assert.equal((await read(base + '/ready')).status, 200))
  const recovery = await readFile('db/migrations/0207_creative_flow_research_receipt_recovery.sql', 'utf8')
  const ordering = await readFile('db/migrations/0208_runtime_poll_lock_order.sql', 'utf8')
  const refuse = /requires the exact metered Research catalog/
  await owner.query(ordering)
  await stockRefuses(pilot, refuse)
  await owner.query(legacyPoll)
  await owner.query(recovery)
  await stockRefuses(local, refuse)
  await owner.query(ordering)
  const finalPoll = await definition(poll)
  const finalWriter = await definition(writer)

  // Both the standalone signed guard and the complete local catalog must qualify the intended successor.
  for (const settings of [pilot, local]) {
    await withStockServer(settings, async (base) => {
      assert.equal((await read(base + '/ready')).status, 200)
      if (settings === pilot) {
        const scope = await read(base + projectPath + '/creative-flow-pilot', { authorization })
        assert.equal(scope.status, 200)
        assert.deepEqual(await scope.json(), { actorId, projectId, conversationId })
      }
      for (const [change, restore] of [
        [legacyPoll, finalPoll],
        [legacyWriter, finalWriter],
        [`ALTER FUNCTION ${poll} SET statement_timeout=1000`, `ALTER FUNCTION ${poll} RESET statement_timeout`],
        [
          `GRANT EXECUTE ON FUNCTION ${recover} TO sophia_worker`,
          `REVOKE EXECUTE ON FUNCTION ${recover} FROM sophia_worker`,
        ],
        [`REVOKE EXECUTE ON FUNCTION ${poll} FROM sophia_api`, `GRANT EXECUTE ON FUNCTION ${poll} TO sophia_api`],
      ] as const) {
        await readinessHolds(base, owner, change, restore)
      }
    })
  }
})

test(
  'stock local Finch qualifies exact 0210 and holds partial owner-metered scope or authority drift',
  disposable,
  async (t) => {
    const db = await createTestDatabase(undefined, { throughMigration: '0209', assembler: false })
    const owner = new pg.Client(db.ownerUrl)
    await owner.connect()
    t.after(async () => {
      await owner.end()
      await db.drop()
    })

    const env = finchSettings(db.apiUrl)
    const solWork = 'sophia.creative_flow_sol_work'
    const payerCheck = 'sophia.creative_flow_live_check(sophia.creative_flow_operations)'
    const legacyBody = await routineDefinition(owner, payerCheck)

    await withStockServer(env, async (base) => {
      assert.equal((await read(base + '/ready')).status, 200)
      await readinessHolds(base, owner, 'CREATE TABLE ' + solWork + '(resource_id uuid)', 'DROP TABLE ' + solWork)
    })
    await applyFinchMigration(owner, '0210_creative_flow_sol_work.sql')
    const currentBody = await routineDefinition(owner, payerCheck)
    assert.notEqual(currentBody, legacyBody)

    await withStockServer(env, async (base) => {
      assert.equal((await read(base + '/ready')).status, 200)
      await readinessHolds(base, owner, legacyBody, currentBody)
      await readinessHolds(
        base,
        owner,
        'ALTER TABLE ' + solWork + ' DISABLE TRIGGER creative_flow_sol_work_enroll',
        'ALTER TABLE ' + solWork + ' ENABLE TRIGGER creative_flow_sol_work_enroll',
      )
      await readinessHolds(
        base,
        owner,
        'GRANT SELECT (resource_id) ON ' + solWork + ' TO sophia_api',
        'REVOKE SELECT (resource_id) ON ' + solWork + ' FROM sophia_api',
      )
      const guard = 'sophia.creative_flow_sol_work_enroll()'
      await readinessHolds(
        base,
        owner,
        'GRANT EXECUTE ON FUNCTION ' + guard + ' TO sophia_worker',
        'REVOKE EXECUTE ON FUNCTION ' + guard + ' FROM sophia_worker',
      )
    })
  },
)

test('stock local Finch qualifies exact 0211 and holds partial delivery or catalog drift', disposable, async (t) => {
  const db = await createTestDatabase(undefined, { throughMigration: '0210', assembler: false })
  const owner = new pg.Client(db.ownerUrl)
  t.after(async () => {
    await owner.end()
    await db.drop()
  })
  await owner.connect()
  const env = finchSettings(db.apiUrl)
  const prune = 'sophia.prune_work_research_delivery()'
  const partial = `CREATE FUNCTION ${prune} RETURNS void LANGUAGE plpgsql AS $$ BEGIN RETURN; END $$`
  await withStockServer(env, async (base) => {
    await readinessHolds(base, owner, partial, `DROP FUNCTION ${prune}`)
  })
  await owner.query(partial)
  try {
    await stockRefuses(env, catalogRefusal)
  } finally {
    await owner.query(`DROP FUNCTION ${prune}`)
  }
  await applyFinchMigration(owner, '0211_creative_flow_research_delivery.sql')
  const mailbox = 'sophia.creative_flow_research_delivery_mailbox'
  const apiEntry = 'sophia.runtime_work_research_delivery(bytea,text,text,jsonb)'
  const copied = 'sophia.unreviewed_research_maintenance()'
  const clone = (await routineDefinition(owner, prune)).replace(prune, copied)
  assert.ok(clone.includes(copied))
  await withStockServer(env, async (base) => {
    assert.equal((await read(base + '/ready')).status, 200)
    for (const [change, restore] of [
      [`ALTER FUNCTION ${apiEntry} SET statement_timeout=1000`, `ALTER FUNCTION ${apiEntry} RESET statement_timeout`],
      [`REVOKE EXECUTE ON FUNCTION ${apiEntry} FROM sophia_api`, `GRANT EXECUTE ON FUNCTION ${apiEntry} TO sophia_api`],
      [`GRANT EXECUTE ON FUNCTION ${prune} TO sophia_worker`, `REVOKE EXECUTE ON FUNCTION ${prune} FROM sophia_worker`],
      [`ALTER TABLE ${mailbox} DISABLE ROW LEVEL SECURITY`, `ALTER TABLE ${mailbox} ENABLE ROW LEVEL SECURITY`],
      [`GRANT SELECT (body) ON ${mailbox} TO sophia_api`, `REVOKE SELECT (body) ON ${mailbox} FROM sophia_api`],
      [clone, `DROP FUNCTION ${copied}`],
    ] as const) {
      await readinessHolds(base, owner, change, restore)
    }
  })
})
