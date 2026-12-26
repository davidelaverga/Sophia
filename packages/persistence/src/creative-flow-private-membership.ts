import {
  RESEARCH_SENDER_TURN_DEFINITION_SHA256,
  RESEARCH_SENDER_TURN_PRESENT,
  RESEARCH_SENDER_TURN_SIGNATURE,
} from './creative-flow-research-sender-catalog.ts'

// Only alongside PRIVATE_FINCH_MEMBERSHIP_SQL. This predicate shares the caller's relation row c.
// A relation ACL alone cannot make these extension views accessible without schema USAGE.
export const MANAGED_FINCH_EXTENSION_VIEW_SQL = `(
  pg_catalog.current_setting('server_version_num')='170006'
  AND c.relkind='v' AND c.relname IN ('pg_stat_statements','pg_stat_statements_info')
  AND EXISTS (
    SELECT FROM pg_catalog.pg_namespace n JOIN pg_catalog.pg_extension e ON e.extnamespace=n.oid
    JOIN pg_catalog.pg_database d ON d.datname=pg_catalog.current_database()
    WHERE n.oid=c.relnamespace AND n.nspname='extensions'
      AND e.extname='pg_stat_statements' AND e.extversion='1.11'
      AND c.relowner=d.datdba AND n.nspowner=d.datdba AND e.extowner=d.datdba
      AND (SELECT count(*) FROM pg_catalog.pg_depend x
        WHERE x.classid='pg_catalog.pg_class'::regclass AND x.objid=c.oid AND x.deptype='e')=1
      AND EXISTS (SELECT FROM pg_catalog.pg_depend x
        WHERE x.classid='pg_catalog.pg_class'::regclass AND x.objid=c.oid AND x.objsubid=0
          AND x.refclassid='pg_catalog.pg_extension'::regclass AND x.refobjid=e.oid
          AND x.refobjsubid=0 AND x.deptype='e')
      AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(n.nspacl) x
        WHERE x.grantee=0 AND x.privilege_type IN ('CREATE','USAGE'))
      AND NOT EXISTS (SELECT FROM pg_catalog.pg_roles q WHERE q.rolname IN (
          'sophia_creative_flow_ask_sender','sophia_creative_flow_finch_sender',
          'sophia_creative_flow_research_sender','sophia_creative_flow_viewer')
        AND (pg_catalog.shobj_description(q.oid,'pg_authid') LIKE 'sophia:creative-flow-managed-owner:%'
          AND NOT pg_catalog.has_schema_privilege(q.oid,n.oid,'USAGE,CREATE')) IS DISTINCT FROM TRUE)
  )
  AND EXISTS (SELECT FROM pg_catalog.aclexplode(c.relacl) x
    WHERE x.grantee=0 AND x.grantor=c.relowner AND x.privilege_type='SELECT' AND NOT x.is_grantable)
  AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(c.relacl) x WHERE
    (x.grantee=0 AND (x.grantor<>c.relowner OR x.privilege_type<>'SELECT' OR x.is_grantable))
    OR x.grantee IN (SELECT q.oid FROM pg_catalog.pg_roles q WHERE q.rolname IN (
      'sophia_creative_flow_ask_sender','sophia_creative_flow_finch_sender',
      'sophia_creative_flow_research_sender','sophia_creative_flow_viewer')))
  AND NOT EXISTS (SELECT FROM pg_catalog.pg_attribute a WHERE a.attrelid=c.oid AND a.attacl IS NOT NULL)
)`

// SQL predicate for the caller's catalog row r. The managed branch is database-owner opt-in
// and checks the whole four-login set. Keep the two standalone activation queries in sync.
export const PRIVATE_FINCH_MEMBERSHIP_SQL = `(
  WITH target AS (
    SELECT d.oid,d.datdba
    FROM pg_catalog.pg_database d WHERE d.datname=pg_catalog.current_database()
  ), private_roles AS (
    SELECT q.*,pg_catalog.shobj_description(q.oid,'pg_authid') AS marker
    FROM pg_catalog.pg_roles q WHERE q.rolname IN (
      'sophia_creative_flow_ask_sender','sophia_creative_flow_finch_sender',
      'sophia_creative_flow_research_sender','sophia_creative_flow_viewer')
  ), previous_expected(login,signature) AS (VALUES
    ('sophia_creative_flow_ask_sender','sophia.read_creative_flow_live_ask_authorization(uuid,uuid,text)'),
    ('sophia_creative_flow_ask_sender','sophia.claim_creative_flow_live_ask(uuid,uuid,text)'),
    ('sophia_creative_flow_ask_sender','sophia.authorize_creative_flow_live_ask_send(uuid,uuid,text,uuid)'),
    ('sophia_creative_flow_ask_sender','sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)'),
    ('sophia_creative_flow_ask_sender','sophia.resolve_creative_flow_ask_delivery(uuid,uuid,uuid,uuid,text,uuid,text)'),
    ('sophia_creative_flow_finch_sender','sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb)'),
    ('sophia_creative_flow_finch_sender','sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)'),
    ('sophia_creative_flow_finch_sender','sophia.record_creative_flow_finch_outcome(uuid,jsonb)'),
    ('sophia_creative_flow_research_sender','sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)'),
    ('sophia_creative_flow_research_sender','sophia.record_creative_flow_research_metered_response(uuid,jsonb)'),
    ('sophia_creative_flow_viewer','sophia.resolve_managed_explore_preview(text)'),
    ('sophia_creative_flow_viewer','sophia.mark_managed_explore_preview_served(text)')
  ), expected(login,signature,sha) AS (
    SELECT login,signature,NULL::text FROM previous_expected
    UNION ALL SELECT 'sophia_creative_flow_research_sender','${RESEARCH_SENDER_TURN_SIGNATURE}',
      '${RESEARCH_SENDER_TURN_DEFINITION_SHA256}'
    WHERE ${RESEARCH_SENDER_TURN_PRESENT}
  ), edges AS (
    SELECT q.oid AS login_oid,q.rolname,m.*
    FROM private_roles q JOIN pg_catalog.pg_auth_members m ON q.oid IN(m.member,m.roleid)
  )
  SELECT CASE WHEN NOT EXISTS (
    SELECT FROM private_roles q WHERE q.marker LIKE 'sophia:creative-flow-managed-owner:%'
  ) THEN
    NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE r.oid IN(m.member,m.roleid))
  ELSE pg_catalog.current_setting('server_version_num')='170006'
    AND EXISTS (SELECT FROM private_roles q WHERE q.oid=r.oid)
    AND EXISTS (SELECT FROM pg_catalog.pg_roles q JOIN pg_catalog.pg_namespace n ON n.nspowner=q.oid
      WHERE n.nspname='sophia' AND q.oid=target.datdba AND q.rolname='postgres' AND NOT q.rolsuper AND q.rolcreaterole)
    AND EXISTS (SELECT FROM pg_catalog.pg_roles q WHERE q.oid=10 AND q.rolname='supabase_admin' AND q.rolsuper)
    AND NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.roleid=target.datdba)
    AND (SELECT count(*) FROM private_roles)=4
    AND (SELECT count(*) FROM edges)=4 AND (SELECT count(DISTINCT login_oid) FROM edges)=4
    AND NOT EXISTS (SELECT FROM edges e WHERE
      (e.roleid=e.login_oid AND e.member=target.datdba AND e.grantor=10
       AND e.admin_option AND NOT e.inherit_option AND NOT e.set_option) IS DISTINCT FROM TRUE)
    AND NOT EXISTS (SELECT FROM edges e JOIN private_roles q ON q.oid=e.login_oid WHERE q.marker IS DISTINCT FROM
      'sophia:creative-flow-managed-owner:v1 db='||target.oid||' owner='||target.datdba||
      ' role='||q.oid||' edge='||e.oid)
    AND NOT EXISTS (
      SELECT FROM private_roles q WHERE NOT q.rolcanlogin OR q.rolinherit OR q.rolconnlimit=0
        OR q.rolvaliduntil<=pg_catalog.clock_timestamp()
        OR q.rolsuper OR q.rolcreatedb OR q.rolcreaterole OR q.rolreplication OR q.rolbypassrls
        OR NOT pg_catalog.has_database_privilege(q.oid,target.oid,'CONNECT')
        OR pg_catalog.has_database_privilege(q.oid,target.oid,'CREATE, CONNECT WITH GRANT OPTION, TEMP WITH GRANT OPTION')
        OR EXISTS (SELECT FROM pg_catalog.pg_shdepend d WHERE d.refclassid='pg_catalog.pg_authid'::regclass
          AND d.refobjid=q.oid AND d.deptype='o')
        OR EXISTS (SELECT FROM pg_catalog.pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) c(setting)
          WHERE s.setdatabase IN (0,target.oid) AND s.setrole IN (0,q.oid)
            AND c.setting ~ '^(sophia[.]actor_id|role|session_authorization|session_replication_role)=')
        OR NOT EXISTS (SELECT FROM pg_catalog.pg_namespace n CROSS JOIN LATERAL pg_catalog.aclexplode(n.nspacl) a
          WHERE n.nspname='sophia' AND a.grantee=q.oid AND a.grantor=target.datdba
            AND a.privilege_type='USAGE' AND NOT a.is_grantable)
        OR EXISTS (SELECT FROM pg_catalog.pg_namespace n WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
          AND pg_catalog.has_schema_privilege(q.oid,n.oid,'CREATE, USAGE WITH GRANT OPTION'))
        OR EXISTS (SELECT FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND CASE
            WHEN c.relkind='S' THEN pg_catalog.has_sequence_privilege(q.oid,c.oid,'USAGE,SELECT,UPDATE')
            WHEN c.relkind IN ('r','p','v','m','f') THEN
              pg_catalog.has_table_privilege(q.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
              OR pg_catalog.has_any_column_privilege(q.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
            ELSE false END AND NOT ${MANAGED_FINCH_EXTENSION_VIEW_SQL})
        OR EXISTS (SELECT FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
          WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
            AND pg_catalog.has_schema_privilege(q.oid,n.oid,'USAGE') AND pg_catalog.has_function_privilege(q.oid,p.oid,'EXECUTE')
            AND NOT EXISTS (SELECT FROM expected f WHERE f.login=q.rolname AND pg_catalog.to_regprocedure(f.signature)=p.oid))
    )
    AND NOT EXISTS (
      SELECT FROM expected f JOIN private_roles q ON q.rolname=f.login
      WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_proc p CROSS JOIN LATERAL pg_catalog.aclexplode(p.proacl) a
        WHERE p.oid=pg_catalog.to_regprocedure(f.signature) AND p.prosecdef AND p.proowner=target.datdba
          AND (f.sha IS NULL OR pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
            pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')=f.sha)
          AND a.grantee=q.oid AND a.grantor=target.datdba AND a.privilege_type='EXECUTE' AND NOT a.is_grantable
          AND NOT pg_catalog.has_function_privilege(q.oid,p.oid,'EXECUTE WITH GRANT OPTION')
          AND (f.login<>'sophia_creative_flow_viewer' OR EXISTS (
            SELECT FROM pg_catalog.aclexplode(p.proacl) api WHERE api.grantee=pg_catalog.to_regrole('sophia_api')
              AND api.grantor=target.datdba AND api.privilege_type='EXECUTE' AND NOT api.is_grantable))
          AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(p.proacl) other
            WHERE other.privilege_type='EXECUTE' AND other.grantee NOT IN (q.oid,p.proowner)
              AND (f.login='sophia_creative_flow_viewer' AND other.grantee=pg_catalog.to_regrole('sophia_api')
                AND other.grantor=target.datdba AND NOT other.is_grantable) IS DISTINCT FROM TRUE))
    )
  END FROM target
) IS TRUE`
