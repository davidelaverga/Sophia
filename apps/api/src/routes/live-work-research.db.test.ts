import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, it } from 'node:test'
import type { FastifyInstance } from 'fastify'
import pg from 'pg'
import { createPool, startAddressedConversationInput, withActor } from '@sophia/persistence'
import { createTestDatabase, seedProject, type TestDatabase } from '@sophia/test-support'
import { syntheticWorkAuth } from '../../scripts/synthetic-work-seed.ts'
import { buildApp } from '../app.ts'
import { liveWorkResearchRoutes } from './live-work-research.ts'

let database: TestDatabase
let pool: pg.Pool
let owner: pg.Pool
let app: FastifyInstance
let off: FastifyInstance
let projectId: string
let conversationId: string
let auth: Awaited<ReturnType<typeof syntheticWorkAuth>>
const key = randomUUID()
const body = {
  briefDecisionId: randomUUID(),
  question: 'What can the approved fictional Finch evidence establish?',
}

before(async () => {
  database = await createTestDatabase(undefined, { assembler: false, throughMigration: '0193' })
  pool = createPool(database.apiUrl)
  owner = new pg.Pool({ connectionString: database.ownerUrl })
  auth = await syntheticWorkAuth()
  const { admin, editor, viewer } = auth.actors
  ;({ projectId } = await seedProject(database.ownerUrl, { admin, editors: [editor], viewers: [viewer] }))
  await owner.query("SELECT sophia.set_conversation_settings($1, 'enabled', 'Fictional Finch Work')", [projectId])
  await owner.query(
    "SELECT sophia.set_research_grant($1, 'enabled', 5, 40, 'web-pilot-v1', 'approval:cf06-disposable')",
    [projectId],
  )
  const conversation = await withActor(pool, editor, 'write', (client) =>
    startAddressedConversationInput(
      client,
      projectId,
      randomUUID(),
      {
        title: 'Fictional Finch Work',
        text: 'Open the fictional Brief in Work.',
        interactionContract: 'automatic_v1',
        addressingVersion: 1,
        mentions: [],
      },
      'Fictional editor',
    ),
  )
  conversationId = conversation.conversationId
  off = buildApp({ pool, verifyActor: auth.verifyActor })
  liveWorkResearchRoutes(off, { pool })
  app = buildApp({ pool, verifyActor: auth.verifyActor })
  liveWorkResearchRoutes(app, { pool, enabled: true })
})

after(async () => {
  await app?.close()
  await off?.close()
  await pool?.end()
  await owner?.end()
  await database?.drop()
})

function tokenFor(role: 'editor' | 'viewer') {
  const identity = auth.identities.find((item) => item.role === role)
  assert.ok(identity)
  return identity.token
}

function send(target: FastifyInstance, token?: string, payload: object = body) {
  return target.inject({
    method: 'POST',
    url: `/api/v1/conversations/${conversationId}/research/qualified`,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'idempotency-key': key },
    payload,
  })
}

async function persistedCounts() {
  const { rows } = await owner.query<{
    inputs: number
    messages: number
    tasks: number
    allowances: number
    outbox: number
  }>(
    `SELECT
       (SELECT count(*)::int FROM sophia.saved_conversation_inputs WHERE project_id=$1) AS inputs,
       (SELECT count(*)::int FROM sophia.conversation_messages WHERE project_id=$1) AS messages,
       (SELECT count(*)::int FROM sophia.research_tasks WHERE project_id=$1) AS tasks,
       (SELECT count(*)::int FROM sophia.research_allowances WHERE project_id=$1) AS allowances,
       (SELECT count(*)::int FROM sophia.outbox WHERE project_id=$1) AS outbox`,
    [projectId],
  )
  return rows
}

it('does not register the qualified route by default', async () => {
  assert.equal((await send(off, tokenFor('editor'))).statusCode, 404)
})

it('requires a valid signature and rejects browser-supplied authority', async () => {
  assert.equal((await send(app)).statusCode, 401)
  assert.equal((await send(app, 'invalid')).statusCode, 401)
  const token = tokenFor('editor')
  for (const data of [
    { ...body, question: ' \t ' },
    { ...body, projectId },
    { ...body, actorId: auth.actors.admin },
    { ...body, ownerId: auth.actors.admin },
    { ...body, urls: ['https://unread.example.test/'] },
    { ...body, resourceId: randomUUID() },
  ]) {
    assert.equal((await send(app, token, data)).statusCode, 422)
  }
})

it('refuses initial and repeated signed starts atomically without the qualified command', async () => {
  const initialCounts = await persistedCounts()
  const token = tokenFor('editor')
  for (const authorization of [token, token, tokenFor('viewer')]) {
    const response = await send(app, authorization)
    assert.equal(response.statusCode, 503)
    assert.equal(response.headers['cache-control'], 'private, no-store')
    assert.match(response.body, /"code":"native_capability_unavailable"/)
  }
  assert.deepEqual(await persistedCounts(), initialCounts)
})

it('requires the operation grant and rolls back an invalid database reply', async () => {
  // A deliberately invalid command checks API permissions and rollback without admitting a task.
  await owner.query(`
    CREATE TABLE sophia.qualified_work_research_test_calls(actor_id uuid NOT NULL);
    CREATE FUNCTION sophia.start_qualified_work_research(uuid,uuid,text,text)
    RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $body$
    BEGIN
      INSERT INTO sophia.qualified_work_research_test_calls VALUES (sophia.actor_id());
      RETURN '{}'::jsonb;
    END $body$;
    REVOKE ALL ON FUNCTION sophia.start_qualified_work_research(uuid,uuid,text,text) FROM PUBLIC;
  `)
  const editor = tokenFor('editor')
  const noExecute = await send(app, editor)
  assert.equal(noExecute.statusCode, 503)
  assert.match(noExecute.body, /"code":"native_capability_unavailable"/)

  await owner.query('GRANT EXECUTE ON FUNCTION sophia.start_qualified_work_research(uuid,uuid,text,text) TO sophia_api')
  assert.equal((await send(app, tokenFor('viewer'))).statusCode, 403)
  const invalidReceipt = await send(app, editor)
  assert.equal(invalidReceipt.statusCode, 503)
  assert.match(invalidReceipt.body, /"code":"unavailable"/)
  const result = await owner.query('SELECT actor_id FROM sophia.qualified_work_research_test_calls')
  assert.equal(result.rowCount, 0)
})
