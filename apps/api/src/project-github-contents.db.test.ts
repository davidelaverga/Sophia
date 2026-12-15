import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, it } from 'node:test'
import type {
  AddressedConversationInputSend,
  ConversationInputRecorded,
  ConversationMessagePage,
} from '@sophia/contracts'
import { parseWorkSourceExcerpt } from '@sophia/contracts/validate'
import { createPool, lockWorkGitHubConnection, readMembership, withActor } from '@sophia/persistence'
import { createTestDatabase, type TestDatabase } from '@sophia/test-support'
import type { FastifyInstance } from 'fastify'
import pg from 'pg'
import {
  readPinnedGitBlob,
  servePinnedGitHubContents,
  type ContentsStubMode,
  type ContentsStubRequest,
} from '../scripts/project-github-contents-stub.ts'
import {
  sampleLocator,
  sampleQuestion,
  seedSyntheticWork,
  setWorkGitHubConnection,
  syntheticWorkAuth,
  type SyntheticWorkFixture,
} from '../scripts/synthetic-work-seed.ts'
import { buildApp } from './app.ts'
import {
  createLoopbackGitHubContents,
  githubContentsPath,
  loopbackContentsProvider,
  pinnedGitHubContentsTarget,
} from './project-github-contents.ts'

const target = pinnedGitHubContentsTarget
let db: TestDatabase
let app: FastifyInstance
let owner: pg.Pool
let pool: pg.Pool
let fixture: SyntheticWorkFixture
let stub: Awaited<ReturnType<typeof servePinnedGitHubContents>>
let auth: Awaited<ReturnType<typeof syntheticWorkAuth>>
let mode: ContentsStubMode = 'normal'
const requests: ContentsStubRequest[] = []

before(async () => {
  db = await createTestDatabase(undefined, { assembler: false })
  owner = new pg.Pool({ connectionString: db.ownerUrl })
  pool = createPool(db.apiUrl)
  auth = await syntheticWorkAuth()
  fixture = await seedSyntheticWork(owner, pool, db.ownerUrl, auth.actors, true)
  stub = await servePinnedGitHubContents(
    (event) => requests.push(event),
    () => mode,
  )
  app = buildApp({
    pool,
    verifyActor: auth.verifyActor,
    conversations: true,
    conversationInputs: true,
    conversationInputAddressing: true,
    syntheticSourceBoundWork: true,
    projectGitHubContentsOrigin: stub.origin,
  })
})

after(async () => {
  await app?.close()
  await stub?.close()
  await pool?.end()
  await owner?.end()
  await db?.drop()
})

const headers = (role: string) => ({
  authorization: 'Bearer ' + (auth.identities.find((i) => i.role === role)?.token ?? ''),
})
const conversationPath = () => `/api/v1/conversations/${fixture.conversationId}`
const list = () =>
  app.inject({ url: `/api/v1/projects/${fixture.project.projectId}/conversations`, headers: headers('editor') })
const history = (role = 'editor') => app.inject({ url: `${conversationPath()}/messages`, headers: headers(role) })
const reopen = (id: string, role = 'editor') =>
  app.inject({ url: `${conversationPath()}/messages/${id}/source-excerpt`, headers: headers(role) })

function send(key = randomUUID(), role = 'editor') {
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
  return app.inject({
    method: 'POST',
    url: `${conversationPath()}/inputs/addressed`,
    headers: { ...headers(role), 'idempotency-key': key },
    payload,
  })
}

function recorded(response: Awaited<ReturnType<typeof send>>) {
  assert.equal(response.statusCode, 202, response.body)
  return response.json<ConversationInputRecorded>()
}

function answerId(receipt: ConversationInputRecorded) {
  assert.equal(receipt.message.ask?.state, 'answered')
  assert.ok(receipt.message.ask.answerId)
  return receipt.message.ask.answerId
}

async function persisted(inputId: string) {
  const { rows } = await owner.query<{ body: string | null; derived: string | null; read_count: number }>(
    `SELECT m.body,b.body AS derived,b.retrieval_count AS read_count
     FROM sophia.conversation_source_bound_replies b JOIN sophia.conversation_replies r
       ON r.project_id=b.project_id AND r.id=b.reply_id
     LEFT JOIN sophia.conversation_messages m ON m.project_id=r.project_id AND m.id=r.answer_id
     WHERE b.input_id=$1`,
    [inputId],
  )
  assert.equal(rows.length, 1)
  const [row] = rows
  assert.ok(row)
  return row
}

function checkReopenedSource(
  raw: unknown,
  github: NonNullable<ConversationMessagePage['messages'][number]['sourceReceipts']>['github'],
) {
  const { github: reopened, excerpt } = parseWorkSourceExcerpt(raw)
  assert.deepEqual(reopened, github)
  assert.equal(excerpt, readPinnedGitBlob().toString('utf8').split('\n').slice(27, 34).join('\n'))
  const { httpStatus, ...withoutStatus } = reopened
  assert.equal(httpStatus, 200)
  assert.throws(() => parseWorkSourceExcerpt({ github: withoutStatus, excerpt }), /WorkSourceExcerpt/u)
}

it('addresses one saved Work reply via exactly one GET and freshly reopens the verified pinned source', async () => {
  const firstRequest = requests.length
  const started = Date.now()
  const key = randomUUID()
  const [first, second] = await Promise.all([send(key), send(key)])
  const send1 = recorded(first)
  const duplicate = recorded(second)
  assert.equal(send1.input.id, duplicate.input.id)
  const id = answerId(send1)
  assert.equal(answerId(duplicate), id)
  const historyResponse = await history()
  assert.equal(historyResponse.statusCode, 200)
  const answer = historyResponse.json<ConversationMessagePage>().messages.find((message) => message.id === id)
  assert.ok(answer?.sourceReceipts)
  assert.match(answer.text ?? '', /two days/u)
  assert.match(answer.text ?? '', /requestRendition calls the rendition route with the project ID and native task ID/u)
  assert.match(answer.text ?? '', /token and idempotency key/u)
  assert.doesNotMatch(answer.text ?? '', /worker renders|publishes|deployment/u)
  const { knowledge, github } = answer.sourceReceipts
  assert.equal(knowledge.projectId, fixture.project.projectId)
  assert.equal(knowledge.artifactVersionId, fixture.report.first.id)
  assert.ok(github)
  const { fetchedAt, ...coordinates } = github
  assert.deepEqual(coordinates, {
    provider: loopbackContentsProvider,
    connectionId: fixture.connection?.connectionId,
    repositoryId: target.repositoryId,
    commitSha: target.commitSha,
    path: target.path,
    startLine: target.startLine,
    endLine: target.endLine,
    blobSha: target.blobSha,
    httpStatus: 200,
    permalink: `https://github.com/${target.repository}/blob/${target.commitSha}/${target.path}#L28-L34`,
  })
  assert.equal(new Date(fetchedAt).toISOString(), fetchedAt)
  assert.ok(Date.parse(fetchedAt) >= started && Date.parse(fetchedAt) <= Date.now())
  assert.equal(requests.length, firstRequest + 1)
  const reopened = await reopen(id)
  assert.equal(reopened.statusCode, 200)
  assert.equal(reopened.headers['cache-control'], 'no-store')
  checkReopenedSource(reopened.json<unknown>(), github)
  assert.deepEqual(
    requests.slice(firstRequest).map(({ method, path, status }) => ({ method, path, status })),
    Array.from({ length: 2 }, () => ({ method: 'GET', path: githubContentsPath(target), status: 200 })),
  )
  assert.deepEqual(await persisted(send1.input.id), {
    read_count: 1,
    derived: answer.text,
    body: 'Source-bound Work reply.',
  })
})

it('redacts history, list and reopen after connection revocation without removing the actor membership', async () => {
  const submitted = recorded(await send())
  const id = answerId(submitted)
  assert.match((await list()).body, /requestRendition/u)
  const projectId = fixture.project.projectId
  const firstRequest = requests.length
  assert.equal((await reopen(id, 'viewer')).statusCode, 422)
  assert.equal((await reopen(id, 'outsider')).statusCode, 422)
  assert.doesNotMatch((await history('viewer')).body, /requestRendition|github_contents_loopback_v1/u)
  assert.notEqual((await send(randomUUID(), 'viewer')).statusCode, 202)
  assert.notEqual((await send(randomUUID(), 'outsider')).statusCode, 202)
  await setWorkGitHubConnection(owner, projectId, false)
  try {
    assert.equal(
      (await withActor(pool, auth.actors.editor, 'read', (client) => readMembership(client, projectId)))?.role,
      'editor',
    )
    const reopened = await reopen(id)
    assert.equal(reopened.statusCode, 422)
    assert.doesNotMatch(reopened.body, /excerpt|requestRendition/u)
    const page = (await history()).json<ConversationMessagePage>()
    const redactedAnswer = page.messages.find((message) => message.id === id)
    assert.equal(redactedAnswer?.text, null)
    assert.equal(redactedAnswer?.sourceReceipts, undefined)
    const question = page.messages.find((message) => message.id === submitted.message.id)
    assert.equal(question?.ask?.state, 'blocked')
    assert.doesNotMatch((await list()).body, /requestRendition|github_contents_loopback_v1/u)
    const denied = recorded(await send())
    assert.equal(denied.message.ask?.reason, 'denied')
    assert.deepEqual(await persisted(denied.input.id), { read_count: 0, derived: null, body: null })
    assert.equal(requests.length, firstRequest)
  } finally {
    await setWorkGitHubConnection(owner, projectId, true)
  }
  assert.equal((await reopen(id)).statusCode, 422)
  assert.ok(answerId(recorded(await send())))
  assert.equal(requests.length, firstRequest + 1)
})

it('fences the approved repository and exact immutable resource before HTTP', async () => {
  const id = answerId(recorded(await send()))
  const firstRequest = requests.length
  for (const [field, invalid, original] of [
    ['repository_id', '42', target.repositoryId],
    ['commit_sha', '0'.repeat(40), target.commitSha],
    ['path', 'README.md', target.path],
    ['start_line', 27, target.startLine],
    ['blob_sha', '1'.repeat(40), target.blobSha],
  ] as const) {
    const sql = `UPDATE sophia.project_work_github_connections SET ${field}=$2 WHERE project_id=$1`
    await owner.query(sql, [fixture.project.projectId, invalid])
    try {
      const denied = recorded(await send())
      assert.equal(denied.message.ask?.reason, 'denied')
      assert.equal((await persisted(denied.input.id)).read_count, 0)
      assert.equal((await reopen(id)).statusCode, 422)
      assert.equal(requests.length, firstRequest)
    } finally {
      await owner.query(sql, [fixture.project.projectId, original])
    }
  }
})

it('settles handled HTTP failures without a fallback, redirect, answer body or source receipt', async () => {
  const firstRequest = requests.length
  const cases = [
    ['rate_limit', 'retryable'],
    ['stall', 'retryable'],
    ['redirect', 'source_unavailable'],
    ['changed_blob', 'source_unavailable'],
    ['oversize', 'source_unavailable'],
    ['forbidden', 'source_unavailable'],
  ] as const
  try {
    for (const [index, [failure, reason]] of cases.entries()) {
      mode = failure
      const result = recorded(await send())
      assert.equal(result.message.ask?.reason, reason)
      assert.deepEqual(await persisted(result.input.id), { read_count: 1, derived: null, body: null })
      assert.equal(requests.length, firstRequest + index + 1)
    }
  } finally {
    mode = 'normal'
  }
})

it('keeps the connection table private and denies current actors outside the Work grant', async () => {
  const projectId = fixture.project.projectId
  const saved = answerId(recorded(await send()))
  const response = (await history()).json<ConversationMessagePage>()
  const connectionId = response.messages.find((message) => message.id === saved)?.sourceReceipts?.github?.connectionId
  assert.ok(connectionId)
  await assert.rejects(pool.query('SELECT * FROM sophia.project_work_github_connections'), /permission denied/u)
  const result = await withActor(pool, auth.actors.viewer, 'write', (client) =>
    lockWorkGitHubConnection(client, projectId, connectionId),
  )
  assert.equal(result, null)
  const firstRequest = requests.length
  await owner.query('UPDATE sophia.conversation_grants SET state=$2 WHERE project_id=$1 AND current', [
    projectId,
    'disabled',
  ])
  try {
    const locked = await withActor(pool, auth.actors.editor, 'write', (client) =>
      lockWorkGitHubConnection(client, projectId, connectionId),
    )
    assert.equal(locked, null)
    assert.equal((await reopen(saved)).statusCode, 422)
    assert.equal(recorded(await send()).message.ask?.reason, 'denied')
    assert.equal(requests.length, firstRequest)
  } finally {
    await owner.query('UPDATE sophia.conversation_grants SET state=$2 WHERE project_id=$1 AND current', [
      projectId,
      'enabled',
    ])
  }
})

it('refuses non-loopback, default-port, path and credential origins at composition', () => {
  for (const origin of [
    'https://api.github.com',
    'http://localhost:9000',
    'http://127.0.0.1:80',
    'http://127.000.0.1:9000',
    'http://127.0.0.1:9000/source',
    'http://user:pass@127.0.0.1:9000',
  ])
    assert.throws(() => createLoopbackGitHubContents(origin))
})
