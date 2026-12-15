-- A97. Read only the intersection of one eligible native Work address and its already-shared messages.
BEGIN;

CREATE FUNCTION sophia.read_interactive_work_passages(
 p_project uuid,p_session uuid,p_version uuid,p_manifest text,p_conversation uuid,p_related uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE e sophia.interactive_work_egress; passages jsonb;
BEGIN
 IF NOT sophia.is_member(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 IF p_related IS NULL OR sophia.conversation_ask_capability(p_project) IS NOT NULL THEN
  RETURN '{"available":false,"passages":[]}'::jsonb;
 END IF;
 e:=sophia.interactive_work_access(p_project,p_session,p_version,p_manifest,p_conversation,p_related,NULL,NULL);
 IF e.id IS NULL THEN RETURN '{"available":false,"passages":[]}'::jsonb; END IF;

 -- Only current project source identities present in this exact child's release can match a message.
 -- An identical message with more than one eligible released source has no unique provenance to offer.
 WITH released AS MATERIALIZED (
  SELECT DISTINCT s.id,s.sha256
  FROM sophia.native_interactive_runs r
  CROSS JOIN LATERAL jsonb_array_elements(r.brief->'sources') f(source)
  JOIN sophia.source_objects s
   ON (s.project_id,s.id,s.sha256)=(r.project_id,(f.source->>'sourceId')::uuid,f.source->>'sha256')
  WHERE (r.project_id,r.id)=(e.project_id,e.related_run_id) AND s.scope='project' AND s.eligible AND s.state='ready'
 ), unique_source AS (
  SELECT sha256,(array_agg(id))[1] AS id FROM released GROUP BY sha256 HAVING count(*)=1
 ), eligible AS (
  SELECT m.id AS message_id,s.id AS source_id,p.body,p.seq
  FROM sophia.conversation_messages m
  JOIN unique_source s ON s.sha256=sophia.conversation_digest(m.body)
  CROSS JOIN LATERAL sophia.interactive_work_passage(e,m.id,s.id) p
  WHERE (m.project_id,m.conversation_id)=(e.project_id,e.conversation_id)
   AND m.author='member' AND m.withdrawn_at IS NULL AND length(m.body) BETWEEN 1 AND 2048
  ORDER BY m.seq DESC LIMIT 12
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('messageId',message_id,'sourceId',source_id,'text',body)
  ORDER BY seq DESC),'[]'::jsonb) INTO passages FROM eligible;
 IF NOT sophia.interactive_work_egress_current(e) THEN RETURN '{"available":false,"passages":[]}'::jsonb; END IF;
 RETURN jsonb_build_object('available',true,'passages',passages);
END $$;

REVOKE ALL ON FUNCTION sophia.read_interactive_work_passages(uuid,uuid,uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.read_interactive_work_passages(uuid,uuid,uuid,text,uuid,uuid) TO sophia_api;

COMMIT;
