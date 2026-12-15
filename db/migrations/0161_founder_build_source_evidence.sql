-- A82. Qualify an exact source pass with independent observations and retained inspection evidence.
BEGIN;

CREATE FUNCTION sophia.valid_founder_build_source_observation(p_observation jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN jsonb_typeof(p_observation)='object' AND p_observation<>'{}'::jsonb THEN
  p_observation-ARRAY['observedExportManifestSha256','reviewedCandidateSha','mergeLink','retainedEvidence']='{}'::jsonb
  AND (NOT p_observation?'observedExportManifestSha256' OR coalesce(
   jsonb_typeof(p_observation->'observedExportManifestSha256')='string'
   AND p_observation->>'observedExportManifestSha256' ~ '^[a-f0-9]{64}$',false))
  AND (NOT p_observation?'reviewedCandidateSha' OR coalesce(
   jsonb_typeof(p_observation->'reviewedCandidateSha')='string'
   AND p_observation->>'reviewedCandidateSha' ~ '^([a-f0-9]{40}|[a-f0-9]{64})$',false))
  AND (NOT p_observation?'mergeLink' OR CASE WHEN jsonb_typeof(p_observation->'mergeLink')='object' THEN coalesce(
   (p_observation->'mergeLink')-ARRAY['reviewedMergeSha','method']='{}'::jsonb
   AND jsonb_typeof(p_observation->'mergeLink'->'reviewedMergeSha')='string'
   AND p_observation->'mergeLink'->>'reviewedMergeSha' ~ '^([a-f0-9]{40}|[a-f0-9]{64})$'
   AND p_observation->'mergeLink'->>'method' IN ('candidate_ancestor','reviewed_patch_equivalence'),false) ELSE false END)
  AND (NOT p_observation?'retainedEvidence' OR CASE WHEN jsonb_typeof(p_observation->'retainedEvidence')='object' THEN coalesce(
   (p_observation->'retainedEvidence')-ARRAY['id','sha256']='{}'::jsonb
   AND jsonb_typeof(p_observation->'retainedEvidence'->'id')='string'
   AND p_observation->'retainedEvidence'->>'id' ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
   AND jsonb_typeof(p_observation->'retainedEvidence'->'sha256')='string'
   AND p_observation->'retainedEvidence'->>'sha256' ~ '^[a-f0-9]{64}$',false) ELSE false END)
 ELSE false END
$$;

CREATE FUNCTION sophia.founder_build_source_grant_pin(g sophia.founder_build_verification_grants)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_array(g.project_id,g.session_id,g.approval_id,g.return_id,g.export_id,g.target,g.reviewer_id,g.source_author_id)
$$;

CREATE FUNCTION sophia.founder_build_source_evidence_sha256(p_grant uuid,p_pin jsonb,p_observation jsonb,p_inspection_output text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.founder_build_sha256(jsonb_build_array(p_grant,p_pin,p_observation,p_inspection_output))
$$;

-- An operator retains inspection output under the existing independent source review grant.
-- The reviewer can reference that bounded evidence but cannot install it through the verification API.
CREATE TABLE sophia.founder_build_source_evidence (
 grant_id uuid NOT NULL REFERENCES sophia.founder_build_verification_grants(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 grant_pin jsonb NOT NULL,
 observation jsonb NOT NULL CHECK(
  sophia.valid_founder_build_source_observation(observation)
  AND observation ?& ARRAY['observedExportManifestSha256','reviewedCandidateSha']
  AND NOT observation?'retainedEvidence'),
 inspection_output text NOT NULL CHECK(octet_length(inspection_output) BETWEEN 1 AND 16000
  AND sophia.normalize_founder_build_observation(inspection_output)<>''),
 sha256 text GENERATED ALWAYS AS (sophia.founder_build_source_evidence_sha256(
  grant_id,grant_pin,observation,inspection_output)) STORED,
 retained_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 withdrawn_at timestamptz CHECK(withdrawn_at>=retained_at),
 PRIMARY KEY(grant_id,id)
);
ALTER TABLE sophia.founder_build_source_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.founder_build_source_evidence FROM PUBLIC,sophia_api,sophia_worker;

CREATE FUNCTION sophia.pin_founder_build_source_evidence()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF (NEW.grant_id,NEW.id,NEW.grant_pin,NEW.observation,NEW.inspection_output,NEW.retained_at)
    IS DISTINCT FROM (OLD.grant_id,OLD.id,OLD.grant_pin,OLD.observation,OLD.inspection_output,OLD.retained_at)
   OR (OLD.withdrawn_at IS NOT NULL AND NEW.withdrawn_at IS DISTINCT FROM OLD.withdrawn_at) THEN
   RAISE EXCEPTION 'Retained Build source evidence can only be withdrawn' USING ERRCODE='22023'; END IF;
  RETURN NEW;
 END IF;
 SELECT sophia.founder_build_source_grant_pin(g) INTO NEW.grant_pin
  FROM sophia.founder_build_verification_grants g WHERE g.id=NEW.grant_id AND g.kind='source_review'
   AND g.enabled AND g.expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Build source review grant not found' USING ERRCODE='22023'; END IF;
 RETURN NEW;
END $$;

CREATE TRIGGER founder_build_source_evidence_pin BEFORE INSERT OR UPDATE ON sophia.founder_build_source_evidence
 FOR EACH ROW EXECUTE FUNCTION sophia.pin_founder_build_source_evidence();

CREATE FUNCTION sophia.founder_build_source_match(p_observation jsonb,p_target jsonb,p_grant uuid)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
DECLARE observed_export text:=p_observation->>'observedExportManifestSha256';
 observed_candidate text:=p_observation->>'reviewedCandidateSha';
 reviewed_merge text:=p_observation->'mergeLink'->>'reviewedMergeSha';
 evidence_ref jsonb:=p_observation->'retainedEvidence';
BEGIN
 IF (observed_export IS NOT NULL AND observed_export IS DISTINCT FROM p_target->>'exportSha256')
  OR (observed_candidate IS NOT NULL AND observed_candidate IS DISTINCT FROM p_target->>'candidateSha')
  OR (reviewed_merge IS NOT NULL AND reviewed_merge IS DISTINCT FROM p_target->>'mergeSha') THEN
  RETURN 'unmatched'; END IF;
 IF observed_export IS NULL OR observed_candidate IS NULL OR evidence_ref IS NULL
  OR (p_target->>'candidateSha' IS DISTINCT FROM p_target->>'mergeSha' AND reviewed_merge IS NULL) THEN
  RETURN 'pending'; END IF;
 IF NOT EXISTS(SELECT 1 FROM sophia.founder_build_source_evidence e
  JOIN sophia.founder_build_verification_grants g ON g.id=e.grant_id
  WHERE e.grant_id=p_grant AND e.grant_pin=sophia.founder_build_source_grant_pin(g)
  AND e.id=(evidence_ref->>'id')::uuid AND e.sha256=evidence_ref->>'sha256' AND e.withdrawn_at IS NULL
  AND e.observation=p_observation-'retainedEvidence') THEN RETURN 'unmatched'; END IF;
 RETURN 'matched';
END $$;

ALTER FUNCTION sophia.validate_founder_build_verification(jsonb,sophia.founder_build_verification_scope)
 RENAME TO validate_founder_build_verification_a69;

CREATE FUNCTION sophia.validate_founder_build_verification(p_body jsonb,c sophia.founder_build_verification_scope)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.validate_founder_build_verification_a69(p_body-'sourceObservation',c);
 IF p_body?'sourceObservation' AND ((c.grant_row).kind<>'source_review'
  OR NOT sophia.valid_founder_build_source_observation(p_body->'sourceObservation')) THEN
  RAISE EXCEPTION 'Invalid Build source observation' USING ERRCODE='22023'; END IF;
END $$;

CREATE FUNCTION sophia.write_founder_build_source_verification(p_project uuid,p_session uuid,p_approval uuid,p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE c sophia.founder_build_verification_scope; actor uuid:=sophia.actor_id(); result jsonb;
 digest text; observation_digest text; reference text:=p_body->>'evidenceReference'; target_return uuid:=(p_body->>'returnId')::uuid; receipt_id uuid:=gen_random_uuid();
 observation jsonb; source_observation jsonb:=p_body->'sourceObservation';
BEGIN
 IF target_return IS NULL THEN RAISE EXCEPTION 'Build verification not found' USING ERRCODE='22023'; END IF;
 c:=sophia.require_founder_build_verification(p_project,p_session,p_approval,target_return,true);
 IF p_body->>'kind' IS DISTINCT FROM (c.grant_row).kind THEN
  RAISE EXCEPTION 'Build verification not found' USING ERRCODE='22023'; END IF;
 digest:=sophia.founder_build_sha256(jsonb_build_array('founder-build-verification',p_session,p_approval,p_body));
 result:=sophia.managed_explore_prior(p_project,actor,p_key,digest);
 IF result IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM sophia.founder_build_verifications v
    WHERE (v.project_id,v.session_id,v.approval_id,v.return_id,v.reviewer_id)
      =(p_project,p_session,p_approval,target_return,actor) AND v.id::text=result->>'id'
      AND v.grant_id=(c.grant_row).id AND v.kind=(c.grant_row).kind AND v.source_author_id=(c.grant_row).source_author_id
      AND v.evidence->'target'=c.target) THEN
   RAISE EXCEPTION 'Build verification not found' USING ERRCODE='22023'; END IF;
  RETURN result;
 END IF;
 PERFORM sophia.validate_founder_build_verification(p_body,c);
 IF (p_body->>'expectedRevision')::numeric<>(c.binding).revision THEN
  RAISE EXCEPTION 'Stale Build handoff revision' USING ERRCODE='40001'; END IF;
 IF EXISTS(SELECT 1 FROM sophia.founder_build_verifications v WHERE
  (v.project_id,v.session_id,v.approval_id,v.return_id)=(p_project,p_session,p_approval,target_return)
  AND (v.source_author_id<>(c.grant_row).source_author_id OR
   (v.reviewer_id=actor AND v.kind<>(c.grant_row).kind))) THEN
  RAISE EXCEPTION 'Conflicting Build review authority' USING ERRCODE='40001'; END IF;
 -- A fresh key, attachment or disposition cannot turn an older observation into a new retest.
 observation:=jsonb_build_array(c.target,(c.grant_row).kind,
  sophia.normalize_founder_build_observation(p_body->>'scenario'),
  sophia.normalize_founder_build_observation(p_body->>'expected'),
  sophia.normalize_founder_build_observation(p_body->>'observed'),p_body->'mappingSourceSha',
  p_body->'observedDeployedSha',p_body->'observedDeploymentReference');
 IF source_observation IS NOT NULL THEN
  observation:=observation||jsonb_build_array(source_observation-'retainedEvidence');
 END IF;
 observation_digest:=sophia.founder_build_sha256(observation);
 IF EXISTS(SELECT 1 FROM sophia.founder_build_verifications v WHERE
  (v.project_id,v.session_id,v.approval_id,v.return_id,v.kind)=(p_project,p_session,p_approval,target_return,(c.grant_row).kind)
   AND v.observation_sha256=observation_digest) THEN
  RAISE EXCEPTION 'Build verification observation already recorded' USING ERRCODE='40001'; END IF;
 IF reference IS NOT NULL AND EXISTS(SELECT 1 FROM sophia.founder_build_verifications v WHERE
  (v.project_id,v.session_id,v.approval_id,v.return_id,v.kind)=(p_project,p_session,p_approval,target_return,(c.grant_row).kind)
   AND v.evidence_reference=reference) THEN
  RAISE EXCEPTION 'Build verification evidence reference conflicts with a recorded observation' USING ERRCODE='40001'; END IF;
 result:=(p_body-ARRAY['expectedRevision','returnId'])||jsonb_build_object(
  'id',receipt_id,'target',c.target,'recordedAt',clock_timestamp());
 IF source_observation IS NOT NULL THEN
  PERFORM 1 FROM sophia.founder_build_source_evidence e WHERE e.grant_id=(c.grant_row).id
   AND e.id=(source_observation->'retainedEvidence'->>'id')::uuid FOR SHARE;
  result:=result||jsonb_build_object('sourceMatchAtRecord',
   sophia.founder_build_source_match(source_observation,c.target,(c.grant_row).id));
 END IF;
 INSERT INTO sophia.founder_build_verifications(project_id,session_id,approval_id,return_id,id,
  grant_id,reviewer_id,source_author_id,kind,revision,outcome,observation_sha256,evidence_reference,evidence)
 VALUES(p_project,p_session,p_approval,target_return,receipt_id,(c.grant_row).id,actor,(c.grant_row).source_author_id,
  (c.grant_row).kind,(c.binding).revision+1,p_body->>'outcome',observation_digest,reference,result);
 UPDATE sophia.founder_build_bindings SET revision=revision+1
  WHERE (project_id,session_id,approval_id)=(p_project,p_session,p_approval);
 INSERT INTO sophia.managed_explore_requests VALUES(p_project,actor,p_key,digest,result);
 RETURN result;
END $$;

-- The original shared database entry point keeps the A69 receipt shape for old API binaries.
CREATE OR REPLACE FUNCTION sophia.write_founder_build_verification(p_project uuid,p_session uuid,p_approval uuid,p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF p_body?'sourceObservation' THEN
  RAISE EXCEPTION 'Use the exact Build source evidence operation' USING ERRCODE='22023'; END IF;
 RETURN sophia.write_founder_build_source_verification(p_project,p_session,p_approval,p_key,p_body)
  -ARRAY['sourceObservation','sourceMatchAtRecord'];
END $$;

CREATE FUNCTION sophia.founder_build_verification_projection(e sophia.founder_build_exports,p_source_evidence boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.founder_build_returns:=sophia.current_founder_build_return(e);
 target_doc jsonb:=sophia.founder_build_verification_target(e,r); history jsonb; verified boolean;
 source_check text; app_check text; source_match text; source_receipts jsonb;
BEGIN
 SELECT jsonb_agg(v.evidence-ARRAY['sourceObservation','sourceMatchAtRecord'] ORDER BY v.revision),
  jsonb_agg(jsonb_build_object('receiptId',v.id,'observation',v.evidence->'sourceObservation',
   'matchAtRecord',v.evidence->'sourceMatchAtRecord') ORDER BY v.revision)
   FILTER(WHERE p_source_evidence AND v.evidence?'sourceObservation')
 INTO history,source_receipts FROM sophia.founder_build_verifications v
  WHERE (v.project_id,v.session_id,v.approval_id)=(e.project_id,e.session_id,e.approval_id);
 WITH latest AS (
  SELECT DISTINCT ON (v.kind) v.* FROM sophia.founder_build_verifications v
  WHERE (v.project_id,v.session_id,v.approval_id,v.return_id)=(e.project_id,e.session_id,e.approval_id,r.id)
   AND v.evidence->'target'=target_doc ORDER BY v.kind,v.revision DESC
 ), admitted AS (
  SELECT v.*,g.enabled AND g.target=target_doc AND g.source_author_id=v.source_author_id
   AND g.kind=v.kind AND g.reviewer_id=v.reviewer_id
   AND (g.project_id,g.session_id,g.approval_id,g.return_id,g.export_id)=(e.project_id,e.session_id,e.approval_id,r.id,e.id)
   AS authorized
  FROM latest v LEFT JOIN sophia.founder_build_verification_grants g ON g.id=v.grant_id
 ), matched AS (
  SELECT v.*,CASE WHEN v.kind='source_review' AND v.authorized THEN
   sophia.founder_build_source_match(v.evidence->'sourceObservation',target_doc,v.grant_id) END AS source_match
  FROM admitted v
 ), evaluated AS (
  SELECT v.*,CASE
   WHEN v.authorized IS DISTINCT FROM true THEN 'authority_withdrawn'
   WHEN v.kind='source_review' AND v.source_match='unmatched' THEN 'failed'
   WHEN v.kind='source_review' AND v.outcome='passed' AND v.source_match<>'matched' THEN 'pending'
   WHEN v.kind='deployed_app' AND v.outcome='passed'
    AND NOT sophia.founder_build_observed_deployment_matches(v.evidence,target_doc) THEN 'unknown'
   ELSE v.outcome END AS check_state
  FROM matched v
 )
 SELECT (SELECT check_state FROM evaluated WHERE kind='source_review'),
  (SELECT check_state FROM evaluated WHERE kind='deployed_app'),
  (SELECT v.source_match FROM evaluated v WHERE kind='source_review'),
  EXISTS(SELECT 1 FROM evaluated s JOIN evaluated d
   ON s.kind='source_review' AND d.kind='deployed_app' AND s.reviewer_id<>d.reviewer_id
    AND s.source_author_id=d.source_author_id WHERE s.check_state='passed' AND d.check_state='passed')
   INTO source_check,app_check,source_match,verified;
 RETURN jsonb_build_object('currentReturnId',r.id,'receipts',coalesce(history,'[]'::jsonb),
  'checks',jsonb_build_object('sourceReview',coalesce(source_check,'pending'),'deployedApp',coalesce(app_check,'pending')),
  'status',
  CASE WHEN verified THEN 'verified_in_app' WHEN target_doc IS NOT NULL THEN 'awaiting_verification' ELSE 'reported' END)
  ||CASE WHEN p_source_evidence THEN jsonb_build_object('sourceMatch',coalesce(source_match,'pending'),
   'sourceEvidenceReceipts',coalesce(source_receipts,'[]'::jsonb)) ELSE '{}'::jsonb END;
END $$;

CREATE OR REPLACE FUNCTION sophia.founder_build_verification_projection(e sophia.founder_build_exports)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.founder_build_verification_projection(e,false)
$$;

CREATE OR REPLACE FUNCTION sophia.read_founder_build(p_project uuid,p_session uuid,p_approval uuid,p_kind text,p_target uuid,p_file uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE c sophia.founder_build_scope; e sophia.founder_build_exports; returns jsonb; retained jsonb; destination jsonb; projection jsonb;
BEGIN
 c:=sophia.require_founder_build_scope(p_project,p_session,p_approval,false);
 IF p_kind IN ('destination','destination_source_evidence') THEN
  e:=sophia.require_founder_build_export(c,NULL);
  SELECT jsonb_agg(r.evidence ORDER BY r.revision) INTO returns FROM sophia.founder_build_returns r
   WHERE r.project_id=p_project AND r.session_id=p_session AND r.approval_id=p_approval AND r.export_id=e.id;
  IF returns IS NOT NULL THEN
   projection:=sophia.founder_build_verification_projection(e,p_kind='destination_source_evidence');
  END IF;
  destination:=jsonb_build_object('revision',coalesce((c.b).revision,1),'binding',(c.b).binding,
   'export',CASE WHEN e.id IS NULL THEN NULL ELSE sophia.founder_build_export_view(e) END,'returns',coalesce(returns,'[]'::jsonb))
   ||CASE WHEN projection IS NULL THEN '{}'::jsonb
    ELSE jsonb_build_object('verification',projection-ARRAY['sourceMatch','sourceEvidenceReceipts']) END;
  IF p_kind='destination_source_evidence' THEN
   RETURN jsonb_build_object('destination',destination,'sourceMatch',coalesce(projection->>'sourceMatch','pending'),
    'sourceEvidenceReceipts',coalesce(projection->'sourceEvidenceReceipts','[]'::jsonb));
  END IF;
  RETURN destination;
 END IF;
 IF p_kind='binding_entry' THEN
  IF p_target IS NULL OR (c.b).id IS DISTINCT FROM p_target THEN
   RAISE EXCEPTION 'Build binding not found' USING ERRCODE='22023'; END IF;
 ELSIF p_kind IN ('manifest','file') AND p_target IS NOT NULL THEN
  e:=sophia.require_founder_build_export(c,p_target);
  IF p_kind='manifest' THEN RETURN sophia.founder_build_export_view(e); END IF;
  IF (c.v).entry_source_id IS DISTINCT FROM p_file THEN
   RAISE EXCEPTION 'Build file not found' USING ERRCODE='22023'; END IF;
 ELSE
  RAISE EXCEPTION 'Invalid Build read' USING ERRCODE='22023';
 END IF;
 SELECT jsonb_build_object('projectId',p_project,'sourceId',r.source_id,'byteLength',r.byte_length,
  'entrySha256',(c.v).entry_sha256,'storageKey',r.storage_key,'text',r.body)
 INTO retained FROM sophia.managed_explore_version_entry(c.v,(c.s).founder_id) r;
 IF NOT FOUND THEN RAISE EXCEPTION 'Build file not found' USING ERRCODE='22023'; END IF;
 RETURN retained;
END $$;

REVOKE ALL ON FUNCTION sophia.valid_founder_build_source_observation(jsonb),
 sophia.founder_build_source_grant_pin(sophia.founder_build_verification_grants),
 sophia.founder_build_source_evidence_sha256(uuid,jsonb,jsonb,text),
 sophia.pin_founder_build_source_evidence(),
 sophia.founder_build_source_match(jsonb,jsonb,uuid),
 sophia.founder_build_verification_projection(sophia.founder_build_exports,boolean),
 sophia.write_founder_build_source_verification(uuid,uuid,uuid,text,jsonb),
 sophia.validate_founder_build_verification(jsonb,sophia.founder_build_verification_scope) FROM PUBLIC,sophia_api,sophia_worker;

GRANT EXECUTE ON FUNCTION sophia.write_founder_build_source_verification(uuid,uuid,uuid,text,jsonb) TO sophia_api;

COMMIT;
