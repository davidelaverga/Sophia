-- S1-06 slice 1b (0206): image jobs at the SQL boundary. Run against a disposable database with every migration
-- installed (pnpm test:sql). Everything below rolls back.
-- * Who may call what: members confirm and admit, the worker claims and settles, the API records candidates.
-- * Money: a reservation per job against the session allowance and the resource's month; settlement to the images kept;
--   an uncertain outcome keeps the whole reservation.
-- * A job is sent at most once: a lease lost after the send is outcome_unknown, never pending again.
BEGIN;

DO $$ BEGIN
 IF has_function_privilege('sophia_api','sophia.image_claim()','EXECUTE')
  OR has_function_privilege('sophia_api','sophia.image_settle(uuid,uuid,uuid,text,text,jsonb)','EXECUTE')
  OR has_function_privilege('sophia_worker','sophia.admit_image_job(uuid,text,jsonb)','EXECUTE')
  OR has_function_privilege('sophia_worker','sophia.record_image_candidate(uuid,uuid,uuid,integer,uuid,integer,integer)','EXECUTE')
  OR has_function_privilege('sophia_api','sophia.register_image_resource(uuid,uuid,text,text,text,bigint)','EXECUTE')
  OR has_function_privilege('sophia_api','sophia.image_settle_row(sophia.image_jobs,text,bigint,text,jsonb)','EXECUTE')
  OR has_table_privilege('sophia_api','sophia.image_jobs','INSERT') OR has_table_privilege('sophia_api','sophia.image_resources','SELECT') THEN
  RAISE EXCEPTION 'A role holds a 0206 privilege it must not'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class WHERE relnamespace='sophia'::regnamespace AND relname LIKE 'image\_%' AND relkind='r' AND NOT relrowsecurity) THEN
  RAISE EXCEPTION 'An image table has no row security'; END IF;
END $$;

-- --- fixtures (migration owner) ------------------------------------------------------------------------------------
INSERT INTO sophia.projects(id,title,created_by) VALUES
 ('20600000-0000-0000-0000-000000000001','Images','20600000-0000-0000-0000-0000000000a1');
INSERT INTO sophia.project_members(project_id,actor_id,role) VALUES
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000a1','admin'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000a2','editor'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000a3','viewer');
INSERT INTO sophia.source_objects(project_id,id,owner_id,scope,sha256,mime,storage_key,byte_length,eligible,state) VALUES
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000b1','20600000-0000-0000-0000-0000000000a2','project',repeat('1',64),'text/plain','t/brief',40,true,'ready'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000b2','20600000-0000-0000-0000-0000000000a2','project',repeat('2',64),'image/png','t/ref',900,true,'ready'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000b3','20600000-0000-0000-0000-0000000000a2','project',repeat('3',64),'image/png','t/base',900,true,'ready'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000b4','20600000-0000-0000-0000-0000000000a2','project',repeat('4',64),'image/png','t/mask',90,true,'ready'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000b5','20600000-0000-0000-0000-0000000000a2','project',repeat('5',64),'image/jpeg','t/jpg',90,true,'ready'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000b6','20600000-0000-0000-0000-0000000000a2','project',repeat('6',64),'image/png','t/withdrawn',90,false,'ready'),
 ('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000c1','20600000-0000-0000-0000-0000000000a2','project',repeat('7',64),'image/png','t/out1',5000,false,'ready');

-- Members cannot confirm before a resource exists.
SET LOCAL ROLE sophia_api;
SELECT set_config('sophia.actor_id','20600000-0000-0000-0000-0000000000a2',true);
DO $$ BEGIN
 PERFORM sophia.confirm_image_allowance('20600000-0000-0000-0000-000000000001',100000,2,'2026-12-18');
 RAISE EXCEPTION 'confirmed without a resource';
EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END $$;
RESET ROLE;

SELECT sophia.register_image_resource('20600000-0000-0000-0000-000000000001','20600000-0000-0000-0000-0000000000a1',
 'Project Google key','GOOGLE_API_KEY','2026-12-18',1000000);

-- --- allowance -------------------------------------------------------------------------------------------------------
SET LOCAL ROLE sophia_api;
SELECT set_config('sophia.actor_id','20600000-0000-0000-0000-0000000000a2',true);
DO $$ DECLARE v jsonb; BEGIN
 IF sophia.current_image_allowance('20600000-0000-0000-0000-000000000001') IS NOT NULL THEN RAISE EXCEPTION 'allowance before confirming'; END IF;
 BEGIN PERFORM sophia.confirm_image_allowance('20600000-0000-0000-0000-000000000001',100000,2,'2026-01-01');
  RAISE EXCEPTION 'stale prices accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN PERFORM sophia.confirm_image_allowance('20600000-0000-0000-0000-000000000001',2000000,2,'2026-12-18');
  RAISE EXCEPTION 'allowance above the month accepted'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 BEGIN PERFORM sophia.confirm_image_allowance('20600000-0000-0000-0000-000000000001',100000,13,'2026-12-18');
  RAISE EXCEPTION '13 hours accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 v:=sophia.confirm_image_allowance('20600000-0000-0000-0000-000000000001',200000,2,'2026-12-18');
 IF v->>'state'<>'active' OR (v->>'spentMicros')::bigint<>0 OR (v->>'capMicros')::bigint<>200000 THEN RAISE EXCEPTION 'allowance: %', v; END IF;
END $$;

SELECT set_config('sophia.actor_id','20600000-0000-0000-0000-0000000000a3',true);
DO $$ BEGIN
 PERFORM sophia.confirm_image_allowance('20600000-0000-0000-0000-000000000001',1000,1,'2026-12-18');
 RAISE EXCEPTION 'a viewer confirmed';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;

-- --- admission -------------------------------------------------------------------------------------------------------
SELECT set_config('sophia.actor_id','20600000-0000-0000-0000-0000000000a2',true);
CREATE TEMP TABLE t_req(name text PRIMARY KEY, body jsonb) ON COMMIT DROP;
GRANT ALL ON t_req TO sophia_worker;
INSERT INTO t_req VALUES
 ('gen2', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":["20600000-0000-0000-0000-0000000000b2"],"modelRoute":"image-google","operation":"generate","outputCount":2}'),
 ('big', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":[],"modelRoute":"image-google","operation":"generate","outputCount":4,"imageSize":"2K"}'),
 ('region', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":[],"modelRoute":"image-google","operation":"edit","outputCount":1,
   "region":{"baseAssetId":"20600000-0000-0000-0000-0000000000b3","maskAssetId":"20600000-0000-0000-0000-0000000000b4"}}'),
 ('region-gen', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":[],"modelRoute":"image-google","operation":"generate","outputCount":1,
   "region":{"baseAssetId":"20600000-0000-0000-0000-0000000000b3","maskAssetId":"20600000-0000-0000-0000-0000000000b4"}}'),
 ('jpeg-mask', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":[],"modelRoute":"image-google","operation":"edit","outputCount":1,
   "region":{"baseAssetId":"20600000-0000-0000-0000-0000000000b3","maskAssetId":"20600000-0000-0000-0000-0000000000b5"}}'),
 ('withdrawn', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":["20600000-0000-0000-0000-0000000000b6"],"modelRoute":"image-google","operation":"generate","outputCount":1}'),
 ('openai', '{"projectId":"20600000-0000-0000-0000-000000000001","promptSourceId":"20600000-0000-0000-0000-0000000000b1",
   "referenceAssetIds":[],"modelRoute":"image-openai","operation":"generate","outputCount":1}');
GRANT SELECT ON t_req TO sophia_api;

DO $$ DECLARE a jsonb; b jsonb; r jsonb; BEGIN
 a:=sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-gen2',(SELECT body FROM t_req WHERE name='gen2'));
 IF a->>'state'<>'pending' OR (a->>'reservedMicros')::bigint<>67200 THEN RAISE EXCEPTION 'admitted: %', a; END IF;
 b:=sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-gen2',(SELECT body FROM t_req WHERE name='gen2'));
 IF b->>'jobId'<>a->>'jobId' THEN RAISE EXCEPTION 'the same key made a second job'; END IF;
 BEGIN PERFORM sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-gen2',(SELECT body FROM t_req WHERE name='region'));
  RAISE EXCEPTION 'a key reused for another request'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-big',(SELECT body FROM t_req WHERE name='big'));
  RAISE EXCEPTION 'a job above the allowance admitted'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 FOREACH r IN ARRAY ARRAY[(SELECT body FROM t_req WHERE name='region-gen'),(SELECT body FROM t_req WHERE name='jpeg-mask'),
   (SELECT body FROM t_req WHERE name='withdrawn'),(SELECT body FROM t_req WHERE name='openai')] LOOP
  BEGIN PERFORM sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-bad-'||md5(r::text),r);
   RAISE EXCEPTION 'an invalid request admitted: %', r; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 END LOOP;
 a:=sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-region',(SELECT body FROM t_req WHERE name='region'));
 IF (a->>'reservedMicros')::bigint<>33600 THEN RAISE EXCEPTION 'region reservation: %', a; END IF;
 IF (sophia.current_image_allowance('20600000-0000-0000-0000-000000000001')->>'spentMicros')::bigint<>100800 THEN
  RAISE EXCEPTION 'spent is not the two reservations'; END IF;
 IF (SELECT count(*) FROM sophia.image_jobs)<>2 THEN RAISE EXCEPTION 'a member does not read the project''s jobs'; END IF;
END $$;

SELECT set_config('sophia.actor_id','20600000-0000-0000-0000-0000000000a3',true);
DO $$ BEGIN
 PERFORM sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-v',(SELECT body FROM t_req WHERE name='gen2'));
 RAISE EXCEPTION 'a viewer admitted a job';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

-- --- worker: the first job is sent once and settles to the one image kept -------------------------------------------
CREATE TEMP TABLE t_claim(n integer PRIMARY KEY, v jsonb) ON COMMIT DROP;
GRANT ALL ON t_claim TO sophia_worker, sophia_api;
SET LOCAL ROLE sophia_worker;
INSERT INTO t_claim SELECT 1, sophia.image_claim();
DO $$ DECLARE c jsonb:=(SELECT v FROM t_claim WHERE n=1); BEGIN
 IF c->>'model'<>'gemini-nano-banana-3' OR c->>'credentialRef'<>'GOOGLE_API_KEY' OR jsonb_array_length(c->'inputs')<>1
  OR c->'inputs'->0->>'role'<>'reference' OR (c->>'outputCount')::integer<>2 THEN RAISE EXCEPTION 'claim view: %', c; END IF;
 BEGIN PERFORM sophia.image_settle((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,'refused',NULL,NULL);
  RAISE EXCEPTION 'settled before sending'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 PERFORM sophia.image_mark_sent((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid);
 BEGIN PERFORM sophia.image_mark_sent((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid);
  RAISE EXCEPTION 'sent twice'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN PERFORM sophia.image_mark_sent((c->>'projectId')::uuid,(c->>'jobId')::uuid,gen_random_uuid());
  RAISE EXCEPTION 'another lease accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
END $$;
RESET ROLE;

SET LOCAL ROLE sophia_api;
SELECT set_config('sophia.actor_id','',true);
DO $$ DECLARE c jsonb:=(SELECT v FROM t_claim WHERE n=1); r jsonb; BEGIN
 BEGIN PERFORM sophia.record_image_candidate((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,2,
   '20600000-0000-0000-0000-0000000000c1',1024,1024);
  RAISE EXCEPTION 'an ordinal past the count accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 r:=sophia.record_image_candidate((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,0,
   '20600000-0000-0000-0000-0000000000c1',1024,1024);
 IF r->>'sourceId'<>'20600000-0000-0000-0000-0000000000c1' THEN RAISE EXCEPTION 'candidate: %', r; END IF;
END $$;
RESET ROLE;

SET LOCAL ROLE sophia_worker;
DO $$ DECLARE c jsonb:=(SELECT v FROM t_claim WHERE n=1); s jsonb; BEGIN
 BEGIN PERFORM sophia.image_settle((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,'refused',NULL,NULL);
  RAISE EXCEPTION 'refused with a candidate'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 s:=sophia.image_settle((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,'images','int-1','{"total_output_tokens":1120}');
 IF s->>'outcome'<>'images' OR (s->>'settledMicros')::bigint<>33600 OR (s->>'candidates')::integer<>1 THEN RAISE EXCEPTION 'settle: %', s; END IF;
 BEGIN PERFORM sophia.image_settle((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,'images',NULL,NULL);
  RAISE EXCEPTION 'settled twice'; EXCEPTION WHEN serialization_failure THEN NULL; END;
END $$;

-- --- worker: the region job loses its lease after the send ----------------------------------------------------------
INSERT INTO t_claim SELECT 2, sophia.image_claim();
DO $$ DECLARE c jsonb:=(SELECT v FROM t_claim WHERE n=2); BEGIN
 IF (SELECT array_agg(i->>'role' ORDER BY (i->>'ordinal')::integer) FROM jsonb_array_elements(c->'inputs') i)<>ARRAY['base_image','mask'] THEN
  RAISE EXCEPTION 'region inputs: %', c->'inputs'; END IF;
 PERFORM sophia.image_mark_sent((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid);
 IF sophia.image_claim() IS NOT NULL THEN RAISE EXCEPTION 'a third job appeared'; END IF;
END $$;
RESET ROLE;
UPDATE sophia.jobs SET lease_until=now()-interval '1 second' WHERE id=((SELECT v FROM t_claim WHERE n=2)->>'jobId')::uuid;
SET LOCAL ROLE sophia_worker;
DO $$ BEGIN
 IF sophia.image_claim() IS NOT NULL THEN RAISE EXCEPTION 'a sent job was claimed again'; END IF;
END $$;
RESET ROLE;
DO $$ DECLARE j sophia.image_jobs; x sophia.jobs; BEGIN
 SELECT * INTO j FROM sophia.image_jobs WHERE job_id=((SELECT v FROM t_claim WHERE n=2)->>'jobId')::uuid;
 SELECT * INTO x FROM sophia.jobs WHERE id=j.job_id;
 IF j.outcome<>'outcome_unknown' OR j.settled_micros<>33600 OR x.state<>'outcome_unknown' THEN
  RAISE EXCEPTION 'lost after send: % %', j.outcome, x.state; END IF;
END $$;

-- --- worker: a job that cannot be sent as asked ends cancelled; a sent one cannot ---------------------------------
SET LOCAL ROLE sophia_api;
SELECT set_config('sophia.actor_id','20600000-0000-0000-0000-0000000000a2',true);
SELECT sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-unsent',(SELECT body FROM t_req WHERE name='region'));
RESET ROLE;
SET LOCAL ROLE sophia_worker;
DO $$ DECLARE c jsonb:=sophia.image_claim(); BEGIN
 BEGIN PERFORM sophia.image_cancel_unsent((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,'Bad Reason');
  RAISE EXCEPTION 'a free-text reason accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM sophia.image_cancel_unsent((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid,'input_changed');
 BEGIN PERFORM sophia.image_mark_sent((c->>'projectId')::uuid,(c->>'jobId')::uuid,(c->>'leaseToken')::uuid);
  RAISE EXCEPTION 'a cancelled job was sent'; EXCEPTION WHEN serialization_failure THEN NULL; END;
END $$;
RESET ROLE;
DO $$ DECLARE j sophia.image_jobs; BEGIN
 SELECT * INTO j FROM sophia.image_jobs WHERE idempotency_key='k-unsent';
 IF j.outcome<>'cancelled' OR j.settled_micros<>0 OR j.usage->>'cancelReason'<>'input_changed' THEN
  RAISE EXCEPTION 'cancel unsent: % % %', j.outcome, j.settled_micros, j.usage; END IF;
END $$;

-- --- member: cancel before sending, closing, and revoking -----------------------------------------------------------
SET LOCAL ROLE sophia_api;
SELECT set_config('sophia.actor_id','20600000-0000-0000-0000-0000000000a2',true);
DO $$ DECLARE a jsonb; c jsonb; v jsonb; BEGIN
 a:=sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-cancel',(SELECT body FROM t_req WHERE name='region'));
 c:=sophia.cancel_image_job('20600000-0000-0000-0000-000000000001',(a->>'jobId')::uuid);
 IF c->>'state'<>'cancelled' THEN RAISE EXCEPTION 'cancel: %', c; END IF;
 v:=sophia.current_image_allowance('20600000-0000-0000-0000-000000000001');
 -- 33600 kept image + 33600 uncertain + 0 cancelled.
 IF (v->>'spentMicros')::bigint<>67200 THEN RAISE EXCEPTION 'spent after settlements: %', v; END IF;
 a:=sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-after-close',(SELECT body FROM t_req WHERE name='region'));
 PERFORM sophia.close_image_allowance('20600000-0000-0000-0000-000000000001');
 BEGIN PERFORM sophia.admit_image_job('20600000-0000-0000-0000-000000000001','k-closed',(SELECT body FROM t_req WHERE name='gen2'));
  RAISE EXCEPTION 'admitted on a closed allowance'; EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE sophia_worker;
DO $$ BEGIN
 IF sophia.image_claim() IS NOT NULL THEN RAISE EXCEPTION 'a job of a closed allowance was claimed'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT x.state FROM sophia.image_jobs j JOIN sophia.jobs x ON x.id=j.job_id WHERE j.idempotency_key='k-after-close')<>'cancelled' THEN
  RAISE EXCEPTION 'an unsent job of a closed allowance was not cancelled'; END IF;
 PERFORM sophia.revoke_image_resource((SELECT id FROM sophia.image_resources WHERE project_id='20600000-0000-0000-0000-000000000001'));
END $$;
SET LOCAL ROLE sophia_api;
SELECT set_config('sophia.actor_id','20600000-0000-0000-0000-0000000000a2',true);
DO $$ BEGIN
 PERFORM sophia.confirm_image_allowance('20600000-0000-0000-0000-000000000001',1000,1,'2026-12-18');
 RAISE EXCEPTION 'confirmed on a revoked resource';
EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END $$;
RESET ROLE;

ROLLBACK;
