/// <reference lib="es2024.promise" />
// Compiled Studio and the stock signed API on disposable PostgreSQL. There is no provider process or secret resolver.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'
import { chromium, expect } from '@playwright/test'
import { createTestDatabase, seedProject } from '../../../../packages/test-support/src/index.ts'
import { buildSignedApp } from '../../../api/src/app.ts'
import { createActorVerifier } from '../../../api/src/auth.ts'
import { parseConversationStarted } from '../../../../packages/contracts/src/validate.ts'
import { createPool } from '../../../../packages/persistence/src/index.ts'
import { CREATIVE_FLOW_OPENAI_ROUTE } from '../../../../packages/persistence/src/creative-flow-ask.ts'

const cwd = resolve('apps/studio')
const vite = resolve(cwd, 'node_modules/vite/bin/vite.js')
const node = process.execPath
const host = '127.0.0.1'
const fixtureActor = 'Finch fictional owner'
const question = 'What changes after the fictional Finch vessel acknowledges the finding?'
const blockedWords = 'Keep this second fictional Finch question as a draft.'
const liveDraftDescription = 'Sends your current draft through the connected OpenAI binding.'
const timeout = 10_000

/** @param {import('node:http').Server} server */
async function listen(server) {
  server.listen(0, host)
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  return `http://${host}:${address.port}`
}

/** @param {import('node:test').TestContext} t
 * @param {string[]} args
 * @param {import('node:child_process').SpawnOptionsWithoutStdio} options
 */
function startChild(t, args, options) {
  const child = spawn(node, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options })
  let output = ''
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (part) => (output += part))
  const closed = once(child, 'close')
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill()
    if ((await Promise.race([closed, delay(3000, 'timeout', { ref: false })])) === 'timeout') child.kill('SIGKILL')
    await closed
  })
  return { closed, output: () => output }
}

/** @template T
 * @param {() => T | Promise<T>} read
 * @param {ReturnType<typeof startChild>} child
 */
async function until(read, child) {
  const deadline = Date.now() + timeout
  for (;;) {
    const value = await read()
    if (value) return value
    assert.ok(Date.now() < deadline, child.output())
    await delay(50)
  }
}

/** @param {import('node:test').TestContext} t
 * @param {string} secret
 */
async function startAuth(t, secret) {
  /** @type {Map<string, ReturnType<typeof identity>['user']>} */
  const users = new Map()
  const server = createServer()
  const origin = await listen(server)
  const issuer = origin + '/auth/v1'
  const verify = createActorVerifier({ issuer, audience: 'authenticated', secret })
  /** @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   */
  const respond = async (req, res) => {
    res.setHeader('access-control-allow-origin', '*')
    res.setHeader('access-control-allow-headers', 'authorization, apikey, x-client-info, x-supabase-api-version')
    if (req.method === 'OPTIONS') return res.writeHead(204).end()
    if (req.method !== 'GET' || req.url !== '/auth/v1/user') return res.writeHead(404).end()
    try {
      const actor = await verify(req.headers.authorization ?? '')
      const user = users.get(actor.id)
      if (!user) return res.writeHead(401).end()
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(user))
    } catch {
      return res.writeHead(401).end()
    }
  }
  server.on('request', (req, res) => {
    void respond(req, res).catch(() => res.destroy())
  })
  t.after(() => {
    server.close()
  })
  return { issuer, origin, users }
}

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')

/** @param {{ issuer: string, origin: string, users: Map<string, unknown> }} auth
 * @param {string} secret
 * @param {string} id
 * @param {string} label
 */
function identity(auth, secret, id, label) {
  const iat = Math.floor(Date.now() / 1000)
  const exp = iat + 1800
  const user = {
    id,
    email: id + '@finch.invalid',
    aud: 'authenticated',
    role: 'authenticated',
    is_anonymous: false,
    user_metadata: { full_name: label },
    app_metadata: { provider: 'email' },
    created_at: new Date(iat * 1000).toISOString(),
  }
  auth.users.set(id, user)
  const unsigned =
    b64({ alg: 'HS256' }) +
    '.' +
    b64({
      sub: id,
      iss: auth.issuer,
      aud: 'authenticated',
      role: 'authenticated',
      iat,
      exp,
      email: user.email,
      user_metadata: user.user_metadata,
    })
  const access_token = unsigned + '.' + createHmac('sha256', secret).update(unsigned).digest('base64url')
  return {
    access_token,
    refresh_token: randomBytes(16).toString('base64url'),
    token_type: 'bearer',
    expires_at: exp,
    user,
  }
}

/** @param {Awaited<ReturnType<typeof createTestDatabase>>} db
 * @param {Awaited<ReturnType<typeof startAuth>>} auth
 * @param {string} secret
 * @param {string} projectId
 * @param {ReturnType<typeof identity>} session
 */
async function openPilotWork(db, auth, secret, projectId, session) {
  const pool = createPool(db.apiUrl)
  const stock = buildSignedApp(
    {
      pool,
      conversations: true,
      verifyActor: createActorVerifier({ issuer: auth.issuer, audience: 'authenticated', secret }),
    },
    null,
  )
  try {
    const opened = await stock.inject({
      method: 'POST',
      url: `/api/v1/projects/${projectId}/conversations`,
      headers: { authorization: `Bearer ${session.access_token}`, 'idempotency-key': randomUUID() },
      payload: { title: 'Fictional live Work', text: 'Original fictional Team note.', askSophia: false },
    })
    assert.equal(opened.statusCode, 202)
    return parseConversationStarted(opened.json()).conversation
  } finally {
    await stock.close()
    await pool.end()
  }
}

/** @param {import('node:test').TestContext} t
 * @param {Awaited<ReturnType<typeof createTestDatabase>>} db
 * @param {Awaited<ReturnType<typeof startAuth>>} auth
 * @param {string} secret
 * @param {import('../../../../packages/contracts/src/index.ts').CreativeFlowPilotScope} pilot
 */
async function launchStudio(t, db, auth, secret, pilot) {
  const reservation = createServer()
  const studio = await listen(reservation)
  t.after(() => {
    if (reservation.listening) reservation.close()
  })
  const port = new URL(studio).port
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR }
  const api = startChild(t, ['apps/api/src/server.ts'], {
    env: {
      ...env,
      HOST: host,
      PORT: '0',
      SOPHIA_API_DATABASE_URL: db.apiUrl,
      SOPHIA_CONVERSATIONS: 'on',
      SOPHIA_CREATIVE_FLOW_LIVE_WORK: 'on',
      SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID: pilot.actorId,
      SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID: pilot.projectId,
      SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID: pilot.conversationId,
      STUDIO_ORIGINS: studio,
      SUPABASE_JWT_ISSUER: auth.issuer,
      SUPABASE_JWT_SECRET: secret,
    },
  })
  const apiOrigin = await until(() => /Server listening at (http:\/\/127\.0\.0\.1:\d+)/.exec(api.output())?.[1], api)
  assert.equal((await fetch(apiOrigin + '/ready')).status, 200)
  const out = await mkdtemp(join(tmpdir(), 'finch-live-studio-'))
  t.after(() => rm(out, { recursive: true, force: true }))
  const buildOptions = {
    cwd,
    env: {
      ...env,
      VITE_API_URL: apiOrigin,
      VITE_SUPABASE_URL: auth.origin,
      VITE_SUPABASE_PUBLISHABLE_KEY: 'finch-local-public-auth-marker',
      VITE_SOPHIA_CONVERSATIONS: '1',
      VITE_SOPHIA_NATIVE_RESOURCES: '1',
      VITE_SOPHIA_CREATIVE_FLOW_LIVE_WORK: '1',
    },
  }
  const build = startChild(t, [vite, 'build', '--outDir', out], buildOptions)
  assert.equal((await build.closed)[0], 0, build.output())
  await new Promise((closed) => reservation.close(closed))
  const preview = startChild(t, [vite, 'preview', '--outDir', out, '--host', host, '--port', port, '--strictPort'], {
    cwd,
    env,
  })
  await until(async () => (await fetch(studio + '/version.json').catch(() => null))?.ok, preview)
  return { studio, apiOrigin }
}

/** @param {ReturnType<typeof createPool>} store
 * @param {string} project
 * @param {string} owner
 */
async function enrollFixture(store, project, owner) {
  const digest = createHash('sha256').update('fictional Finch private Work executor').digest('hex')
  const resource = randomUUID()
  const payer = randomUUID()
  const secretRef = randomUUID()
  const evidence = randomUUID()
  const expiry = new Date(Date.now() + 3_600_000).toISOString()
  await store.query("SELECT sophia.set_conversation_settings($1,'enabled','Fictional Finch signed live Work')", [
    project,
  ])
  await store.query(
    "INSERT INTO sophia.api_accounts(id,owner_id,provider,label,total_cap_usd) VALUES($1,$2,'openai','Fictional Finch pilot',150)",
    [payer, owner],
  )
  await store.query(
    `INSERT INTO sophia.creative_flow_resources(id,project_id,owner_id,account_id,provider_org,provider_project,
      secret_ref,qualification_ref,no_cash_evidence_ref,expiry_evidence,funding_limit_micros)
      VALUES ($1,$2,$3,$4,'org-fictional-finch','proj-fictional-finch',$5,$6,$7,$8,9000)`,
    [resource, project, owner, payer, secretRef, randomUUID(), evidence, expiry],
  )
  await store.query('INSERT INTO sophia.creative_flow_budget(limit_micros) VALUES(5000)')
  await store.query(
    `INSERT INTO sophia.creative_flow_live_payer(resource_id,no_cash_evidence_ref,isolation_evidence_ref,
     external_limit_micros,attested_at,assurance_expiry,promotional_expiry) VALUES($1,$2,$3,4500,clock_timestamp(),$4,$4)`,
    [resource, evidence, randomUUID(), expiry],
  )
  /** @type {import('pg').QueryResult<{ id: string }>} */
  const grant = await store.query("SELECT sophia.conversation_new_lineage($1,$2)->>'lineageId' AS id", [
    project,
    {
      unit: 'usd',
      routeId: CREATIVE_FLOW_OPENAI_ROUTE,
      credentialRef: `cf-vault:${secretRef}`,
      ownerResourceRef: resource,
      approvalRef: 'fictional-live-work',
      expiresAt: expiry,
      subjects: [owner],
      maxCallsPerReply: 1,
      totalCallCap: 10,
      replyPriceCapMicros: 3000,
      totalPriceCapMicros: 4000,
    },
  ])
  const lineageId = grant.rows[0]?.id
  assert.ok(lineageId)
  await store.query('SELECT sophia.conversation_pin_execution($1,$2)', [
    project,
    {
      lineageId,
      routeId: CREATIVE_FLOW_OPENAI_ROUTE,
      execution: 'service',
      approvalRef: 'fictional-live-work-executor',
      executorArtifactDigest: digest,
    },
  ])
  await store.query('INSERT INTO sophia.creative_flow_private_executors VALUES ($1,$2,$3,$4,1,$5)', [
    project,
    resource,
    owner,
    lineageId,
    digest,
  ])
  await store.query("INSERT INTO sophia.creative_flow_live_stage_grants VALUES ($1,'ask',$2,$3,3500,1000,$4,NULL)", [
    resource,
    CREATIVE_FLOW_OPENAI_ROUTE,
    digest,
    expiry,
  ])
  return { resource, canaries: [secretRef, payer, evidence, digest] }
}

function signedRequest(api, session) {
  return (path, method, body, key) =>
    fetch(api + path, {
      method,
      headers: {
        authorization: `Bearer ${session.access_token}`,
        ...(key ? { 'idempotency-key': key } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(timeout),
    })
}

/** @param {import('@playwright/test').Browser} browser */
async function pageFor(browser, origin, session, width) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    storageState: {
      cookies: [],
      origins: [{ origin, localStorage: [{ name: 'sb-127-auth-token', value: JSON.stringify(session) }] }],
    },
  })
  context.setDefaultTimeout(timeout)
  context.setDefaultNavigationTimeout(timeout)
  return context.newPage()
}

/** @param {import('@playwright/test').Response} response */
const put = (response) =>
  response.request().method() === 'PUT' && response.url().endsWith('/creative-flow-live-resources')
/** @param {import('@playwright/test').Page} page */
const draftField = (page) => page.getByRole('textbox', { name: 'Continue this conversation' })

/** @param {import('@playwright/test').Page} page */
async function connectFromResources(page, projectUrl, resource) {
  await page.goto(projectUrl + '/resources')
  await page.getByRole('combobox', { name: 'OpenAI binding' }).selectOption(resource)
  const saved = page.waitForResponse(put)
  await page.getByRole('button', { name: 'Connect binding', exact: true }).click()
  assert.equal((await saved).status(), 200)
  await expect(page.getByText('Connected to proj-fictional-finch for live Work.')).toBeVisible()
  await expect(page.getByText('Verified promotional funding')).toBeVisible()
  await expect(page.getByText('Fictional Finch pilot')).toBeVisible()
  await expect(page.getByText('gpt-6-luna', { exact: true })).toBeVisible()
}

/** @param {import('@playwright/test').Page} page */
async function askAndLoseReceipt(page) {
  /** @type {PromiseWithResolvers<{ status: number, body: unknown, key: string | undefined, ask: unknown }>} */
  const delivered = Promise.withResolvers()
  const routePattern = '**/creative-flow-live-ask'
  await page.route(routePattern, async (route) => {
    const incoming = route.request()
    if (incoming.method() !== 'POST') return route.continue()
    try {
      const reply = await route.fetch({ maxRetries: 0, maxRedirects: 0 })
      const first = {
        status: reply.status(),
        body: await reply.json(),
        key: incoming.headers()['idempotency-key'],
        ask: incoming.postDataJSON(),
      }
      // Only the delivery is interrupted. The real API admits and commits this request.
      await route.abort()
      delivered.resolve(first)
    } catch (error) {
      delivered.reject(error)
      await route.abort().catch(() => undefined)
    }
  })
  await draftField(page).fill(question)
  const firstReply = Promise.race([delivered.promise, delay(timeout, null, { ref: false })])
  const liveAsk = page.getByRole('button', { name: 'Ask Sophia with OpenAI', exact: true })
  await expect(liveAsk).toHaveAccessibleDescription(liveDraftDescription)
  await liveAsk.click()
  const first = await firstReply
  assert.ok(first, 'The explicit live Ask must reach the signed API')
  assert.equal(first.status, 202)
  await page.unroute(routePattern)
  await expect(page.getByRole('button', { name: 'Retry live OpenAI Ask' })).toBeEnabled()
  await expect(page.getByText(liveDraftDescription)).toHaveCount(0)
  return first
}

/** @param {import('@playwright/test').Page} page
 * @param {string} path
 * @param {Awaited<ReturnType<typeof askAndLoseReceipt>>} first
 */
async function recoverRevokedAsk(page, path, first) {
  const recover = page.getByRole('button', { name: 'Retry live OpenAI Ask' })
  const send = page.getByRole('button', { name: 'Send to team' })
  const post = (/** @type {import('@playwright/test').Request} */ request) =>
    request.url().endsWith(path) && request.method() === 'POST'
  /** @type {import('@playwright/test').Request[]} */
  const posts = []
  page.on('request', (request) => {
    if (post(request)) posts.push(request)
  })

  await page.reload()
  await expect(draftField(page)).toHaveValue(question)
  await expect(recover).toBeEnabled()
  await expect(send).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Send to Sophia' })).toHaveCount(0)
  assert.equal(posts.length, 0, 'Reload must not submit or retry the held Ask')

  // A temporary untyped response cannot settle the held request either.
  const routeUnavailable = (/** @type {import('@playwright/test').Route} */ route) =>
    post(route.request())
      ? route.fulfill({
          status: 404,
          body: 'Route temporarily unavailable',
          headers: { 'access-control-allow-origin': new URL(page.url()).origin },
        })
      : route.continue()
  const pattern = '**/creative-flow-live-ask'
  await page.route(pattern, routeUnavailable)
  const unavailable = page.waitForResponse((response) => post(response.request()))
  await recover.click()
  assert.equal((await unavailable).status(), 404)
  await page.unroute(pattern, routeUnavailable)
  await expect(recover).toBeEnabled()
  await expect(draftField(page)).toHaveValue(question)
  assert.equal(posts.length, 1)

  const replay = page.waitForResponse((response) => post(response.request()))
  await recover.click()
  const response = await replay
  assert.equal(response.status(), 202)
  for (const attempt of posts) {
    assert.equal(attempt.headers()['idempotency-key'], first.key)
    assert.deepEqual(attempt.postDataJSON(), first.ask)
  }
  const receipt = await response.json()
  assert.equal(receipt.message.id, first.body.message.id)
  assert.equal(receipt.reply.id, first.body.reply.id)
  assert.equal(receipt.reply.state, 'blocked')
  await expect(draftField(page)).toHaveValue('')
  await expect(recover).toHaveCount(0)
  await expect(page.getByText(question, { exact: true })).toHaveCount(1)
  await draftField(page).fill('A new fictional Team note.')
  await page.getByRole('radio', { name: 'Message team' }).check()
  await expect(send).toBeEnabled()
  assert.equal(posts.length, 2)
}

test(
  'signed Studio recovers a lost live Ask after the binding is revoked and keeps a refused draft',
  { timeout: 150_000 },
  async (t) => {
    const db = await createTestDatabase(undefined, { assembler: false })
    const store = createPool(db.ownerUrl)
    t.after(async () => {
      await store.end()
      await db.drop()
    })
    const owner = randomUUID()
    const editor = randomUUID()
    const { projectId } = await seedProject(db.ownerUrl, { title: 'Fictional Finch', admin: owner, editors: [editor] })
    const { projectId: other } = await seedProject(db.ownerUrl, { title: 'Fictional Other Finch', admin: owner })
    const binding = await enrollFixture(store, projectId, owner)
    const secret = randomBytes(32).toString('base64url')
    const auth = await startAuth(t, secret)
    const session = identity(auth, secret, owner, fixtureActor)
    const conversation = await openPilotWork(db, auth, secret, projectId, session)
    const pilot = { actorId: owner, projectId, conversationId: conversation.id }
    const { studio, apiOrigin } = await launchStudio(t, db, auth, secret, pilot)
    const request = signedRequest(apiOrigin, session)
    const root = `${studio}/p/${projectId}`
    const discovery = await request(`/api/v1/projects/${projectId}/creative-flow-pilot`, 'GET')
    assert.equal(discovery.status, 200)
    assert.equal(discovery.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await discovery.json(), pilot)
    assert.equal((await request(`/api/v1/projects/${other}/creative-flow-pilot`, 'GET')).status, 403)
    const workPath = `/api/v1/conversations/${conversation.id}`
    const work = root + '/conversations#conversation-' + conversation.id
    const browser = await chromium.launch({ args: ['--disable-background-networking'] })
    t.after(() => browser.close())

    const desktop = await pageFor(browser, studio, session, 1440)
    await connectFromResources(desktop, root, binding.resource)
    for (const canary of binding.canaries) assert.ok(!(await desktop.locator('body').innerText()).includes(canary))
    await desktop.goto(work)
    await desktop.getByRole('radio', { name: 'Message team' }).check()
    await draftField(desktop).fill('Another fictional Team note.')
    const team = desktop.waitForResponse(
      (response) => response.url().endsWith(workPath + '/messages') && response.request().method() === 'POST',
    )
    await desktop.getByRole('button', { name: 'Send to team' }).click()
    assert.equal((await team).status(), 202)
    assert.equal((await (await team).json()).sophia, 'not_asked')
    const first = await askAndLoseReceipt(desktop)
    for (const canary of binding.canaries) assert.ok(!JSON.stringify(first.body).includes(canary))

    const phone = await pageFor(browser, studio, session, 390)
    await phone.goto(work)
    await draftField(phone).fill(blockedWords)
    await phone.getByRole('radio', { name: 'Message Sophia' }).check()
    const recipient = phone.getByRole('radiogroup', { name: 'Message recipient' })
    const liveAsk = phone.getByRole('button', { name: 'Ask Sophia with OpenAI', exact: true })
    await expect(recipient).toHaveAccessibleDescription(
      /Visible to project members\. The send arrow uses Message Sophia\./,
    )
    await expect(liveAsk).toHaveAccessibleDescription(liveDraftDescription)
    await expect(phone.getByText(liveDraftDescription)).toBeVisible()
    const denied = phone.waitForResponse((response) => response.url().endsWith('/creative-flow-live-ask'))
    await liveAsk.click()
    assert.equal((await denied).status(), 409)
    await expect(draftField(phone)).toHaveValue(blockedWords)
    await expect(phone.getByText('Live Ask couldn’t be admitted. Your draft is still here.')).toBeVisible()
    await phone.goto(`${studio}/p/${other}/resources`)
    await expect(phone.getByRole('heading', { name: 'Owner API funding' })).toBeVisible()
    await expect(phone.getByText('Connected to proj-fictional-finch for live Work.')).toHaveCount(0)
    await phone.goto(root + '/resources')
    const revoked = phone.waitForResponse(put)
    await phone.getByRole('button', { name: 'Revoke connected binding' }).click()
    await phone.getByRole('button', { name: 'Revoke binding', exact: true }).click()
    assert.equal((await revoked).status(), 200)
    await expect(phone.getByText('No binding connected.')).toBeVisible()
    await phone.goto(work)
    await expect(draftField(phone)).toHaveValue(blockedWords)
    await expect(liveAsk).toBeDisabled()
    await expect(phone.getByText(liveDraftDescription)).toHaveCount(0)
    await expect(recipient).not.toHaveAccessibleDescription(/The send arrow uses Message Sophia/)
    const fenced = await request(workPath + '/creative-flow-live-ask', 'POST', first.ask, randomUUID())
    assert.equal(fenced.status, 409)
    await recoverRevokedAsk(desktop, workPath + '/creative-flow-live-ask', first)

    const editorSession = identity(auth, secret, editor, 'Finch fictional editor')
    const editorRequest = signedRequest(apiOrigin, editorSession)
    const otherActor = await editorRequest(workPath + '/creative-flow-live-ask', 'POST', first.ask, first.key)
    assert.equal(otherActor.status, 403)
    assert.equal((await editorRequest(`/api/v1/projects/${projectId}/creative-flow-pilot`, 'GET')).status, 403)
    const outside = await pageFor(browser, studio, editorSession, 390)
    await outside.goto(root + '/resources')
    await expect(outside.getByRole('heading', { name: 'Owner API funding' })).toBeVisible()
    await expect(outside.getByText(/purchased API balance are unverified/)).toBeVisible()
    await expect(outside.getByRole('combobox', { name: 'OpenAI binding' })).toHaveCount(0)
    await outside.goto(work)
    await expect(draftField(outside)).toBeVisible()
    await expect(outside.getByRole('button', { name: 'Ask Sophia with OpenAI' })).toHaveCount(0)

    const effects = await store.query(
      `SELECT
      (SELECT count(*)::int FROM sophia.conversation_messages WHERE project_id=$1) AS messages,
      (SELECT jsonb_agg(state ORDER BY state) FROM sophia.creative_flow_operations WHERE project_id=$1) AS operations,
      (SELECT count(*)::int FROM sophia.conversation_reservations WHERE project_id=$1) AS reservations,
      (SELECT count(*)::int FROM sophia.creative_flow_live_ask_dispatches WHERE project_id=$1) AS dispatches,
      (SELECT count(*)::int FROM sophia.work_attempts WHERE project_id=$1) AS attempts,
      (SELECT count(*)::int FROM sophia.outbox WHERE project_id=$1) AS outbox`,
      [projectId],
    )
    assert.deepEqual(effects.rows, [
      { messages: 3, operations: ['denied'], reservations: 0, dispatches: 0, attempts: 0, outbox: 0 },
    ])
  },
)
