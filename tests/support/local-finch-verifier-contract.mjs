import { finchUuid } from '../../apps/worker/src/creative-flow-finch-wire.ts'

export const verifierLogin = /^finch_verifier_[a-f0-9]{12}$/
export const fixtureDatabase = /^\/sophia_t_[a-f0-9]{12}$/

export function localFinchDatabase(value) {
  if (typeof value !== 'string' || !URL.canParse(value))
    throw new Error('Local Finch requires a disposable TCP loopback database')
  const url = new URL(value)
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.hostname !== '127.0.0.1' ||
    !url.port ||
    !url.username ||
    !url.password ||
    !fixtureDatabase.test(url.pathname) ||
    url.hash ||
    (url.search && url.search !== '?sslmode=disable')
  ) {
    throw new Error('Local Finch requires a disposable TCP loopback database')
  }
  return url
}

export const postgresFixture = `current_setting('server_version_num')::integer=160016
  AND host(inet_server_addr())='127.0.0.1' AND host(inet_client_addr())='127.0.0.1'`

export function finchVerifierContract(
  login,
  { projectId, actorId, conversationId, runtimeId, runtimeUnitId, expiresAt },
) {
  // All strings interpolated into the fixture's DDL have a canonical, restricted alphabet.
  if (
    !verifierLogin.test(login) ||
    ![projectId, actorId, conversationId, runtimeId].every((id) => typeof id === 'string' && finchUuid.test(id)) ||
    typeof runtimeUnitId !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/.test(runtimeUnitId) ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= 0 ||
    expiresAt > 253402300799999
  ) {
    throw new Error('Local Finch verifier binding is invalid')
  }
  const cutoff = new Date(expiresAt).toISOString()
  const registered = `session_user='${login}' AND (${postgresFixture}) AND clock_timestamp()<'${cutoff}'::timestamptz
    AND runtime.id='${runtimeId}'::uuid AND runtime.project_id='${projectId}'::uuid
    AND runtime.runtime_unit_id='${runtimeUnitId}' AND runtime.token_sha256=$1 AND runtime.state='active'
    AND EXISTS (
      SELECT FROM sophia.conversations work
      JOIN sophia.conversation_settings settings USING (project_id)
      JOIN sophia.projects project ON project.id=work.project_id
      JOIN sophia.project_members member ON member.project_id=work.project_id
      WHERE work.project_id=runtime.project_id AND work.id='${conversationId}'::uuid
        AND work.state='open' AND settings.state='enabled' AND project.archived_at IS NULL
        AND member.actor_id='${actorId}'::uuid AND member.active AND member.role IN ('admin','editor')
    )`
  return {
    cutoff,
    fresh: {
      signature: 'fresh(bytea)',
      returns: 'uuid',
      body: `
SELECT runtime.resource_id FROM sophia.runtime_instances runtime
WHERE ${registered} AND runtime.lease_id IS NULL AND runtime.bridge_instance_id IS NULL
`,
    },
    observe: {
      signature: 'observe(bytea,uuid,text,uuid,uuid,uuid,text,bigint)',
      returns: 'jsonb',
      body: `
WITH caller AS MATERIALIZED (
  SELECT runtime.* FROM sophia.runtime_instances runtime
  WHERE ${registered} AND runtime.lease_id=$2 AND runtime.bridge_instance_id=$3
), admitted AS MATERIALIZED (
  SELECT run.* FROM caller
  CROSS JOIN LATERAL sophia.native_interactive_runtime_scope(
    caller.token_sha256, caller.runtime_unit_id, caller.bridge_instance_id,
    jsonb_build_object('attemptId',$4,'nativeSessionId','sophia-'||$4::text), true
  ) run
  WHERE run.project_id=caller.project_id AND run.lease_id=caller.lease_id AND run.actor_id='${actorId}'::uuid
)
SELECT to_jsonb(observed) FROM (
SELECT a.id AS "runId", a.actor_id AS "actorId", a.project_id AS "projectId", a.attempt_id AS "attemptId",
       q.id AS "grantId", q.resource_id AS "resourceId", q.runtime_id AS "runtimeId", a.lease_id AS "leaseId",
       q.executor_digest AS "closure", q.bundle, q.dsh_version AS "dshVersion",
       q.tool_digest AS "toolDigest", q.route_digest AS "routeDigest", q.preset_digest AS "presetDigest",
       q.sandbox_digest AS "sandboxDigest", q.egress_digest AS "egressDigest", q.provider, q.model,
       least(q.expires_at,'${cutoff}'::timestamptz) AS "expiresAt", budget.id AS "budgetId", budget.payer_ref AS "payerRef",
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
WHERE cmd.kind='create' AND receipt.stage='delivered' AND receipt.native_session_id='sophia-'||$4::text
  AND res.id=$6 AND res.reservation_key=receipt.native_session_id||':'||$7
  AND res.state='reserved' AND res.kind='model' AND res.purpose='call' AND res.provider=q.provider
  AND cmd.id=$5 AND cmd.authority_epoch=$8 AND a.lease_id=$2 AND clock_timestamp()<'${cutoff}'::timestamptz
  AND cmd.body->'payload'->>'interactiveToolDigest'=q.tool_digest
  AND coalesce(cmd.body->'payload'->>'interactiveRevisionBindingSha256','')=coalesce(rev.binding_sha256,'')
  AND ((rev.run_id IS NULL AND cmd.body->'payload'->>'route'='native-interactive-v1')
    OR (rev.run_id IS NOT NULL AND cmd.body->'payload'->>'route'='native-interactive-revision-v1'))
) observed
`,
    },
  }
}
