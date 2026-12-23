import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { SignJWT } from 'jose'
import type pg from 'pg'
import { buildSignedApp } from './app.ts'
import { createActorVerifier } from './auth.ts'
import { FINCH_WORK_REPLY_SCHEMA } from './finch-work-reply.ts'

const scope = { actorId: randomUUID(), projectId: randomUUID(), conversationId: randomUUID() }
const otherActor = randomUUID()
const otherWork = randomUUID()
const otherProject = randomUUID()
const incumbentWork = randomUUID()
const replyId = randomUUID()
const messageId = randomUUID()
const created = new Date('2026-12-23T12:00:00Z')
const issuer = 'http://127.0.0.1/auth/v1'
const secret = randomBytes(32)
const verifyActor = createActorVerifier({ issuer, audience: 'authenticated', secret: secret.toString('base64url') })
const signed = async (id: string, guest = false) =>
  'Bearer ' +
  (await new SignJWT({
    role: 'authenticated',
    is_anonymous: guest,
    user_metadata: { full_name: 'Fictional Finch' },
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(id)
    .setIssuer(issuer)
    .setAudience('authenticated')
    .setExpirationTime('5m')
    .sign(Buffer.from(secret.toString('base64url'))))

// The test runs the real signed HTTP routes. The scripted SQL replies isolate API wiring from migration acceptance.
function database() {
  let installed = true
  let eligible = true
  const advisoryActors: string[] = []
  const recoveries: { actor: string; args: unknown[] }[] = []
  const saved = new Set<unknown>()
  const sends: { actor: string; id: string; ask: boolean; scoped: boolean }[] = []
  const connect = () => {
    let actor = ''
    let read = false
    const names = new Map<string, string>([
      [scope.conversationId, scope.projectId],
      [otherWork, scope.projectId],
      [incumbentWork, otherProject],
    ])
    const readRows = (sql: string, args: unknown[]) => {
      if (sql === FINCH_WORK_REPLY_SCHEMA) return { rows: [{ ok: installed }] }
      if (sql.startsWith('SELECT sophia.conversation_access'))
        return {
          rows: [{ access: { member: true, writer: true, admin: false, state: 'enabled', policy: null } }],
        }
      if (sql.includes('ORDER BY c.last_at DESC')) return { rows: [] }
      if (sql.startsWith('SELECT sophia.conversation_ask_capability')) return { rows: [{ reason: null }] }
      if (sql.startsWith('SELECT sophia.conversation_finch_reply_capability')) {
        assert.equal(read, true)
        assert.deepEqual(args, [scope.projectId, scope.conversationId])
        advisoryActors.push(actor)
        return { rows: [{ reason: eligible ? null : 'replies_not_enabled' }] }
      }
      if (sql.startsWith('SELECT project_id FROM sophia.conversations')) {
        const project_id = names.get(String(args[0]))
        return { rows: project_id ? [{ project_id }] : [] }
      }
      return undefined
    }
    const writeRows = (sql: string, args: unknown[]) => {
      if (sql.startsWith('SELECT sophia.name_actor')) return { rows: [{ shown: 'Fictional Finch' }] }
      if (sql.startsWith('SELECT sophia.recover_finch_conversation_message')) {
        assert.equal(read, false)
        recoveries.push({ actor, args })
        const [conversationId, key] = args
        const receipt = saved.has(key) ? { conversationId, messageId, sophia: 'asked', replyId } : null
        return { rows: [{ receipt }] }
      }
      const scoped = sql.startsWith('SELECT sophia.send_finch_conversation_message')
      if (scoped || sql.startsWith('SELECT sophia.send_conversation_message')) {
        assert.equal(read, false)
        const id = String(args[0])
        const ask = scoped || args[3] === true
        sends.push({ actor, id, ask, scoped })
        if (scoped) saved.add(args[1])
        return {
          rows: [
            {
              receipt: {
                conversationId: id,
                messageId,
                sophia: ask ? 'asked' : 'not_asked',
                replyId: ask ? replyId : null,
              },
            },
          ],
        }
      }
      return undefined
    }
    const messageRows = (sql: string) => {
      if (sql.includes('WHERE m.id = $1') || sql.includes('WHERE a.id = $1')) {
        const ask = sends.at(-1)?.ask === true
        return {
          rows: [
            {
              id: messageId,
              seq: '1',
              author: 'member',
              actor_id: actor,
              author_name: 'Fictional Finch',
              body: 'Fictional Work text.',
              created_at: created,
              withdrawn_at: null,
              ask_id: ask ? replyId : null,
              ask_state: ask ? (eligible ? 'pending' : 'blocked') : null,
              ask_reason: ask && !eligible ? 'grant_disabled' : null,
              ask_answer: null,
              ask_at: ask ? created : null,
              ask_settled: null,
              reply_id: null,
            },
          ],
        }
      }
      return undefined
    }
    const query = (sql: string, args: unknown[] = []) => {
      if (sql.startsWith('BEGIN')) {
        read = sql.includes('READ ONLY')
        return { rows: [] }
      }
      if (sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] }
      if (sql.startsWith("SELECT set_config('sophia.actor_id'")) {
        actor = String(args[0])
        return { rows: [] }
      }
      assert.ok(actor)
      const result = readRows(sql, args) ?? writeRows(sql, args) ?? messageRows(sql)
      if (!result) throw new Error('Unexpected SQL in signed route fixture')
      return result
    }
    return Promise.resolve({
      query: (sql: string, args?: unknown[]) => Promise.resolve(query(sql, args)),
      release() {},
    })
  }
  return {
    pool: { connect } as unknown as pg.Pool,
    sends,
    recoveries,
    advisoryActors,
    setInstalled: (value: boolean) => {
      installed = value
    },
    setEligible: (value: boolean) => {
      eligible = value
    },
  }
}

const list = (projectId: string) => `/api/v1/projects/${projectId}/conversations`
const messages = (id: string) => `/api/v1/conversations/${id}/messages`

test('only the exact signed founder gets the scoped advisory and the incumbent list is preserved', async (t) => {
  const db = database()
  const app = buildSignedApp({ pool: db.pool, conversations: true, verifyActor }, scope, true)
  t.after(() => app.close())
  const owner = await signed(scope.actorId)
  const capability = async (authorization: string, projectId = scope.projectId) => {
    const result = await app.inject({ url: list(projectId), headers: { authorization } })
    assert.equal(result.statusCode, 200)
    if (projectId === scope.projectId) assert.equal(result.headers['cache-control'], 'private, no-store')
    assert.doesNotMatch(result.body, new RegExp(scope.conversationId))
    return result.json<{ capability: { ask: string; askReason: string | null } }>().capability
  }
  assert.deepEqual(await capability(owner), {
    state: 'enabled',
    write: true,
    moderate: false,
    ask: 'unavailable',
    askReason: 'finch_work_reply_ready',
  })
  assert.equal((await capability(await signed(otherActor))).askReason, 'finch_work_reply_only')
  const guest = await app.inject({
    url: list(scope.projectId),
    headers: { authorization: await signed(scope.actorId, true) },
  })
  assert.equal(guest.statusCode, 403)
  assert.equal((await capability(owner, otherProject)).ask, 'available')
  assert.deepEqual(db.advisoryActors, [scope.actorId])
  db.setEligible(false)
  assert.equal((await capability(owner)).askReason, 'finch_work_reply_only')
  db.setInstalled(false)
  assert.equal((await capability(owner)).askReason, 'finch_work_reply_only')
  assert.deepEqual(db.advisoryActors, [scope.actorId, scope.actorId])
})

test('old signed sends cannot start or use a different Finch Work, and Team and other projects remain ordinary', async (t) => {
  const db = database()
  const app = buildSignedApp({ pool: db.pool, conversations: true, verifyActor }, scope, true)
  t.after(() => app.close())
  const owner = await signed(scope.actorId)
  const send = (id: string, authorization: string, askSophia: boolean) =>
    app.inject({
      method: 'POST',
      url: messages(id),
      headers: { authorization, 'idempotency-key': randomUUID() },
      payload: { text: 'Fictional Work text.', askSophia },
    })
  const start = await app.inject({
    method: 'POST',
    url: list(scope.projectId),
    headers: { authorization: owner, 'idempotency-key': randomUUID() },
    payload: { title: 'Another Work', text: 'Fictional Work text.', askSophia: true },
  })
  assert.equal(start.statusCode, 403)
  assert.equal((await send(otherWork, owner, true)).statusCode, 403)
  assert.equal((await send(scope.conversationId, await signed(otherActor), true)).statusCode, 403)
  assert.equal((await send(scope.conversationId, await signed(scope.actorId, true), true)).statusCode, 403)
  db.setInstalled(false)
  assert.equal((await send(scope.conversationId, owner, true)).statusCode, 403)
  assert.deepEqual(db.sends, [])
  db.setInstalled(true)
  assert.equal((await send(otherWork, owner, false)).statusCode, 202)
  assert.equal((await send(incumbentWork, owner, true)).statusCode, 202)
  assert.equal((await send(scope.conversationId, owner, true)).statusCode, 202)
  assert.deepEqual(
    db.sends.map(({ id, ask, scoped }) => [id, ask, scoped]),
    [
      [otherWork, false, false],
      [incumbentWork, true, false],
      [scope.conversationId, true, true],
    ],
  )
})

test('the ordinary pilot is off until explicitly selected with a complete signed tuple', async (t) => {
  const db = database()
  assert.throws(
    () => buildSignedApp({ pool: db.pool, conversations: true, verifyActor }, null, true),
    /require a configured signed pilot scope/,
  )
  const app = buildSignedApp({ pool: db.pool, conversations: true, verifyActor }, scope)
  t.after(() => app.close())
  const result = await app.inject({
    url: list(scope.projectId),
    headers: { authorization: await signed(scope.actorId) },
  })
  assert.equal(result.statusCode, 200)
  assert.equal(result.json<{ capability: { ask: string } }>().capability.ask, 'available')
  assert.deepEqual(db.advisoryActors, [])
})

test('signed Finch recovery reads only the original receipt, including after availability ends', async (t) => {
  const db = database()
  const app = buildSignedApp({ pool: db.pool, conversations: true, verifyActor }, scope, true)
  t.after(() => app.close())
  const authorization = await signed(scope.actorId)
  const key = randomUUID()
  const payload = { text: 'Fictional Work text.', askSophia: true }
  const headers = { authorization, 'idempotency-key': key }
  const path = messages(scope.conversationId)
  const sent = await app.inject({ method: 'POST', url: path, headers, payload })
  assert.equal(sent.statusCode, 202)
  db.setEligible(false)
  const recover = (id: string, nextHeaders = headers, askSophia = true) =>
    app.inject({
      method: 'POST',
      url: messages(id) + '/receipt',
      headers: nextHeaders,
      payload: { ...payload, askSophia },
    })
  const recovered = await recover(scope.conversationId)
  assert.equal(recovered.statusCode, 200)
  assert.equal(recovered.headers['cache-control'], 'private, no-store')
  assert.equal(recovered.json<{ message: { id: string } }>().message.id, messageId)
  assert.deepEqual(recovered.json<{ reply: { id: string; state: string } }>().reply.state, 'blocked')

  db.setEligible(true)
  const missKey = randomUUID()
  const miss = await recover(scope.conversationId, { ...headers, 'idempotency-key': missKey })
  assert.equal(miss.statusCode, 409)
  assert.equal(miss.json<{ code: string }>().code, 'invalid_state')
  assert.equal((await recover(otherWork)).statusCode, 403)
  assert.equal((await recover(incumbentWork)).statusCode, 403)
  assert.equal(
    (await recover(scope.conversationId, { ...headers, authorization: await signed(otherActor) })).statusCode,
    403,
  )
  assert.equal((await recover(scope.conversationId, headers, false)).statusCode, 403)
  db.setInstalled(false)
  assert.equal((await recover(scope.conversationId)).statusCode, 403)
  assert.equal(db.sends.length, 1)
  assert.deepEqual(
    db.recoveries,
    [key, missKey].map((id) => ({
      actor: scope.actorId,
      args: [scope.conversationId, id, payload.text],
    })),
  )
})
