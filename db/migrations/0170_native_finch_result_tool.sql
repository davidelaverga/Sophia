-- A90: keep the original versioned slot and qualify the exact tool set per installation grant.
-- The column default, role fingerprint, command shape and terms serialization retain legacy identity.
BEGIN;

ALTER TABLE sophia.native_interactive_grants
 ADD COLUMN tool_digest text NOT NULL DEFAULT 'sha256:c3ea7542af1155411a5a40896d7a785204998698f368c11313ac6c24b63b4d49'
 CHECK(tool_digest IN ('sha256:c3ea7542af1155411a5a40896d7a785204998698f368c11313ac6c24b63b4d49',
                       'sha256:2f4268fde7a76fc0ddbff767d5487982f42a56760ac569b74a079bd750b412ce'));

CREATE OR REPLACE FUNCTION sophia.native_interactive_role(q sophia.native_interactive_grants) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('id','sophia-native-interactive-v1','route','native-interactive-v1',
   'presetDigest','sha256:'||encode(sha256(convert_to(concat_ws(E'\n',
    'sophia.native-interactive-profile.v1',q.preset_digest,q.executor_digest,q.route_digest,
    q.tool_digest,q.egress_digest,q.sandbox_digest,q.provider,q.model),'UTF8')),'hex'))
$$;

CREATE OR REPLACE FUNCTION sophia.native_interactive_quote(q sophia.native_interactive_grants, rt sophia.runtime_instances, b jsonb, releases jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia SET TimeZone='UTC' AS $$
 SELECT jsonb_build_object('brief',b,'resource',resource,'termsId',encode(sha256(convert_to(
   jsonb_build_array('sophia.native-interactive-terms.v1',b,releases,resource,
     CASE WHEN q.tool_digest=sophia.native_interactive_tool_digest() THEN to_jsonb(q)-'tool_digest'
          ELSE to_jsonb(q) END -'revoked_at'-'egress_revoked_at',to_jsonb(budget),
     g.task_cap_usd,g.total_cap_usd,g.source_policy,rt.lease_id)::text,'UTF8')),'hex'))
 FROM sophia.research_grants g JOIN sophia.native_interactive_budgets budget ON (budget.project_id,budget.id)=(g.project_id,q.budget_id)
 JOIN sophia.executor_resources e ON (e.project_id,e.id)=(g.project_id,q.resource_id)
 CROSS JOIN LATERAL (SELECT least(q.cap_usd,g.task_cap_usd,budget.cap_usd-sophia.native_interactive_budget_used(q),
   g.total_cap_usd-((SELECT coalesce(sum(a.reserved_usd+a.spent_usd+a.uncertain_usd),0)
    FROM sophia.research_allowances a WHERE a.project_id=q.project_id)-sophia.contribution_project_committed(q.project_id)))
   ::numeric(12,6) AS cap) budget_view
 CROSS JOIN LATERAL (SELECT jsonb_build_object('grantId',q.id,'resourceId',q.resource_id,'resourceRevision',q.resource_revision,
   'runtimeUnitId',q.runtime_unit_id,'label',left(e.label,300),'routeId','native-interactive-v1','payerLabel',btrim(q.payer_label),
   'capUsd',cap::text,'currency','USD','egress','model-only-v1','routeDigest',q.route_digest,
   'toolDigest',q.tool_digest,'egressDigest',q.egress_digest,'sandboxDigest',q.sandbox_digest) AS resource) terms
 WHERE g.project_id=q.project_id AND cap>0 AND b IS NOT NULL AND releases IS NOT NULL
$$;

CREATE OR REPLACE FUNCTION sophia.guard_native_interactive_command() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_interactive_runs; o sophia.outbox; b sophia.execution_bindings; rt sophia.runtime_instances;
 reason text; tool text; payload jsonb:=sophia.native_interactive_create_payload();
BEGIN
 SELECT * INTO r FROM sophia.native_interactive_runs WHERE (project_id,attempt_id)=(NEW.project_id,NEW.attempt_id);
 IF NOT FOUND THEN RETURN NEW; END IF;
 SELECT * INTO STRICT o FROM sophia.outbox WHERE (project_id,id)=(NEW.project_id,NEW.outbox_id);
 SELECT * INTO STRICT b FROM sophia.execution_bindings WHERE (project_id,id)=(NEW.project_id,NEW.binding_id);
 SELECT * INTO rt FROM sophia.runtime_instances WHERE (project_id,id)=(NEW.project_id,NEW.runtime_id);
 reason:=sophia.native_interactive_delivery_ineligible(o,b,rt);
 IF reason IS NOT NULL THEN RAISE EXCEPTION '%',reason USING ERRCODE='P0I01'; END IF;
 IF NEW.kind<>'create' OR b.attempt_id<>r.attempt_id OR NOT EXISTS(
  SELECT 1 FROM sophia.jobs j WHERE (j.project_id,j.id,j.command_id)=(r.project_id,r.task_id,NEW.command_id)
 ) THEN RAISE EXCEPTION 'interactive work requires a distinct admitted start' USING ERRCODE='P0I01'; END IF;
 SELECT tool_digest INTO STRICT tool FROM sophia.native_interactive_grants WHERE (project_id,id)=(r.project_id,r.grant_id);
 IF tool<>sophia.native_interactive_tool_digest() THEN
  payload:=payload||jsonb_build_object('interactiveToolDigest',tool);
 END IF;
 NEW.body:=jsonb_set(NEW.body,'{payload}',payload);
 RETURN NEW;
END $$;

-- A89 verifies the canonical declaration values. Count their reserved line prefixes as well,
-- including noncanonical spellings that could conflict with an otherwise exact match.
CREATE FUNCTION sophia.native_interactive_finch_declarations_unique(lines text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT count(*) FILTER (WHERE line COLLATE "C" ~* '^[ \t]*Finch[ \t]+B1[ \t]+direction([^A-Za-z0-9_]|$)')=1
    AND count(*) FILTER (WHERE line COLLATE "C" ~* '^[ \t]*Finch[ \t]+B1[ \t]+behavior([^A-Za-z0-9_]|$)')=1
    AND count(*) FILTER (WHERE line COLLATE "C" ~* '^[ \t]*Finch[ \t]+B1[ \t]+vectors([^A-Za-z0-9_]|$)')=1
 FROM unnest(lines) AS line
$$;
REVOKE ALL ON FUNCTION sophia.native_interactive_finch_declarations_unique(text[]) FROM PUBLIC;

-- Patch the installed A89 writer at the exact command, new-publication and provenance anchors.
-- The historical writer in migration 0169, its ACL and the exact replay branch remain intact.
DO $$
DECLARE def text:=pg_get_functiondef(
 'sophia.runtime_native_interactive_result(bytea,text,text,jsonb,bytea,bytea)'::regprocedure);
 fence text:=$a$  OR cmd.authority_epoch::text IS DISTINCT FROM p->>'authorityEpoch'$a$;
 declarations text:=$a$    AND (SELECT count(*) FROM unnest(brief.lines) line WHERE line LIKE 'Finch B1 direction %')=1$a$;
 tool text:=$a$'toolDigest',sophia.native_interactive_tool_digest(),'sandboxDigest'$a$;
BEGIN
 IF cardinality(string_to_array(def,fence))<>2 OR cardinality(string_to_array(def,declarations))<>2
  OR cardinality(string_to_array(def,tool))<>2 THEN
  RAISE EXCEPTION 'A90 requires the exact A89 writer anchors';
 END IF;
 def:=replace(def,fence,fence||$a$
  OR cmd.body->'payload'->>'interactiveToolDigest' IS DISTINCT FROM
    nullif(q.tool_digest,sophia.native_interactive_tool_digest())$a$);
 def:=replace(def,declarations,declarations||$a$
    AND (q.tool_digest=sophia.native_interactive_tool_digest()
         OR sophia.native_interactive_finch_declarations_unique(brief.lines))$a$);
 EXECUTE replace(def,tool,$a$'toolDigest',q.tool_digest,'sandboxDigest'$a$);
END $$;

COMMIT;
