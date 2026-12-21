-- CF-E19. Resolve exactly one operator-approved delivery for a signed, queued Work Ask.
-- Release qualification and the signature-specific EXECUTE grant are separate operator decisions.
BEGIN;

CREATE FUNCTION sophia.resolve_creative_flow_ask_delivery(
 p_project uuid,p_actor uuid,p_conversation uuid,p_reply uuid,p_request_key text,p_approval uuid,p_artifact text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE operation uuid;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Creative Flow sender required' USING ERRCODE='42501'; END IF;
 IF (length(p_request_key) BETWEEN 1 AND 160) IS NOT TRUE OR (p_artifact ~ '^[a-f0-9]{64}$') IS NOT TRUE
 THEN RETURN NULL; END IF;

 SELECT o.id INTO operation
 FROM sophia.creative_flow_live_ask_egress e
 JOIN sophia.creative_flow_operations o ON (o.project_id,o.id)=(e.project_id,e.operation_id)
 JOIN sophia.conversation_replies q ON (q.project_id,q.id,q.asked_by)=(o.project_id,o.reply_id,o.actor_id)
 WHERE (e.project_id,e.approval_ref,o.actor_id,q.conversation_id,o.reply_id,o.request_key,o.provider_executor_digest)=
       (p_project,p_approval,p_actor,p_conversation,p_reply,p_request_key,p_artifact)
   AND e.revoked_at IS NULL AND o.state='queued' AND o.stage='ask';
 IF operation IS NULL OR sophia.read_creative_flow_live_ask_authorization(p_project,operation,p_artifact) IS NULL
 THEN RETURN NULL; END IF;
 RETURN operation;
END $$;

REVOKE ALL ON FUNCTION sophia.resolve_creative_flow_ask_delivery(uuid,uuid,uuid,uuid,text,uuid,text)
 FROM PUBLIC,sophia_api,sophia_worker;
COMMIT;
