-- Recheck a pending native designer create against the project grant that admitted the design.
-- The grant is already the authority for the design's research allowance. This adds no payer or allowance.
BEGIN;

ALTER TABLE sophia.design_tasks ADD COLUMN research_grant_revision integer CHECK(research_grant_revision>0);

CREATE FUNCTION sophia.stamp_design_research_grant() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 SELECT g.revision INTO NEW.research_grant_revision FROM sophia.research_grants g
  WHERE g.project_id=NEW.project_id FOR SHARE;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION sophia.stamp_design_research_grant() FROM PUBLIC;
CREATE TRIGGER stamp_design_research_grant BEFORE INSERT ON sophia.design_tasks
 FOR EACH ROW EXECUTE FUNCTION sophia.stamp_design_research_grant();

-- Check at command insertion so an older dispatcher also stops short of an unauthorized launch. A Hold can create
-- another outbox row for the same design, so the checked revision is on the design, not on the delivery row.
CREATE FUNCTION sophia.guard_design_create_funding() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE admitted_revision integer; current_grant sophia.research_grants; reason text;
BEGIN
 SELECT t.research_grant_revision INTO admitted_revision FROM sophia.jobs j
  JOIN sophia.design_tasks t ON (t.project_id,t.job_id)=(j.project_id,j.id)
  WHERE (j.project_id,j.command_id,j.attempt_id)=(NEW.project_id,NEW.command_id,NEW.attempt_id) AND j.kind='design';
 IF NOT FOUND THEN RETURN NEW; END IF;
 -- This lock orders command insertion against a concurrent operator grant change.
 SELECT * INTO current_grant FROM sophia.research_grants WHERE project_id=NEW.project_id FOR SHARE;
 IF NOT FOUND OR current_grant.state<>'enabled' THEN
  reason:='design funding: the project grant is unavailable';
 ELSIF admitted_revision IS NULL AND current_grant.revision<>1 THEN
  -- A legacy design had an allowance referencing this project grant. Revision 1 proves it has not changed.
  reason:='design funding: the original project grant revision is unknown';
 ELSIF admitted_revision IS NOT NULL AND admitted_revision<>current_grant.revision THEN
  reason:='design funding: the project grant changed since admission';
 END IF;
 IF reason IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='P1480', MESSAGE=reason; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION sophia.guard_design_create_funding() FROM PUBLIC;
CREATE TRIGGER guard_design_create_funding BEFORE INSERT ON sophia.runtime_commands
 FOR EACH ROW WHEN (NEW.kind='create') EXECUTE FUNCTION sophia.guard_design_create_funding();

-- Keep project and outbox locks across rollback of the attempted insert. The canonical dispatcher still validates
-- the lease and all native/conversation eligibility; only this trigger's known refusal becomes a durable denial.
CREATE FUNCTION sophia.dispatch_runtime_outbox_checked(p_project uuid, p_outbox uuid, p_lease_token uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.outbox; c sophia.commands; design_job uuid; reason text; denied jsonb;
BEGIN
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO o FROM sophia.outbox WHERE project_id=p_project AND id=p_outbox FOR UPDATE;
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
REVOKE ALL ON FUNCTION sophia.dispatch_runtime_outbox_checked(uuid,uuid,uuid) FROM PUBLIC,sophia_api;
GRANT EXECUTE ON FUNCTION sophia.dispatch_runtime_outbox_checked(uuid,uuid,uuid) TO sophia_worker;

COMMIT;
