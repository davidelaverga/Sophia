import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import {
  createServer,
  request,
  type IncomingHttpHeaders,
  type RequestListener,
  type OutgoingHttpHeaders,
} from 'node:http'
import { resolve as resolvePath } from 'node:path'
import { it, type TestContext } from 'node:test'
import { pathToFileURL } from 'node:url'
import type pg from 'pg'
import { createPool, recordMissionEntry, withActor } from '../../packages/persistence/src/index.ts'
import { createTestDatabase } from '../../packages/test-support/src/database.ts'
import { seedProjectWithMembers } from '../../packages/test-support/src/seed.ts'
import { viewerAuthority, viewerPool } from './authority.ts'
import { sessionPoolerFixture } from './session-pooler.fixture.ts'

const role = 'sophia_creative_flow_viewer'
const host = 'frontend-psi-eight-75.vercel.app'
const origin = 'https://studio.sophia-ei.com'
const navigation = { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'cross-site' }
const html = '<!doctype html><html><head><title>Finch</title></head><body>Fictional Finch evidence</body></html>'
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')

async function installRetainedFixture(owner: pg.Pool, api: pg.Pool) {
  const project = randomUUID()
  const founder = randomUUID()
  const session = randomUUID()
  const direction = randomUUID()
  const version = randomUUID()
  const source = randomUUID()
  const grant = randomUUID()
  const noteText = 'Fictional Finch entry for the retained viewer fixture.'
  await seedProjectWithMembers(owner, { projectId: project, admin: founder })
  const { entryId, sourceId } = await withActor(api, founder, 'write', (client) =>
    recordMissionEntry(client, project, randomUUID(), { kind: 'expectation', epistemic: 'reported', text: noteText }),
  )
  await owner.query(
    `INSERT INTO sophia.managed_explore_grants
      (project_id,id,founder_id,route_id,provider_org,provider_project,credential_generation,model,currency,
       per_turn_micros,per_session_micros,environment_micros,funding_evidence_ref,expires_at,credential_expires_at)
     VALUES ($1,$2,$3,'fixture-route','fixture','fixture',1,'fictional','USD',1,1,1,'fixture',now(),now())`,
    [project, grant, founder],
  )
  await owner.query(
    `INSERT INTO sophia.managed_explore_sessions
      (project_id,id,founder_id,member_revision,grant_id,grant_revision,route_id,credential_generation,
       seed_entry_id,seed_revision,seed_source_id,seed_sha256,seed_text,reserved_micros)
     SELECT $1,$2,$3,1,$4,1,'fixture-route',1,id,ledger_revision,source_id,$6,$7,1
     FROM sophia.mission_entries WHERE project_id=$1 AND id=$5`,
    [project, session, founder, grant, entryId, sha256(noteText), noteText],
  )
  assert.ok(sourceId)
  await owner.query(
    `INSERT INTO sophia.managed_explore_directions(project_id,session_id,id,revision,position,candidate)
     VALUES ($1,$2,$3,1,1,'{}')`,
    [project, session, direction],
  )
  await owner.query(
    `INSERT INTO sophia.source_objects(project_id,id,owner_id,scope,sha256,mime,storage_key,byte_length,eligible,state)
     VALUES ($1,$2,$3,'private',$4,'text/html',$5,$6,true,'ready')`,
    [project, source, founder, sha256(html), `inline/${project}/${source}`, Buffer.byteLength(html)],
  )
  await owner.query('INSERT INTO sophia.managed_explore_entry_bodies VALUES ($1,$2,$3)', [project, source, html])
  const versionArgs = [project, session, version, direction, source, sha256(html)]
  await owner.query(
    `INSERT INTO sophia.managed_explore_versions
      (project_id,session_id,id,number,direction_id,entry_source_id,entry_sha256,manifest_sha256,manifest,
       change_summary,acceptance_criteria,mock_replacements,limitations)
     VALUES ($1,$2,$3,1,$4,$5,$6,$6,'{"files":[]}','Fixture','{}','{}','{}')`,
    versionArgs,
  )
  const { rows: versions } = await owner.query<{ manifest: string }>(
    `UPDATE sophia.managed_explore_versions v SET manifest=sophia.managed_explore_manifest(v,$4),
      manifest_sha256=sophia.managed_explore_manifest_digest(v,$4) WHERE (project_id,session_id,id)=($1,$2,$3)
     RETURNING manifest_sha256 AS manifest`,
    [project, session, version, Buffer.byteLength(html)],
  )
  const manifest = versions[0]?.manifest
  assert.ok(manifest)

  const migrations = new URL('../../db/migrations/', import.meta.url)
  for (const file of (await readdir(migrations)).filter((name) => /^\d{4}_.+\.sql$/u.test(name)).toSorted()) {
    if (file.slice(0, 4) > '0137') await owner.query(await readFile(new URL(file, migrations), 'utf8'))
  }
  const mint = () =>
    withActor(api, founder, 'write', async (client) => {
      const { rows } = await client.query<{ result: { token: string } }>(
        'SELECT sophia.issue_managed_explore_preview($1,$2,$3,$4,$5,$6) AS result',
        [project, session, version, randomUUID(), manifest, sha256(html)],
      )
      const token = rows[0]?.result.token
      assert.ok(token)
      return token
    })
  return { project, source, mint }
}

async function bundleHandler(path: string): Promise<RequestListener> {
  const bundle: unknown = await import(path)
  if (typeof bundle === 'object' && bundle !== null && 'default' in bundle && typeof bundle.default === 'function') {
    return bundle.default as RequestListener
  }
  throw new Error('Viewer handler missing from bundle')
}

interface FixtureResponse {
  status: number | undefined
  headers: IncomingHttpHeaders
  body: string
}

async function serve(t: TestContext, handle: RequestListener) {
  const server = createServer(handle)
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  t.after(() => new Promise<void>((closed) => server.close(() => closed())))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  return (method: string, path: string, headers: OutgoingHttpHeaders = {}, body?: string) =>
    new Promise<FixtureResponse>((resolve, reject) => {
      const outgoing = request(
        {
          hostname: '127.0.0.1',
          port: address.port,
          method,
          path,
          headers: { Host: host, ...headers },
        },
        (response) => {
          const chunks: Buffer[] = []
          response.on('data', (chunk: Buffer) => chunks.push(chunk))
          response.on('error', reject)
          response.on('end', () =>
            resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString() }),
          )
        },
      )
      outgoing.on('error', reject)
      outgoing.setTimeout(8000, () => outgoing.destroy(new Error('Viewer fixture timed out')))
      outgoing.end(body)
    })
}

for (const mode of ['direct', 'supavisor-session-v1'] as const)
  it(`serves an inline PostgreSQL permit and closes on authority drift (${mode})`, async (t) => {
    const disposable = new URL(process.env.SOPHIA_DISPOSABLE_DATABASE_URL ?? '')
    assert.equal(disposable.hostname, '127.0.0.1')
    assert.equal(disposable.username, 'postgres')
    assert.ok(process.env.CF_VIEWER_TEST_BUNDLE)
    const artifact = pathToFileURL(resolvePath(process.env.CF_VIEWER_TEST_BUNDLE)).href
    const off = await serve(t, await bundleHandler(`${artifact}?off-${mode}`))
    assert.equal((await off('GET', '/preview/shell', navigation)).status, 404)

    const db = await createTestDatabase(undefined, { throughMigration: '0137', assembler: false })
    const owner = createPool(db.ownerUrl)
    const api = createPool(db.apiUrl)
    t.after(async () => {
      await api.end()
      await owner.end()
      await db.drop()
    })
    const fixture = await installRetainedFixture(owner, api)
    const password = randomBytes(24).toString('hex')
    await owner.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}'`)
    t.after(async () => {
      const admin = createPool(disposable.href)
      try {
        await admin.query(`DROP ROLE IF EXISTS ${role}`)
      } finally {
        await admin.end()
      }
    })
    const binding = new URL(db.ownerUrl)
    binding.username = role
    binding.password = password
    const fixtureDirectory = process.env.CF_VIEWER_TLS_FIXTURE
    assert.ok(fixtureDirectory, 'Disposable viewer TLS fixture directory required')
    const pooled = mode === 'supavisor-session-v1' ? await sessionPoolerFixture(binding, fixtureDirectory) : undefined
    if (pooled) t.after(() => pooled.close())
    const grant = (action: 'GRANT' | 'REVOKE', privileges: string) =>
      owner.query(`${action} ${privileges} ${action === 'GRANT' ? 'TO' : 'FROM'} ${role}`)
    await grant('GRANT', 'USAGE ON SCHEMA sophia')
    const routine = 'EXECUTE ON FUNCTION sophia.mark_managed_explore_preview_served(text)'
    await grant('GRANT', 'EXECUTE ON FUNCTION sophia.resolve_managed_explore_preview(text)')

    process.env.SOPHIA_CREATIVE_FLOW_VIEWER = 'fixed-v1'
    process.env.SOPHIA_CREATIVE_FLOW_VIEWER_DATABASE_URL = pooled?.binding ?? binding.href
    if (pooled) process.env.SOPHIA_CREATIVE_FLOW_VIEWER_DATABASE_TRANSPORT = mode
    try {
      const send = await serve(t, await bundleHandler(`${artifact}?on-${mode}`))
      assert.equal((await send('GET', '/preview/shell', navigation)).status, 404, 'missing mark grant')
      await grant('GRANT', routine)
      const restrictedPool = viewerPool(binding.href)
      try {
        await viewerAuthority(restrictedPool).check()
        await assert.rejects(restrictedPool.query('SELECT title FROM sophia.projects'), { code: '42501' })
        await assert.rejects(restrictedPool.query('SELECT sophia.actor_id()'), { code: '42501' })
      } finally {
        await restrictedPool.end()
      }
      assert.equal((await send('GET', '/preview/shell', navigation)).status, 200)
      assert.equal((await send('GET', '/health')).status, 404)
      assert.equal((await send('GET', '/api/v1/projects')).status, 404)
      assert.equal((await send('GET', '/preview/shell', { ...navigation, Host: 'studio.sophia-ei.com' })).status, 404)

      const permit = await fixture.mint()
      const servedAt = async (token: string) => {
        const { rows } = await owner.query<{ served_at: Date | null }>(
          'SELECT served_at FROM sophia.managed_explore_preview_permits WHERE token_sha256=$1',
          [sha256(token)],
        )
        assert.ok(rows[0])
        return rows[0].served_at
      }
      const inspect = (method: string) =>
        send(method, '/preview/entry', { Origin: origin, 'X-Sophia-Preview-Permit': permit })
      const document = (token: string) =>
        send(
          'POST',
          '/preview/document',
          {
            ...navigation,
            Origin: origin,
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': 71,
          },
          `permit=${token}`,
        )
      const head = await inspect('HEAD')
      assert.equal(head.status, 200)
      assert.equal(head.headers['x-sophia-preview-entry-sha256'], sha256(html))
      assert.equal((await inspect('GET')).body, html)
      assert.equal(await servedAt(permit), null)
      const result = await document(permit)
      assert.equal(result.status, 200)
      assert.ok(result.body.includes('Fictional Finch evidence'))
      assert.ok(!result.body.includes(permit))
      const first = await servedAt(permit)
      assert.ok(first instanceof Date)
      assert.equal((await document(permit)).status, 200)
      assert.deepEqual(await servedAt(permit), first)

      await grant('GRANT', 'SELECT (title) ON sophia.projects')
      assert.equal((await document(permit)).status, 404, 'direct column grant')
      await grant('REVOKE', 'SELECT (title) ON sophia.projects')
      await grant('GRANT', 'EXECUTE ON FUNCTION sophia.actor_id()')
      assert.equal((await document(permit)).status, 404, 'additional routine grant')
      await grant('REVOKE', 'EXECUTE ON FUNCTION sophia.actor_id()')
      await grant('GRANT', 'sophia_api')
      assert.equal((await document(permit)).status, 404, 'role membership')
      await grant('REVOKE', 'sophia_api')
      const installer = 'cf_viewer_fixture_installer'
      await owner.query(`CREATE ROLE ${installer} NOLOGIN`)
      try {
        await owner.query(`GRANT ${role} TO ${installer} WITH ADMIN TRUE, INHERIT FALSE, SET FALSE`)
        const membership = await owner.query<{ admin_option: boolean; inherit_option: boolean; set_option: boolean }>(
          `SELECT admin_option, inherit_option, set_option FROM pg_auth_members
         WHERE roleid = '${role}'::regrole AND member = '${installer}'::regrole`,
        )
        assert.deepEqual(membership.rows, [{ admin_option: true, inherit_option: false, set_option: false }])
        assert.equal((await document(permit)).status, 404, 'incoming ADMIN-only membership')
      } finally {
        await owner.query(`DROP ROLE ${installer}`)
      }
      assert.equal((await document(permit)).status, 200, 'same permit recovers after membership removal')
      assert.deepEqual(await servedAt(permit), first)
      await grant('REVOKE', routine)
      assert.equal((await document(permit)).status, 404, 'revoked mark grant')
      await grant('GRANT', routine)

      await owner.query('DELETE FROM sophia.managed_explore_entry_bodies WHERE (project_id,source_id)=($1,$2)', [
        fixture.project,
        fixture.source,
      ])
      await owner.query(
        "UPDATE sophia.source_objects SET storage_key='objects/'||project_id||'/'||id WHERE (project_id,id)=($1,$2)",
        [fixture.project, fixture.source],
      )
      const external = await fixture.mint()
      assert.equal((await document(external)).status, 404, 'object-store-only entry')
      assert.equal(await servedAt(external), null)
      await owner.query(
        "UPDATE sophia.source_objects SET storage_key='inline/'||project_id||'/'||id WHERE (project_id,id)=($1,$2)",
        [fixture.project, fixture.source],
      )
      await owner.query('INSERT INTO sophia.managed_explore_entry_bodies VALUES ($1,$2,$3)', [
        fixture.project,
        fixture.source,
        html,
      ])

      const unavailable = await fixture.mint()
      await owner.query('UPDATE sophia.source_objects SET eligible=false WHERE (project_id,id)=($1,$2)', [
        fixture.project,
        fixture.source,
      ])
      assert.equal((await document(unavailable)).status, 404, 'revoked source')
      assert.equal(await servedAt(unavailable), null)
      assert.equal((await document('e'.repeat(64))).status, 404, 'unknown permit')
      if (pooled) assert.ok(pooled.negotiated.length > 0)
    } finally {
      delete process.env.SOPHIA_CREATIVE_FLOW_VIEWER
      delete process.env.SOPHIA_CREATIVE_FLOW_VIEWER_DATABASE_URL
      delete process.env.SOPHIA_CREATIVE_FLOW_VIEWER_DATABASE_TRANSPORT
    }
  })
