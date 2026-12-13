// The production API role, signed actor verification and all migrations run on disposable PostgreSQL.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { randomUUID } from 'node:crypto'
import { parseCreativeFlowResourceView } from '@sophia/contracts/validate'
import { withActor } from '@sophia/persistence'
import {
  bindings,
  CREATIVE_FLOW_PATH,
  EDITOR,
  FINCH,
  OWNER,
  VIEWER,
  installFinchResourceFixture,
  signedFinchToken,
} from './creative-flow-resource-fixture.ts'

const act = (resourceId: string, selectionRevision: string, action: 'connect' | 'revoke' = 'connect') => ({
  action,
  resourceId,
  selectionRevision,
})

describe('CF-04 simulated resource boundary', () => {
  let fixture: Awaited<ReturnType<typeof installFinchResourceFixture>>
  before(async () => {
    fixture = await installFinchResourceFixture()
  })
  after(async () => fixture?.close())

  async function req(method: 'GET' | 'PUT', who: string | null, payload?: object, off = false) {
    const app = off ? fixture.off : fixture.app
    return app.inject({
      method,
      url: CREATIVE_FLOW_PATH,
      headers: who ? { authorization: `Bearer ${await signedFinchToken(who)}` } : {},
      ...(payload && { payload }),
    })
  }

  it('refuses stock, unsigned, removed-scope and viewer requests without disclosing records', async () => {
    assert.equal((await req('GET', OWNER, undefined, true)).statusCode, 404)
    assert.equal((await req('PUT', OWNER, act(bindings.first, '1:0'), true)).statusCode, 404)
    assert.equal((await req('GET', null)).statusCode, 401)
    for (const actor of [VIEWER, randomUUID()]) {
      assert.equal((await req('GET', actor)).statusCode, 404)
      assert.equal((await req('PUT', actor, act(bindings.first, '1:0'))).statusCode, 404)
    }
    const editor = parseCreativeFlowResourceView((await req('GET', EDITOR)).json<unknown>())
    assert.deepEqual(
      editor.resources.map(({ resourceId }) => resourceId),
      [bindings.foreign],
    )
    assert.equal((await req('PUT', EDITOR, act(bindings.first, editor.selectionRevision))).statusCode, 404)
  })

  it('allows only an existing qualified binding of this owner and project; selection and revocation survive fresh reads', async () => {
    const initial = await req('GET', OWNER)
    assert.equal(initial.statusCode, 200, initial.body)
    assert.equal(initial.headers['cache-control'], 'no-store')
    assert.doesNotMatch(initial.body, /secretRef|qualificationRef|noCashEvidence|accountId|purchased|balance/)
    const { mode, connectedResourceId, resources, selectionRevision } = parseCreativeFlowResourceView(
      initial.json<unknown>(),
    )
    assert.equal(mode, 'simulation')
    assert.equal(connectedResourceId, null)
    assert.deepEqual(
      resources.map(({ resourceId, status, capMicros }) => [resourceId, status, capMicros]),
      [
        [bindings.first, 'eligible', 7_000_000],
        [bindings.second, 'eligible', 4_000_000],
        [bindings.expired, 'expired', 7_000_000],
        [bindings.unknown, 'unknown', null],
      ],
    )
    await rejectsInvalidSelection(selectionRevision)
    const concurrent = await Promise.all([
      req('PUT', OWNER, act(bindings.first, selectionRevision)),
      req('PUT', OWNER, act(bindings.first, selectionRevision)),
    ])
    assert.deepEqual(
      concurrent.map((r) => r.statusCode).toSorted((left, right) => left - right),
      [200, 409],
    )
    const connected = parseCreativeFlowResourceView((await req('GET', OWNER)).json<unknown>())
    assert.equal(connected.connectedResourceId, bindings.first)

    const switched = await req('PUT', OWNER, act(bindings.second, connected.selectionRevision))
    assert.equal(switched.statusCode, 200, switched.body)
    const next = parseCreativeFlowResourceView(switched.json<unknown>())
    assert.equal(next.connectedResourceId, bindings.second)
    assert.equal(next.resources.find((r) => r.resourceId === next.connectedResourceId)?.payer, 'Finch simulator B')
    assert.equal((await req('PUT', OWNER, act(bindings.first, connected.selectionRevision, 'revoke'))).statusCode, 409)
    const revoked = await req('PUT', OWNER, act(bindings.second, next.selectionRevision, 'revoke'))
    assert.equal(revoked.statusCode, 200, revoked.body)
    const reloaded = parseCreativeFlowResourceView((await req('GET', OWNER)).json<unknown>())
    assert.equal(reloaded.connectedResourceId, null)
    assert.equal(reloaded.resources.find((r) => r.resourceId === bindings.second)?.status, 'revoked')
    assert.equal((await req('PUT', OWNER, act(bindings.second, reloaded.selectionRevision))).statusCode, 409)
  })

  async function rejectsInvalidSelection(revision: string) {
    for (const binding of [bindings.foreign, bindings.otherProject, bindings.unmarked]) {
      assert.equal((await req('PUT', OWNER, act(binding, revision))).statusCode, 404)
    }
    for (const binding of [bindings.unknown, bindings.expired]) {
      assert.equal((await req('PUT', OWNER, act(binding, revision))).statusCode, 409)
    }
    for (const forbidden of [{ scope: 'personal' }, { apiKey: 'fixture-only-rejected-field' }, { ownerId: EDITOR }]) {
      assert.equal((await req('PUT', OWNER, { ...act(bindings.first, revision), ...forbidden })).statusCode, 422)
    }
  }

  it('checks current membership and fences a previous epoch after rejoining', async () => {
    const original = parseCreativeFlowResourceView((await req('GET', OWNER)).json<unknown>())
    assert.equal((await req('PUT', OWNER, act(bindings.first, original.selectionRevision))).statusCode, 200)
    const old = parseCreativeFlowResourceView((await req('GET', OWNER)).json<unknown>())
    await fixture.owner.query(
      'UPDATE sophia.project_members SET active=false,revision=revision+1 WHERE project_id=$1 AND actor_id=$2',
      [FINCH, OWNER],
    )
    assert.equal((await req('GET', OWNER)).statusCode, 404)
    assert.equal((await req('PUT', OWNER, act(bindings.first, old.selectionRevision))).statusCode, 404)
    await fixture.owner.query(
      'UPDATE sophia.project_members SET active=true,revision=revision+1 WHERE project_id=$1 AND actor_id=$2',
      [FINCH, OWNER],
    )
    assert.equal((await req('PUT', OWNER, act(bindings.first, old.selectionRevision))).statusCode, 409)
    assert.equal(parseCreativeFlowResourceView((await req('GET', OWNER)).json<unknown>()).connectedResourceId, null)
  })

  it('denies table access and keeps simulated selections out of provider funding', async () => {
    await assert.rejects(
      withActor(fixture.api, OWNER, 'read', (client) =>
        client.query('SELECT * FROM sophia.creative_flow_resource_selections'),
      ),
      { code: 'forbidden' },
    )
    const { rows } = await fixture.owner.query<{ denial: string | null }>(
      `SELECT sophia.creative_flow_funding_denial(r, now()) AS denial
       FROM sophia.creative_flow_resources r WHERE id = $1`,
      [bindings.first],
    )
    assert.equal(rows[0]?.denial, 'simulated_resource')
    const effects = await fixture.owner.query<{ total: string }>(`
      SELECT ((SELECT count(*) FROM sophia.creative_flow_operations) +
              (SELECT count(*) FROM sophia.creative_flow_budget) +
              (SELECT count(*) FROM sophia.conversation_grants))::text AS total`)
    assert.equal(effects.rows[0]?.total, '0')
  })
})
