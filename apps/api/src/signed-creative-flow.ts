import type pg from 'pg'
import {
  CREATIVE_FLOW_SOL_CATALOG,
  CREATIVE_FLOW_SOL_INSTALLED,
  LIVE_ASK_METERING_SCHEMA,
  RESEARCH_SENDER_TURN_DEFINITION_MD5,
  RESEARCH_SENDER_TURN_PRESENT,
  RESEARCH_SENDER_TURN_ROUTINE,
  RESEARCH_SENDER_TURN_SIGNATURE,
  withoutActor,
} from '@sophia/persistence'
import { prototypeError, prototypeSwitch, type PrototypeAuthority } from './finch-prototype-authority.ts'
import { SOURCED_EXPLORE_SCHEMA } from './routes/sourced-explore-pair.ts'

const RESEARCH = 'SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH'
const DELIVERY = 'SOPHIA_CREATIVE_FLOW_RESEARCH_DELIVERY'
const EXPLORE = 'SOPHIA_SOURCED_EXPLORE'

export interface SignedCreativeFlow {
  creativeFlowLiveResearch?: boolean
  creativeFlowResearchDelivery?: boolean
  sourcedExplore?: boolean
}

export function signedCreativeFlowFromEnv(
  env: Readonly<Record<string, string | undefined>>,
  prototype?: PrototypeAuthority,
): SignedCreativeFlow {
  function enabled(name: string): boolean {
    const value = env[name]?.trim()
    if (!value || value === 'off') return false
    if (value === 'on') return true
    throw new Error(name + ' is on, off or unset')
  }
  if (enabled(prototypeSwitch) && !prototype) throw new Error(prototypeError)
  const creativeFlowLiveResearch = enabled(RESEARCH)
  const creativeFlowResearchDelivery = enabled(DELIVERY)
  if (creativeFlowResearchDelivery && !creativeFlowLiveResearch) throw new Error(DELIVERY + ' requires ' + RESEARCH)
  return { creativeFlowLiveResearch, creativeFlowResearchDelivery, sourcedExplore: enabled(EXPLORE) }
}

// 0197 already has the Research function signature. Bind the funded writer to the reviewed body and plain API grant.
const signedEntry = (body: string) => `SELECT coalesce(
  p.proowner=n.nspowner AND p.prosecdef AND p.proconfig @> ARRAY['search_path=pg_catalog, sophia']
    AND md5(p.prosrc)=(${body})
    AND has_function_privilege(p.oid,'EXECUTE')
    AND has_function_privilege(to_regrole('sophia_api'),p.oid,'EXECUTE')
    AND NOT EXISTS (
      SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
      WHERE acl.privilege_type='EXECUTE' AND acl.grantee<>p.proowner
        AND (acl.grantee<>to_regrole('sophia_api') OR acl.is_grantable)
    ), false) AS ok
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.oid=to_regprocedure($1)`

const apiOnly = `SELECT
  current_setting('session_replication_role')='origin'
  AND NOT has_schema_privilege('sophia','CREATE')
  AND NOT EXISTS (
    SELECT FROM pg_namespace WHERE nspname='sophia' AND pg_has_role(nspowner,'MEMBER')
  )
  AND NOT EXISTS (
    SELECT FROM pg_roles WHERE rolname IN ('sophia_worker','sophia_conversation_assembler')
      AND pg_has_role(oid,'MEMBER')
  ) AS ok`

const researchSchema = `WITH fenced_trigger(relation,name) AS (VALUES
  ('sophia.runtime_commands','creative_flow_research_command'),
  ('sophia.research_reservations','creative_flow_research_settlement_guard'),
  ('sophia.jobs','creative_flow_research_close_job')
), protected_relation(name) AS (VALUES
  ('sophia.creative_flow_research_executors'), ('sophia.creative_flow_research_runs'),
  ('sophia.creative_flow_research_sends'), ('sophia.creative_flow_live_research_reviews'),
  ('sophia.creative_flow_live_payer'), ('sophia.creative_flow_live_stage_grants')
), api_runtime(signature) AS (VALUES
  ('sophia.runtime_poll(bytea,text,text,bigint,integer)'),
  ('sophia.runtime_research_context(bytea,text,text,jsonb)'),
  ('sophia.runtime_research_reserve(bytea,text,text,jsonb)'),
  ('sophia.runtime_research_settle(bytea,text,text,jsonb)'),
  ('sophia.runtime_research_submit(bytea,text,text,jsonb)')
)
SELECT NOT EXISTS (
  SELECT FROM fenced_trigger r
  LEFT JOIN pg_trigger t ON t.tgrelid=to_regclass(r.relation) AND t.tgname=r.name AND NOT t.tgisinternal
  WHERE t.tgenabled IS DISTINCT FROM 'O'
    OR t.tgfoid IS DISTINCT FROM to_regprocedure('sophia.'||r.name||'()')::oid
) AND NOT EXISTS (
  SELECT FROM protected_relation r LEFT JOIN pg_class c ON c.oid=to_regclass(r.name)
  WHERE c.relrowsecurity IS DISTINCT FROM true
    OR has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    OR has_any_column_privilege(c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
) AND NOT EXISTS (
  SELECT FROM api_runtime WHERE has_function_privilege(to_regprocedure(signature),'EXECUTE') IS DISTINCT FROM true
) AND EXISTS (
  SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('sophia.claim_creative_flow_research_model_send(bytea,text,text,jsonb)')
    AND NOT has_function_privilege(p.oid,'EXECUTE')
    AND NOT has_function_privilege(to_regrole('sophia_worker'),p.oid,'EXECUTE')
) AS ok`

const sourcedPreviewFence = `SELECT EXISTS (
  SELECT FROM pg_trigger t
  WHERE t.tgrelid=to_regclass('sophia.managed_explore_direction_evidence')
    AND t.tgname='mark_sourced_explore_preview_scope' AND NOT t.tgisinternal AND t.tgenabled='O'
    AND t.tgfoid=to_regprocedure('sophia.mark_sourced_explore_preview_scope()')
) AND NOT EXISTS (
  SELECT FROM (VALUES
    ('sophia.issue_managed_explore_preview(uuid,uuid,uuid,text,text,text)', '3194cf78e985e642d449b280c0eff884'),
    ('sophia.resolve_managed_explore_preview(text)', '3101c3e6af5056c47e362222a1c23da0')
  ) expected(signature,digest)
  LEFT JOIN pg_proc p ON p.oid=to_regprocedure(expected.signature)
  WHERE md5(p.prosrc) IS DISTINCT FROM expected.digest
) AS ok`

// Preserve legacy and native profiles. An eligibility footprint also requires the corrected 0202 Ask catalog.
const sourcedCatalog = `WITH profile(native) AS (VALUES (false),(true)),
eligibility_entry AS (
  SELECT oid FROM pg_proc WHERE pronamespace=to_regnamespace('sophia')
    AND (position('native_sourced_explore_eligibility' IN proname)>0
      OR md5(prosrc)='41dcae4a5ea5a404382b803d79e764cd')
), eligibility_routine(signature,digest,api) AS (VALUES
  ('sophia.guard_native_interactive_authority()','74039f419c35bfe952554800b8871e43',false),
  ('sophia.native_interactive_brief(uuid,bigint,uuid)','e617d696ce47b1f914724ab835ee4b0a',false),
  ('sophia.native_interactive_budget_used(sophia.native_interactive_grants)','4aa5d25c4a06e93feb450a19a1ea4c5b',false),
  ('sophia.native_interactive_qualified(sophia.native_interactive_grants,sophia.runtime_instances)',CASE WHEN ${CREATIVE_FLOW_SOL_INSTALLED} THEN '341bbdcd5b45bcae615d2acc4dbc2269' ELSE '52b116baee8b6b91d04e396f1ca12499' END,false),
  ('sophia.native_interactive_quote(sophia.native_interactive_grants,sophia.runtime_instances,jsonb,jsonb)','4398392884cc50b2ed5ca22eff576a09',false),
  ('sophia.native_interactive_releases(sophia.native_interactive_grants,jsonb)','f1347d5f3fcbbd735565cebd2309ef11',false),
  ('sophia.native_interactive_role(sophia.native_interactive_grants)','a59db1765688959792081201fef61ae5',false),
  ('sophia.native_interactive_tool_digest()','8dcb7e64883f51d6c6170fd6405f2acb',false),
  ('sophia.read_native_interactive_preflight(uuid,boolean)','771abc427ebb748ec99439a1b41ba477',true),
  ('sophia.read_native_sourced_explore_eligibility(uuid,uuid,uuid,uuid,text,uuid,uuid)','d1183897d58367ee6a051e7af2d1f597',true),
  ('sophia.runtime_unavailable(sophia.runtime_instances)','f42517810602747e877bb8dec6686d2b',false),
  ('sophia.source_withdrawn(uuid,uuid)','8848b48c9844e012e494b23701cd888f',false)
), eligibility_storage(relation,trigger,digest,columns_sha,constraints_sha) AS (VALUES
  ('sophia.native_interactive_budgets','native_interactive_immutable_budget','035daee778e74e9a41f3e8ed38a28a29',
    '1cf7c95ae621ac8d2d3ec966802b54823a6689bdab218ce4fdc0b406b467f8cb','eeb87c1035e45cf8a533694124465a36a080bc9909a02ae95f0fcf0be6cb4842'),
  ('sophia.native_interactive_grants','native_interactive_immutable_grant','b7d2f4e93e0c19b4356f77b4b3064d62',
    'a18c933d4601bde8e7394c2956b482ae93b56f03ea641837bd4db62066d40979','b507ed6434f66dd3e0f04ca7e4f2dc918487a01caff57c5b29ea65aa72385955'),
  ('sophia.native_interactive_source_releases','native_interactive_immutable_release','f3547d8b2c0770854290c47fd45fec3a',
    'da5904ba85aea49ebcb32ab7a7ad1b7c85a06d75f049050618a7bacbabfa8df1','e497de9eab43a9bc323d74b5ecd1257b25df7299d04efc00cec24fa13615784c')
), eligibility_catalog AS (
  SELECT ${CREATIVE_FLOW_SOL_CATALOG} AND (SELECT count(*) FROM eligibility_entry)=1
    AND (${LIVE_ASK_METERING_SCHEMA})
    AND NOT EXISTS (
      SELECT FROM eligibility_routine r LEFT JOIN pg_proc p ON p.oid=to_regprocedure(r.signature)
      LEFT JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE (p.proowner=n.nspowner AND md5(pg_get_functiondef(p.oid))=r.digest
        AND has_function_privilege(p.oid,'EXECUTE')=r.api
        AND has_function_privilege(to_regrole('sophia_api'),p.oid,'EXECUTE')=r.api
        AND NOT has_function_privilege(to_regrole('sophia_worker'),p.oid,'EXECUTE')
        AND ARRAY(SELECT a::text FROM unnest(coalesce(p.proacl,acldefault('f',p.proowner))) a ORDER BY a::text COLLATE "C")
          =ARRAY(SELECT a::text FROM unnest(ARRAY[makeaclitem(p.proowner,p.proowner,'EXECUTE',false)]
            || CASE WHEN r.api THEN ARRAY[makeaclitem(to_regrole('sophia_api'),p.proowner,'EXECUTE',false)]
                    ELSE ARRAY[]::aclitem[] END) a ORDER BY a::text COLLATE "C")
      ) IS DISTINCT FROM true
    ) AND NOT EXISTS (
      SELECT FROM eligibility_storage s LEFT JOIN pg_class c ON c.oid=to_regclass(s.relation)
      LEFT JOIN pg_namespace n ON n.oid=c.relnamespace
      LEFT JOIN pg_trigger t ON t.tgrelid=c.oid AND t.tgname=s.trigger AND NOT t.tgisinternal
      WHERE (c.relkind='r' AND c.relowner=n.nspowner AND c.relrowsecurity AND NOT c.relforcerowsecurity
        AND coalesce(c.relacl,acldefault('r',c.relowner))=acldefault('r',c.relowner)
        AND (SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(a.attname,
              format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,
              a.attcollation::regcollation::text,pg_get_expr(x.adbin,x.adrelid)) ORDER BY a.attname COLLATE "C")::text,'UTF8')),'hex')
             FROM pg_attribute a LEFT JOIN pg_attrdef x ON x.adrelid=a.attrelid AND x.adnum=a.attnum
             WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)=s.columns_sha
        AND (SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(k.conname,k.contype,k.convalidated,k.condeferrable,
              k.condeferred,pg_get_constraintdef(k.oid)) ORDER BY k.conname COLLATE "C")::text,'UTF8')),'hex')
             FROM pg_constraint k WHERE k.conrelid=c.oid)=s.constraints_sha
        AND NOT EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attacl IS NOT NULL)
        AND NOT EXISTS (SELECT FROM pg_policy p WHERE p.polrelid=c.oid)
        AND NOT EXISTS (SELECT FROM pg_trigger g WHERE g.tgrelid=c.oid AND NOT g.tgisinternal AND g.oid<>t.oid)
        AND t.tgenabled='O' AND md5(pg_get_triggerdef(t.oid))=s.digest
      ) IS DISTINCT FROM true
    ) AS ok
),
routine(signature,legacy_body,native_body,api,volatility) AS (VALUES
  ('read_sourced_explore_pair(uuid,uuid)', '6a02832980739d967eb6d309a318781f', 'cc3217119630fb01f79490437038ba22', true, 's'),
  ('read_managed_explore_session(uuid,uuid)', '3839067e6f675519b5fd6064df96b6a6', 'e955662679964f13641ea897e7edb72f', true, 's'),
  ('managed_explore_session_source_allowed(sophia.managed_explore_sessions)', '3b8654995bb40fc91146c2185be14298', '93333da8582bb88a2fa37290441601c4', false, 's'),
  ('managed_explore_version_entry(sophia.managed_explore_versions,uuid)', 'd1940d2b366e46925ae1b9b12eea1e75', '5246b58ea39b7420f45e414f73721822', false, 's'),
  ('runtime_native_interactive_result(bytea,text,text,jsonb,bytea,bytea)', '4b45450786c20f16511194f138787d08', '566dfc497faa32a567165852c42bf6d5', true, 'v'),
  ('bind_native_sourced_explore(uuid,uuid,uuid,uuid,text,uuid,uuid)', NULL, 'effd39fa749b4e3e7946718a085e4b93', true, 'v'),
  ('runtime_native_sourced_explore_context(bytea,text,text,jsonb)', NULL, '6ac7387a62c4d752f223ea0ebd9a453f', true, 'v'),
  ('runtime_native_sourced_explore_result(bytea,text,text,jsonb,bytea,bytea,jsonb,bytea,jsonb)', NULL, '7ce5c864ec2a43f2acc03e087b746f89', true, 'v'),
  ('native_sourced_explore_report(sophia.native_interactive_runs,sophia.native_sourced_explore_inputs)', NULL, 'acbb4e6a921c9ee72eca0c481dc1f0e2', false, 's'),
  ('lock_native_sourced_explore_report(sophia.native_interactive_runs,sophia.native_sourced_explore_inputs)', NULL, 'f9cce0cf5a8625d291fb900f0a1789e3', false, 'v'),
  ('native_sourced_explore_visible(uuid,uuid)', NULL, '920464083b29a09c39360d4dfd8fe38b', false, 's')
), native_column(relation,name) AS (VALUES
  ('sophia.managed_explore_direction_evidence','native_run_id'),
  ('sophia.managed_explore_direction_evidence','citation_source_id'),
  ('sophia.managed_explore_versions','comparison_run_id')
), native_index(name) AS (VALUES
  ('sophia.managed_explore_session_number'), ('sophia.managed_explore_one_native_alternative')
), producer_input AS (
  SELECT c.relkind='r' AND c.relowner=n.nspowner AND c.relrowsecurity AND NOT c.relforcerowsecurity
    AND (
      SELECT array_agg(a.attname||':'||format_type(a.atttypid,a.atttypmod)||CASE WHEN a.attnotnull THEN '!' ELSE '' END
        ORDER BY a.attnum)
      FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
    ) = ARRAY['project_id:uuid!','run_id:uuid!','member_revision:bigint!','version_id:uuid!','source_id:uuid!',
      'sha256:text!','release_id:uuid!','citation_a:uuid!','citation_b:uuid!','citation_a_sha256:text!',
      'citation_b_sha256:text!','read_at:timestamp with time zone','completion_sha256:bytea']
    AND NOT has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    AND NOT has_any_column_privilege(c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
    AND NOT EXISTS (
      SELECT FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) acl WHERE acl.grantee<>c.relowner
    ) AND NOT EXISTS (
      SELECT FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) acl
      WHERE a.attrelid=c.oid AND acl.grantee<>c.relowner
    ) AS private
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE c.oid=to_regclass('sophia.native_sourced_explore_inputs')
)
SELECT EXISTS (
  SELECT FROM profile f
  WHERE (NOT EXISTS (SELECT FROM eligibility_entry) OR (f.native AND (SELECT ok FROM eligibility_catalog)))
  AND NOT EXISTS (
    SELECT FROM routine r
    LEFT JOIN pg_proc p ON p.oid=to_regprocedure('sophia.'||r.signature)
    LEFT JOIN pg_namespace n ON n.oid=p.pronamespace
    CROSS JOIN LATERAL (SELECT CASE WHEN f.native THEN r.native_body ELSE r.legacy_body END AS body) expected
    WHERE CASE WHEN expected.body IS NULL THEN p.oid IS NOT NULL ELSE (
      p.proowner=n.nspowner AND p.prosecdef=r.api AND p.provolatile::text=r.volatility
      AND p.proconfig=ARRAY['search_path=pg_catalog, sophia'] AND md5(p.prosrc)=expected.body
      AND has_function_privilege(p.oid,'EXECUTE')=r.api
      AND has_function_privilege(to_regrole('sophia_api'),p.oid,'EXECUTE')=r.api
      AND NOT has_function_privilege(to_regrole('sophia_worker'),p.oid,'EXECUTE')
      AND NOT EXISTS (
        SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
        WHERE acl.privilege_type='EXECUTE' AND acl.grantee<>p.proowner
          AND NOT (r.api AND acl.grantee=to_regrole('sophia_api') AND NOT acl.is_grantable)
      )
    ) IS DISTINCT FROM true END
  ) AND NOT EXISTS (
    SELECT FROM native_column r
    LEFT JOIN pg_attribute a ON a.attrelid=to_regclass(r.relation) AND a.attname=r.name AND NOT a.attisdropped
    WHERE CASE WHEN f.native THEN (a.atttypid='uuid'::regtype AND NOT a.attnotnull) IS DISTINCT FROM true
      ELSE a.attname IS NOT NULL END
  ) AND EXISTS (
    SELECT FROM pg_attribute a WHERE a.attrelid=to_regclass('sophia.managed_explore_direction_evidence')
      AND a.attname='turn_id' AND NOT a.attisdropped AND a.attnotnull<>f.native
  ) AND NOT EXISTS (
    SELECT FROM native_index r LEFT JOIN pg_index i ON i.indexrelid=to_regclass(r.name)
    WHERE CASE WHEN f.native THEN
      (i.indrelid=to_regclass('sophia.managed_explore_versions') AND i.indisvalid AND i.indisunique) IS DISTINCT FROM true
      ELSE to_regclass(r.name) IS NOT NULL END
  ) AND CASE WHEN f.native THEN (SELECT private FROM producer_input) IS TRUE
    ELSE NOT EXISTS (SELECT FROM producer_input) END
) AS ok`

// Presence checks also recognize exact successor bodies under renamed signatures.
export const researchRecoveryRoutineIdentity = `
  p.proname IN ('creative_flow_research_authorized','creative_flow_research_executor_allowed')
  OR md5(p.prosrc) IN ('085be6b0efabf58812659dd70ba7f076','cca4b1b87c91a21268fdd04f187efbae',
    '5beefe2752d9103be0cbaf12ffe991ad','f4cdb574af91fa47065ebb485b740e92','186f34848530b6641fe3b2fb2ed6cbfb',
    '166921671f17d5a967a991a9f6d188da','a7d0acfa54ece28d2e764819e2bab74c',
    'd2e19fdbce72c4b0895e7b8dd4ecaafe')
`
const researchRecoveryFootprint = `SELECT EXISTS(
  SELECT FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia') AND (${researchRecoveryRoutineIdentity})
) AS present`

// A partial metered installation cannot activate through the historical Research or Explore profiles.
const meteredResearchFootprint = `SELECT ((${researchRecoveryFootprint}) OR ${RESEARCH_SENDER_TURN_PRESENT}
  OR to_regclass('sophia.creative_flow_research_meter_policies') IS NOT NULL
  OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=to_regclass('sophia.creative_flow_research_sends')
    AND NOT a.attisdropped AND a.attname IN ('policy_sha256','request_sha256','request_bytes','input_cap','output_cap',
      'bound_micros','metered_response','metered_cost_micros'))
  OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia') AND (
    p.proname ~ 'creative_flow_research_meter|creative_flow_research_require_metered_'
    OR md5(p.prosrc) IN ('9e979d159cdf71775b90bc1544c21594','0fce77abf790f7d6cc322a76217c92e7')
    OR (p.proname IN ('claim_creative_flow_research_model_send','end_research_reservation','creative_flow_research_settlement_guard',
            'runtime_research_context','close_creative_flow_research')
      AND p.prosrc ~ 'requires a metered claim|creative_flow_research_require_metered_|metered_response')))) AS present`

const deliveryCatalog = `SELECT coalesce((
 SELECT relrowsecurity AND NOT has_table_privilege(oid,'SELECT,INSERT,UPDATE,DELETE')
 FROM pg_class WHERE oid=to_regclass('sophia.creative_flow_research_delivery_mailbox')
),false) AND NOT EXISTS (
 SELECT FROM unnest(ARRAY['start_work_research_delivery(uuid,uuid,text,text)',
  'stage_work_research_delivery(uuid,uuid,bytea)','runtime_work_research_delivery(bytea,text,text,jsonb)',
  'read_work_research_delivery(uuid,uuid,uuid,text)','prune_work_research_delivery()']) x(signature)
 LEFT JOIN pg_proc p ON p.oid=to_regprocedure('sophia.'||x.signature)
 LEFT JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE p.oid IS NULL OR NOT p.prosecdef OR p.proowner<>n.nspowner
  OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog, sophia']
  OR NOT has_function_privilege(p.oid,'EXECUTE')
  OR EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    WHERE a.privilege_type='EXECUTE' AND a.grantee<>p.proowner
      AND (a.grantee<>to_regrole('sophia_api') OR a.is_grantable))
) AS ok`

// A provisioned login needs the exact private metered entries for the installed profile.
export const meteredResearchCatalog = `WITH recovery_profile AS (
  ${researchRecoveryFootprint}
), research_sender_turn_profile AS (
  SELECT ${RESEARCH_SENDER_TURN_PRESENT} AS present
), recovery_routine(signature,historical,successor,api) AS (VALUES
  ('sophia.creative_flow_research_current(sophia.creative_flow_research_runs)','3b0b58a50692af48f789cca53eaa3bc7','943e7c6100b9836b97c5b5d959390d3f',false),
  ('sophia.creative_flow_research_executor_current(sophia.creative_flow_research_executors)','39ca3abbded8c1fb44423bed10a6e712','1891e16ec3aa15f9d87ff8ca3e1e808c',false),
  ('sophia.runtime_poll(bytea,text,text,bigint,integer)','44c3309edcb18aac97cd3838d61cca5d','0014e29751365b7d7945138ca240164e',true),
  ('sophia.start_qualified_work_research(uuid,uuid,text,text)','f438e1c64c904a65f8c3d047523b4a5c',CASE WHEN ${CREATIVE_FLOW_SOL_INSTALLED} THEN 'b051a887232bc02ae2fe09577a7b3cf4' ELSE '615ade6f395a31611f5d79d196522f86' END,true),
  ('sophia.runtime_lease(bytea,text,text)','0c03b5df34b70ee5b8781ce0bdcc768d','0c03b5df34b70ee5b8781ce0bdcc768d',false),
  ('sophia.creative_flow_research_authorized(sophia.creative_flow_research_runs,boolean)',NULL,CASE WHEN ${CREATIVE_FLOW_SOL_INSTALLED} THEN 'bf64633bbddf1a44f6414592a25af40b' ELSE '6afd980b2d4e6d26ee72f504b341e16b' END,false),
  ('sophia.creative_flow_research_executor_allowed(sophia.creative_flow_research_executors,boolean)',NULL,'c59a6a4c1df9a13d90522c99243c9ee0',false),
  ('sophia.close_creative_flow_finch(uuid,uuid)',NULL,'97ce8b57000ccc9ec5d437d91d967605',false)
), base_routine(signature,digest,sender,api) AS (VALUES
  ('sophia.close_creative_flow_research(uuid,uuid)','5d4998aaef72c8206e0e7176e2c36935',false,false),
  ('sophia.creative_flow_research_require_metered_send(sophia.research_scope,text)','2985aeb18e0051f08cb2da91a71b592e',false,false),
  ('sophia.runtime_research_context(bytea,text,text,jsonb)','d7466177d0eb5c5edb1dc0f3cb7dd462',false,true),
  ('sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)','dc223977aef92450ede1b39680938055',true,false),
  ('sophia.claim_creative_flow_research_model_send(bytea,text,text,jsonb)','55f31cff3ed205462eed8ff4e566d0ab',false,false),
  ('sophia.conversation_ledger_amount(jsonb,text)','172b11b0a6b3c2e2ba91e5306ba4962b',false,false),
  ('sophia.creative_flow_research_meter_policy_digest()','cb4a687ff581341e2a2a0a892c45a782',false,false),
  ('sophia.creative_flow_research_meter_role(name)','447ff19e6e9759d407529d2db3cb4903',false,false),
  ('sophia.creative_flow_research_require_metered_end(sophia.research_reservations,text,numeric,jsonb,text)','dc640db4e023f1d6a591f4af39016e38',false,false),
  ('sophia.creative_flow_research_settlement_guard()','ef9edd243e0fa38483bd11ccbe2e4df9',false,false),
  ('sophia.creative_flow_resource_immutable()','00c83651935915c49af7a1311bc236d6',false,false),
  ('sophia.end_research_reservation(uuid,uuid,text,numeric,jsonb,text)','7454cb741b574ee9ce8425283a6ce727',false,false),
  ('sophia.record_creative_flow_research_metered_response(uuid,jsonb)','e1808eb1d30842f7b3a570975c7739ba',true,false),
  ('sophia.creative_flow_live_check(sophia.creative_flow_operations)',CASE WHEN ${CREATIVE_FLOW_SOL_INSTALLED} THEN 'eb532dd0e8da743076009298446881d0' ELSE 'c77f6a051905c56d949260f6962c617f' END,false,false),
  ('sophia.research_own_reservation(sophia.research_scope,text)','4c590b433cdd43eb362d7abbf35982ef',false,false),
  ('sophia.research_scope_of(bytea,text,text,jsonb,boolean)','3dcba58f55abd4afce7de05dc2c86ae7',false,false),
  ('sophia.runtime_research_settle(bytea,text,text,jsonb)','8fe7e044f546ae2ef2d913f3a2c605c3',false,true)
), protected_relation(name,columns_sha,constraints_sha) AS (VALUES
  ('sophia.creative_flow_research_meter_policies','518517c9f8d07ea760d1c1266968c7b26bc207d2bd80ae230031a3140c013af3','372df50c9b913f2ff5fefc8dd77cd4dda45c24dff0e2febeeb793faa54b5c19b'),
  ('sophia.creative_flow_research_sends','2c5696ad72d55d78b520aadbf863fb925451aede09ab860a8846d1cbb173b3ea','b2856fd11b7b8244eba96531f7f95212c95984559762c328c5ece46b1a59e857')
), base_fence(relation,name,digest) AS (VALUES
  ('sophia.creative_flow_research_meter_policies','creative_flow_research_meter_policy_digest','7e3aea07c7d2ec552ee9fca6adf20edb'),
  ('sophia.creative_flow_research_meter_policies','creative_flow_research_meter_policy_immutable','01f225353a8b57168a1d7864069fa3ff'),
  ('sophia.research_reservations','creative_flow_research_settlement_guard','ab1580430bf1dffa0046889a8684b87f')
), fence(relation,name,digest) AS (
  SELECT * FROM base_fence
  UNION ALL SELECT 'sophia.creative_flow_research_meter_policies','creative_flow_sol_research_policy','fa4e716920680006ee925d829040f83e'
    WHERE ${CREATIVE_FLOW_SOL_INSTALLED}
), unique_index(relation,name,digest) AS (VALUES
  ('sophia.creative_flow_research_meter_policies','sophia.creative_flow_research_meter_current','7821ff9ebdc70501515f954379562e39'),
  ('sophia.creative_flow_research_sends','sophia.creative_flow_research_meter_response_once','ef6c80c148ac2cccd025781a3f0197a3')
), routine(signature,digest,sender,api) AS (
  SELECT * FROM base_routine
  UNION ALL SELECT d.signature, CASE WHEN p.present THEN d.successor ELSE d.historical END, false, d.api
    FROM recovery_routine d CROSS JOIN recovery_profile p WHERE p.present OR d.historical IS NOT NULL
  UNION ALL SELECT '${RESEARCH_SENDER_TURN_SIGNATURE}','${RESEARCH_SENDER_TURN_DEFINITION_MD5}',true,false
    FROM research_sender_turn_profile WHERE present
), installed AS (
  SELECT expected.*, p.oid,p.proowner,p.proacl,n.nspowner
  FROM routine expected LEFT JOIN pg_proc p ON p.oid=to_regprocedure(expected.signature)
  LEFT JOIN pg_namespace n ON n.oid=p.pronamespace
), routine_acl AS (
  SELECT p.oid,p.sender,p.api,p.proowner,a.grantor,a.grantee,a.privilege_type,a.is_grantable
  FROM installed p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
)
SELECT ${CREATIVE_FLOW_SOL_CATALOG}
  AND (NOT (SELECT present FROM research_sender_turn_profile)
    OR (${CREATIVE_FLOW_SOL_INSTALLED} AND (SELECT present FROM recovery_profile) AND (${deliveryCatalog})))
  AND to_regprocedure('sophia.read_native_sourced_explore_eligibility(uuid,uuid,uuid,uuid,text,uuid,uuid)') IS NOT NULL
  AND (${sourcedCatalog})
  AND (NOT (SELECT present FROM recovery_profile) OR EXISTS (
    SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE p.oid=to_regprocedure('sophia.resolve_creative_flow_ask_delivery(uuid,uuid,uuid,uuid,text,uuid,text)')
      AND p.proowner=n.nspowner AND md5(pg_get_functiondef(p.oid))='f27bacceaf9b5b05a1c314af235b24d9'
      AND NOT has_function_privilege(p.oid,'EXECUTE')
      AND NOT has_function_privilege(to_regrole('sophia_worker'),p.oid,'EXECUTE')
      AND NOT EXISTS (
        SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        WHERE a.grantor<>p.proowner OR a.privilege_type<>'EXECUTE' OR a.is_grantable
          OR (a.grantee<>p.proowner AND a.grantee IS DISTINCT FROM to_regrole('sophia_creative_flow_ask_sender'))
      )
  ))
  AND NOT EXISTS (
    SELECT FROM installed p WHERE (p.proowner=p.nspowner AND md5(pg_get_functiondef(p.oid))=p.digest
      AND has_function_privilege(p.oid,'EXECUTE')=p.api
      AND has_function_privilege(to_regrole('sophia_api'),p.oid,'EXECUTE')=p.api
      AND NOT has_function_privilege(to_regrole('sophia_worker'),p.oid,'EXECUTE')
      AND NOT has_function_privilege(to_regrole('sophia_conversation_assembler'),p.oid,'EXECUTE')) IS DISTINCT FROM true
  ) AND NOT EXISTS (
    SELECT FROM routine_acl a LEFT JOIN pg_roles r ON r.oid=a.grantee
    WHERE a.grantor<>a.proowner OR a.is_grantable OR a.privilege_type<>'EXECUTE'
      OR (a.oid=to_regprocedure('${RESEARCH_SENDER_TURN_SIGNATURE}')
        AND a.grantee<>a.proowner AND a.grantee IS DISTINCT FROM to_regrole('sophia_creative_flow_research_sender'))
      OR (a.grantee<>a.proowner AND NOT (a.api AND a.grantee=to_regrole('sophia_api')) AND (a.sender AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole)
        AND NOT pg_has_role(r.oid,a.proowner,'MEMBER')
        AND NOT pg_has_role(r.oid,'sophia_api','MEMBER') AND NOT pg_has_role(r.oid,'sophia_worker','MEMBER')
        AND NOT pg_has_role(r.oid,'sophia_conversation_assembler','MEMBER')) IS DISTINCT FROM true)
  ) AND NOT EXISTS (
    SELECT FROM routine_acl a WHERE a.sender AND a.grantee<>a.proowner GROUP BY a.grantee
    HAVING count(*)<>CASE WHEN (SELECT present FROM research_sender_turn_profile)
      AND a.grantee=to_regrole('sophia_creative_flow_research_sender') THEN 3 ELSE 2 END
  ) AND NOT EXISTS (
    SELECT FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia')
      AND (p.proname ~ 'creative_flow_research_meter|creative_flow_research_require_metered_'
        OR md5(p.prosrc) IN ('9e979d159cdf71775b90bc1544c21594','0fce77abf790f7d6cc322a76217c92e7')
        OR ${researchRecoveryRoutineIdentity} OR ${RESEARCH_SENDER_TURN_ROUTINE})
      AND NOT EXISTS (SELECT FROM installed r WHERE r.oid=p.oid)
  ) AND NOT EXISTS (
    SELECT FROM protected_relation s LEFT JOIN pg_class c ON c.oid=to_regclass(s.name)
    LEFT JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE (c.relkind='r' AND c.relowner=n.nspowner AND c.relrowsecurity AND NOT c.relforcerowsecurity
      AND coalesce(c.relacl,acldefault('r',c.relowner))=acldefault('r',c.relowner)
      AND NOT EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attacl IS NOT NULL)
      AND NOT EXISTS (SELECT FROM pg_policy p WHERE p.polrelid=c.oid)
      AND NOT EXISTS (SELECT FROM pg_trigger g WHERE g.tgrelid=c.oid AND NOT g.tgisinternal
        AND NOT EXISTS (SELECT FROM fence f WHERE f.relation=s.name AND f.name=g.tgname))
      AND (SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(a.attname,
            format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,
            a.attcollation::regcollation::text,pg_get_expr(x.adbin,x.adrelid)) ORDER BY a.attname COLLATE "C")::text,'UTF8')),'hex')
           FROM pg_attribute a LEFT JOIN pg_attrdef x ON x.adrelid=a.attrelid AND x.adnum=a.attnum
           WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)=s.columns_sha
      AND (SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(k.conname,k.contype,k.convalidated,k.condeferrable,
            k.condeferred,pg_get_constraintdef(k.oid)) ORDER BY k.conname COLLATE "C")::text,'UTF8')),'hex')
           FROM pg_constraint k WHERE k.conrelid=c.oid)=s.constraints_sha
    ) IS DISTINCT FROM true
  ) AND NOT EXISTS (
    SELECT FROM fence f LEFT JOIN pg_trigger t ON t.tgrelid=to_regclass(f.relation) AND t.tgname=f.name
    WHERE (NOT t.tgisinternal AND t.tgenabled='O' AND md5(pg_get_triggerdef(t.oid))=f.digest) IS DISTINCT FROM true
  ) AND NOT EXISTS (
    SELECT FROM unique_index expected LEFT JOIN pg_index i ON i.indexrelid=to_regclass(expected.name)
    WHERE (i.indrelid=to_regclass(expected.relation) AND i.indisunique AND i.indisvalid AND i.indisready AND i.indislive
      AND md5(pg_get_indexdef(i.indexrelid))=expected.digest) IS DISTINCT FROM true
  ) AS ok, (
    SELECT jsonb_agg(jsonb_build_object('routine',a.oid,'grantee',a.grantee))
    FROM routine_acl a WHERE a.sender AND a.grantee<>a.proowner
  ) AS sender_grants`

// Catalog fingerprints include rendered timestamptz constraints.
const catalogSession = "SET LOCAL search_path=pg_catalog; SET LOCAL TIME ZONE 'UTC'; SET LOCAL DateStyle TO 'ISO, YMD'"

async function passesMeteredResearchCatalog(pool: pg.Pool): Promise<boolean> {
  return withoutActor(pool, async (client) => {
    await client.query(catalogSession)
    const { rows } = await client.query<{ present: boolean }>(meteredResearchFootprint)
    if (rows[0]?.present === false) return true
    return (await client.query<{ ok: boolean }>(meteredResearchCatalog)).rows[0]?.ok === true
  })
}

async function passesSourcedCatalog(pool: pg.Pool): Promise<boolean> {
  return withoutActor(pool, async (client) => {
    await client.query(catalogSession)
    return (await client.query<{ ok: boolean }>(sourcedCatalog)).rows[0]?.ok === true
  })
}

async function passesFundedResearchCatalog(pool: pg.Pool): Promise<boolean> {
  const expectedBody = `CASE WHEN ${CREATIVE_FLOW_SOL_INSTALLED} THEN 'a7d0acfa54ece28d2e764819e2bab74c'
    WHEN (${researchRecoveryFootprint}) THEN '186f34848530b6641fe3b2fb2ed6cbfb'
    ELSE 'c77b2515fcb9c67210aac7e59bc4c4e1' END`
  const { rows } = await pool.query<{ ok: boolean }>(signedEntry(expectedBody), [
    'sophia.start_qualified_work_research(uuid,uuid,text,text)',
  ])
  return rows[0]?.ok === true && (await pool.query<{ ok: boolean }>(researchSchema)).rows[0]?.ok === true
}

async function researchFailure(
  pool: pg.Pool,
  { creativeFlowLiveResearch, creativeFlowResearchDelivery }: SignedCreativeFlow,
) {
  if (creativeFlowLiveResearch && !(await passesFundedResearchCatalog(pool)))
    return RESEARCH + ' requires the funded Research catalog and API grants'
  if (creativeFlowResearchDelivery && !(await pool.query<{ ok: boolean }>(deliveryCatalog)).rows[0]?.ok)
    return DELIVERY + ' requires the private Research delivery catalog and API grants'
  return undefined
}

/** Return the failed opt-in for startup diagnostics and readiness. Project grants remain request-scoped in SQL. */
export async function signedCreativeFlowFailure(
  pool: pg.Pool,
  switches: SignedCreativeFlow,
): Promise<string | undefined> {
  const { creativeFlowLiveResearch, sourcedExplore } = switches
  if (!creativeFlowLiveResearch && !sourcedExplore) return undefined
  const passes = async (sql: string) => (await pool.query<{ ok: boolean }>(sql)).rows[0]?.ok
  if (!(await passes(apiOnly))) return 'Signed Creative Flow requires an API-only database login'
  if (!(await passesMeteredResearchCatalog(pool)))
    return (creativeFlowLiveResearch ? RESEARCH : EXPLORE) + ' requires the exact metered Research catalog'
  const research = await researchFailure(pool, switches)
  if (research) return research
  if (
    sourcedExplore &&
    (!(await passes(SOURCED_EXPLORE_SCHEMA)) ||
      !(await passesSourcedCatalog(pool)) ||
      !(await passes(sourcedPreviewFence)))
  )
    return EXPLORE + ' requires the sourced Explore catalog, API grant and preview fence'
  return undefined
}
