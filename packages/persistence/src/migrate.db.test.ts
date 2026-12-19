// The migration runner itself (level: sql-run): ledger with checksums, idempotent reruns, drift
// detection, atomic failure and concurrent runners.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { createEmptyDatabase, withClusterMigrationLock } from '@sophia/test-support'
import { migrate, MigrationDrift, readMigrations } from './migrate.ts'

/** Every migration run in tests holds the cluster-wide lock (cluster roles race across databases). */
const run = (url: string, dir: string, opts?: { dryRun?: boolean }) =>
  withClusterMigrationLock(() => migrate(url, dir, opts))

const DIR = 'db/migrations'
const cleanups: Array<() => Promise<void> | void> = []
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!()
})

async function fresh() {
  const db = await createEmptyDatabase()
  cleanups.push(() => db.drop())
  return db.ownerUrl
}
async function query<T extends pg.QueryResultRow>(url: string, sql: string, params: unknown[] = []) {
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  try {
    return (await c.query<T>(sql, params)).rows
  } finally {
    await c.end()
  }
}
function tempMigrations(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'sophia-mig-'))
  for (const [name, sql] of Object.entries(files)) writeFileSync(join(dir, name), sql)
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

describe('migration runner', () => {
  it('applies every migration once and records its exact checksum', async () => {
    const url = await fresh()
    const files = readMigrations(DIR)
    const first = await run(url, DIR)
    assert.deepEqual(
      first.rows.map((r) => r.status),
      files.map(() => 'applied'),
    )
    const ledger = await query<{ version: string; sha256: string }>(
      url,
      `SELECT version, sha256 FROM sophia_meta.schema_migrations ORDER BY version`,
    )
    assert.deepEqual(
      ledger,
      files.map((f) => ({ version: f.version, sha256: f.sha256 })),
    )

    const again = await run(url, DIR)
    assert.equal(
      again.rows.every((r) => r.status === 'already_applied'),
      true,
    )
    assert.deepEqual(await query(url, `SELECT count(*)::int AS n FROM sophia_meta.schema_migrations`), [
      { n: files.length },
    ])
  })

  it('installs sourced preview as a restricted database owner and restores the caller actor', async () => {
    const adminUrl = process.env.SOPHIA_DISPOSABLE_DATABASE_URL
    assert.ok(adminUrl)
    await withClusterMigrationLock(async () => {
      const db = await createEmptyDatabase()
      const installerUrl = new URL(db.ownerUrl)
      const database = installerUrl.pathname.slice(1)
      const installer = database + '_installer'
      const digest = 'sophia.sourced_explore_preview_digest(uuid,uuid,uuid,uuid)'
      try {
        // 0070 accepts an existing bare assembler. A role created by a restricted installer would
        // require the real Supabase postgres login under 0070's trusted-creator admission.
        await query(
          adminUrl,
          `DO $$ BEGIN
          IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='sophia_conversation_assembler') THEN
            CREATE ROLE sophia_conversation_assembler NOLOGIN NOSUPERUSER NOBYPASSRLS;
          END IF;
        END $$`,
        )
        await query(adminUrl, `CREATE ROLE ${installer} NOLOGIN NOSUPERUSER CREATEROLE NOBYPASSRLS`)
        await query(adminUrl, `ALTER DATABASE ${database} OWNER TO ${installer}`)
        installerUrl.searchParams.set('options', `-c role=${installer}`)
        const url = installerUrl.toString()
        assert.deepEqual(await query(url, `SELECT current_user::text AS role, current_setting('is_superuser') AS su`), [
          { role: installer, su: 'off' },
        ])
        const actorAcl = `SELECT paracl FROM pg_parameter_acl WHERE parname='sophia.actor_id'`
        assert.deepEqual(await query(url, actorAcl), [])
        const report = await migrate(url, DIR)
        assert.equal(report.rows.find(({ version }) => version === '0199')?.status, 'applied')
        assert.deepEqual(await query(url, actorAcl), [])
        assert.deepEqual(
          await query(
            url,
            `SELECT has_function_privilege('sophia_api',$1,'EXECUTE') AS api,
            has_function_privilege('sophia_worker',$1,'EXECUTE') AS worker`,
            [digest],
          ),
          [{ api: false, worker: false }],
        )

        const client = new pg.Client({ connectionString: url })
        await client.connect()
        try {
          const caller = '00000000-0000-4000-8000-000000000001'
          const permitActor = '00000000-0000-4000-8000-000000000002'
          const missing = '00000000-0000-4000-8000-000000000003'
          await client.query('BEGIN')
          await client.query("SELECT set_config('sophia.actor_id',$1,true)", [caller])
          assert.deepEqual(
            (
              await client.query('SELECT sophia.sourced_explore_preview_digest($1,$1,$1,$2) AS digest', [
                missing,
                permitActor,
              ])
            ).rows,
            [{ digest: null }],
          )
          assert.deepEqual((await client.query('SELECT sophia.actor_id() AS actor')).rows, [{ actor: caller }])
          await client.query('ROLLBACK')
        } finally {
          await client.end()
        }
      } finally {
        await db.drop()
        await query(adminUrl, `DROP ROLE IF EXISTS ${installer}`)
      }
    })
  })

  it('reports pending migrations on a dry run without touching the database', async () => {
    const url = await fresh()
    const report = await run(url, DIR, { dryRun: true })
    assert.equal(
      report.rows.every((r) => r.status === 'pending'),
      true,
    )
    assert.deepEqual(
      await query(url, `SELECT count(*)::int AS n FROM pg_namespace WHERE nspname IN ('sophia', 'sophia_meta')`),
      [{ n: 0 }],
    )
  })

  it('stops on checksum drift instead of skipping or re-applying an edited migration', async () => {
    const url = await fresh()
    await run(url, DIR)
    await query(url, `UPDATE sophia_meta.schema_migrations SET sha256 = repeat('0', 64) WHERE version = '0003'`)
    await assert.rejects(run(url, DIR), MigrationDrift)
  })

  it('rolls back a failing migration together with its ledger row', async () => {
    const url = await fresh()
    const dir = tempMigrations({
      '0001_ok.sql': 'BEGIN;\nCREATE TABLE public.mig_ok(id int);\nCOMMIT;\n',
      '0002_broken.sql':
        '-- fails halfway\nBEGIN;\nCREATE TABLE public.mig_half(id int);\nSELECT no_such_column FROM public.mig_ok;\nCOMMIT;\n',
    })
    await assert.rejects(run(url, dir), /0002_broken\.sql failed and was rolled back/)
    assert.deepEqual(await query(url, `SELECT version FROM sophia_meta.schema_migrations`), [{ version: '0001' }])
    assert.deepEqual(await query(url, `SELECT to_regclass('public.mig_half') IS NULL AS gone`), [{ gone: true }])
  })

  it('refuses a migration that does not own its transaction', async () => {
    const url = await fresh()
    const dir = tempMigrations({ '0001_loose.sql': 'CREATE TABLE public.loose(id int);\n' })
    await assert.rejects(run(url, dir), /must be wrapped in BEGIN/)
  })

  it('serializes two concurrent runners: one applies, the other finds everything applied', async () => {
    const url = await fresh()
    // One lock around both: the concurrency under test is on the same database, not across the cluster.
    const [a, b] = await withClusterMigrationLock(() => Promise.all([migrate(url, DIR), migrate(url, DIR)]))
    const statuses = [a, b].map((r) => [...new Set(r.rows.map((x) => x.status))].join())
    assert.deepEqual(statuses.toSorted(), ['already_applied', 'applied'])
  })
})
