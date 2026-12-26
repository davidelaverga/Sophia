import { randomBytes } from 'node:crypto'
import { createPool, withService } from '../../packages/persistence/src/index.ts'
import { finchVerifierContract, localFinchDatabase, postgresFixture } from './local-finch-verifier-contract.mjs'

const lock = (db) => db.query("SELECT pg_advisory_xact_lock(hashtext('sophia-local-finch-verifier'))")

/** Fixture-owner setup and teardown. Only the resulting login URL ever goes to the supervisor. */
export async function provisionLocalFinchVerifier(ownerUrl, scope) {
  const database = localFinchDatabase(ownerUrl)
  const login = 'finch_verifier_' + randomBytes(6).toString('hex')
  const { cutoff, fresh, observe } = finchVerifierContract(login, scope)
  if (scope.expiresAt <= Date.now() || scope.expiresAt > Date.now() + 900_000)
    throw new Error('Local Finch verifier fixture expiry must be within fifteen minutes')
  const routines = [fresh, observe]
  const databaseName = database.pathname.slice(1)
  const password = randomBytes(24).toString('hex')
  const pool = createPool(database.href, { max: 1, connectionTimeoutMillis: 1000, onIdleError: () => undefined })
  let restoreTemporary = false
  let setupComplete = false
  const retire = () =>
    withService(pool, async (db) => {
      await lock(db)
      // A COMMIT that rolled back must not restore PUBLIC TEMP over another launch.
      const schema = await db.query('SELECT FROM pg_namespace WHERE nspname=$1', [login])
      if (schema.rowCount !== 1) return
      for (const { signature } of routines) await db.query(`DROP FUNCTION IF EXISTS ${login}.${signature}`)
      await db.query(`DROP SCHEMA IF EXISTS ${login}; DROP ROLE IF EXISTS ${login}`)
      if (restoreTemporary) await db.query(`GRANT TEMPORARY ON DATABASE ${databaseName} TO PUBLIC`)
    })
  let setupFailure
  try {
    await withService(pool, async (db) => {
      await lock(db)
      const fixture = await db.query(
        `
        SELECT EXISTS (
          SELECT FROM aclexplode(coalesce(target.datacl,acldefault('d',target.datdba))) acl
          WHERE acl.grantee=0 AND acl.privilege_type='TEMPORARY'
        ) AS "publicTemporary" FROM pg_database target
        WHERE target.datname=current_database() AND target.datdba=(SELECT oid FROM pg_roles WHERE rolname=current_user)
          AND target.datname=$1 AND (${postgresFixture})
          AND NOT EXISTS (SELECT FROM pg_namespace WHERE starts_with(nspname,'finch_verifier_'))
      `,
        [databaseName],
      )
      if (fixture.rowCount !== 1) throw new Error('Local Finch verifier setup requires the disposable PG16.16 owner')
      restoreTemporary = fixture.rows[0].publicTemporary
      await db.query(`
        SET LOCAL log_statement='none';
        SET LOCAL log_min_error_statement='panic';
        SET LOCAL log_min_duration_statement=-1;
        SET LOCAL log_duration=off;
      `)
      await db.query(`
        CREATE ROLE ${login} LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION
          PASSWORD '${password}' VALID UNTIL '${cutoff}';
        REVOKE TEMPORARY ON DATABASE ${databaseName} FROM PUBLIC;
        CREATE SCHEMA ${login};
        REVOKE ALL ON SCHEMA ${login} FROM PUBLIC;
        GRANT USAGE ON SCHEMA ${login} TO ${login};
      `)
      for (const { signature, returns, body } of routines) {
        const name = `${login}.${signature}`
        await db.query(`
          CREATE FUNCTION ${name} RETURNS ${returns}
          LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $verifier$${body}$verifier$;
          REVOKE ALL ON FUNCTION ${name} FROM PUBLIC;
          GRANT EXECUTE ON FUNCTION ${name} TO ${login};
        `)
      }
      setupComplete = true
    })
  } catch (error) {
    // All DDL is transactional. Reconcile only an ambiguous COMMIT for our exact generated objects.
    const cleaned =
      !setupComplete ||
      error?.code !== 'outcome_unknown' ||
      (await retire().then(
        () => true,
        () => false,
      ))
    await pool.end()
    // Keep server/driver details, including role setup parameters, out of test output.
    setupFailure = cleaned ? 'Local Finch verifier fixture setup failed' : 'Local Finch verifier setup cleanup failed'
  }
  if (setupFailure) throw new Error(setupFailure)

  const restricted = new URL(database)
  restricted.username = login
  restricted.password = password
  let closing
  return {
    verifierUrl: restricted.href,
    close() {
      return (closing ??= retire().finally(() => pool.end()))
    },
  }
}
