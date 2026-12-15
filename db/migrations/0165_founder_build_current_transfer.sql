-- A84 readback. Find the sole sealed transfer for the exact approval without a prepare or replay key.
BEGIN;

CREATE FUNCTION sophia.read_founder_build_current_transfer(p_project uuid,p_session uuid,p_approval uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE transfer_id uuid;
BEGIN
 PERFORM sophia.require_founder_build_scope(p_project,p_session,p_approval,false);
 SELECT t.id INTO transfer_id FROM sophia.founder_build_transfers t
 WHERE (t.project_id,t.session_id,t.approval_id)=(p_project,p_session,p_approval);
 IF NOT FOUND THEN RETURN '{"transfer":null}'::jsonb; END IF;
 -- Reuse the ID-specific read, including the current grant and exact bytes checks.
 RETURN sophia.read_founder_build_transfer(p_project,p_session,p_approval,transfer_id,'status',NULL);
END $$;

REVOKE ALL ON FUNCTION sophia.read_founder_build_current_transfer(uuid,uuid,uuid) FROM PUBLIC,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.read_founder_build_current_transfer(uuid,uuid,uuid) TO sophia_api;

COMMIT;
