import type pg from 'pg'
import { CREATIVE_FLOW_SOL_CATALOG, CREATIVE_FLOW_SOL_INSTALLED } from '@sophia/persistence'
import { MANAGED_FINCH_EXTENSION_VIEW_SQL, PRIVATE_FINCH_MEMBERSHIP_SQL, withoutActor } from '@sophia/persistence'
import { NATIVE_INTERACTIVE_REVISION_SCHEMA, NATIVE_INTERACTIVE_SCHEMA } from './routes/native-interactive.ts'

// PG catalog pins for the reviewed funded Finch routines and fences through 0205. Measure under pg_catalog.
const catalog = `WITH routine(signature,digest,grantee) AS (VALUES
  ('sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)', '57a66ed713520f7c4974e7578fa970cf394dda9e8cceef6171a98b95a7d1aaae', 'sophia_creative_flow_finch_sender'),
  ('sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb)', '6ed4356ad329a7a2913ea56ef4900c2f18139000a822b60deec47d47ee2f59a3', 'sophia_creative_flow_finch_sender'),
  ('sophia.close_creative_flow_finch(uuid,uuid)', 'cdc9144e0ee51a5f23074182304f33ff85879833feb01e501fb9c6a83e8b1e26', NULL),
  ('sophia.creative_flow_finch_close_job()', '1452b6a5af6f89409fcbb419f19cc5f9e83077c75c5f7ebe8283340ee1e5088e', NULL),
  ('sophia.creative_flow_finch_funding_current(sophia.creative_flow_operations,sophia.creative_flow_finch_policies,sophia.creative_flow_resources,timestamp with time zone)', '64dec7762df17c1538c98d1f5fd5d8009c2271a61ecbbc9098b45d23fe73a1f8', NULL),
  ('sophia.creative_flow_finch_hold_guard()', 'bae62b3befdd365f1f0d3bcbe6c654679649f851aad314a0f16ce1b1c8911e3e', NULL),
  ('sophia.creative_flow_finch_scope(bytea,text,text,jsonb)', CASE WHEN ${CREATIVE_FLOW_SOL_INSTALLED} THEN '9c4716408cb39e6e5ec9d2c1541d9b9f7c2452a4a42ed57aa4433a2b7170627e' ELSE '04281b298fd863b5b5a6e4cdcedaa5e3609200a3ed5daa72a6d9568eb16c5905' END, NULL),
  ('sophia.creative_flow_finch_send_immutable()', '24cb3bbf6a663184a3ec75f472642342abe22dcfa7c06da83116a553c5af2913', NULL),
  ('sophia.creative_flow_limit_denial(sophia.creative_flow_resources,bigint,bigint)', 'ff5bd78f09d5f408b1dad8db170becfef63c51a683b9a6774601ac239f80328c', NULL),
  ('sophia.creative_flow_live_check(sophia.creative_flow_operations)', CASE WHEN ${CREATIVE_FLOW_SOL_INSTALLED} THEN 'fcf1c60fb0ce00f111614224c45b44d39e4eb64d693cfa956ad3a9798b6ee14d' ELSE 'ffc7dedbb75b483387d166661e60c6a20787b77853109acf4b2dd23179a6a844' END, NULL),
  ('sophia.creative_flow_lock_budget()', 'bd11bed2f015fb655c9f30b1073f872c2c6e64345a04b233835c8d128c9b1a0e', NULL),
  ('sophia.creative_flow_research_meter_role(name)', '15d0c74c0d41d932688c818d99a62cf94e46655ee4a7411c43b1b37acf30ef40', NULL),
  ('sophia.creative_flow_resource_immutable()', 'b3cfc49ff6041e700dace2ebd5a73bad949ddf730d7bd729ea9aeca5dfbb8349', NULL),
  ('sophia.dispatch_native_interactive_checked(uuid,uuid,uuid)', 'fc301f94f858681ee37b58d3cb20691568c4cbd6b94b68cd6c18d9f2ddb73861', 'sophia_worker'),
  ('sophia.guard_native_interactive_command()', '945379050210fbad1ee76df83abe0cd01afa0641420d24c5fe4cb4cfa4345793', NULL),
  ('sophia.native_interactive_delivery_ineligible(sophia.outbox,sophia.execution_bindings,sophia.runtime_instances)', '942ed75c78ae54e973c602dc80dab77eefe034dd84f194d4843351a57c4d31bf', NULL),
  ('sophia.native_interactive_qualified(sophia.native_interactive_grants,sophia.runtime_instances)', CASE WHEN ${CREATIVE_FLOW_SOL_INSTALLED} THEN '1877ab21a9b70dd7915af2d7b659066adcea283b5bd6cf614ab5345a93c5ea03' ELSE '9e29bfe2a8993fb723bc209d93b2da07ddb44249935d07c4c9d4116783ad9aab' END, NULL),
  ('sophia.native_interactive_revision_terms(sophia.native_interactive_grants,sophia.runtime_instances,text,jsonb,jsonb,jsonb)', '4e3aeda969b4a83670f3e543a458d511046b7ca1713a7a5a5e782a11662bc6a0', NULL),
  ('sophia.native_interactive_runtime_scope(bytea,text,text,jsonb,boolean)', 'ca047e6b7dfe0643ec7871a06bc51a5440b760776f9738b4698f042d4681f43c', NULL),
  ('sophia.record_creative_flow_finch_outcome(uuid,jsonb)', 'c118f5be2fab210ccbbc01c4824fa51c4421d7c97a3892c691b9415807f82938', 'sophia_creative_flow_finch_sender'),
  ('sophia.start_native_interactive(uuid,bigint,uuid,bigint,uuid,text,text,boolean)', '662a62be12058f9269600e058b6e0859b0ad1d6227d888dcff0649554735e3e1', 'sophia_api'),
  ('sophia.start_native_interactive_revision(uuid,uuid,uuid,jsonb,text,boolean)', '795f86c339ed7083b3ae10a2b3f87038affaaf4c726da89f96c4cc4044f69f43', 'sophia_api')
), base_fence(relation,name,digest) AS (VALUES
  ('sophia.jobs', 'creative_flow_finch_close_job', '38f41a8954575dab622d3dd45b4119f32238f2514479b2dbb0759a34569422e4'),
  ('sophia.creative_flow_operations', 'creative_flow_finch_hold_guard', '0a23627937f9a3294f70500362b0328e0055ff23998f5b3e1fa811a70c40b1c4'),
  ('sophia.creative_flow_finch_policies', 'creative_flow_finch_policy_immutable', '754a348a15895d6e13862306edb45d8f896eb8cc6d41f3a2dfb3032641a94440'),
  ('sophia.creative_flow_finch_runs', 'creative_flow_finch_run_immutable', '89d74dc4bab0c6a6b4b307f12819d128c065f86bc423bcb04373f2e2ce428c0c'),
  ('sophia.creative_flow_finch_sends', 'creative_flow_finch_send_immutable', 'e39d9ec473e70337b2fa357c2bf4746702b699a6ed35c8e1bd90abeb8a965060'),
  ('sophia.runtime_commands', 'native_interactive_command', '3c4afaf790f2a333d497e36a549aca9273615ff93979529732c9b110b96395dc')
), fence(relation,name,digest) AS (
  SELECT * FROM base_fence
  UNION ALL SELECT 'sophia.creative_flow_finch_policies','creative_flow_sol_finch_policy','4dcc7fb2d396925b4dbbe5013895e92183cc45c4e6e2985b1aa64d14ed86250a'
    WHERE ${CREATIVE_FLOW_SOL_INSTALLED}
), storage(relation,digest) AS (VALUES
  ('sophia.creative_flow_finch_policies', CASE WHEN ${CREATIVE_FLOW_SOL_INSTALLED} THEN 'b52a6fdcb9bb5f69ab0399622ca965a36984f3e8e419f4e07f3e2105944a8b61' ELSE 'c81f4eef0d4131c0506851de89d504794b90c094ec88a5c314f96cc055d82168' END),
  ('sophia.creative_flow_finch_runs', 'de1bd6b6b860486a1dcff090be67df180fc206f14446963ba6b26ccab2784363'),
  ('sophia.creative_flow_finch_sends', '2713af7e75155705f066f19dbfebfcd71902d39f38d16aa40a74a70ad675f2e2')
), sender AS (
  SELECT r.oid FROM pg_roles r
  WHERE r.rolname='sophia_creative_flow_finch_sender'
    AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
    AND (r.rolvaliduntil IS NULL OR r.rolvaliduntil>clock_timestamp()) AND r.rolconnlimit<>0
    AND ${PRIVATE_FINCH_MEMBERSHIP_SQL}
    AND NOT EXISTS (SELECT FROM pg_shdepend d WHERE d.refclassid='pg_authid'::regclass
      AND d.refobjid=r.oid AND d.deptype='o')
    AND has_database_privilege(r.oid,current_database(),'CONNECT')
    AND NOT has_database_privilege(r.oid,current_database(),'CREATE, CONNECT WITH GRANT OPTION, TEMP WITH GRANT OPTION')
    AND NOT EXISTS (
      SELECT FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) AS c(setting)
      WHERE s.setdatabase IN (0,(SELECT oid FROM pg_database WHERE datname=current_database()))
        AND s.setrole IN (0,r.oid) AND c.setting ~ '^(sophia[.]actor_id|role|session_authorization|session_replication_role)='
    )
    AND has_schema_privilege(r.oid,'sophia','USAGE')
    AND NOT EXISTS (SELECT FROM pg_namespace n WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
      AND has_schema_privilege(r.oid,n.oid,'CREATE, USAGE WITH GRANT OPTION'))
    AND NOT EXISTS (SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
        AND has_schema_privilege(r.oid,n.oid,'USAGE') AND has_function_privilege(r.oid,p.oid,'EXECUTE')
        AND NOT EXISTS (SELECT FROM routine f WHERE f.grantee=r.rolname AND to_regprocedure(f.signature)=p.oid))
    AND NOT EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
        AND (EXISTS (SELECT FROM aclexplode(c.relacl) a WHERE a.grantee IN (0,r.oid))
          OR EXISTS (SELECT FROM pg_attribute x CROSS JOIN LATERAL aclexplode(x.attacl) a
            WHERE x.attrelid=c.oid AND a.grantee IN (0,r.oid)))
        AND NOT ${MANAGED_FINCH_EXTENSION_VIEW_SQL})
)
SELECT ${CREATIVE_FLOW_SOL_CATALOG} AND EXISTS(SELECT FROM sender) AND NOT EXISTS (
  SELECT FROM routine f LEFT JOIN pg_proc p ON p.oid=to_regprocedure(f.signature)
  LEFT JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE (p.proowner=n.nspowner AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=f.digest
    AND (SELECT array_agg(a::text ORDER BY a::text COLLATE "C")
      FROM unnest(coalesce(p.proacl,acldefault('f',p.proowner))) a) =
      (SELECT array_agg(a::text ORDER BY a::text COLLATE "C")
        FROM unnest(ARRAY[makeaclitem(p.proowner,p.proowner,'EXECUTE',false)] ||
          CASE WHEN f.grantee IS NULL THEN ARRAY[]::aclitem[]
          ELSE ARRAY[makeaclitem(to_regrole(f.grantee),p.proowner,'EXECUTE',false)] END) a)
  ) IS DISTINCT FROM true
) AND NOT EXISTS (
  SELECT FROM fence f LEFT JOIN pg_trigger t ON t.tgrelid=to_regclass(f.relation) AND t.tgname=f.name
  WHERE (NOT t.tgisinternal AND t.tgenabled='O'
    AND encode(sha256(convert_to(pg_get_triggerdef(t.oid),'UTF8')),'hex')=f.digest) IS DISTINCT FROM true
) AND NOT EXISTS (
  SELECT FROM storage s LEFT JOIN pg_class c ON c.oid=to_regclass(s.relation)
  LEFT JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE (c.relkind='r' AND c.relowner=n.nspowner AND c.relrowsecurity AND NOT c.relforcerowsecurity
    AND coalesce(c.relacl,acldefault('r',c.relowner))=acldefault('r',c.relowner)
    AND NOT EXISTS (SELECT FROM pg_policy p WHERE p.polrelid=c.oid)
    AND NOT EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attacl IS NOT NULL)
    AND NOT EXISTS (SELECT FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal
      AND NOT EXISTS (SELECT FROM fence f WHERE f.relation=s.relation AND f.name=t.tgname))
    AND encode(sha256(convert_to(jsonb_build_array(
      (SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,
        pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attnum)
       FROM pg_attribute a LEFT JOIN pg_attrdef d ON (d.adrelid,d.adnum)=(a.attrelid,a.attnum)
       WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
      (SELECT jsonb_agg(jsonb_build_array(k.conname,k.convalidated,pg_get_constraintdef(k.oid)) ORDER BY k.conname COLLATE "C")
       FROM pg_constraint k WHERE k.conrelid=c.oid),
      (SELECT jsonb_agg(jsonb_build_array(i.indisunique,i.indisvalid,i.indisready,i.indislive,pg_get_indexdef(i.indexrelid))
          ORDER BY i.indexrelid::regclass::text COLLATE "C") FROM pg_index i WHERE i.indrelid=c.oid)
    )::text,'UTF8')),'hex')=s.digest
  ) IS DISTINCT FROM true
) AS ok`

export async function passesFinchPrototypeCatalog(pool: pg.Pool): Promise<boolean> {
  return withoutActor(pool, async (client) => {
    await client.query(
      "SET LOCAL search_path=pg_catalog; SET LOCAL TIME ZONE 'UTC'; SET LOCAL DateStyle TO 'ISO, YMD'; SET LOCAL jit=off",
    )
    for (const sql of [NATIVE_INTERACTIVE_SCHEMA, NATIVE_INTERACTIVE_REVISION_SCHEMA, catalog]) {
      if ((await client.query<{ ok: boolean }>(sql)).rows[0]?.ok !== true) return false
    }
    return true
  })
}
