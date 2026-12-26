-- Serialize runtime poll with outbox dispatch and project authority changes in project-first order.
BEGIN;
SET LOCAL search_path=pg_catalog;

DO $$
DECLARE
 definition text:=pg_get_functiondef('sophia.runtime_poll(bytea,text,text,bigint,integer)'::regprocedure);
 lock_instance constant text:=' SELECT * INTO rt FROM sophia.runtime_instances WHERE id=rt.id FOR UPDATE;';
BEGIN
 IF md5(definition) IS DISTINCT FROM '44c3309edcb18aac97cd3838d61cca5d'
  OR (length(definition)-length(replace(definition,lock_instance,'')))/length(lock_instance)<>1 THEN
  RAISE EXCEPTION 'Runtime poll lock-order predecessor changed';
 END IF;
 EXECUTE replace(definition,lock_instance,$body$ -- Dispatch and runtime_lease take the project lock before the instance.
 PERFORM 1 FROM sophia.projects WHERE id=rt.project_id FOR UPDATE;
 SELECT * INTO rt FROM sophia.runtime_instances WHERE id=rt.id FOR UPDATE;
 -- A capability may have been withdrawn while the poll waited for either lock.
 IF NOT FOUND OR rt.state<>'active' THEN RAISE EXCEPTION 'Runtime capability revoked' USING ERRCODE='42501'; END IF;$body$);
END $$;

COMMIT;
