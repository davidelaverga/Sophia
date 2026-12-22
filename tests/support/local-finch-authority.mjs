import { createPool, runtimeTokenHash, withService } from '../../packages/persistence/src/index.ts'
import {
  finchVerifierContract,
  localFinchDatabase,
  postgresFixture,
  verifierLogin,
} from './local-finch-verifier-contract.mjs'

const qualification = `
WITH login AS (
  SELECT * FROM pg_roles WHERE rolname=$1 AND rolname=session_user AND rolname=current_user
), owned_schema AS (
  SELECT ns.* FROM pg_namespace ns JOIN pg_database db ON db.datdba=ns.nspowner
  WHERE ns.nspname=$1 AND db.datname=current_database()
), routines AS (
  SELECT p.* FROM pg_proc p JOIN owned_schema ns ON p.pronamespace=ns.oid AND p.proowner=ns.nspowner
), app_schema AS (
  SELECT oid FROM pg_namespace WHERE NOT starts_with(nspname,'pg_') AND nspname<>'information_schema'
)
SELECT (${postgresFixture}) AND EXISTS (
  SELECT FROM login u WHERE u.rolcanlogin AND NOT (u.rolsuper OR u.rolbypassrls OR u.rolcreatedb OR u.rolcreaterole
    OR u.rolreplication OR u.rolinherit)
    AND u.rolvaliduntil=$6::timestamptz AND u.rolvaliduntil>clock_timestamp()
    AND NOT EXISTS (SELECT FROM pg_auth_members m WHERE u.oid IN (m.member,m.roleid))
    AND NOT EXISTS (SELECT FROM pg_shdepend d
      WHERE d.refclassid='pg_authid'::regclass AND d.refobjid=u.oid AND d.deptype='o')
) AND EXISTS (
  SELECT FROM owned_schema ns WHERE has_schema_privilege(ns.oid,'USAGE')
    AND NOT has_schema_privilege(ns.oid,'CREATE, USAGE WITH GRANT OPTION')
)
AND NOT has_database_privilege(current_database(),'CREATE,TEMP,CONNECT WITH GRANT OPTION')
AND NOT has_schema_privilege('sophia','USAGE,CREATE') AND NOT has_schema_privilege('sophia_secrets','USAGE,CREATE')
AND NOT EXISTS (SELECT FROM app_schema ns WHERE has_schema_privilege(ns.oid,'CREATE'))
AND NOT EXISTS (
  SELECT FROM pg_class c JOIN app_schema ns ON ns.oid=c.relnamespace
  WHERE CASE
    WHEN c.relkind='S' THEN has_sequence_privilege(c.oid,'USAGE,SELECT,UPDATE')
    WHEN c.relkind IN ('r','p','v','m','f') THEN
      has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      OR has_any_column_privilege(c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
    ELSE false END
)
AND (SELECT count(*) FROM routines)=2
AND NOT EXISTS (
  SELECT FROM (VALUES ($2::regprocedure,$4::text,'uuid'::regtype), ($3::regprocedure,$5::text,'jsonb'::regtype))
    expected(oid,body,result_type)
  LEFT JOIN routines p ON p.oid=expected.oid
  WHERE (p.prosecdef AND p.prolang=(SELECT oid FROM pg_language WHERE lanname='sql')
    AND p.prorettype=expected.result_type AND NOT p.proretset
    AND p.proconfig=ARRAY['search_path=pg_catalog'] AND p.prosrc=expected.body
    AND has_function_privilege(p.oid,'EXECUTE')
    AND ARRAY(SELECT a::text FROM unnest(p.proacl) a ORDER BY a::text COLLATE "C")
      =ARRAY(SELECT a::text FROM unnest(ARRAY[
        makeaclitem(p.proowner,p.proowner,'EXECUTE',false),
        makeaclitem((SELECT oid FROM login),p.proowner,'EXECUTE',false)
      ]) a ORDER BY a::text COLLATE "C")) IS DISTINCT FROM true
)
AND NOT EXISTS (
  SELECT FROM pg_proc p JOIN app_schema ns ON ns.oid=p.pronamespace
  WHERE has_schema_privilege(ns.oid,'USAGE') AND has_function_privilege(p.oid,'EXECUTE')
    AND p.oid NOT IN ($2::regprocedure,$3::regprocedure)
) AS qualified
`

/** The supervisor accepts only the fixture's dedicated execute-only login. */
export function localFinchAuthority(verifierUrl) {
  const endpoint = localFinchDatabase(verifierUrl)
  const login = endpoint.username
  if (!verifierLogin.test(login)) throw new Error('Local Finch requires a restricted verifier login')
  const pool = createPool(endpoint.href, { max: 1, connectionTimeoutMillis: 1000, onIdleError: () => undefined })
  let tokenHash
  let resourceId
  let leaseId

  const read = (signal, fn) => withService(pool, fn, { signal, deadline: performance.now() + 2000 })
  return {
    async freshRegistration({ token, ...scope }, signal) {
      const expected = finchVerifierContract(login, scope)
      tokenHash = runtimeTokenHash(token)
      resourceId = await read(signal, async (db) => {
        const { rows } = await db.query(qualification, [
          login,
          login + '.' + expected.fresh.signature,
          login + '.' + expected.observe.signature,
          expected.fresh.body,
          expected.observe.body,
          expected.cutoff,
        ])
        if (rows[0]?.qualified !== true) throw new Error('Local Finch verifier login or binding is not qualified')
        const fresh = await db.query(`SELECT ${login}.fresh($1) AS "resourceId"`, [tokenHash])
        return fresh.rows[0]?.resourceId
      }).catch(() => {
        throw new Error('Local Finch verifier login or binding is not qualified')
      })
      if (!resourceId) throw new Error('Local Finch needs a fresh scoped runtime registration on PG16.16')
      return resourceId
    },
    bindLease(value) {
      leaseId = value
    },
    verify({ bridge, ids, delivery, reservationId, callId, epoch }, signal, use = (observed) => observed) {
      return read(signal, async (db) => {
        const { rows } = await db.query(`SELECT ${login}.observe($1,$2,$3,$4,$5,$6,$7,$8) AS observed`, [
          tokenHash,
          leaseId,
          bridge,
          ids.attemptId,
          delivery.commandId,
          reservationId,
          callId,
          epoch,
        ])
        const observed = rows[0]?.observed
        if (
          !observed ||
          observed.resourceId !== resourceId ||
          observed.leaseId !== leaseId ||
          observed.nativeSessionId !== ids.nativeSessionId
        )
          return null
        // The native scope locks the project and grant. Begin a send under that fence without waiting
        // for its response in the transaction, so Stop can take the same lock while the call is open.
        return use({ ...observed, expiresAt: new Date(observed.expiresAt) })
      })
    },
    close: () => pool.end(),
  }
}
