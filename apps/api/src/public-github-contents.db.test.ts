import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { createServer, get, type IncomingMessage } from 'node:http'
import https from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, it, type TestContext } from 'node:test'
import type {
  AddressedConversationInputSend,
  ConversationInputRecorded,
  ConversationMessagePage,
} from '@sophia/contracts'
import { parseWorkSourceExcerpt } from '@sophia/contracts/validate'
import { createPool } from '@sophia/persistence'
import { createTestDatabase, type TestDatabase } from '@sophia/test-support'
import pg from 'pg'
import { readPinnedGitBlob } from '../scripts/project-github-contents-stub.ts'
import {
  sampleLocator,
  sampleQuestion,
  seedSyntheticWork,
  setWorkGitHubConnection,
  syntheticWorkAuth,
} from '../scripts/synthetic-work-seed.ts'
import { readPublicWorkBinding } from '../scripts/public-work-binding.ts'
import { buildApp } from './app.ts'
import { pinnedGitHubContentsTarget, publicContentsProvider } from './project-github-contents.ts'

const expected = new URL(
  'https://api.github.com/repos/davidelaverga/Sophia/contents/apps/studio/src/api/conversation.ts?ref=6e06ddd870221dc0360d807a664ad8193578eb2a',
)
const sensitive = 'offline-test-cookie-must-not-be-audited'
let db: TestDatabase
let owner: pg.Pool
let pool: pg.Pool

before(async () => {
  db = await createTestDatabase(undefined, { assembler: false })
  owner = new pg.Pool({ connectionString: db.ownerUrl })
  pool = createPool(db.apiUrl)
})
after(async () => {
  await pool?.end()
  await owner?.end()
  await db?.drop()
})

async function replaceHttpsWithLocalStub(t: TestContext, status: () => number | 'timeout') {
  const blob = readPinnedGitBlob()
  const { path, blobSha } = pinnedGitHubContentsTarget
  const body = JSON.stringify({
    type: 'file',
    encoding: 'base64',
    path,
    sha: blobSha,
    size: blob.length,
    content: blob.toString('base64'),
  })
  const server = createServer((request, response) => {
    assert.equal(request.method, 'GET')
    assert.equal(request.url, expected.pathname + expected.search)
    const outcome = status()
    if (outcome === 'timeout') return
    response
      .writeHead(outcome, {
        'content-type': 'application/json',
        'x-ratelimit-limit': '60',
        'x-ratelimit-remaining': '59',
        'x-github-request-id': 'AB12:DEAD:FEED',
        'set-cookie': sensitive,
        location: 'https://api.github.com/must-not-follow',
      })
      .end(body)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  return t.mock.method(
    https,
    'get',
    (url: URL, options: https.RequestOptions, receive: (response: IncomingMessage) => void) => {
      assert.equal(url.href, expected.href)
      assert.equal(options.rejectUnauthorized, true)
      assert.equal(options.agent, false)
      assert.deepEqual(Object.keys(options.headers ?? {}).toSorted(), ['accept', 'user-agent', 'x-github-api-version'])
      return get(
        new URL(expected.pathname + expected.search, `http://127.0.0.1:${address.port}`),
        { agent: false, signal: options.signal },
        receive,
      )
    },
  )
}

async function setup(t: TestContext) {
  const auth = await syntheticWorkAuth()
  const fixture = await seedSyntheticWork(owner, pool, db.ownerUrl, auth.actors, 'public-https')
  const auditDirectory = mkdtempSync(join(realpathSync(tmpdir()), 'p7-public-'))
  assert.ok(fixture.connection)
  const {
    project: { projectId },
    conversationId,
    connection: { connectionId },
  } = fixture
  const binding = { projectId, conversationId, connectionId, actorId: auth.actors.editor }
  const opts = {
    pool,
    verifyActor: auth.verifyActor,
    conversations: true,
    conversationInputs: true,
    conversationInputAddressing: true,
    syntheticSourceBoundWork: true,
    publicGitHubContentsPilot: { auditDirectory, binding },
  } as const
  const app = buildApp(opts)
  t.after(async () => {
    await app.close()
    rmSync(auditDirectory, { recursive: true, force: true })
  })
  const audit = (name: string) => readFileSync(join(auditDirectory, name + '.json'), 'utf8')
  return { app, auth, auditDirectory, audit, binding, fixture, opts }
}
type Pilot = Awaited<ReturnType<typeof setup>>
const headers = ({ auth }: Pilot, role: string) => ({
  authorization: 'Bearer ' + (auth.identities.find((i) => i.role === role)?.token ?? ''),
})
const conversation = ({ binding }: Pilot) => `/api/v1/conversations/${binding.conversationId}`
function send(pilot: Pilot, key = randomUUID(), role = 'editor') {
  const { fixture } = pilot
  const payload: AddressedConversationInputSend = {
    interactionContract: 'automatic_v1',
    addressingVersion: 1,
    mentions: [],
    replyToMessageId: null,
    text: sampleQuestion,
    knowledgePassage: {
      version: 1,
      artifactId: fixture.report.artifactId,
      artifactVersionId: fixture.report.first.id,
      locator: sampleLocator,
    },
  }
  return pilot.app.inject({
    method: 'POST',
    url: conversation(pilot) + '/inputs/addressed',
    headers: { ...headers(pilot, role), 'idempotency-key': key },
    payload,
  })
}
function saved(response: Awaited<ReturnType<typeof send>>) {
  assert.equal(response.statusCode, 202, response.body)
  return response.json<ConversationInputRecorded>()
}
const history = (pilot: Pilot) =>
  pilot.app.inject({ url: conversation(pilot) + '/messages', headers: headers(pilot, 'editor') })
const reopen = (pilot: Pilot, answerId: string, role = 'editor') =>
  pilot.app.inject({ url: conversation(pilot) + `/messages/${answerId}/source-excerpt`, headers: headers(pilot, role) })

it('binds two public HTTPS attempts to one editor, project, conversation and persisted Work answer', async (t) => {
  const httpsMock = await replaceHttpsWithLocalStub(t, () => 200)
  const pilot = await setup(t)
  const { fixture, binding, auditDirectory } = pilot
  assert.equal((await pilot.app.inject({ url: '/ready' })).statusCode, 200)
  const proof = await readPublicWorkBinding(owner, {
    ...fixture,
    commit: 'a'.repeat(40),
    apiOrigin: 'http://127.0.0.1:1234',
    studioOrigin: 'http://127.0.0.1:1235',
    ownerUrl: db.ownerUrl,
    apiUrl: db.apiUrl,
    databaseName: 'unused',
    identities: pilot.auth.identities,
    publicGitHubContents: { auditDirectory },
  })
  assert.equal(proof.projectTitle, 'SOPHIA-MELIH-SYN-01')
  assert.equal(proof.projectId, binding.projectId)
  assert.equal(proof.memberRole, 'editor')
  assert.equal(proof.requestBudget, 2)
  assert.equal(saved(await send(pilot, randomUUID(), 'admin')).message.ask?.reason, 'denied')
  assert.equal(httpsMock.mock.callCount(), 0)
  const key = randomUUID()
  const [submitted, replay] = await Promise.all([send(pilot, key), send(pilot, key)])
  const first = saved(submitted)
  assert.deepEqual(first, saved(replay))
  assert.equal(first.message.ask?.state, 'answered')
  const answerId = first.message.ask.answerId
  assert.ok(answerId)
  const reply = (await history(pilot)).json<ConversationMessagePage>().messages.find(({ id }) => id === answerId)
  assert.ok(reply?.sourceReceipts?.github)
  const { github } = reply.sourceReceipts
  assert.equal(github.provider, publicContentsProvider)
  assert.equal(github.blobSha, pinnedGitHubContentsTarget.blobSha)
  assert.match(reply.text ?? '', /requestRendition calls the rendition route/u)
  assert.match(reply.text ?? '', /two days/u)
  assert.equal(httpsMock.mock.callCount(), 1)
  assert.equal((await reopen(pilot, answerId, 'admin')).statusCode, 422)
  const [openA, openB] = await Promise.all([reopen(pilot, answerId), reopen(pilot, answerId)])
  const opened = [openA, openB].find(({ statusCode }) => statusCode === 200)
  assert.ok(opened)
  assert.deepEqual(
    [openA.statusCode, openB.statusCode].toSorted((a, b) => a - b),
    [200, 422],
  )
  const receipt = parseWorkSourceExcerpt(opened.json<unknown>())
  assert.deepEqual(receipt.github, github)
  assert.equal(receipt.excerpt, readPinnedGitBlob().toString('utf8').split('\n').slice(27, 34).join('\n'))
  assert.equal(saved(await send(pilot)).message.ask?.reason, 'denied')
  await setWorkGitHubConnection(owner, binding.projectId, false)
  assert.equal((await reopen(pilot, answerId)).statusCode, 422)
  assert.doesNotMatch((await history(pilot)).body, /requestRendition/u)
  assert.equal(httpsMock.mock.callCount(), 2)
  assertAudit(pilot, first.input.id, answerId)
})

function assertAudit(pilot: Pilot, inputId: string, answerId: string) {
  assert.deepEqual(readdirSync(pilot.auditDirectory).toSorted(), [
    'binding.json',
    'reopen-attempt.json',
    'reopen-outcome.json',
    'retrieval-attempt.json',
    'retrieval-outcome.json',
  ])
  assert.match(pilot.audit('retrieval-attempt'), new RegExp(inputId, 'u'))
  assert.match(pilot.audit('reopen-attempt'), new RegExp(answerId, 'u'))
  for (const step of ['retrieval', 'reopen']) {
    const audit = pilot.audit(step + '-outcome')
    assert.match(audit, /"httpStatus":200,"githubRequestId":"AB12:DEAD:FEED","limit":60,"remaining":59/u)
    assert.doesNotMatch(audit, new RegExp(sensitive, 'u'))
  }
  assert.throws(() => buildApp(pilot.opts), /EEXIST/u)
}

it('consumes a redirected retrieval attempt without following it or retrying under a new key', async (t) => {
  const httpsMock = await replaceHttpsWithLocalStub(t, () => 302)
  const pilot = await setup(t)
  const key = randomUUID()
  const failed = saved(await send(pilot, key))
  assert.equal(failed.message.ask?.reason, 'source_unavailable')
  assert.deepEqual(saved(await send(pilot, key)), failed)
  assert.equal(saved(await send(pilot)).message.ask?.reason, 'denied')
  assert.equal((await reopen(pilot, randomUUID())).statusCode, 422)
  assert.equal(httpsMock.mock.callCount(), 1)
  assert.match(pilot.audit('retrieval-outcome'), /"status":"unsupported_reference".*"httpStatus":302/u)
  assert.deepEqual(readdirSync(pilot.auditDirectory).toSorted(), [
    'binding.json',
    'retrieval-attempt.json',
    'retrieval-outcome.json',
  ])
})

for (const [status, auditCause] of [
  [429, 'rate_limited'],
  ['timeout', 'timeout'],
] as const) {
  it(`persists a terminal Work outcome on public retrieval ${auditCause}`, async (t) => {
    const httpsMock = await replaceHttpsWithLocalStub(t, () => status)
    const pilot = await setup(t)
    const key = randomUUID()
    const submitted = saved(await send(pilot, key))
    assert.equal(submitted.message.ask?.state, 'blocked')
    assert.equal(submitted.message.ask.reason, 'source_unavailable')
    assert.equal(submitted.message.ask.answerId, null)
    const page = (await history(pilot)).json<ConversationMessagePage>()
    const persisted = page.messages.find(({ id }) => id === submitted.message.id)
    assert.deepEqual(persisted?.ask, submitted.message.ask)
    assert.ok(page.messages.every(({ sourceReceipts }) => sourceReceipts === undefined))
    assert.deepEqual(saved(await send(pilot, key)), submitted)
    assert.equal(saved(await send(pilot)).message.ask?.reason, 'denied')
    assert.equal(httpsMock.mock.callCount(), 1)
    assert.match(pilot.audit('retrieval-outcome'), new RegExp(`"status":"${auditCause}"`, 'u'))
    assert.ok(!readdirSync(pilot.auditDirectory).includes('reopen-attempt.json'))
  })
}

it('consumes a failed reopen and exposes its rate response without another attempt', async (t) => {
  let status = 200
  const httpsMock = await replaceHttpsWithLocalStub(t, () => status)
  const pilot = await setup(t)
  const initial = saved(await send(pilot))
  const id = initial.message.ask?.answerId
  assert.ok(id)
  status = 429
  assert.equal((await reopen(pilot, id)).statusCode, 422)
  assert.equal((await reopen(pilot, id)).statusCode, 422)
  assert.equal(httpsMock.mock.callCount(), 2)
  assert.match(pilot.audit('reopen-outcome'), /"status":"rate_limited".*"httpStatus":429/u)
})
