import { createPool, runtimeTokenHash, withService } from '../../packages/persistence/src/index.ts'

const scope = `
WITH admitted AS MATERIALIZED (
  SELECT * FROM sophia.native_interactive_runtime_scope($1, $2, $3, $4::jsonb, true)
)
SELECT a.id AS "runId", a.actor_id AS "actorId", a.project_id AS "projectId", a.attempt_id AS "attemptId",
       q.id AS "grantId", q.resource_id AS "resourceId", q.runtime_id AS "runtimeId", a.lease_id AS "leaseId",
       q.executor_digest AS "closure", q.bundle, q.dsh_version AS "dshVersion",
       q.tool_digest AS "toolDigest", q.route_digest AS "routeDigest", q.preset_digest AS "presetDigest",
       q.sandbox_digest AS "sandboxDigest", q.egress_digest AS "egressDigest", q.provider, q.model,
       q.expires_at AS "expiresAt", budget.id AS "budgetId", budget.payer_ref AS "payerRef",
       cmd.id AS "commandId", cmd.authority_epoch::text AS "authorityEpoch",
       cmd.body->'payload'->>'route' AS "routeId",
       cmd.body->'payload'->>'role' AS "roleId",
       cmd.body->'payload'->>'interactiveToolDigest' AS "commandToolDigest",
       cmd.body->'payload'->>'interactiveRevisionBindingSha256' AS "commandBinding",
       rev.binding_sha256 AS "revisionBinding", receipt.native_session_id AS "nativeSessionId"
FROM admitted a
JOIN sophia.native_interactive_grants q ON (q.project_id,q.id,q.actor_id)=(a.project_id,a.grant_id,a.actor_id)
JOIN sophia.native_interactive_budgets budget ON (budget.project_id,budget.id)=(q.project_id,q.budget_id)
JOIN sophia.jobs job ON (job.project_id,job.id)=(a.project_id,a.task_id)
JOIN sophia.runtime_commands cmd
  ON (cmd.project_id,cmd.attempt_id,cmd.command_id,cmd.runtime_id)=(a.project_id,a.attempt_id,job.command_id,q.runtime_id)
JOIN sophia.runtime_receipts receipt ON (receipt.project_id,receipt.runtime_command_id)=(cmd.project_id,cmd.id)
JOIN sophia.research_reservations res ON (res.project_id,res.allowance_id)=(a.project_id,a.allowance_id)
LEFT JOIN sophia.native_interactive_revisions rev ON (rev.project_id,rev.run_id)=(a.project_id,a.id)
WHERE cmd.kind='create' AND receipt.stage='delivered' AND receipt.native_session_id=($4::jsonb->>'nativeSessionId')
  AND res.id=$5 AND res.reservation_key=receipt.native_session_id||':'||$6
  AND res.state='reserved' AND res.kind='model' AND res.purpose='call' AND res.provider=q.provider
  AND cmd.authority_epoch=$7::bigint
`

/** Keep the fixture owner login inside the supervisor. Use the existing native authority function for every check. */
export function localFinchAuthority(databaseUrl) {
  const db = new URL(databaseUrl)
  if (!['postgres:', 'postgresql:'].includes(db.protocol) || db.hostname !== '127.0.0.1' || !db.port ||
      !db.username || !db.password || !/^\/sophia_t_[a-f0-9]{12}$/.test(db.pathname) ||
      db.hash || (db.search && db.search !== '?sslmode=disable')) {
    throw new Error('Local Finch requires a disposable TCP loopback database')
  }
  const pool = createPool(db.href, { max: 1, connectionTimeoutMillis: 1000, onIdleError: () => undefined })
  let tokenHash
  let runtime
  let leaseId

  const read = (signal, fn) => withService(pool, fn, { signal, deadline: performance.now() + 2000 })
  return {
    async freshRegistration({ runtimeId, projectId, runtimeUnitId, token }, signal) {
      tokenHash = runtimeTokenHash(token)
      const rows = await read(signal, async (db) => (await db.query(`
        SELECT resource_id AS "resourceId" FROM sophia.runtime_instances
        WHERE id=$1 AND project_id=$2 AND runtime_unit_id=$3 AND token_sha256=$4
          AND state='active' AND lease_id IS NULL AND bridge_instance_id IS NULL
          AND current_setting('server_version_num')::integer=160016
          AND host(inet_server_addr())='127.0.0.1' AND host(inet_client_addr())='127.0.0.1'
      `, [runtimeId, projectId, runtimeUnitId, tokenHash])).rows)
      runtime = rows[0]
      if (!runtime) throw new Error('Local Finch needs a fresh scoped runtime registration on PG16.16')
      return runtime.resourceId
    },
    bindLease(value) {
      leaseId = value
    },
    verify({ runtimeUnitId, bridge, ids, reservationId, callId, epoch }, signal, use = (observed) => observed) {
      return read(signal, async (db) => {
        const { rows } = await db.query(scope, [
          tokenHash, runtimeUnitId, bridge, JSON.stringify(ids), reservationId, callId, epoch,
        ])
        const observed = rows[0]
        if (rows.length !== 1 || observed.resourceId !== runtime.resourceId || observed.leaseId !== leaseId) return null
        // The native scope locks the project and grant. Begin a send under that fence without waiting
        // for its response in the transaction, so Stop can take the same lock while the call is open.
        return use(observed)
      })
    },
    close: () => pool.end(),
  }
}
