-- CF-04. The local Work simulator uses the incumbent conversation reply and reservation lifecycle.
-- Its separately pinned executor cannot be used by the provider-bound CF-01 queue or claim.
BEGIN;

ALTER TABLE sophia.creative_flow_operations ADD COLUMN simulation_selection_revision text
 CHECK (simulation_selection_revision IS NULL OR (
   stage='ask' AND simulation_selection_revision ~ '^[1-9][0-9]{0,18}:(0|[1-9][0-9]{0,18})$'));

CREATE FUNCTION sophia.creative_flow_simulation_artifact() RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 SELECT encode(sha256(convert_to('CF-04 local saved Work simulation v1','UTF8')),'hex')
$$;

-- The project lock serializes admission. At runtime reserve, the incumbent holds the reply and grant first.
-- NOWAIT on the resource-side rows fails closed if a membership, selection, resource or account change is in flight.
CREATE FUNCTION sophia.creative_flow_current_simulation(p_project uuid,p_actor uuid,p_revision text)
RETURNS sophia.creative_flow_resources LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE member_rev bigint; selected sophia.creative_flow_resource_selections;
 binding sophia.creative_flow_resources; payer sophia.api_accounts;
BEGIN
 SELECT m.revision INTO member_rev FROM sophia.project_members m
 JOIN sophia.projects p ON p.id=m.project_id AND p.archived_at IS NULL
 WHERE (m.project_id,m.actor_id)=(p_project,p_actor) AND m.active AND m.role IN ('editor','admin')
 FOR SHARE OF m,p NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'No project access' USING ERRCODE='42501'; END IF;
 SELECT * INTO selected FROM sophia.creative_flow_resource_selections
 WHERE (project_id,owner_id)=(p_project,p_actor) FOR SHARE NOWAIT;
 IF selected.resource_id IS NULL OR selected.membership_revision IS DISTINCT FROM member_rev
   OR p_revision IS DISTINCT FROM member_rev::text||':'||selected.revision::text
 THEN RAISE EXCEPTION 'The simulated binding selection changed' USING ERRCODE='40001'; END IF;

 SELECT r.* INTO binding FROM sophia.creative_flow_resources r
 JOIN sophia.creative_flow_simulated_resources s ON s.resource_id=r.id
 WHERE (r.project_id,r.owner_id,r.id)=(p_project,p_actor,selected.resource_id) FOR SHARE OF r,s NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'The simulated binding is unavailable' USING ERRCODE='40001'; END IF;
 SELECT * INTO STRICT payer FROM sophia.api_accounts WHERE (id,owner_id)=(binding.account_id,p_actor) FOR SHARE NOWAIT;
 IF sophia.creative_flow_simulated_status(binding,payer,clock_timestamp())<>'eligible'
 THEN RAISE EXCEPTION 'The simulated binding is unavailable' USING ERRCODE='40001'; END IF;
 RETURN binding;
EXCEPTION WHEN lock_not_available THEN
 RAISE EXCEPTION 'The simulated binding is changing' USING ERRCODE='40001';
END $$;

CREATE FUNCTION sophia.creative_flow_simulation_grant(r sophia.creative_flow_resources)
RETURNS sophia.conversation_grants LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT g.* FROM sophia.conversation_grants g JOIN sophia.conversation_grant_subjects s USING (project_id,lineage_id)
 WHERE g.project_id=r.project_id AND s.actor_id=r.owner_id AND g.current AND g.state='enabled' AND g.unit='usd'
   AND g.route_id='creative-flow-simulated-ask-v1' AND g.owner_resource_ref=r.id::text
   AND g.credential_ref='cf-sim:'||r.id::text AND g.max_calls_per_reply=1 AND g.execution='service'
   AND g.executor_artifact_digest=sophia.creative_flow_simulation_artifact() AND g.expires_at>clock_timestamp()
 FOR UPDATE OF g
$$;

-- The bound is the trusted fixture profile's full 4096-token output ceiling at 10 synthetic micro-USD per token.
-- The local profile prices input at zero and serves no tools. The browser only supplies the observed selection revision.
CREATE FUNCTION sophia.send_creative_flow_simulated_ask(
 p_conversation uuid,p_key text,p_text text,p_name text,p_selection text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE
 actor uuid:=sophia.actor_id(); c sophia.conversations; r sophia.creative_flow_resources;
 g sophia.conversation_grants; prior sophia.creative_flow_operations; receipt jsonb;
 body text; digest bytea; cap bigint; bound constant bigint:=40960;
 p_revision text:=split_part(p_selection,'/',3);
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 c:=sophia.conversation_locked(p_conversation);
 PERFORM sophia.conversation_writer(c.project_id);
 IF split_part(p_selection,'/',1) IS DISTINCT FROM c.project_id::text
 THEN RAISE EXCEPTION 'No project access' USING ERRCODE='42501'; END IF;
 body:=sophia.conversation_text(p_text,4000);
 digest:=sha256(convert_to(jsonb_build_array(c.id,body,p_selection)::text,'UTF8'));
 SELECT * INTO prior FROM sophia.creative_flow_operations
 WHERE (project_id,actor_id,request_key)=(c.project_id,actor,p_key);
 IF FOUND THEN
   IF prior.simulation_selection_revision IS NULL OR prior.fingerprint<>digest
   THEN RAISE EXCEPTION 'Idempotency key reused for different simulated Ask' USING ERRCODE='23505'; END IF;
   RETURN sophia.send_conversation_message(c.id,p_key,p_text,true,p_name);
 END IF;
 IF EXISTS (SELECT 1 FROM sophia.conversation_requests
    WHERE (project_id,actor_id,idempotency_key)=(c.project_id,actor,p_key))
 THEN RAISE EXCEPTION 'Idempotency key reused for an earlier conversation request' USING ERRCODE='23505'; END IF;
 r:=sophia.creative_flow_current_simulation(c.project_id,actor,p_revision);
 IF split_part(p_selection,'/',2) IS DISTINCT FROM r.id::text
 THEN RAISE EXCEPTION 'The simulated binding selection changed' USING ERRCODE='40001'; END IF;
 g:=sophia.creative_flow_simulation_grant(r);
 IF g.lineage_id IS NULL OR g.reply_price_cap_micros<bound OR
    g.spent_price_micros+g.reserved_price_micros+g.uncertain_price_micros+bound>g.total_price_cap_micros
 THEN RAISE EXCEPTION 'The simulated reply allowance is unavailable' USING ERRCODE='40001'; END IF;
 cap:=sophia.creative_flow_lock_budget();
 IF sophia.creative_flow_limit_denial(r,cap,bound) IS NOT NULL OR EXISTS(
   SELECT 1 FROM sophia.creative_flow_operations o JOIN sophia.creative_flow_resources b ON b.id=o.resource_id
   WHERE b.account_id=r.account_id AND o.stage='ask' AND o.state IN ('queued','claimed','uncertain'))
 THEN RAISE EXCEPTION 'The simulated funding limit is unavailable' USING ERRCODE='40001'; END IF;

 receipt:=sophia.send_conversation_message(c.id,p_key,p_text,true,p_name);
 IF NOT EXISTS (SELECT 1 FROM sophia.conversation_replies q
   WHERE (q.project_id,q.id,q.asked_by)=(c.project_id,(receipt->>'replyId')::uuid,actor) AND q.state='pending')
 THEN RAISE EXCEPTION 'Sophia cannot answer this simulated request' USING ERRCODE='40001'; END IF;
 INSERT INTO sophia.creative_flow_operations(project_id,actor_id,resource_id,membership_revision,request_key,
   fingerprint,stage,reply_id,draft_digest,grant_lineage,grant_revision,model_micros,tool_micros,state,
   simulation_selection_revision)
 VALUES(c.project_id,actor,r.id,split_part(p_revision,':',1)::bigint,p_key,digest,'ask',(receipt->>'replyId')::uuid,
   sophia.conversation_digest(body),g.lineage_id,g.grant_revision,bound,0,'queued',p_revision);
 RETURN receipt;
END $$;

-- A grant replacement cannot turn an already-admitted simulation into a different executor's create.
CREATE FUNCTION sophia.creative_flow_fence_simulation_dispatch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM sophia.creative_flow_operations o
   WHERE (o.project_id,o.reply_id)=(NEW.project_id,NEW.reply_id) AND o.simulation_selection_revision IS NOT NULL
     AND (NEW.execution,NEW.route_id,NEW.executor_artifact_digest,NEW.lineage_id) IS DISTINCT FROM
       ('service','creative-flow-simulated-ask-v1',sophia.creative_flow_simulation_artifact(),o.grant_lineage))
 THEN RAISE EXCEPTION 'The simulated executor changed' USING ERRCODE='40001'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_simulation_dispatch BEFORE INSERT ON sophia.conversation_dispatch_provenance
 FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_fence_simulation_dispatch();

-- Fence the normal reservation at its transaction boundary. The executor supplies no alternate payer or credential.
CREATE FUNCTION sophia.creative_flow_fence_simulation_reservation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.creative_flow_operations; r sophia.creative_flow_resources; g sophia.conversation_grants; cap bigint;
BEGIN
 SELECT * INTO o FROM sophia.creative_flow_operations
 WHERE (project_id,reply_id)=(NEW.project_id,NEW.reply_id) AND simulation_selection_revision IS NOT NULL;
 IF NOT FOUND AND NEW.route_id<>'creative-flow-simulated-ask-v1' THEN RETURN NEW; END IF;
 IF o.id IS NULL OR NEW.route_id<>'creative-flow-simulated-ask-v1' OR o.state<>'queued'
   OR NEW.call_ordinal<>1 OR NEW.unit<>'usd'
   OR (NEW.lineage_id,NEW.grant_revision,NEW.amount_price_micros)<>(o.grant_lineage,o.grant_revision,o.model_micros)
 THEN RAISE EXCEPTION 'No matching simulated Ask admission' USING ERRCODE='42501'; END IF;
 r:=sophia.creative_flow_current_simulation(o.project_id,o.actor_id,o.simulation_selection_revision);
 g:=sophia.creative_flow_simulation_grant(r);
 IF r.id<>o.resource_id OR g.lineage_id IS DISTINCT FROM o.grant_lineage OR g.grant_revision<>o.grant_revision
 THEN RAISE EXCEPTION 'The simulated reply terms changed' USING ERRCODE='40001'; END IF;
 cap:=sophia.creative_flow_lock_budget();
 IF sophia.creative_flow_limit_denial(r,cap,0) IS NOT NULL
 THEN RAISE EXCEPTION 'The simulated funding limit is unavailable' USING ERRCODE='40001'; END IF;
 UPDATE sophia.creative_flow_operations SET state='claimed' WHERE id=o.id AND state='queued';
 IF NOT FOUND THEN RAISE EXCEPTION 'The simulated Ask was already claimed' USING ERRCODE='40001'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_simulation_reserve BEFORE INSERT ON sophia.conversation_reservations
 FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_fence_simulation_reservation();

-- The existing reservation remains the usage source. A released reservation or an ended reply without a call
-- frees only its unused exposure. Unknown retains one full exposure until ordinary operator reconciliation.
CREATE FUNCTION sophia.creative_flow_note_simulation_reservation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 UPDATE sophia.creative_flow_operations
 SET state=CASE WHEN NEW.state='released' THEN 'denied' ELSE NEW.state END,
     reason=CASE WHEN NEW.state='released' THEN 'not_dispatched' END
 WHERE (project_id,reply_id)=(NEW.project_id,NEW.reply_id) AND simulation_selection_revision IS NOT NULL;
 RETURN NULL;
END $$;
CREATE TRIGGER creative_flow_simulation_settle AFTER UPDATE OF state ON sophia.conversation_reservations
 FOR EACH ROW WHEN (NEW.route_id='creative-flow-simulated-ask-v1' AND NEW.state IS DISTINCT FROM OLD.state)
 EXECUTE FUNCTION sophia.creative_flow_note_simulation_reservation();

CREATE FUNCTION sophia.creative_flow_end_simulation_without_call() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 UPDATE sophia.creative_flow_operations SET state='denied',reason='not_dispatched'
 WHERE (project_id,reply_id)=(NEW.project_id,NEW.id) AND simulation_selection_revision IS NOT NULL AND state='queued';
 RETURN NULL;
END $$;
CREATE TRIGGER creative_flow_simulation_end AFTER UPDATE OF state ON sophia.conversation_replies
 FOR EACH ROW WHEN (NEW.state IN ('blocked','failed','cancelled') AND NEW.state IS DISTINCT FROM OLD.state)
 EXECUTE FUNCTION sophia.creative_flow_end_simulation_without_call();

REVOKE ALL ON FUNCTION sophia.creative_flow_simulation_artifact(),sophia.creative_flow_current_simulation(uuid,uuid,text),
 sophia.creative_flow_simulation_grant(sophia.creative_flow_resources),
 sophia.send_creative_flow_simulated_ask(uuid,text,text,text,text),sophia.creative_flow_fence_simulation_dispatch(),
 sophia.creative_flow_fence_simulation_reservation(),
 sophia.creative_flow_note_simulation_reservation(),sophia.creative_flow_end_simulation_without_call() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.send_creative_flow_simulated_ask(uuid,text,text,text,text) TO sophia_api;

COMMIT;
