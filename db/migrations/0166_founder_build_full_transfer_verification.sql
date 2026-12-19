-- A86. Full-transfer evidence is separate from historical render-only verification.
BEGIN;

ALTER TABLE sophia.founder_build_transfer_returns ADD CONSTRAINT founder_build_transfer_return_scope_key
 UNIQUE(project_id,session_id,approval_id,transfer_id,return_id);

CREATE TABLE sophia.founder_build_full_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 ordinal bigint GENERATED ALWAYS AS IDENTITY,
 project_id uuid NOT NULL,
 session_id uuid NOT NULL,
 approval_id uuid NOT NULL,
 transfer_id uuid NOT NULL,
 return_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('release','source_review','deployed_app')),
 grant_id uuid REFERENCES sophia.founder_build_verification_grants(id),
 grant_pin jsonb,
 reference text NOT NULL CHECK(length(reference)<=300 AND reference ~ '^[A-Za-z0-9][A-Za-z0-9._:/-]*$'),
 capture text NOT NULL CHECK(octet_length(capture) BETWEEN 1 AND 16000
  AND sophia.normalize_founder_build_observation(capture)<>''),
 observation jsonb NOT NULL CHECK(jsonb_typeof(observation)='object' AND octet_length(observation::text)<=16000),
 observed_at timestamptz NOT NULL,
 retained_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 withdrawn_at timestamptz CHECK(withdrawn_at>=retained_at),
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
 CHECK(observed_at<=retained_at AND isfinite(observed_at)),
 CHECK((kind='release')=(grant_id IS NULL) AND (grant_id IS NULL)=(grant_pin IS NULL)),
 FOREIGN KEY(project_id,session_id,approval_id,transfer_id,return_id)
  REFERENCES sophia.founder_build_transfer_returns(project_id,session_id,approval_id,transfer_id,return_id)
);
CREATE UNIQUE INDEX founder_build_full_release_generation
 ON sophia.founder_build_full_evidence(return_id,(observation->>'deploymentId')) WHERE kind='release';

CREATE TABLE sophia.founder_build_full_verifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 evidence_id uuid NOT NULL REFERENCES sophia.founder_build_full_evidence(id),
 grant_id uuid NOT NULL REFERENCES sophia.founder_build_verification_grants(id),
 target jsonb NOT NULL,
 revision bigint NOT NULL CHECK(revision BETWEEN 4 AND 9007199254740991),
 observation_sha256 text NOT NULL CHECK(observation_sha256 ~ '^[a-f0-9]{64}$'),
 receipt jsonb NOT NULL
);
CREATE UNIQUE INDEX founder_build_full_verification_observation
 ON sophia.founder_build_full_verifications((target->>'returnId'),(receipt->>'kind'),observation_sha256);
CREATE INDEX founder_build_full_verification_history
 ON sophia.founder_build_full_verifications((target->>'transferId'),revision);

ALTER TABLE sophia.founder_build_full_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.founder_build_full_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.founder_build_full_evidence,sophia.founder_build_full_verifications
 FROM PUBLIC,sophia_api,sophia_worker;

CREATE FUNCTION sophia.valid_founder_build_full_release(p jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN jsonb_typeof(p)='object' THEN coalesce(p ?& ARRAY['environment','deploymentId','deploymentReference',
   'deployedSha','mappingSourceSha','artifactSha256','configurationSha256']
  AND p-ARRAY['environment','deploymentId','deploymentReference','deployedSha','mappingSourceSha','artifactSha256',
   'configurationSha256']='{}'::jsonb
  AND p->>'environment' ~ '^[A-Za-z0-9._-]{1,120}$'
  AND p->>'deploymentId' ~ '^[A-Za-z0-9._:-]{1,180}$'
  AND length(p->>'deploymentReference')<=500
  AND p->>'deploymentReference' ~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[A-Za-z0-9._/%~:+-]*)?$'
  AND p->>'deployedSha' ~ '^([a-f0-9]{40}|[a-f0-9]{64})$'
  AND p->>'mappingSourceSha' ~ '^([a-f0-9]{40}|[a-f0-9]{64})$'
  AND p->>'artifactSha256' ~ '^[a-f0-9]{64}$'
  AND p->>'configurationSha256' ~ '^[a-f0-9]{64}$'
  AND NOT EXISTS(SELECT 1 FROM jsonb_each(p) WHERE jsonb_typeof(value)<>'string'),false) ELSE false END
$$;

CREATE FUNCTION sophia.pin_founder_build_full_evidence()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE g sophia.founder_build_verification_grants; prior sophia.founder_build_full_evidence;
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'Retained full Build evidence can only be withdrawn' USING ERRCODE='22023'; END IF;
 IF TG_OP='UPDATE' THEN
  IF to_jsonb(NEW)-'withdrawn_at' IS DISTINCT FROM to_jsonb(OLD)-'withdrawn_at'
   OR (OLD.withdrawn_at IS NOT NULL AND NEW.withdrawn_at IS DISTINCT FROM OLD.withdrawn_at) THEN
   RAISE EXCEPTION 'Retained full Build evidence can only be withdrawn' USING ERRCODE='22023'; END IF;
  RETURN NEW;
 END IF;
 -- Serialize new evidence and release generations with owner returns and signed review.
 PERFORM 1 FROM sophia.projects WHERE id=NEW.project_id FOR UPDATE;
 NEW.retained_at:=clock_timestamp();
 IF NEW.withdrawn_at IS NOT NULL THEN
  RAISE EXCEPTION 'New full Build evidence cannot start withdrawn' USING ERRCODE='22023'; END IF;
 IF NEW.kind='release' THEN
  IF NOT sophia.valid_founder_build_full_release(NEW.observation) OR NEW.grant_id IS NOT NULL THEN
   RAISE EXCEPTION 'Invalid full Build release evidence' USING ERRCODE='22023'; END IF;
  SELECT * INTO prior FROM sophia.founder_build_full_evidence e
   WHERE (e.project_id,e.session_id,e.approval_id,e.transfer_id,e.return_id,e.kind)=
    (NEW.project_id,NEW.session_id,NEW.approval_id,NEW.transfer_id,NEW.return_id,'release')
   ORDER BY observed_at DESC,ordinal DESC LIMIT 1;
  IF FOUND AND (prior.observed_at>=NEW.observed_at OR
     prior.observation->>'environment'<>NEW.observation->>'environment') THEN
   RAISE EXCEPTION 'Outdated or different full Build release environment' USING ERRCODE='40001'; END IF;
  NEW.grant_pin:=NULL;
 ELSE
  SELECT * INTO g FROM sophia.founder_build_verification_grants
   WHERE id=NEW.grant_id AND enabled AND expires_at>clock_timestamp() AND kind=NEW.kind
   AND (project_id,session_id,approval_id,return_id)=(NEW.project_id,NEW.session_id,NEW.approval_id,NEW.return_id)
   AND target->>'format'='full_transfer_v1' AND target->>'transferId'=NEW.transfer_id::text FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Full Build evidence grant not found' USING ERRCODE='22023'; END IF;
  NEW.grant_pin:=sophia.founder_build_source_grant_pin(g);
 END IF;
 NEW.sha256:=sophia.founder_build_sha256(jsonb_build_array(NEW.project_id,NEW.session_id,NEW.approval_id,
  NEW.transfer_id,NEW.return_id,NEW.kind,NEW.grant_id,NEW.grant_pin,NEW.reference,
  extract(epoch FROM NEW.observed_at),NEW.observation,NEW.capture));
 RETURN NEW;
END $$;

CREATE TRIGGER founder_build_full_evidence_pin BEFORE INSERT OR UPDATE OR DELETE ON sophia.founder_build_full_evidence
 FOR EACH ROW EXECUTE FUNCTION sophia.pin_founder_build_full_evidence();

CREATE FUNCTION sophia.keep_founder_build_full_verification()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 RAISE EXCEPTION 'Full Build verification receipts are immutable' USING ERRCODE='22023';
END $$;

CREATE TRIGGER founder_build_full_verification_immutable
 BEFORE UPDATE OR DELETE ON sophia.founder_build_full_verifications
 FOR EACH ROW EXECUTE FUNCTION sophia.keep_founder_build_full_verification();

CREATE FUNCTION sophia.founder_build_full_evidence_ref(e sophia.founder_build_full_evidence)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',e.id,'sha256',e.sha256,'reference',e.reference,'observedAt',e.observed_at)
$$;

CREATE TYPE sophia.founder_build_full_target AS (
 current_return_id uuid,
 source jsonb,
 app jsonb
);

CREATE FUNCTION sophia.founder_build_full_target(c sophia.founder_build_scope,p_transfer uuid,p_write boolean)
RETURNS sophia.founder_build_full_target LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE e sophia.founder_build_exports; r sophia.founder_build_returns;
 result sophia.founder_build_full_target; m jsonb; release sophia.founder_build_full_evidence;
BEGIN
 e:=sophia.require_founder_build_export(c,NULL);
 m:=sophia.require_founder_build_transfer(c,e,p_transfer,p_write)->'receipt';
 r:=sophia.current_founder_build_return(e);
 IF r.id IS NULL OR NOT EXISTS(SELECT 1 FROM sophia.founder_build_transfer_returns t
  WHERE (t.project_id,t.session_id,t.approval_id,t.export_id,t.transfer_id,t.return_id)=
   (r.project_id,r.session_id,r.approval_id,e.id,p_transfer,r.id)) THEN RETURN result; END IF;
 result.current_return_id:=r.id;
 IF NOT (r.evidence ?& ARRAY['candidateSha','mergeSha']) OR r.actor_id<>(c.s).founder_id THEN RETURN result; END IF;
 result.source:=jsonb_build_object('format','full_transfer_v1','returnId',r.id,'transferId',p_transfer,
  'transferSha256',m->'sha256','exportId',e.id,'exportSha256',e.sha256,'approvalId',(c.a).id,'versionId',(c.v).id,
  'repositoryId',m->'manifest'->'repositoryId','repository',m->'manifest'->'repository',
  'baseRef','refs/heads/'||(m->'manifest'->>'defaultBranch'),'seedCommit',m->'manifest'->'seedCommit',
  'implementationRef','refs/heads/'||(m->'manifest'->'authority'->>'implementationBranch'),
  'candidateSha',r.evidence->'candidateSha','mergeSha',r.evidence->'mergeSha','pullRequestNumber',r.evidence->'pullRequestNumber');
 -- Select before checking withdrawal or identity, so neither can bring an old generation back.
 SELECT * INTO release FROM sophia.founder_build_full_evidence l
 WHERE (l.project_id,l.session_id,l.approval_id,l.transfer_id,l.return_id,l.kind)=
  (r.project_id,r.session_id,r.approval_id,p_transfer,r.id,'release')
 ORDER BY l.observed_at DESC,l.ordinal DESC LIMIT 1;
 IF p_write AND release.id IS NOT NULL THEN
  SELECT * INTO release FROM sophia.founder_build_full_evidence WHERE id=release.id FOR SHARE;
 END IF;
 IF FOUND AND release.withdrawn_at IS NULL
  AND release.observation->'mappingSourceSha'=r.evidence->'mergeSha'
  AND (NOT r.evidence?'deploymentReference' OR release.observation->'deploymentReference'=r.evidence->'deploymentReference')
  AND (NOT r.evidence?'deployedSha' OR release.observation->'deployedSha'=r.evidence->'deployedSha') THEN
  result.app:=result.source||jsonb_build_object('release',sophia.founder_build_full_evidence_ref(release)
   ||jsonb_build_object('identity',release.observation));
 END IF;
 RETURN result;
END $$;

-- Missing measurements stay pending. Explicitly different measurements cannot match a claimed pass.
CREATE FUNCTION sophia.founder_build_full_measurement(e sophia.founder_build_full_evidence,p_target jsonb)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
DECLARE observed jsonb:=e.observation; expected jsonb; identities jsonb; cases jsonb; principals jsonb; durable jsonb;
BEGIN
 IF e.kind='source_review' THEN
  expected:=p_target-ARRAY['format','transferId','returnId','exportId','exportSha256','approvalId','versionId'];
  identities:=observed->'identity';
  IF identities IS NOT NULL AND NOT expected @> identities THEN RETURN 'unmatched'; END IF;
  IF observed?'inputTransferSha256' AND observed->'inputTransferSha256' IS DISTINCT FROM p_target->'transferSha256'
   THEN RETURN 'unmatched'; END IF;
  IF identities IS DISTINCT FROM expected OR NOT observed?'inputTransferSha256'
   OR coalesce(observed->>'inputMethod','') NOT IN ('candidate_retained_provenance','reviewed_change_mapping')
   OR (p_target->'mergeSha'<>p_target->'candidateSha'
    AND coalesce(observed->>'mergeMethod','') NOT IN ('candidate_ancestor','reviewed_patch_equivalence'))
   OR EXISTS(SELECT 1 FROM unnest(ARRAY['diffSha256','dependenciesSha256','sourceChecksSha256']) a(k)
     WHERE NOT coalesce(jsonb_typeof(observed->a.k)='string' AND observed->>a.k ~ '^[a-f0-9]{64}$',false))
   OR jsonb_typeof(observed->'authorizationChecksPassed') IS DISTINCT FROM 'boolean' THEN RETURN 'pending'; END IF;
  RETURN CASE WHEN (observed->>'authorizationChecksPassed')::boolean THEN 'matched' ELSE 'failed' END;
 END IF;

 expected:=p_target->'release'->'identity';
 identities:=observed->'identity';
 IF e.observed_at<(p_target->'release'->>'observedAt')::timestamptz THEN RETURN 'pending'; END IF;
 IF identities IS NOT NULL AND NOT expected @> identities THEN RETURN 'unmatched'; END IF;
 IF identities IS DISTINCT FROM expected THEN RETURN 'pending'; END IF;
 cases:=observed->'cases';
 IF jsonb_typeof(cases) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM unnest(ARRAY['F03','F04','F05','F06','F07','F08','F13','F14']) a(k)
   WHERE jsonb_typeof(cases->a.k) IS DISTINCT FROM 'boolean') THEN RETURN 'pending'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['F03','F04','F05','F06','F07','F08','F13','F14']) a(k)
   WHERE cases->a.k='false'::jsonb) THEN RETURN 'failed'; END IF;
 principals:=observed->'principals';
 durable:=observed->'persistence';
 IF NOT coalesce(jsonb_typeof(principals)='object'
  AND (SELECT count(DISTINCT principals->>a.k) FROM unnest(ARRAY['chiefEngineer','vesselMember','shoreAnalyst']) a(k)
   WHERE jsonb_typeof(principals->a.k)='string' AND principals->>a.k ~ '^[A-Za-z0-9._:-]{1,120}$')=3
  AND observed->'whitespaceRejections'='4'::jsonb AND observed->'directDeniedRequests'>='4'::jsonb
  AND jsonb_typeof(observed->'directDeniedRequests')='number'
  AND durable->>'priorShoreSession' ~ '^[A-Za-z0-9._:-]{1,120}$'
  AND durable->>'freshShoreSession' ~ '^[A-Za-z0-9._:-]{1,120}$'
  AND durable->>'priorShoreSession'<>durable->>'freshShoreSession'
  AND durable->>'beforeSha256' ~ '^[a-f0-9]{64}$'
  AND durable->>'beforeSha256'=durable->>'readbackSha256'
  AND durable->>'auditSha256' ~ '^[a-f0-9]{64}$',false) THEN RETURN 'pending'; END IF;
 RETURN 'matched';
END $$;

CREATE FUNCTION sophia.require_founder_build_full_review(p_project uuid,p_session uuid,p_approval uuid,
 p_transfer uuid,p_return uuid,p_write boolean)
RETURNS sophia.founder_build_verification_scope LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE actor uuid:=sophia.actor_id(); s sophia.managed_explore_sessions; c sophia.founder_build_scope;
 targets sophia.founder_build_full_target; result sophia.founder_build_verification_scope;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM sophia.founder_build_verification_grants g
  WHERE (g.project_id,g.session_id,g.approval_id,g.return_id,g.reviewer_id)=(p_project,p_session,p_approval,p_return,actor)
   AND g.enabled AND g.expires_at>clock_timestamp() AND g.target->>'format'='full_transfer_v1'
   AND g.target->>'transferId'=p_transfer::text) THEN
  RAISE EXCEPTION 'Full Build verification not found' USING ERRCODE='22023'; END IF;
 IF p_write THEN PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE; END IF;
 SELECT * INTO s FROM sophia.managed_explore_sessions WHERE (project_id,id)=(p_project,p_session) AND founder_id<>actor;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM sophia.projects WHERE id=p_project AND archived_at IS NULL) THEN
  RAISE EXCEPTION 'Full Build verification not found' USING ERRCODE='22023'; END IF;
 IF p_write THEN
  PERFORM 1 FROM sophia.project_members m WHERE m.project_id=p_project AND m.active
   AND m.actor_id IN (actor,s.founder_id) ORDER BY m.actor_id FOR SHARE;
  PERFORM 1 FROM sophia.source_objects WHERE project_id=p_project AND id=s.seed_source_id FOR SHARE;
 END IF;
 IF (SELECT count(*) FROM sophia.project_members m WHERE m.project_id=p_project AND m.active
  AND (m.actor_id=actor OR (m.actor_id=s.founder_id AND m.role IN ('admin','editor'))))<>2 THEN
  RAISE EXCEPTION 'Full Build verification not found' USING ERRCODE='22023'; END IF;
 c:=sophia.require_founder_build_context(s,p_approval,p_write);
 targets:=sophia.founder_build_full_target(c,p_transfer,p_write);
 IF targets.current_return_id IS DISTINCT FROM p_return THEN
  RAISE EXCEPTION 'Full Build verification not found' USING ERRCODE='22023'; END IF;
 IF p_write THEN
  PERFORM 1 FROM sophia.founder_build_verification_grants
   WHERE (project_id,session_id,approval_id,return_id,reviewer_id)=(p_project,p_session,p_approval,p_return,actor)
   ORDER BY id FOR SHARE;
 END IF;
 SELECT g INTO result.grant_row
 FROM sophia.founder_build_verification_grants g
 WHERE (g.project_id,g.session_id,g.approval_id,g.return_id,g.reviewer_id)=(p_project,p_session,p_approval,p_return,actor)
  AND g.enabled AND g.expires_at>clock_timestamp()
  AND g.export_id::text=targets.source->>'exportId'
  AND g.target=CASE WHEN g.kind='source_review' THEN targets.source ELSE targets.app END;
 IF NOT FOUND OR (c.g).expires_at<=clock_timestamp() THEN
  RAISE EXCEPTION 'Full Build verification not found' USING ERRCODE='22023'; END IF;
 result.target:=CASE WHEN (result.grant_row).kind='source_review' THEN targets.source ELSE targets.app END;
 result.binding:=c.b;
 RETURN result;
END $$;

CREATE FUNCTION sophia.read_founder_build_full_review(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid,p_return uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE c sophia.founder_build_verification_scope;
BEGIN
 c:=sophia.require_founder_build_full_review(p_project,p_session,p_approval,p_transfer,p_return,false);
 RETURN jsonb_build_object('revision',(c.binding).revision,'kind',(c.grant_row).kind,'target',c.target);
END $$;

CREATE FUNCTION sophia.write_founder_build_full_review(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid,
 p_return uuid,p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE c sophia.founder_build_verification_scope; actor uuid:=sophia.actor_id(); e sophia.founder_build_full_evidence;
 result jsonb; digest text; measurement_digest text; measured text; chosen uuid:=gen_random_uuid(); saved_revision bigint;
BEGIN
 c:=sophia.require_founder_build_full_review(p_project,p_session,p_approval,p_transfer,p_return,true);
 IF jsonb_typeof(p_body) IS DISTINCT FROM 'object' OR NOT p_body ?& ARRAY['expectedRevision','outcome','evidenceId','evidenceSha256']
  OR p_body-ARRAY['expectedRevision','outcome','evidenceId','evidenceSha256']<>'{}'::jsonb
  OR jsonb_typeof(p_body->'expectedRevision') IS DISTINCT FROM 'number' OR p_body->>'expectedRevision' !~ '^[1-9][0-9]{0,15}$'
  OR p_body->>'outcome' IS NULL OR p_body->>'outcome' NOT IN ('passed','failed','blocked','unknown')
  OR p_body->>'evidenceId' IS NULL OR p_body->>'evidenceId' !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
  OR p_body->>'evidenceSha256' IS NULL OR p_body->>'evidenceSha256' !~ '^[a-f0-9]{64}$' THEN
  RAISE EXCEPTION 'Invalid full Build verification' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM sophia.founder_build_full_evidence l
 WHERE l.id=(p_body->>'evidenceId')::uuid AND l.sha256=p_body->>'evidenceSha256'
  AND (l.project_id,l.session_id,l.approval_id,l.transfer_id,l.return_id,l.kind,l.grant_id)=
   (p_project,p_session,p_approval,p_transfer,p_return,(c.grant_row).kind,(c.grant_row).id)
  AND l.grant_pin=sophia.founder_build_source_grant_pin(c.grant_row) AND l.withdrawn_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Full Build retained evidence not found' USING ERRCODE='22023'; END IF;
 digest:=sophia.founder_build_sha256(jsonb_build_array('founder-build-full-verification',p_session,p_approval,p_transfer,p_return,p_body));
 result:=sophia.managed_explore_prior(p_project,actor,p_key,digest);
 IF result IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM sophia.founder_build_full_verifications v
   WHERE v.id::text=result->>'id' AND v.grant_id=(c.grant_row).id AND v.evidence_id=e.id AND v.target=c.target) THEN
   RAISE EXCEPTION 'Full Build verification not found' USING ERRCODE='22023'; END IF;
  RETURN result;
 END IF;
 IF (p_body->>'expectedRevision')::bigint<>(c.binding).revision THEN
  RAISE EXCEPTION 'Stale Build handoff revision' USING ERRCODE='40001'; END IF;
 IF EXISTS(SELECT 1 FROM sophia.founder_build_full_verifications v
  JOIN sophia.founder_build_full_evidence l ON l.id=v.evidence_id
  WHERE (l.project_id,l.session_id,l.approval_id,l.transfer_id,l.return_id)=(p_project,p_session,p_approval,p_transfer,p_return)
   AND (v.receipt->>'sourceAuthorId'<>(c.grant_row).source_author_id::text
    OR (v.receipt->>'reviewerId'=actor::text AND v.receipt->>'kind'<>(c.grant_row).kind))) THEN
  RAISE EXCEPTION 'Conflicting full Build review authority' USING ERRCODE='40001'; END IF;
 -- Neither disposition nor a new reference can reclassify the same measurement.
 measurement_digest:=sophia.founder_build_sha256(jsonb_build_array(c.target,e.kind,(
   SELECT jsonb_object_agg(k,e.observation->k) FROM unnest(CASE WHEN e.kind='source_review' THEN
    ARRAY['identity','inputTransferSha256','inputMethod','mergeMethod','diffSha256','dependenciesSha256',
      'sourceChecksSha256','authorizationChecksPassed']
   ELSE ARRAY['identity','cases','principals','persistence','whitespaceRejections','directDeniedRequests'] END) k)));
 IF EXISTS(SELECT 1 FROM sophia.founder_build_full_verifications v
  JOIN sophia.founder_build_full_evidence l ON l.id=v.evidence_id
  WHERE (l.project_id,l.session_id,l.approval_id,l.transfer_id,l.return_id,l.kind)=
   (p_project,p_session,p_approval,p_transfer,p_return,e.kind)
   AND (v.observation_sha256=measurement_digest OR l.reference=e.reference)) THEN
  RAISE EXCEPTION 'Full Build measurement already recorded' USING ERRCODE='40001'; END IF;
 measured:=sophia.founder_build_full_measurement(e,c.target);
 saved_revision:=(c.binding).revision+1;
 result:=jsonb_build_object('id',chosen,'kind',e.kind,'target',c.target,'outcome',p_body->'outcome',
  'matchAtRecord',measured,'evidence',sophia.founder_build_full_evidence_ref(e),'observation',e.observation,
  'reviewerId',actor,'sourceAuthorId',(c.grant_row).source_author_id,'recordedAt',clock_timestamp(),'revision',saved_revision);
 INSERT INTO sophia.founder_build_full_verifications(id,evidence_id,grant_id,target,revision,observation_sha256,receipt)
 VALUES(chosen,e.id,(c.grant_row).id,c.target,saved_revision,measurement_digest,result);
 UPDATE sophia.founder_build_bindings SET revision=saved_revision
 WHERE (project_id,session_id,approval_id)=(p_project,p_session,p_approval);
 INSERT INTO sophia.managed_explore_requests VALUES(p_project,actor,p_key,digest,result);
 RETURN result;
END $$;

CREATE FUNCTION sophia.read_founder_build_full_verification(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE c sophia.founder_build_scope; targets sophia.founder_build_full_target; history jsonb;
 source_check text; app_check text; paired boolean; state text;
BEGIN
 c:=sophia.require_founder_build_scope(p_project,p_session,p_approval,false);
 targets:=sophia.founder_build_full_target(c,p_transfer,false);
 SELECT jsonb_agg(v.receipt ORDER BY v.revision) INTO history
 FROM sophia.founder_build_full_verifications v JOIN sophia.founder_build_full_evidence e ON e.id=v.evidence_id
 WHERE (e.project_id,e.session_id,e.approval_id,e.transfer_id)=(p_project,p_session,p_approval,p_transfer);

 WITH latest AS (
  SELECT DISTINCT ON (e.kind) v.receipt,e.kind,g.reviewer_id,g.source_author_id,
   CASE WHEN g.enabled AND g.expires_at>clock_timestamp() AND e.withdrawn_at IS NULL
    AND e.grant_pin=sophia.founder_build_source_grant_pin(g)
    AND (g.project_id,g.session_id,g.approval_id,g.return_id,g.kind)=(e.project_id,e.session_id,e.approval_id,e.return_id,e.kind)
    AND v.target=g.target AND v.target=CASE WHEN e.kind='source_review' THEN targets.source ELSE targets.app END
    AND g.reviewer_id<>(c.s).founder_id AND g.source_author_id<>g.reviewer_id
    AND EXISTS(SELECT 1 FROM sophia.project_members m WHERE m.project_id=p_project AND m.actor_id=g.reviewer_id AND m.active)
    THEN CASE v.receipt->>'matchAtRecord'
     WHEN 'unmatched' THEN CASE WHEN e.kind='deployed_app' THEN 'stale' ELSE 'unmatched' END
     WHEN 'failed' THEN 'failed'
     WHEN 'matched' THEN v.receipt->>'outcome'
     ELSE 'pending' END
    ELSE 'stale' END AS check_state
  FROM sophia.founder_build_full_verifications v JOIN sophia.founder_build_full_evidence e ON e.id=v.evidence_id
  JOIN sophia.founder_build_verification_grants g ON g.id=v.grant_id
  WHERE (e.project_id,e.session_id,e.approval_id,e.transfer_id,e.return_id)=
   (p_project,p_session,p_approval,p_transfer,targets.current_return_id)
  ORDER BY e.kind,e.observed_at DESC,v.revision DESC
 )
 SELECT (SELECT check_state FROM latest WHERE kind='source_review'),
  (SELECT check_state FROM latest WHERE kind='deployed_app'),
  EXISTS(SELECT 1 FROM latest s JOIN latest a
   ON s.kind='source_review' AND a.kind='deployed_app' AND s.reviewer_id<>a.reviewer_id AND s.source_author_id=a.source_author_id
   WHERE s.check_state='passed' AND a.check_state='passed')
 INTO source_check,app_check,paired;
 state:=CASE
  WHEN targets.current_return_id IS NULL THEN 'awaiting_full_transfer_return'
  WHEN paired THEN 'verified_in_app'
  WHEN source_check='unmatched' THEN 'unmatched'
  WHEN source_check='failed' OR app_check='failed' THEN 'changes_required'
  WHEN source_check='stale' OR app_check='stale' THEN 'stale'
  ELSE 'awaiting_verification' END;
 RETURN jsonb_build_object('revision',(c.b).revision,'currentReturnId',targets.current_return_id,'status',state,
  'sourceTarget',targets.source,'appTarget',targets.app,
  'checks',jsonb_build_object('sourceReview',coalesce(source_check,'pending'),'deployedApp',coalesce(app_check,'pending')),
  'receipts',coalesce(history,'[]'::jsonb));
END $$;

REVOKE ALL ON FUNCTION sophia.valid_founder_build_full_release(jsonb),sophia.pin_founder_build_full_evidence(),
 sophia.keep_founder_build_full_verification(),
 sophia.founder_build_full_evidence_ref(sophia.founder_build_full_evidence),
 sophia.founder_build_full_target(sophia.founder_build_scope,uuid,boolean),
 sophia.founder_build_full_measurement(sophia.founder_build_full_evidence,jsonb),
 sophia.require_founder_build_full_review(uuid,uuid,uuid,uuid,uuid,boolean),
 sophia.read_founder_build_full_review(uuid,uuid,uuid,uuid,uuid),
 sophia.write_founder_build_full_review(uuid,uuid,uuid,uuid,uuid,text,jsonb),
 sophia.read_founder_build_full_verification(uuid,uuid,uuid,uuid) FROM PUBLIC,sophia_api,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.read_founder_build_full_review(uuid,uuid,uuid,uuid,uuid),
 sophia.write_founder_build_full_review(uuid,uuid,uuid,uuid,uuid,text,jsonb),
 sophia.read_founder_build_full_verification(uuid,uuid,uuid,uuid) TO sophia_api;

COMMIT;
