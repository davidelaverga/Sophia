// Signed requests for Team, ordinary Ask, and selected Knowledge Ask in one conversation and one current grant.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, describe, it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import {
  parseConversationInputRecorded,
  parseConversationMessagePage,
  parseConversationMessageSent,
  parseCreativeFlowResourceView,
} from '@sophia/contracts/validate'
import { ANSWER, QUESTION, installSimulatedWorkFixture } from './creative-flow-ask.fixture.ts'
import {
  bindings,
  CREATIVE_FLOW_PATH,
  EDITOR,
  FINCH,
  OTHER,
  OWNER,
  VIEWER,
  signedFinchToken,
} from './creative-flow-resource-fixture.ts'

type Fixture = Awaited<ReturnType<typeof installSimulatedWorkFixture>>
const absence = /CF04(?:B)?_\w*CANARY|credentialRef|GitHub/
const stamp = (id: string, revision: string, project = FINCH) => `"${project}/${id}/${revision}"`

const threadPath = (f: Fixture) => `/api/v1/conversations/${f.conversationId}`

interface SendOptions {
  key?: string | undefined
  selection?: string | undefined
  token?: string | undefined
}

function post(f: Fixture, path: string, payload: object, options: SendOptions = {}) {
  const { key = randomUUID(), selection, token = f.token } = options
  return f.app.inject({
    method: 'POST',
    url: path,
    payload,
    headers: {
      authorization: `Bearer ${token}`,
      'idempotency-key': key,
      ...(selection ? { 'x-sophia-simulation-selection': selection } : {}),
    },
  })
}

async function changeBinding(f: Fixture, resourceId: string, action: 'connect' | 'revoke' = 'connect') {
  const headers = { authorization: `Bearer ${f.token}` }
  const read = await f.app.inject({ method: 'GET', url: CREATIVE_FLOW_PATH, headers })
  const { selectionRevision } = parseCreativeFlowResourceView(read.json<unknown>())
  const res = await f.app.inject({
    method: 'PUT',
    url: CREATIVE_FLOW_PATH,
    headers,
    payload: { action, resourceId, selectionRevision },
  })
  assert.equal(res.statusCode, 200, res.body)
  return stamp(resourceId, parseCreativeFlowResourceView(res.json<unknown>()).selectionRevision)
}

function ordinary(f: Fixture, selection?: string, key = randomUUID()) {
  return post(f, `${threadPath(f)}/messages`, { text: QUESTION, askSophia: true }, { key, selection })
}

const teamBody = (text: string) => ({
  interactionContract: 'automatic_v1',
  addressingVersion: 1,
  text,
  mentions: [],
  replyToMessageId: null,
})

function passage(f: Fixture, text: string, options: SendOptions = {}) {
  const knowledge = f.knowledge
  assert.ok(knowledge)
  const { artifactId, versionId, locator } = knowledge
  return post(
    f,
    `${threadPath(f)}/inputs/addressed`,
    {
      ...teamBody(text),
      knowledgePassage: { version: 1, artifactId, artifactVersionId: versionId, locator },
    },
    options,
  )
}

async function readMessages(f: Fixture) {
  const res = await f.app.inject({
    method: 'GET',
    url: `${threadPath(f)}/messages`,
    headers: { authorization: `Bearer ${f.token}` },
  })
  assert.equal(res.statusCode, 200, res.body)
  assert.doesNotMatch(res.body, absence)
  return parseConversationMessagePage(res.json<unknown>()).messages
}

async function awaitedOrdinary(f: Fixture) {
  const until = AbortSignal.timeout(20_000)
  while (true) {
    until.throwIfAborted()
    const messages = await readMessages(f)
    if (messages.some((message) => message.text === ANSWER)) return
    await delay(50, undefined, { signal: until })
  }
}

function accepted(res: Awaited<ReturnType<typeof passage>>) {
  assert.equal(res.statusCode, 202, res.body)
  assert.doesNotMatch(res.body, absence)
  return parseConversationInputRecorded(res.json<unknown>()).message
}

describe('CF-04B one Work conversation with ordinary and selected passage Ask', () => {
  let f: Fixture
  let selection: string
  let key: string

  before(async () => {
    f = await installSimulatedWorkFixture({ includeKnowledge: true, totalCallCap: 4 })
  })
  after(async () => f?.close())

  it('keeps Team as an addressed post and accepts only explicit, owner-authorized Ask intents', async () => {
    const team = await post(f, `${threadPath(f)}/inputs/addressed`, teamBody('Team-only comparison'))
    assert.equal(accepted(team).ask, null)
    assert.equal((await ordinary(f)).statusCode, 409)
    assert.equal((await passage(f, QUESTION)).statusCode, 409)
    selection = await changeBinding(f, bindings.first)
    assert.equal((await passage(f, QUESTION, { selection, token: await signedFinchToken(VIEWER) })).statusCode, 403)
    assert.equal((await passage(f, QUESTION, { selection, token: await signedFinchToken(EDITOR) })).statusCode, 409)
    assert.equal((await passage(f, QUESTION, { selection: stamp(bindings.first, '1:1', OTHER) })).statusCode, 403)
    assert.equal(
      (await post(f, `${threadPath(f)}/inputs/addressed`, teamBody('Wrong precondition'), { selection })).statusCode,
      409,
    )
    assert.equal(f.traces.length, 0)
  })

  it('keeps the exact Knowledge receipt after ordinary Ask uses the same current grant', async () => {
    key = randomUUID()
    const asked = accepted(await passage(f, QUESTION, { selection, key }))
    assert.equal(asked.ask?.state, 'answered')
    const reqKey = randomUUID()
    const original = await ordinary(f, selection, reqKey)
    assert.equal(original.statusCode, 202, original.body)
    const receipt = parseConversationMessageSent(original.json<unknown>())
    assert.equal(receipt.sophia, 'asked')
    const duplicate = await ordinary(f, selection, reqKey)
    assert.equal(parseConversationMessageSent(duplicate.json<unknown>()).message.id, receipt.message.id)
    await awaitedOrdinary(f)
    assert.deepEqual(f.traces, [{ canary: false, question: true, noTools: true }])

    const replay = accepted(await passage(f, QUESTION, { selection, key }))
    assert.equal(replay.ask?.answerId, asked.ask.answerId)
    assert.equal((await passage(f, QUESTION, { selection: stamp(bindings.first, '1:0'), key })).statusCode, 409)
    const answer = (await readMessages(f)).find(({ id }) => id === asked.ask?.answerId)
    const source = f.knowledge
    assert.ok(source)
    assert.deepEqual(answer?.sourceReceipts, {
      version: 1,
      knowledge: {
        projectId: FINCH,
        artifactId: source.artifactId,
        artifactVersionId: source.versionId,
        locator: source.locator,
      },
    })
    assert.match(answer?.text ?? '', /shore analyst.*assign.*immediately/i)
    const { rows } = await f.owner.query<{ grants: number }>(
      'SELECT count(*)::int AS grants FROM sophia.conversation_grants WHERE project_id=$1 AND current',
      [FINCH],
    )
    assert.equal(rows[0]?.grants, 1)
  })

  it('abstains for missing and contradictory information, and shares the current grant call cap', async () => {
    for (const text of [
      'What was the chief engineer’s actual explanation?',
      'Which workflow lets shore assign first, Direction A and Direction B?',
    ]) {
      const withheld = accepted(await passage(f, text, { selection }))
      assert.deepEqual(
        [withheld.ask?.state, withheld.ask?.reason, withheld.ask?.answerId],
        ['blocked', 'insufficient_evidence', null],
      )
    }
    assert.equal((await passage(f, QUESTION, { selection })).statusCode, 409)
    assert.equal((await ordinary(f, selection)).statusCode, 409)
    const { rows } = await f.owner.query<{ reads: number; reservations: number }>(`
      SELECT (SELECT count(*)::int FROM sophia.conversation_source_bound_replies WHERE simulation_selection IS NOT NULL AND retrieval_count=1) AS reads,
      (SELECT count(*)::int FROM sophia.conversation_reservations) AS reservations`)
    assert.deepEqual(rows[0], { reads: 3, reservations: 1 })
    const replay = accepted(await passage(f, QUESTION, { selection, key }))
    assert.equal(replay.ask?.state, 'answered')
    assert.ok((await readMessages(f)).find(({ id }) => id === replay.ask?.answerId)?.sourceReceipts)
    assert.equal(f.traces.length, 1)
  })

  it('refuses stale, switched and revoked selections and hides the original source on exact-key replay', async () => {
    const switched = await changeBinding(f, bindings.second)
    assert.equal((await passage(f, QUESTION, { selection })).statusCode, 409)
    assert.equal((await passage(f, QUESTION, { selection: switched })).statusCode, 409)
    const prior = accepted(await passage(f, QUESTION, { selection, key }))
    assert.deepEqual(
      [prior.ask?.state, prior.ask?.reason, prior.ask?.answerId],
      ['blocked', 'source_unavailable', null],
    )
    await changeBinding(f, bindings.second, 'revoke')
    assert.equal((await passage(f, QUESTION, { selection: switched })).statusCode, 409)
    assert.equal(f.traces.length, 1)
  })
})

it('keeps the existing citation fence when native qualification replaces the current grant', async () => {
  const f = await installSimulatedWorkFixture({ includeKnowledge: true })
  try {
    const selection = await changeBinding(f, bindings.first)
    const key = randomUUID()
    const original = accepted(await passage(f, QUESTION, { selection, key }))
    assert.equal(original.ask?.state, 'answered')
    assert.ok((await readMessages(f)).find(({ id }) => id === original.ask?.answerId)?.sourceReceipts)

    await f.owner.query('SELECT sophia.conversation_new_lineage($1,$2)', [
      FINCH,
      {
        unit: 'calls_tokens',
        routeId: 'fixture-c06-native',
        credentialRef: 'fixture-no-credential',
        ownerResourceRef: 'fixture-native-requalification',
        approvalRef: 'fixture-replaces-current-lineage',
        expiresAt: '2099-12-01T10:00:00Z',
        maxCallsPerReply: 1,
        totalCallCap: 10,
        replyTokenCap: 1000,
        totalTokenCap: 10000,
        subjects: [OWNER],
      },
    ])

    const selected = await f.app.inject({
      method: 'GET',
      url: CREATIVE_FLOW_PATH,
      headers: { authorization: `Bearer ${f.token}` },
    })
    assert.equal(selected.statusCode, 200, selected.body)
    const view = parseCreativeFlowResourceView(selected.json<unknown>())
    assert.equal(stamp(bindings.first, view.selectionRevision), selection)
    const replay = accepted(await passage(f, QUESTION, { selection, key }))
    assert.deepEqual(
      [replay.ask?.state, replay.ask?.reason, replay.ask?.answerId],
      ['blocked', 'source_unavailable', null],
    )
    assert.ok(!(await readMessages(f)).some(({ sourceReceipts }) => sourceReceipts))
    assert.equal((await ordinary(f, selection)).statusCode, 409)
    assert.equal((await passage(f, QUESTION, { selection })).statusCode, 409)
    assert.equal(f.traces.length, 0)
  } finally {
    await f.close()
  }
})
