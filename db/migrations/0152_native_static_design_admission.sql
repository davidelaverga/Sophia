-- M3 native static directions: an additive, actor-scoped admission over the real accepted Studio Brief. No grant
-- is installed here. Only the migration/operator role can qualify a project-native grant for this exact purpose.
BEGIN;

CREATE TABLE sophia.native_static_design_grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL REFERENCES sophia.research_grants(project_id),
 actor_id uuid NOT NULL,
 resource_id uuid NOT NULL,
 resource_revision bigint NOT NULL CHECK(resource_revision>0),
 runtime_id uuid NOT NULL,
 runtime_unit_id text NOT NULL CHECK(length(runtime_unit_id) BETWEEN 1 AND 160),
 native_grant_revision integer NOT NULL CHECK(native_grant_revision>0),
 native_approval_ref text NOT NULL CHECK(length(native_approval_ref) BETWEEN 1 AND 300),
 payer_ref text NOT NULL CHECK(length(btrim(payer_ref)) BETWEEN 1 AND 300),
 payer_revision bigint NOT NULL CHECK(payer_revision>0),
 payer_label text NOT NULL CHECK(length(btrim(payer_label)) BETWEEN 1 AND 100),
 provider_budget_ref text NOT NULL CHECK(length(btrim(provider_budget_ref)) BETWEEN 1 AND 300),
 egress_policy_digest text NOT NULL CHECK(egress_policy_digest ~ '^sha256:[0-9a-f]{64}$'),
 egress_revision bigint NOT NULL CHECK(egress_revision>0),
 runtime_install_ref text NOT NULL CHECK(length(btrim(runtime_install_ref)) BETWEEN 1 AND 300),
 producer_bundle_digest text NOT NULL CHECK(producer_bundle_digest ~ '^sha256:[0-9a-f]{64}$'),
 funding_evidence_ref text NOT NULL CHECK(length(btrim(funding_evidence_ref)) BETWEEN 1 AND 300),
 enforcement_mode text NOT NULL CHECK(enforcement_mode='hard_spend_limit'),
 enforcement_evidence_ref text NOT NULL CHECK(length(btrim(enforcement_evidence_ref)) BETWEEN 1 AND 300),
 currency text NOT NULL CHECK(currency='USD'),
 cap_usd numeric(12,6) NOT NULL CHECK(cap_usd>0),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 egress_revoked_at timestamptz,
 UNIQUE(project_id,id),
 UNIQUE(funding_evidence_ref), UNIQUE(enforcement_evidence_ref),
 FOREIGN KEY(project_id,runtime_id) REFERENCES sophia.runtime_instances(project_id,id),
 FOREIGN KEY(project_id,resource_id) REFERENCES sophia.executor_resources(project_id,id)
);
ALTER TABLE sophia.native_static_design_grants ENABLE ROW LEVEL SECURITY;

-- Only revocation may change an issued qualification. A new cap, payer, runtime or provider/egress approval
-- needs new evidence, a new actor/project-scoped grant ID and a fresh member confirmation. Old spend stays counted.
CREATE FUNCTION sophia.guard_native_static_design_terms() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF (to_jsonb(OLD)-'revoked_at'-'egress_revoked_at')<>(to_jsonb(NEW)-'revoked_at'-'egress_revoked_at')
   OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)
   OR (OLD.egress_revoked_at IS NOT NULL AND NEW.egress_revoked_at IS DISTINCT FROM OLD.egress_revoked_at) THEN
  RAISE EXCEPTION 'A native static design qualification can only be revoked' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER native_static_design_immutable_terms BEFORE UPDATE ON sophia.native_static_design_grants
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_static_design_terms();
CREATE INDEX native_static_design_budget_grants
 ON sophia.native_static_design_grants(project_id,payer_ref,provider_budget_ref);

CREATE TABLE sophia.native_static_design_requests (
 project_id uuid NOT NULL REFERENCES sophia.projects(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL,
 idempotency_key text NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 160),
 grant_id uuid NOT NULL,
 terms_id text NOT NULL CHECK(terms_id ~ '^[0-9a-f]{64}$'),
 authority jsonb NOT NULL,
 runtime_id uuid NOT NULL,
 resource_id uuid NOT NULL,
 resource_revision bigint NOT NULL,
 runtime_unit_id text NOT NULL,
 cap_usd numeric(12,6) NOT NULL CHECK(cap_usd>0),
 brief_revision bigint NOT NULL,
 decision_id uuid NOT NULL,
 decision_revision bigint NOT NULL,
 frozen_sources jsonb NOT NULL,
 source_digest text NOT NULL CHECK(source_digest ~ '^[0-9a-f]{64}$'),
 task_id uuid NOT NULL,
 goal_id uuid NOT NULL,
 allowance_id uuid NOT NULL,
 receipt jsonb NOT NULL,
 PRIMARY KEY(project_id,id),
 UNIQUE(project_id,actor_id,idempotency_key),
 UNIQUE(project_id,task_id), UNIQUE(project_id,goal_id), UNIQUE(project_id,allowance_id),
 FOREIGN KEY(project_id,grant_id) REFERENCES sophia.native_static_design_grants(project_id,id),
 FOREIGN KEY(project_id,brief_revision) REFERENCES sophia.project_revisions(project_id,revision),
 FOREIGN KEY(project_id,decision_id) REFERENCES sophia.decisions(project_id,id),
 FOREIGN KEY(project_id,task_id) REFERENCES sophia.research_tasks(project_id,job_id),
 FOREIGN KEY(project_id,goal_id) REFERENCES sophia.goals(project_id,id),
 FOREIGN KEY(project_id,allowance_id) REFERENCES sophia.research_allowances(project_id,id)
);
CREATE INDEX native_static_design_grant_requests ON sophia.native_static_design_requests(project_id,grant_id);
ALTER TABLE sophia.native_static_design_requests ENABLE ROW LEVEL SECURITY;

-- Reviewed producer 1351adedae649eb005b52fb95b173513d0fa24c6. An authenticated runtime must match these
-- independent pins, and the operator qualifies its installation and custody with the payer and egress evidence.
CREATE FUNCTION sophia.native_static_design_producer() RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 SELECT '{
  "sourceCommit":"1351adedae649eb005b52fb95b173513d0fa24c6",
  "bundle":"@sophia/dsh-bundle@0.1.0",
  "bundleDigest":"sha256:9747664825e8927db0210d3b27f9208d800cf311d3791f1657a3e32ce4d5848e",
  "dshVersion":"0.2.0-rc.2",
  "policies":{"craft":"static-workflow-directions-v1","review":"static-workflow-review-v1"},
  "roles":[
   {"id":"sophia-research-md-v1","route":"research-sol-medium-v1","presetDigest":"sha256:176822469ce68829c75e9bc94cbb05911965b5ccfa33f1b80d856ec30cbff14c"},
   {"id":"sophia-static-design-v1","route":"research-sol-medium-v1","presetDigest":"sha256:b641633f6c6bb4a59a4d53b5f8c69626ebf0425887cde04aef320d9e73daa1f2"},
   {"id":"sophia-static-review-v1","route":"research-sol-medium-v1","presetDigest":"sha256:cf841af06087d0c658730e9a2729087182e9bd539062ca2acfa0cf7d0dc82de0"}
  ]
 }'::jsonb
$$;

CREATE FUNCTION sophia.native_static_design_budget_used(q sophia.native_static_design_grants) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT coalesce(sum(a.reserved_usd+a.spent_usd+a.uncertain_usd),0)
 FROM sophia.native_static_design_grants previous JOIN sophia.native_static_design_requests r
  ON (r.project_id,r.grant_id)=(previous.project_id,previous.id)
 JOIN sophia.research_allowances a ON (a.project_id,a.id)=(r.project_id,r.allowance_id)
 WHERE previous.project_id=q.project_id AND previous.payer_ref=q.payer_ref AND previous.provider_budget_ref=q.provider_budget_ref
$$;

CREATE FUNCTION sophia.native_static_design_grant_live(q sophia.native_static_design_grants) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT q.id IS NOT NULL AND q.revoked_at IS NULL AND q.egress_revoked_at IS NULL AND q.expires_at>clock_timestamp()
 AND q.producer_bundle_digest=(sophia.native_static_design_producer()->>'bundleDigest')
 AND NOT EXISTS(SELECT 1 FROM sophia.research_funding_pins p WHERE p.project_id=q.project_id AND p.requester_id=q.actor_id)
 AND EXISTS(
  SELECT 1 FROM sophia.research_grants g JOIN sophia.executor_resources e ON e.project_id=g.project_id
  WHERE g.project_id=q.project_id AND g.state='enabled' AND g.revision=q.native_grant_revision
    AND g.approval_ref=q.native_approval_ref AND e.id=q.resource_id AND e.revision=q.resource_revision
    AND e.harness='dsh' AND e.state='active' AND NOT sophia.contribution_resource(e.project_id,e.id))
$$;

CREATE FUNCTION sophia.native_static_design_runtime(q sophia.native_static_design_grants) RETURNS sophia.runtime_instances
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT r.* FROM sophia.runtime_instances r CROSS JOIN sophia.native_static_design_producer() p(x)
 WHERE (r.project_id,r.resource_id,r.runtime_unit_id,r.id)=(q.project_id,q.resource_id,q.runtime_unit_id,q.runtime_id)
  AND r.state='active' AND r.bundle=p.x->>'bundle' AND r.dsh_version=p.x->>'dshVersion' AND r.roles @> (p.x->'roles')
$$;

CREATE FUNCTION sophia.native_static_design_ready(q sophia.native_static_design_grants) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT (sophia.native_static_design_runtime(q)).id IS NOT NULL AND sophia.capture_renderer_ready()
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(sophia.native_static_design_producer()->'roles') a(role)
   WHERE (sophia.role_runtime(q.project_id,a.role->>'id',a.role->>'route')).id IS DISTINCT FROM q.runtime_id)
$$;

CREATE FUNCTION sophia.native_static_design_resource(q sophia.native_static_design_grants, p_cap numeric) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('grantId',q.id,'resourceId',e.id,'label',e.label,'routeId','research-sol-medium-v1',
   'currency',q.currency,'payerLabel',btrim(q.payer_label),'capUsd',p_cap::numeric(12,6)::text)
 FROM sophia.executor_resources e WHERE e.project_id=q.project_id AND e.id=q.resource_id
$$;

CREATE FUNCTION sophia.native_static_design_available_cap(q sophia.native_static_design_grants) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT least(g.task_cap_usd,q.cap_usd-sophia.native_static_design_budget_used(q),
  g.total_cap_usd-(SELECT coalesce(sum(a.reserved_usd+a.spent_usd+a.uncertain_usd),0)
   FROM sophia.research_allowances a WHERE a.project_id=q.project_id))
 FROM sophia.research_grants g WHERE g.project_id=q.project_id
$$;

CREATE FUNCTION sophia.native_static_design_authority(q sophia.native_static_design_grants) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia SET TimeZone='UTC' AS $$
 SELECT jsonb_build_object('qualification',to_jsonb(q)-'revoked_at'-'egress_revoked_at',
  'producer',sophia.native_static_design_producer(),
  'nativeGrant',jsonb_build_object('taskCapUsd',g.task_cap_usd,'totalCapUsd',g.total_cap_usd,'policy',g.source_policy))
 FROM sophia.research_grants g WHERE g.project_id=q.project_id
$$;

CREATE FUNCTION sophia.native_static_design_terms_id(p_authority jsonb,p_brief jsonb,p_resource jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 SELECT encode(sha256(convert_to(jsonb_build_object('schema','sophia.native-static-terms.v1',
  'brief',p_brief,'resource',p_resource,'authority',p_authority)::text,'UTF8')),'hex')
$$;

CREATE FUNCTION sophia.native_static_design_sources_visible(p_project uuid, p_sources jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT NOT EXISTS(
  SELECT 1 FROM jsonb_array_elements(p_sources) f
  LEFT JOIN sophia.source_objects s ON s.project_id=p_project AND s.id=(f->>'sourceId')::uuid
  LEFT JOIN sophia.source_texts t ON t.project_id=s.project_id AND t.source_id=s.id
  WHERE s.id IS NULL OR NOT (s.eligible AND s.scope='project' AND s.state='ready')
     OR s.sha256 IS DISTINCT FROM f->>'sha256'
     OR octet_length(t.body) IS DISTINCT FROM s.byte_length
     OR encode(sha256(convert_to(t.body,'UTF8')),'hex') IS DISTINCT FROM s.sha256)
$$;

CREATE FUNCTION sophia.native_static_design_brief(p_project uuid,p_revision bigint,p_decision uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE f jsonb; d sophia.decisions; s sophia.source_objects; sources jsonb; missing boolean;
BEGIN
 SELECT r.frame INTO f FROM sophia.projects p JOIN sophia.project_revisions r
  ON r.project_id=p.id AND r.revision=p.mission_revision WHERE p.id=p_project AND r.revision=p_revision;
 IF f IS NULL OR f->>'decisionId' IS DISTINCT FROM p_decision::text THEN
  RAISE EXCEPTION 'Stale accepted Brief revision' USING ERRCODE='40001'; END IF;
 SELECT * INTO d FROM sophia.decisions WHERE project_id=p_project AND id=p_decision AND kind='mission' AND state='accepted';
 IF NOT FOUND OR f->>'sourceId' IS DISTINCT FROM d.body_source_id::text THEN
  RAISE EXCEPTION 'Stale accepted Brief decision' USING ERRCODE='40001'; END IF;
 SELECT * INTO s FROM sophia.source_objects WHERE project_id=p_project AND id=d.body_source_id;
 IF s.sha256 IS DISTINCT FROM f->>'sha256' THEN
  RAISE EXCEPTION 'Source not released and eligible for project work' USING ERRCODE='42501'; END IF;
 SELECT bool_or(e.id IS NULL OR e.state<>'current') INTO missing FROM unnest(d.supporting_entry_ids) i(id)
  LEFT JOIN sophia.mission_entries e ON e.project_id=p_project AND e.id=i.id;
 IF missing THEN RAISE EXCEPTION 'Source not released and eligible for project work' USING ERRCODE='42501'; END IF;
 SELECT jsonb_agg(jsonb_build_object('sourceId',x.source_id,'sha256',o.sha256) ORDER BY x.source_id) INTO sources
 FROM (
  SELECT d.body_source_id AS source_id UNION
  SELECT e.source_id FROM sophia.mission_entries e WHERE e.project_id=p_project AND e.id=ANY(d.supporting_entry_ids)
 ) x LEFT JOIN sophia.source_objects o ON o.project_id=p_project AND o.id=x.source_id;
 IF jsonb_array_length(sources)>8 THEN RAISE EXCEPTION 'The Brief needs at most eight native design sources' USING ERRCODE='22023'; END IF;
 IF NOT sophia.native_static_design_sources_visible(p_project,sources) THEN
  RAISE EXCEPTION 'Source not released and eligible for project work' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('revision',p_revision,'decisionId',d.id,'decisionRevision',d.revision,
  'sourceId',s.id,'sha256',s.sha256,'sources',sources);
END $$;

CREATE FUNCTION sophia.native_static_design_current_brief(p_project uuid,p_revision bigint,p_decision uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 RETURN sophia.native_static_design_brief(p_project,p_revision,p_decision);
EXCEPTION WHEN serialization_failure OR insufficient_privilege OR invalid_parameter_value THEN
 RETURN NULL;
END $$;

CREATE FUNCTION sophia.read_native_static_design_preflight(p_project uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE q sophia.native_static_design_grants; b jsonb; resource jsonb; cap numeric;
BEGIN
 IF NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 SELECT sophia.native_static_design_current_brief(p.id,r.revision,sophia.uuid_or_null(r.frame->>'decisionId')) INTO b
 FROM sophia.projects p JOIN sophia.project_revisions r ON (r.project_id,r.revision)=(p.id,p.mission_revision)
 WHERE p.id=p_project;
 IF b IS NOT NULL THEN
  SELECT * INTO q FROM sophia.native_static_design_grants x WHERE x.project_id=p_project AND x.actor_id=sophia.actor_id()
   AND sophia.native_static_design_grant_live(x) AND sophia.native_static_design_ready(x)
   AND sophia.native_static_design_available_cap(x)>0 ORDER BY x.expires_at,x.id LIMIT 1;
  IF FOUND THEN
   cap:=sophia.native_static_design_available_cap(q);
   IF cap>0 THEN
    resource:=sophia.native_static_design_resource(q,cap);
    RETURN jsonb_build_object('state','ready','resource',resource,'brief',b-'sources'-'decisionRevision',
     'termsId',sophia.native_static_design_terms_id(sophia.native_static_design_authority(q),b,resource));
   END IF;
  END IF;
 END IF;
 RETURN '{"state":"unavailable"}'::jsonb;
END $$;

CREATE FUNCTION sophia.native_static_design_request_visible(r sophia.native_static_design_requests) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT r.id IS NOT NULL AND r.actor_id=sophia.actor_id() AND sophia.is_member(r.project_id)
   AND sophia.native_static_design_sources_visible(r.project_id,r.frozen_sources)
$$;

CREATE FUNCTION sophia.read_native_static_design(p_project uuid,p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_static_design_requests;
BEGIN
 SELECT * INTO r FROM sophia.native_static_design_requests x
 WHERE x.project_id=p_project AND x.id=p_id AND x.actor_id=sophia.actor_id();
 IF NOT sophia.native_static_design_request_visible(r) THEN RAISE EXCEPTION 'Native design request not found' USING ERRCODE='22023'; END IF;
 RETURN r.receipt;
END $$;

CREATE FUNCTION sophia.start_native_static_design(p_project uuid,p_revision bigint,p_decision uuid,p_grant uuid,p_terms text,p_key text,p_allow_new boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.actor_id(); request_id uuid:=gen_random_uuid(); r sophia.native_static_design_requests;
 q sophia.native_static_design_grants; b jsonb; admission jsonb; receipt jsonb; t sophia.research_tasks;
 binding sophia.execution_bindings; authority jsonb; resource jsonb; source_digest text; checked_cap numeric(12,6); task_cap numeric(12,6);
 -- Both native contexts read the original question as well as their dedicated verified profiles; source words are data.
 question constant text:='Compare two consequential workflow directions from the accepted project Brief and its admitted sources. '
  ||'For each direction, state who acts first, the condition that permits the next action, what is handed over, and the practical trade-off. '
  ||'Cite the exact admitted source for each claim and flag what it does not establish. Keep example data visibly fictional. '
  ||'Prepare a static report with representative ready, waiting and eligible-after-handover frames at wide and narrow widths. '
  ||'Use clear static states and no fake controls. Review both alternatives from actual captures, independently of maker rationale, '
  ||'and attach exact source and capture evidence. Revise only material findings within the admitted scope.';
BEGIN
 IF a IS NULL OR NOT sophia.is_member(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 160 OR p_revision IS NULL OR p_revision<1
 OR p_decision IS NULL OR p_grant IS NULL OR NOT coalesce(p_terms ~ '^[0-9a-f]{64}$',false) THEN RAISE EXCEPTION 'Invalid native static design request' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 IF NOT sophia.is_member(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM sophia.native_static_design_requests WHERE project_id=p_project AND actor_id=a AND idempotency_key=p_key;
 IF FOUND THEN
  IF r.brief_revision IS DISTINCT FROM p_revision OR r.decision_id IS DISTINCT FROM p_decision OR r.grant_id IS DISTINCT FROM p_grant
   OR r.terms_id IS DISTINCT FROM p_terms THEN
   RAISE EXCEPTION 'Idempotency key reused for another native design' USING ERRCODE='23505'; END IF;
  IF NOT sophia.native_static_design_request_visible(r) THEN RAISE EXCEPTION 'Native design request not found' USING ERRCODE='22023'; END IF;
  RETURN r.receipt;
 END IF;
 IF NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 IF p_allow_new IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'New native static design requests are unavailable' USING ERRCODE='P0D05'; END IF;
 b:=sophia.native_static_design_current_brief(p_project,p_revision,p_decision);
 PERFORM 1 FROM sophia.research_grants WHERE project_id=p_project FOR UPDATE;
 SELECT * INTO q FROM sophia.native_static_design_grants
  WHERE project_id=p_project AND id=p_grant AND actor_id=a FOR SHARE;
 IF b IS NULL OR NOT FOUND OR NOT sophia.native_static_design_grant_live(q) OR NOT sophia.native_static_design_ready(q) THEN
  RAISE EXCEPTION 'Native design terms changed. Refresh availability and confirm again' USING ERRCODE='P0D04'; END IF;
 checked_cap:=sophia.native_static_design_available_cap(q);
 authority:=sophia.native_static_design_authority(q);
 resource:=sophia.native_static_design_resource(q,checked_cap);
 IF checked_cap IS NULL OR checked_cap<=0 OR p_terms IS DISTINCT FROM sophia.native_static_design_terms_id(authority,b,resource) THEN
  RAISE EXCEPTION 'Native design terms changed. Refresh availability and confirm again' USING ERRCODE='P0D04'; END IF;
 admission:=sophia.admit_research_task(p_project,'native-static:'||request_id,NULL,
  jsonb_build_object('question',question,'outputs',jsonb_build_array('markdown'),
   'inputSourceIds',(SELECT jsonb_agg(x->'sourceId' ORDER BY n) FROM jsonb_array_elements(b->'sources') WITH ORDINALITY AS e(x,n)),
   'newRequest',true),'sophia-research-md-v1','research-sol-medium-v1');
 SELECT eb.* INTO STRICT binding FROM sophia.execution_bindings eb
 WHERE eb.project_id=p_project AND eb.attempt_id=(admission->>'attemptId')::uuid;
 IF binding.resource_id IS DISTINCT FROM q.resource_id OR binding.runtime_unit_id IS DISTINCT FROM q.runtime_unit_id
   OR NOT sophia.native_static_design_ready(q) THEN
  RAISE EXCEPTION 'Native design terms changed. Refresh availability and confirm again' USING ERRCODE='P0D04'; END IF;
 SELECT * INTO STRICT t FROM sophia.research_tasks WHERE project_id=p_project AND job_id=(admission->>'taskId')::uuid;
 UPDATE sophia.research_allowances SET cap_usd=least(cap_usd,checked_cap),
  headroom_usd=least(headroom_usd,trunc(least(cap_usd,checked_cap)/10,6)),max_searches=0,max_reads=0
 WHERE project_id=p_project AND id=t.allowance_id RETURNING cap_usd INTO STRICT task_cap;
 PERFORM sophia.request_research_design(p_project,t.job_id,
  '{"designer":{"role":"sophia-static-design-v1","route":"research-sol-medium-v1"},
    "reviewer":{"role":"sophia-static-review-v1","route":"research-sol-medium-v1"}}'::jsonb);
 IF task_cap IS DISTINCT FROM checked_cap THEN
  RAISE EXCEPTION 'Native design terms changed. Refresh availability and confirm again' USING ERRCODE='P0D04'; END IF;
 source_digest:=encode(sha256(convert_to((b->'sources')::text,'UTF8')),'hex');
 receipt:=jsonb_build_object('id',request_id,'taskId',t.job_id,'termsId',p_terms,'brief',b-'sources'-'decisionRevision',
  'sourceDigest',source_digest,'policies',authority->'producer'->'policies','resource',resource);
 INSERT INTO sophia.native_static_design_requests(project_id,id,actor_id,idempotency_key,grant_id,terms_id,authority,runtime_id,
  resource_id,resource_revision,runtime_unit_id,cap_usd,brief_revision,decision_id,decision_revision,frozen_sources,source_digest,
  task_id,goal_id,allowance_id,receipt)
 VALUES(p_project,request_id,a,p_key,p_grant,p_terms,authority,q.runtime_id,q.resource_id,q.resource_revision,q.runtime_unit_id,task_cap,
  p_revision,p_decision,(b->>'decisionRevision')::bigint,b->'sources',source_digest,t.job_id,(admission->>'goalId')::uuid,t.allowance_id,receipt);
 RETURN receipt;
END $$;

-- New work rechecks the admitted version and funding. Historical reads can still show an eligible, superseded Brief.
CREATE FUNCTION sophia.native_static_design_unusable(r sophia.native_static_design_requests) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,sophia AS $$
DECLARE q sophia.native_static_design_grants; b jsonb;
BEGIN
 SELECT * INTO q FROM sophia.native_static_design_grants WHERE project_id=r.project_id AND id=r.grant_id FOR SHARE;
 IF NOT FOUND OR NOT sophia.native_static_design_grant_live(q)
  OR sophia.native_static_design_authority(q) IS DISTINCT FROM r.authority THEN
  RETURN 'the selected native payer, cap, egress or resource is no longer qualified'; END IF;
 IF (sophia.native_static_design_runtime(q)).id IS DISTINCT FROM r.runtime_id THEN
  RETURN 'the admitted native producer or registered runtime changed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM sophia.project_members WHERE project_id=r.project_id AND actor_id=r.actor_id
  AND active AND role IN ('admin','editor')) THEN RETURN 'the author can no longer start this native design'; END IF;
 b:=sophia.native_static_design_current_brief(r.project_id,r.brief_revision,r.decision_id);
 IF b IS NULL OR (b->>'decisionRevision')::bigint IS DISTINCT FROM r.decision_revision
  OR b->'sources' IS DISTINCT FROM r.frozen_sources THEN RETURN 'the accepted Brief or its current sources changed'; END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION sophia.guard_native_static_design_reservation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_static_design_requests; q sophia.native_static_design_grants; why text;
BEGIN
 SELECT * INTO r FROM sophia.native_static_design_requests WHERE project_id=NEW.project_id AND allowance_id=NEW.allowance_id;
 IF NOT FOUND THEN RETURN NEW; END IF;
 -- reserve_research holds the project research grant and the allowance while inserting a new reservation.
 why:=sophia.native_static_design_unusable(r);
 IF why IS NOT NULL THEN RAISE EXCEPTION 'HTML design is unavailable: %',why USING ERRCODE='55000'; END IF;
 IF NEW.kind<>'model' OR NEW.provider<>'openai-research'
 THEN RAISE EXCEPTION 'HTML design is unavailable: the call is outside the native static design purpose' USING ERRCODE='55000'; END IF;
 SELECT * INTO STRICT q FROM sophia.native_static_design_grants WHERE project_id=r.project_id AND id=r.grant_id;
 IF sophia.native_static_design_budget_used(q)+NEW.reserved_usd>q.cap_usd
 THEN RAISE EXCEPTION 'Research allowance exhausted' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER native_static_design_reservation BEFORE INSERT ON sophia.research_reservations
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_static_design_reservation();

-- Both runtime reserve entry points return an existing reservation before their normal readiness checks.
-- Fence those replays inside the same transaction, using the reservation the authenticated function returned.
CREATE FUNCTION sophia.check_native_static_design_reservation(p_token bytea,p_reservation uuid) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_static_design_requests; why text;
BEGIN
 SELECT q.* INTO r FROM sophia.runtime_instances i
   JOIN sophia.research_reservations s ON s.project_id=i.project_id AND s.id=p_reservation
   JOIN sophia.native_static_design_requests q ON q.project_id=s.project_id AND q.allowance_id=s.allowance_id
   WHERE i.token_sha256=p_token;
 IF NOT FOUND THEN RETURN; END IF;
 why:=sophia.native_static_design_unusable(r);
 IF why IS NOT NULL THEN RAISE EXCEPTION 'HTML design is unavailable: %',why USING ERRCODE='55000'; END IF;
END $$;

ALTER FUNCTION sophia.runtime_research_reserve(bytea,text,text,jsonb) RENAME TO runtime_research_reserve_v1;
ALTER FUNCTION sophia.runtime_design_reserve(bytea,text,text,jsonb) RENAME TO runtime_design_reserve_v1;
REVOKE ALL ON FUNCTION sophia.runtime_research_reserve_v1(bytea,text,text,jsonb),
 sophia.runtime_design_reserve_v1(bytea,text,text,jsonb) FROM PUBLIC,sophia_api;

CREATE FUNCTION sophia.runtime_research_reserve(p_token bytea,p_unit text,p_bridge text,p_request jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE reply jsonb:=sophia.runtime_research_reserve_v1(p_token,p_unit,p_bridge,p_request);
BEGIN
 PERFORM sophia.check_native_static_design_reservation(p_token,(reply->>'reservationId')::uuid);
 RETURN reply;
END $$;

CREATE FUNCTION sophia.runtime_design_reserve(p_token bytea,p_unit text,p_bridge text,p_request jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE reply jsonb:=sophia.runtime_design_reserve_v1(p_token,p_unit,p_bridge,p_request);
BEGIN
 PERFORM sophia.check_native_static_design_reservation(p_token,(reply->>'reservationId')::uuid);
 RETURN reply;
END $$;

CREATE FUNCTION sophia.guard_native_static_design_command() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_static_design_requests; rt sophia.runtime_instances; why text;
BEGIN
 SELECT q.* INTO r FROM sophia.native_static_design_requests q JOIN sophia.work_attempts w
  ON w.project_id=q.project_id AND w.goal_id=q.goal_id WHERE w.project_id=NEW.project_id AND w.id=NEW.attempt_id;
 IF NOT FOUND THEN RETURN NEW; END IF;
 PERFORM 1 FROM sophia.research_grants WHERE project_id=r.project_id FOR SHARE;
 why:=sophia.native_static_design_unusable(r);
 SELECT * INTO rt FROM sophia.runtime_instances WHERE project_id=r.project_id AND id=NEW.runtime_id;
 IF why IS NOT NULL OR rt.id IS DISTINCT FROM r.runtime_id OR rt.resource_id IS DISTINCT FROM r.resource_id OR rt.runtime_unit_id IS DISTINCT FROM r.runtime_unit_id THEN
  RAISE EXCEPTION 'Native static design delivery refused' USING ERRCODE='P0D03'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER native_static_design_command BEFORE INSERT ON sophia.runtime_commands
 FOR EACH ROW WHEN (NEW.kind IN ('create','resume','input','steer'))
 EXECUTE FUNCTION sophia.guard_native_static_design_command();

-- Old workers can lose a denied attempt to a rollback but cannot issue it. Checked workers record the ordinary
-- terminal denial by the same live lease. Under an allowed, restored state the normal worker can try again.
CREATE FUNCTION sophia.reconcile_native_static_design_denial(p_project uuid,p_outbox uuid,p_lease uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.outbox; c sophia.commands; r sophia.native_static_design_requests; b sophia.execution_bindings; why text; outcome jsonb; design_job uuid;
BEGIN
 IF NOT pg_has_role(session_user,'sophia_worker','member') THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO o FROM sophia.outbox WHERE project_id=p_project AND id=p_outbox FOR UPDATE;
 IF NOT FOUND OR o.state<>'dispatching' OR o.lease_token IS DISTINCT FROM p_lease OR o.lease_until<=clock_timestamp()
 THEN RAISE EXCEPTION 'Lease lost; reconcile before recording' USING ERRCODE='40001'; END IF;
 SELECT * INTO r FROM sophia.native_static_design_requests WHERE project_id=p_project AND goal_id=o.goal_id;
 IF NOT FOUND OR o.cleanup OR o.destination NOT IN ('native.create','native.resume','native.steer','native.input')
 THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT c FROM sophia.commands WHERE project_id=p_project AND id=o.command_id FOR UPDATE;
 SELECT * INTO STRICT b FROM sophia.execution_bindings WHERE project_id=p_project AND id=o.binding_id FOR UPDATE;
 PERFORM 1 FROM sophia.research_grants WHERE project_id=r.project_id FOR SHARE;
 why:=sophia.native_static_design_unusable(r);
 IF b.resource_id<>r.resource_id OR b.runtime_unit_id<>r.runtime_unit_id THEN why:='the admitted native resource changed'; END IF;
 IF why IS NULL THEN RETURN sophia.defer_native_delivery(o,c,'native static design readiness changed'); END IF;
 outcome:=sophia.deny_native_delivery(o,c,why);
 IF o.destination='native.create' THEN
  SELECT id INTO design_job FROM sophia.jobs WHERE project_id=p_project AND command_id=c.id AND kind='design';
  IF design_job IS NOT NULL THEN PERFORM sophia.design_fail(p_project,design_job,'failed',why); END IF;
 END IF;
 RETURN outcome;
END $$;

-- The legacy amendment and retry surfaces can never reopen this purpose-specific admission on a new allowance,
-- a different actor or different sources. The M3 follow-up will name its own accepted Brief and request identity.
CREATE FUNCTION sophia.guard_native_static_design_lineage() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF TG_TABLE_NAME='commands' THEN
  IF EXISTS(SELECT 1 FROM sophia.native_static_design_requests WHERE project_id=NEW.project_id AND goal_id=NEW.goal_id) THEN
   RAISE EXCEPTION 'Stale native request: a static design needs a new accepted Brief' USING ERRCODE='40001'; END IF;
 ELSIF TG_TABLE_NAME='research_tasks' THEN
  IF NEW.amends_job_id IS NOT NULL AND EXISTS(SELECT 1 FROM sophia.native_static_design_requests
    WHERE project_id=NEW.project_id AND task_id=NEW.root_job_id) THEN
   RAISE EXCEPTION 'Stale native request: a static design needs a new accepted Brief' USING ERRCODE='40001'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM sophia.native_static_design_requests
    WHERE project_id=NEW.project_id AND task_id=NEW.research_job_id
      AND (allowance_id<>NEW.allowance_id OR actor_id<>NEW.actor_id OR NEW.mode<>'create')) THEN
   RAISE EXCEPTION 'Stale native request: a static design needs a new accepted Brief' USING ERRCODE='40001'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER native_static_design_steer_lineage BEFORE INSERT ON sophia.commands
 FOR EACH ROW WHEN (NEW.kind='steer') EXECUTE FUNCTION sophia.guard_native_static_design_lineage();
CREATE TRIGGER native_static_design_research_lineage BEFORE INSERT ON sophia.research_tasks
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_static_design_lineage();
CREATE TRIGGER native_static_design_render_lineage BEFORE INSERT ON sophia.design_tasks
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_static_design_lineage();

REVOKE ALL ON FUNCTION sophia.guard_native_static_design_terms(),sophia.native_static_design_producer(),
 sophia.native_static_design_budget_used(sophia.native_static_design_grants),
 sophia.native_static_design_grant_live(sophia.native_static_design_grants),
 sophia.native_static_design_runtime(sophia.native_static_design_grants),
 sophia.native_static_design_ready(sophia.native_static_design_grants),
 sophia.native_static_design_authority(sophia.native_static_design_grants),
 sophia.native_static_design_terms_id(jsonb,jsonb,jsonb),
 sophia.native_static_design_resource(sophia.native_static_design_grants,numeric),
 sophia.native_static_design_available_cap(sophia.native_static_design_grants),
 sophia.read_native_static_design_preflight(uuid),
 sophia.native_static_design_sources_visible(uuid,jsonb),
 sophia.native_static_design_brief(uuid,bigint,uuid),sophia.native_static_design_current_brief(uuid,bigint,uuid),
 sophia.native_static_design_request_visible(sophia.native_static_design_requests),
 sophia.read_native_static_design(uuid,uuid),
 sophia.start_native_static_design(uuid,bigint,uuid,uuid,text,text,boolean),
 sophia.native_static_design_unusable(sophia.native_static_design_requests),
 sophia.guard_native_static_design_reservation(),sophia.guard_native_static_design_command(),
 sophia.check_native_static_design_reservation(bytea,uuid),sophia.runtime_research_reserve(bytea,text,text,jsonb),
 sophia.runtime_design_reserve(bytea,text,text,jsonb),
 sophia.reconcile_native_static_design_denial(uuid,uuid,uuid),sophia.guard_native_static_design_lineage()
 FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.read_native_static_design_preflight(uuid),sophia.read_native_static_design(uuid,uuid),
 sophia.start_native_static_design(uuid,bigint,uuid,uuid,text,text,boolean),
 sophia.runtime_research_reserve(bytea,text,text,jsonb),sophia.runtime_design_reserve(bytea,text,text,jsonb) TO sophia_api;
GRANT EXECUTE ON FUNCTION sophia.reconcile_native_static_design_denial(uuid,uuid,uuid) TO sophia_worker;

COMMIT;
