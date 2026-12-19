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
  isAskOperationId,
  type AskAddress,
  type AskDispatchDependencies,
  type AskDispatchOptions,
} from './creative-flow-ask-dispatch.ts'
import type { QueuedAskAdmission } from './creative-flow-ask-private.ts'

const askRoutines = [
  'sophia.read_creative_flow_live_ask_authorization(uuid,uuid,text)',
  'sophia.claim_creative_flow_live_ask(uuid,uuid,text)',
  'sophia.authorize_creative_flow_live_ask_send(uuid,uuid,text,uuid)',
  'sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)',
]
export const ASK_DELIVERY_ROUTINE = 'sophia.resolve_creative_flow_ask_delivery(uuid,uuid,uuid,uuid,text,uuid,text)'
const askDeliveryRoutines = [...askRoutines, ASK_DELIVERY_ROUTINE]

export interface AskDeliveryBinding extends Omit<QueuedAskAdmission, 'operationId'> {
  readonly conversationId: string
  readonly approvalRef: string
}

const senderCatalogQuery = `SELECT (r.rolcanlogin AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication)
          AND current_user = session_user AND r.rolname = $2
          AND (${LIVE_ASK_METERING_SCHEMA})
          AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m WHERE r.oid IN(m.member,m.roleid))
          AND pg_catalog.has_schema_privilege(r.oid,'sophia','USAGE')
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
                OR CASE WHEN current_setting('server_version_num')::int>=170000
                   THEN pg_catalog.has_table_privilege(r.oid,t.oid,'MAINTAIN') ELSE false END
                OR pg_catalog.has_any_column_privilege(r.oid,t.oid,'SELECT,INSERT,UPDATE,REFERENCES'))
          )
          AND (NOT $3::boolean OR (
            EXISTS (
              SELECT 1 FROM pg_catalog.pg_namespace n CROSS JOIN LATERAL pg_catalog.aclexplode(n.nspacl) a
              WHERE n.nspname='sophia' AND a.grantee=r.oid AND a.grantor=n.nspowner
                AND a.privilege_type='USAGE' AND NOT a.is_grantable
            ) AND NOT pg_catalog.has_schema_privilege(r.oid,'sophia','USAGE WITH GRANT OPTION')
            AND NOT EXISTS (
              SELECT 1 FROM pg_catalog.pg_proc p WHERE p.pronamespace='sophia'::regnamespace
                AND pg_catalog.has_function_privilege(r.oid,p.oid,'EXECUTE')
                AND NOT EXISTS (SELECT 1 FROM pg_catalog.unnest($1::text[]) AS e(f)
                  WHERE pg_catalog.to_regprocedure(e.f)=p.oid)
            ) AND NOT EXISTS (
              SELECT 1 FROM pg_catalog.pg_class t WHERE t.relnamespace='sophia'::regnamespace
                AND CASE WHEN t.relkind='S' THEN pg_catalog.has_sequence_privilege(r.oid,t.oid,'USAGE,SELECT,UPDATE')
                    ELSE false END
            ) AND NOT EXISTS (
              SELECT 1 FROM pg_catalog.pg_shdepend d WHERE d.refclassid='pg_catalog.pg_authid'::regclass
                AND d.refobjid=r.oid AND d.deptype='o'
            )
          ))
          AND (
          SELECT pg_catalog.bool_and((p.prosecdef AND p.proowner <> r.oid
          AND pg_catalog.has_function_privilege(current_user,p.oid,'EXECUTE')
          AND NOT pg_catalog.has_function_privilege('sophia_api',p.oid,'EXECUTE')
          AND NOT pg_catalog.has_function_privilege('sophia_worker',p.oid,'EXECUTE')
          AND (NOT $3::boolean OR (
            NOT pg_catalog.has_function_privilege(r.oid,p.oid,'EXECUTE WITH GRANT OPTION')
            AND EXISTS (SELECT 1 FROM pg_catalog.aclexplode(p.proacl) a WHERE a.grantee=r.oid
              AND a.grantor=p.proowner AND a.privilege_type='EXECUTE' AND NOT a.is_grantable)
          ))
          AND NOT EXISTS (
            SELECT 1 FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) acl
            WHERE acl.grantee=0 AND acl.privilege_type='EXECUTE'
          )) IS TRUE) AS ready
          FROM pg_catalog.unnest($1::text[]) AS entry(signature)
          LEFT JOIN pg_catalog.pg_proc p ON p.oid=pg_catalog.to_regprocedure(entry.signature)
          )) IS TRUE AS ready FROM pg_catalog.pg_roles r WHERE r.rolname=current_user`

async function privateSenderTransaction<T>(
  pool: pg.Pool,
  login: string,
  control: ServiceControl,
  run: (client: pg.PoolClient) => Promise<T>,
  routines = askRoutines,
): Promise<T> {
  return withService(
    pool,
    async (client) => {
      const { rows } = await client.query<{ ready: boolean }>(senderCatalogQuery, [
        routines,
        login,
        routines === askDeliveryRoutines,
      ])
      if (rows[0]?.ready !== true) throw new Error('Private Work Ask sender is unavailable')
      return run(client)
    },
    control,
  )
}

/** Use the private Ask login to resolve an exact approval and signed receipt without claiming the operation. */
export function resolveQueuedCreativeFlowAsk(
  pool: pg.Pool,
  login: string,
  request: AskDeliveryBinding,
  control: ServiceControl,
): Promise<string | null> {
  return privateSenderTransaction(
    pool,
    login,
    control,
    async (client) => {
      const { projectId, actorId, conversationId, replyId, requestKey, approvalRef, executorArtifactDigest } = request
      const { rows } = await client.query<{ operation_id: string | null }>(
        'SELECT sophia.resolve_creative_flow_ask_delivery($1,$2,$3,$4,$5,$6,$7) AS operation_id',
        [projectId, actorId, conversationId, replyId, requestKey, approvalRef, executorArtifactDigest],
      )
      const operationId = rows[0]?.operation_id
      return operationId && isAskOperationId(operationId) ? operationId : null
    },
    askDeliveryRoutines,
  )
}

export function creativeFlowAskLedger(
  privateSender: pg.Pool,
  senderLogin: string,
  requireDeliveryCatalog: boolean = false,
): Pick<AskDispatchDependencies, 'readAuthorized' | 'claim' | 'authorizeSend' | 'record'> {
  const routines = requireDeliveryCatalog ? askDeliveryRoutines : askRoutines
  const checked = <T>(control: ServiceControl, run: (client: pg.PoolClient) => Promise<T>) =>
    privateSenderTransaction(privateSender, senderLogin, control, run, routines)
  return {
    readAuthorized: ({ projectId, operationId }, executor, control) =>
      checked(control, (client) => readCreativeFlowLiveAskAuthorization(client, projectId, operationId, executor)),
    claim: ({ projectId, operationId }, executor, control) =>
      checked(control, (client) => claimCreativeFlowLiveAsk(client, projectId, operationId, executor)),
    authorizeSend: ({ projectId, operationId, executorArtifactDigest, claimId }, control) =>
      checked(control, (client) =>
        authorizeCreativeFlowLiveAskSend(client, projectId, operationId, executorArtifactDigest, claimId),
      ),
    record: (claim, outcome, control) =>
      checked(control, (client) => recordCreativeFlowLiveAskOutcome(client, claim, outcome)),
  }
}

interface PrivateAskOptions extends Omit<AskDispatchOptions, 'dependencies'> {
  /** A separately qualified sender pool. The ordinary API and worker roles have no sender permissions. */
  readonly privateSender: pg.Pool
  readonly senderLogin: string
  readonly requireDeliveryCatalog?: boolean
  readonly measureRequest: AskDispatchDependencies['measureRequest']
  readonly resolveCredential: AskDispatchDependencies['resolveCredential']
  readonly transport: AskDispatchDependencies['transport']
}

/** The local private caller supplies every egress dependency and the pinned project and payer. */
export function dispatchPrivateCreativeFlowAsk(address: AskAddress, options: PrivateAskOptions, stop?: AbortSignal) {
  const {
    privateSender,
    senderLogin,
    requireDeliveryCatalog,
    measureRequest,
    resolveCredential,
    transport,
    ...configuration
  } = options
  return dispatchCreativeFlowAsk(
    address,
    {
      ...configuration,
      dependencies: {
        ...creativeFlowAskLedger(privateSender, senderLogin, requireDeliveryCatalog),
        measureRequest,
        resolveCredential,
        transport,
      },
    },
    stop,
  )
}
