-- A99. Label the Work message chosen for an A97 passage with the ordinary transcript's poster and message number.
BEGIN;

CREATE FUNCTION sophia.read_labeled_interactive_work_passages(
 p_project uuid,p_session uuid,p_version uuid,p_manifest text,p_conversation uuid,p_related uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE discovery jsonb; labeled jsonb;
BEGIN
 discovery:=sophia.read_interactive_work_passages(p_project,p_session,p_version,p_manifest,p_conversation,p_related);
 IF discovery->'available' IS DISTINCT FROM 'true'::jsonb THEN RETURN discovery; END IF;
 SELECT coalesce(jsonb_agg(choice || jsonb_build_object('post',jsonb_build_object(
  'number',m.seq::text,'postedBy',sophia.actor_label(m.project_id,m.actor_id,m.author_name))) ORDER BY m.seq DESC),'[]'::jsonb)
 INTO labeled
 FROM jsonb_array_elements(discovery->'passages') found(choice)
 JOIN sophia.conversation_messages m ON (m.project_id,m.conversation_id,m.id)=
  (p_project,p_conversation,(choice->>'messageId')::uuid)
 WHERE m.author='member' AND m.withdrawn_at IS NULL AND m.body=choice->>'text';
 RETURN jsonb_set(discovery,'{passages}',labeled);
END $$;

REVOKE ALL ON FUNCTION sophia.read_labeled_interactive_work_passages(uuid,uuid,uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.read_labeled_interactive_work_passages(uuid,uuid,uuid,text,uuid,uuid) TO sophia_api;

COMMIT;
