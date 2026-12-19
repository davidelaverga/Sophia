// Private sender crossing for signed Work Ask. Every transaction requires the four-rate metering catalog.
import type pg from 'pg'
import {
  LIVE_ASK_METERING_SCHEMA,
  authorizeCreativeFlowLiveAskSend,
  claimCreativeFlowLiveAsk,
  readCreativeFlowLiveAskAuthorization,
  recordCreativeFlowLiveAskOutcome,
  withService,
  type ServiceControl,
} from '@sophia/persistence'
import {
  dispatchCreativeFlowAsk,
  type AskAddress,
  type AskDispatchDependencies,
  type AskDispatchOptions,
} from './creative-flow-ask-dispatch.ts'

const askRoutines = [
  'sophia.read_creative_flow_live_ask_authorization(uuid,uuid,text)',
  'sophia.claim_creative_flow_live_ask(uuid,uuid,text)',
  'sophia.authorize_creative_flow_live_ask_send(uuid,uuid,text,uuid)',
  'sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)',
]

async function privateSenderTransaction<T>(
  pool: pg.Pool,
  login: string,
  control: ServiceControl,
  run: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  return withService(
    pool,
    async (client) => {
      const { rows } = await client.query<{ ready: boolean }>(
        `SELECT (r.rolcanlogin AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication)
          AND current_user = session_user AND r.rolname = $2
          AND (${LIVE_ASK_METERING_SCHEMA})
          AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid)
          AND NOT pg_catalog.has_schema_privilege(r.oid,'sophia','CREATE')
          AND NOT pg_catalog.has_database_privilege(r.oid,current_database(),'CREATE')
          AND NOT pg_catalog.has_function_privilege(r.oid,
            'sophia.claim_creative_flow_live(uuid,uuid,text)','EXECUTE')
          AND NOT pg_catalog.has_function_privilege(r.oid,
            'sophia.finish_creative_flow_live(uuid,uuid,text,bigint)','EXECUTE')
          AND NOT EXISTS (
            SELECT 1 FROM pg_catalog.pg_class t
            JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace
            WHERE n.nspname='sophia' AND t.relkind IN ('r','p','v','m','f')
              AND (pg_catalog.has_table_privilege(r.oid,t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                OR pg_catalog.has_any_column_privilege(r.oid,t.oid,'SELECT,INSERT,UPDATE,REFERENCES'))
          )
          AND (
          SELECT pg_catalog.bool_and((p.prosecdef AND p.proowner <> r.oid
          AND pg_catalog.has_function_privilege(current_user,p.oid,'EXECUTE')
          AND NOT pg_catalog.has_function_privilege('sophia_api',p.oid,'EXECUTE')
          AND NOT pg_catalog.has_function_privilege('sophia_worker',p.oid,'EXECUTE')
          AND NOT EXISTS (
            SELECT 1 FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) acl
            WHERE acl.grantee=0 AND acl.privilege_type='EXECUTE'
          )) IS TRUE) AS ready
          FROM pg_catalog.unnest($1::text[]) AS entry(signature)
          LEFT JOIN pg_catalog.pg_proc p ON p.oid=pg_catalog.to_regprocedure(entry.signature)
          )) IS TRUE AS ready FROM pg_catalog.pg_roles r WHERE r.rolname=current_user`,
        [askRoutines, login],
      )
      if (rows[0]?.ready !== true) throw new Error('Private Work Ask sender is unavailable')
      return run(client)
    },
    control,
  )
}

export function creativeFlowAskLedger(
  privateSender: pg.Pool,
  senderLogin: string,
): Pick<AskDispatchDependencies, 'readAuthorized' | 'claim' | 'authorizeSend' | 'record'> {
  return {
    readAuthorized: ({ projectId, operationId }, executor, control) =>
      privateSenderTransaction(privateSender, senderLogin, control, (client) =>
        readCreativeFlowLiveAskAuthorization(client, projectId, operationId, executor),
      ),
    claim: ({ projectId, operationId }, executor, control) =>
      privateSenderTransaction(privateSender, senderLogin, control, (client) =>
        claimCreativeFlowLiveAsk(client, projectId, operationId, executor),
      ),
    authorizeSend: ({ projectId, operationId, executorArtifactDigest, claimId }, control) =>
      privateSenderTransaction(privateSender, senderLogin, control, (client) =>
        authorizeCreativeFlowLiveAskSend(client, projectId, operationId, executorArtifactDigest, claimId),
      ),
    record: (claim, outcome, control) =>
      privateSenderTransaction(privateSender, senderLogin, control, (client) =>
        recordCreativeFlowLiveAskOutcome(client, claim, outcome),
      ),
  }
}

interface PrivateAskOptions extends Omit<AskDispatchOptions, 'dependencies'> {
  /** A separately qualified sender pool. The ordinary API and worker roles have no sender permissions. */
  readonly privateSender: pg.Pool
  readonly senderLogin: string
  readonly measureRequest: AskDispatchDependencies['measureRequest']
  readonly resolveCredential: AskDispatchDependencies['resolveCredential']
  readonly transport: AskDispatchDependencies['transport']
}

/** The local private caller supplies every egress dependency and the pinned project and payer. */
export function dispatchPrivateCreativeFlowAsk(address: AskAddress, options: PrivateAskOptions, stop?: AbortSignal) {
  const { privateSender, senderLogin, measureRequest, resolveCredential, transport, ...configuration } = options
  return dispatchCreativeFlowAsk(
    address,
    {
      ...configuration,
      dependencies: {
        ...creativeFlowAskLedger(privateSender, senderLogin),
        measureRequest,
        resolveCredential,
        transport,
      },
    },
    stop,
  )
}
