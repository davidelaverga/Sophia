// PG16.16 and PG17.6 rendered the same 0210 profile under pg_catalog.
export const CREATIVE_FLOW_SOL_INSTALLED = `to_regclass('sophia.creative_flow_sol_work') IS NOT NULL`

const footprint = `(${CREATIVE_FLOW_SOL_INSTALLED} OR EXISTS(
  SELECT FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia')
    AND (p.proname LIKE 'creative_flow_sol_%'
      OR p.proname IN ('creative_flow_stage_payer','creative_flow_live_funding_denial')
      OR p.prosrc LIKE '%creative_flow_sol_%'))
  OR EXISTS(SELECT FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
    WHERE c.relnamespace=to_regnamespace('sophia')
      AND (t.tgname LIKE 'creative_flow_sol_%' OR t.tgname='creative_flow_stage_payer')))`

export const CREATIVE_FLOW_SOL_CATALOG = `(NOT ${footprint} OR (${CREATIVE_FLOW_SOL_INSTALLED} AND (
  WITH routine(signature,digest,api) AS (VALUES
  ('sophia.creative_flow_claim_core(uuid,uuid,text,boolean)','a4550ad88058a86b43095b57a77b14aff3c13623a19addcd47cf699663c7c10f',false),
  ('sophia.creative_flow_finch_scope(bytea,text,text,jsonb)','9c4716408cb39e6e5ec9d2c1541d9b9f7c2452a4a42ed57aa4433a2b7170627e',false),
  ('sophia.creative_flow_live_check(sophia.creative_flow_operations)','fcf1c60fb0ce00f111614224c45b44d39e4eb64d693cfa956ad3a9798b6ee14d',false),
  ('sophia.creative_flow_live_funding_denial(sophia.creative_flow_resources,sophia.creative_flow_operations,boolean)','30cb3a0285fbf24e3e5f9720b4c487943c8afaee89ede5b7437ff55003af6b34',false),
  ('sophia.creative_flow_payer_isolated(uuid)','4274c7fd63128a95428f848974f57aedb4c6ddf84e54e0d39c684d893d9a40a2',false),
  ('sophia.creative_flow_queue_core(uuid,text,jsonb,boolean)','f648db0bb78635b6d7d689d8024483473dd83f400f611fb97f1b896bda124755',false),
  ('sophia.creative_flow_research_authorized(sophia.creative_flow_research_runs,boolean)','01045e1cb02c8fcdbfbc1ac4d461edc73f15224efcdcddd78026c687b3052515',false),
  ('sophia.creative_flow_sol_finch_grant_current(sophia.native_interactive_grants)','e981a9b7fa8f11f60babfb7e8f685f8cf623d7bbd2698c10abfbabf65ef16bd0',false),
  ('sophia.creative_flow_sol_finch_policy()','bbb3adaf11f1c8db2b4cbd7fd96b132aa731c27cdd54705612b015bc9ef6937e',false),
  ('sophia.creative_flow_sol_finch_sources(sophia.native_interactive_runs,sophia.creative_flow_finch_policies,sophia.native_sourced_explore_inputs,sophia.native_interactive_revisions)','16be4cbadb55364058b67e6fb089c31145ff2a8e79436f83e24a9ca5234a23b7',false),
  ('sophia.creative_flow_sol_live_check(sophia.creative_flow_operations,sophia.creative_flow_resources)','17926690f316223d6324b9050d8e545df5d9fe6d7838baae203c84d42f478077',false),
  ('sophia.creative_flow_sol_research_current(sophia.creative_flow_research_executors,uuid)','14fe3e4bc664b836d376b501d25997caad0591aa404514e829b655c91e445f73',false),
  ('sophia.creative_flow_sol_research_policy()','a3823e988e6ff8544c8fe2f083f9c6819d412c59b2923ae2009a3dd6d6974c1f',false),
  ('sophia.creative_flow_sol_scope_current(sophia.creative_flow_sol_work,sophia.creative_flow_resources)','3cf716eb69aea2080dbd4e4a4015bd9685d58bdf156fe00c494b779c28c0ed39',false),
  ('sophia.creative_flow_sol_work_enroll()','3109d22256561f1b03d46c5a13324db0f6db4c56e2bc5010a22577672cca0b55',false),
  ('sophia.creative_flow_stage_payer()','9edf27da3d89056925f127e6e3c008cc18f3dbe7d3d01f5a1b2a19543091f75f',false),
  ('sophia.native_interactive_qualified(sophia.native_interactive_grants,sophia.runtime_instances)','1877ab21a9b70dd7915af2d7b659066adcea283b5bd6cf614ab5345a93c5ea03',false),
  ('sophia.start_qualified_work_research(uuid,uuid,text,text)','c21a5c936e88b76ae8ffa9120e3af967839147a62d77e0338f5b1865cae63d07',true)
  ), fence(relation,name,digest) AS (VALUES
  ('sophia.creative_flow_live_payer','creative_flow_live_payer_enrollment','3f47e47ab3304966ec79c26f2dcc0b52'),
  ('sophia.creative_flow_live_payer','creative_flow_live_payer_immutable','002bcf766ea9c2f8fc7cdf8b77b10f54'),
  ('sophia.creative_flow_live_payer','creative_flow_stage_payer','9c967ed6889a2c23b9b257e25000574a'),
  ('sophia.creative_flow_live_stage_grants','creative_flow_live_stage_immutable','ecdff3bdd6516c7ae26bc35f50003e24'),
  ('sophia.creative_flow_live_stage_grants','creative_flow_stage_payer','1fdb2945d72eff36aafb37e86735d89d'),
  ('sophia.creative_flow_sol_work','creative_flow_sol_work_enroll','3cac727a44ad6e4ff18eaa8f2a7273fe'),
  ('sophia.creative_flow_sol_work','creative_flow_sol_work_immutable','6c4fb317d5867a73106adbd0a18eafc4')
  ), storage(relation,columns_sha,constraints_sha) AS (VALUES
  ('sophia.creative_flow_sol_work','39bb0d904164423c60bbeadd333ea6ed781c4691d5b457fed1c359133829d391','1bcc72fc4742c2ea8ba3359138ec9cd14998dda37e05c37d1cb799edc3696e58'),
  ('sophia.creative_flow_live_stage_grants','d5e0ace55b4c2fd3a725dba278416ee2c310ccc26220601a7e7fb05230393bab','c6bc2b8b1f04e877a1541c2a5dca184bee054c146c89af4a6b2a74ea70706461'),
  ('sophia.creative_flow_live_payer','2fa5add23de3d0db547df3d66a26842d63c0671157d42e5fd00f12186acc9065','34ebb6f8f74d7c94c520743d1551d3d2ff3fd8af8f9fad940450f6503dd96f39')
  )
  SELECT NOT EXISTS(
    SELECT FROM routine r LEFT JOIN pg_proc p ON p.oid=to_regprocedure(r.signature)
    LEFT JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE (p.proowner=n.nspowner AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=r.digest
      AND ARRAY(SELECT a::text FROM unnest(coalesce(p.proacl,acldefault('f',p.proowner))) a ORDER BY a::text COLLATE "C")
        =ARRAY(SELECT a::text FROM unnest(ARRAY[makeaclitem(p.proowner,p.proowner,'EXECUTE',false)]
          || CASE WHEN r.api THEN ARRAY[makeaclitem(to_regrole('sophia_api'),p.proowner,'EXECUTE',false)]
                  ELSE ARRAY[]::aclitem[] END) a ORDER BY a::text COLLATE "C")
    ) IS DISTINCT FROM true
  ) AND NOT EXISTS(
    SELECT FROM fence f LEFT JOIN pg_trigger t ON t.tgrelid=to_regclass(f.relation) AND t.tgname=f.name
    WHERE (NOT t.tgisinternal AND t.tgenabled='O' AND md5(pg_get_triggerdef(t.oid))=f.digest) IS DISTINCT FROM true
  ) AND NOT EXISTS(
    SELECT FROM storage s LEFT JOIN pg_class c ON c.oid=to_regclass(s.relation)
    LEFT JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE (c.relkind='r' AND c.relowner=n.nspowner AND c.relrowsecurity AND NOT c.relforcerowsecurity
      AND coalesce(c.relacl,acldefault('r',c.relowner))=acldefault('r',c.relowner)
      AND NOT EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attacl IS NOT NULL)
      AND NOT EXISTS (SELECT FROM pg_policy p WHERE p.polrelid=c.oid)
      AND NOT EXISTS (SELECT FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal
        AND NOT EXISTS (SELECT FROM fence f WHERE f.relation=s.relation AND f.name=t.tgname))
      AND (SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(a.attname,
            format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,
            a.attcollation::regcollation::text,pg_get_expr(x.adbin,x.adrelid)) ORDER BY a.attname COLLATE "C")::text,'UTF8')),'hex')
           FROM pg_attribute a LEFT JOIN pg_attrdef x ON x.adrelid=a.attrelid AND x.adnum=a.attnum
           WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)=s.columns_sha
      AND (SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(k.conname,k.contype,k.convalidated,k.condeferrable,
            k.condeferred,pg_get_constraintdef(k.oid)) ORDER BY k.conname COLLATE "C")::text,'UTF8')),'hex')
           FROM pg_constraint k WHERE k.conrelid=c.oid)=s.constraints_sha
    ) IS DISTINCT FROM true
  ) AND EXISTS(
    SELECT FROM pg_index i WHERE i.indexrelid=to_regclass('sophia.creative_flow_sol_work_current')
      AND i.indrelid=to_regclass('sophia.creative_flow_sol_work')
      AND i.indisunique AND i.indisvalid AND i.indisready AND i.indislive
      AND pg_get_indexdef(i.indexrelid)=
        'CREATE UNIQUE INDEX creative_flow_sol_work_current ON sophia.creative_flow_sol_work USING btree (project_id) WHERE (revoked_at IS NULL)'
  )
)))`
