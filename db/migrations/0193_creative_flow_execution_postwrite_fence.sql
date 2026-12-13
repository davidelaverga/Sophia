-- CF-04E. The early Work fence precedes the execution insert and GO updates, which can still wait.
BEGIN;

DO $$
DECLARE boundary record; definition text; positive text;
 fence constant text:=' PERFORM sophia.creative_flow_check_work_command(rc,r.id);';
BEGIN
 FOR boundary IN SELECT * FROM (VALUES
   ('sophia.conversation_execution_claim(uuid,uuid,text,bigint)'::regprocedure,'first'),
   ('sophia.conversation_execution_go(uuid,uuid,text,bigint)'::regprocedure,'go')
 ) AS b(signature,response) LOOP
  definition:=pg_get_functiondef(boundary.signature);
  positive:=format(' RETURN jsonb_build_object(''result'',%L);',boundary.response);
  IF cardinality(string_to_array(definition,fence))<>2 OR
     cardinality(string_to_array(definition,positive))<>2 THEN
   RAISE EXCEPTION 'CF-04E Work execution seam changed for %',boundary.signature;
  END IF;
  -- Reread authority with wall time after every write. A refusal rolls back those writes before
  -- the runtime can receive a positive claim or GO. The early check still precedes the effects.
  EXECUTE replace(definition,positive,fence||E'\n'||positive);
 END LOOP;
END $$;

COMMIT;
