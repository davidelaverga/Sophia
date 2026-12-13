-- A terminal denial can come from the incumbent dispatcher or from M3's additional qualification checks.
-- Both cancel the exact pending reviewer job after marking its create denied. No reviewer ran in this case.
BEGIN;

CREATE FUNCTION sophia.close_denied_native_static_review(p_project uuid,p_job uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE design_job uuid; refusal text;
BEGIN
 SELECT d.job_id,o.outcome_reason INTO design_job,refusal
 FROM sophia.jobs j JOIN sophia.design_reviews r ON (r.project_id,r.job_id)=(j.project_id,j.id)
 JOIN sophia.design_tasks d ON (d.project_id,d.job_id)=(r.project_id,r.design_job_id)
 JOIN sophia.native_static_design_requests n ON (n.project_id,n.task_id)=(d.project_id,d.research_job_id)
 JOIN sophia.design_candidates c ON (c.project_id,c.id,c.design_job_id)=(r.project_id,r.candidate_id,d.job_id)
 JOIN sophia.work_attempts a ON (a.project_id,a.id)=(j.project_id,j.attempt_id)
 JOIN sophia.execution_bindings b ON (b.project_id,b.attempt_id)=(j.project_id,j.attempt_id)
 JOIN sophia.outbox o ON (o.project_id,o.command_id,o.binding_id)=(j.project_id,j.command_id,b.id)
 WHERE (j.project_id,j.id)=(p_project,p_job) AND j.kind='design_review' AND j.state='cancelled'
  AND o.destination='native.create' AND o.state='denied' AND a.state='failed' AND b.state='settled'
  AND r.verdict IS NULL AND d.state='reviewing' AND c.state='reviewing'
  AND NOT EXISTS(SELECT 1 FROM sophia.runtime_commands cmd
   WHERE (cmd.project_id,cmd.attempt_id)=(j.project_id,j.attempt_id) AND cmd.kind='create')
  AND NOT EXISTS(SELECT 1 FROM sophia.outbox outstanding
   WHERE (outstanding.project_id,outstanding.binding_id)=(b.project_id,b.id) AND outstanding.destination='native.create'
    AND outstanding.state IN ('pending','dispatching','acknowledged','outcome_unknown'))
 ORDER BY o.id LIMIT 1 FOR UPDATE OF d,c,r;
 IF NOT FOUND THEN RETURN false; END IF;

 refusal:=left('The independent review was not started: '||coalesce(refusal,'the native launch was denied'),2000);
 UPDATE sophia.design_reviews SET verdict='blocked',findings='[]',summary=refusal,submitted_at=clock_timestamp()
 WHERE (project_id,job_id)=(p_project,p_job);
 PERFORM sophia.design_fail(p_project,design_job,'failed',refusal);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION sophia.close_denied_native_static_review(uuid,uuid) FROM PUBLIC;

CREATE FUNCTION sophia.settle_denied_native_static_review() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.close_denied_native_static_review(NEW.project_id,NEW.id);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION sophia.settle_denied_native_static_review() FROM PUBLIC;

CREATE TRIGGER settle_denied_native_static_review AFTER UPDATE OF state ON sophia.jobs FOR EACH ROW
 WHEN (OLD.state='pending' AND NEW.state='cancelled' AND NEW.kind='design_review')
 EXECUTE FUNCTION sophia.settle_denied_native_static_review();

-- Repair already-denied pre-0153 reviews with the same evidence required for new cancellations.
DO $$ DECLARE candidate record;
BEGIN
 FOR candidate IN SELECT j.project_id,j.id FROM sophia.jobs j
  JOIN sophia.design_reviews r ON (r.project_id,r.job_id)=(j.project_id,j.id)
  JOIN sophia.design_tasks d ON (d.project_id,d.job_id)=(r.project_id,r.design_job_id)
  JOIN sophia.native_static_design_requests n ON (n.project_id,n.task_id)=(d.project_id,d.research_job_id)
  WHERE j.kind='design_review' AND j.state='cancelled' AND r.verdict IS NULL AND d.state='reviewing'
  ORDER BY j.project_id,j.id
 LOOP
  PERFORM sophia.close_denied_native_static_review(candidate.project_id,candidate.id);
 END LOOP;
END $$;

-- Keep CON-N1 and the other shared dispatcher definitions byte-identical. The worker's checked entry can
-- refuse this exact retired binding before readiness defers it. All other deliveries use the incumbent order.
CREATE OR REPLACE FUNCTION sophia.dispatch_runtime_outbox_checked(p_project uuid, p_outbox uuid, p_lease_token uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.outbox; c sophia.commands; design_job uuid; reason text; denied jsonb;
 g sophia.goals; b sophia.execution_bindings; replacement sophia.runtime_instances;
BEGIN
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO o FROM sophia.outbox WHERE project_id=p_project AND id=p_outbox FOR UPDATE;
 -- A revoked instance cannot recover readiness for this review. A pause on the same live instance can.
 IF o.state='dispatching' AND o.lease_token=p_lease_token AND o.lease_until>=clock_timestamp()
  AND o.destination='native.create' AND NOT o.cleanup AND EXISTS(
   SELECT 1 FROM sophia.execution_bindings admission_binding
   JOIN sophia.jobs j ON (j.project_id,j.attempt_id,j.command_id)=(admission_binding.project_id,admission_binding.attempt_id,o.command_id)
   JOIN sophia.design_reviews r ON (r.project_id,r.job_id)=(j.project_id,j.id)
   JOIN sophia.design_tasks d ON (d.project_id,d.job_id)=(r.project_id,r.design_job_id)
   JOIN sophia.native_static_design_requests n ON (n.project_id,n.task_id)=(d.project_id,d.research_job_id)
   JOIN sophia.runtime_instances pinned ON (pinned.project_id,pinned.id)=(n.project_id,n.runtime_id)
   WHERE (admission_binding.project_id,admission_binding.id)=(o.project_id,o.binding_id)
    AND admission_binding.state='created'
    AND j.kind='design_review' AND j.state='pending' AND pinned.state='revoked') THEN
  SELECT * INTO g FROM sophia.goals WHERE project_id=p_project AND id=o.goal_id FOR UPDATE;
  SELECT * INTO STRICT c FROM sophia.commands WHERE project_id=p_project AND id=o.command_id FOR UPDATE;
  SELECT * INTO STRICT b FROM sophia.execution_bindings WHERE project_id=p_project AND id=o.binding_id FOR UPDATE;
  SELECT candidate.* INTO replacement FROM sophia.execution_bindings bound
   JOIN sophia.runtime_instances candidate ON (candidate.project_id,candidate.resource_id,candidate.runtime_unit_id)
    =(bound.project_id,bound.resource_id,bound.runtime_unit_id) AND candidate.state='active'
   WHERE (bound.project_id,bound.id)=(b.project_id,b.id);
  IF sophia.native_delivery_ineligible(o,g,c,b,replacement) IS NULL AND o.lease_until>=clock_timestamp() THEN
   RETURN sophia.deny_native_delivery(o,c,'the admitted native reviewer runtime changed');
  END IF;
 END IF;
 BEGIN
  RETURN sophia.dispatch_runtime_outbox(p_project,p_outbox,p_lease_token);
 EXCEPTION WHEN SQLSTATE 'P1480' THEN
  GET STACKED DIAGNOSTICS reason=MESSAGE_TEXT;
 END;
 SELECT * INTO c FROM sophia.commands WHERE project_id=p_project AND id=o.command_id FOR UPDATE;
 SELECT id INTO STRICT design_job FROM sophia.jobs WHERE project_id=p_project AND command_id=c.id AND kind='design';
 denied:=sophia.deny_native_delivery(o,c,reason);
 PERFORM sophia.design_fail(p_project,design_job,'failed',reason);
 RETURN denied;
END $$;

COMMIT;
